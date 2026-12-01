import crypto from 'node:crypto';
import { Router, Request, Response } from 'express';
import { DbUserContext, getDbPool, withDbContext } from './db.js';

export const CANONICAL_SMVMCH_INSTITUTION_ID = 'a0000000-0000-0000-0000-000000000001';
const ACCESS_TOKEN_TTL_SECONDS = 3600;
const REFRESH_TOKEN_TTL_DAYS = 30;
const FALLBACK_RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
}

function getTokenSecret(): string {
  return process.env.AUTH_TOKEN_SECRET?.trim() || FALLBACK_RUNTIME_SECRET;
}

/**
 * Hashes a plaintext password using scrypt with a 16-byte random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifies a plaintext password against an encoded scrypt hash in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signAccessToken(payload: { sub: string; email: string; role: string }): {
  token: string;
  expiresAt: number;
} {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ACCESS_TOKEN_TTL_SECONDS;
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp }));
  const signature = crypto
    .createHmac('sha256', getTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');

  return { token: `${header}.${body}.${signature}`, expiresAt: exp };
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const segments = token.split('.');
  if (segments.length !== 3) {
    return null;
  }
  const [header, body, sig] = segments;
  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(`${header}.${body}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as AccessTokenPayload;
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

/**
 * Extracts and validates the authenticated caller from Authorization: Bearer <token>.
 */
export async function authenticateRequest(req: Request): Promise<DbUserContext | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    return null;
  }

  const pool = getDbPool();
  const { rows } = await pool.query(
    `SELECT p.id, p.email, p.role, p.institution_id, p.department_code, p.is_active
     FROM public.profiles p
     JOIN auth.users u ON u.id = p.id
     WHERE p.id = $1 AND u.is_active = true
     LIMIT 1`,
    [payload.sub]
  );

  const profile = rows[0];
  if (!profile || !profile.is_active) {
    return null;
  }

  return {
    id: profile.id,
    email: profile.email,
    role: profile.role,
    institutionId: profile.institution_id || CANONICAL_SMVMCH_INSTITUTION_ID,
    departmentCode: profile.department_code || 'GENERAL',
  };
}

function buildAuthUserPayload(userRow: Record<string, any>, profileRow: Record<string, any> | null) {
  return {
    id: userRow.id,
    email: userRow.email,
    app_metadata: userRow.raw_app_meta_data ?? { role: profileRow?.role ?? 'student' },
    user_metadata: userRow.raw_user_meta_data ?? {
      full_name: profileRow?.full_name,
      role: profileRow?.role,
      department_code: profileRow?.department_code,
    },
    created_at: userRow.created_at,
  };
}

async function issueSession(
  userRow: Record<string, any>,
  profileRow: Record<string, any>,
  req: Request
) {
  const pool = getDbPool();
  const refreshToken = crypto.randomBytes(40).toString('base64url');
  const expiresAtDate = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400 * 1000);

  await pool.query(
    `INSERT INTO auth.sessions (user_id, refresh_token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      userRow.id,
      hashToken(refreshToken),
      expiresAtDate.toISOString(),
      req.headers['user-agent'] ?? null,
      req.ip ?? null,
    ]
  );

  const { token: accessToken, expiresAt } = signAccessToken({
    sub: userRow.id,
    email: userRow.email,
    role: profileRow.role,
  });

  const user = buildAuthUserPayload(userRow, profileRow);
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    token_type: 'bearer',
    user,
    profile: profileRow,
  };
}

export function createAuthRouter(): Router {
  const router = Router();

  router.get('/session', async (req: Request, res: Response) => {
    try {
      const ctx = await authenticateRequest(req);
      if (!ctx) {
        res.status(200).json({ data: { session: null }, error: null });
        return;
      }
      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT u.id, u.email, u.raw_app_meta_data, u.raw_user_meta_data, u.created_at, row_to_json(p.*) AS profile
         FROM auth.users u JOIN public.profiles p ON p.id = u.id WHERE u.id = $1 LIMIT 1`,
        [ctx.id]
      );
      if (!rows[0]) {
        res.status(200).json({ data: { session: null }, error: null });
        return;
      }
      const row = rows[0];
      const token = req.headers.authorization!.slice(7).trim();
      const decoded = verifyAccessToken(token)!;
      res.json({
        data: {
          session: {
            access_token: token,
            expires_at: decoded.exp,
            user: buildAuthUserPayload(row, row.profile),
          },
          profile: row.profile,
        },
        error: null,
      });
    } catch (err) {
      res.status(500).json({ data: { session: null }, error: { message: String(err) } });
    }
  });

  router.get('/user', async (req: Request, res: Response) => {
    try {
      const ctx = await authenticateRequest(req);
      if (!ctx) {
        res.status(401).json({ data: { user: null }, error: { message: 'Not authenticated' } });
        return;
      }
      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT u.id, u.email, u.raw_app_meta_data, u.raw_user_meta_data, u.created_at, row_to_json(p.*) AS profile
         FROM auth.users u JOIN public.profiles p ON p.id = u.id WHERE u.id = $1 LIMIT 1`,
        [ctx.id]
      );
      if (!rows[0]) {
        res.status(404).json({ data: { user: null }, error: { message: 'User not found' } });
        return;
      }
      res.json({
        data: { user: buildAuthUserPayload(rows[0], rows[0].profile), profile: rows[0].profile },
        error: null,
      });
    } catch (err) {
      res.status(500).json({ data: { user: null }, error: { message: String(err) } });
    }
  });

  router.post('/signin', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(400).json({ data: { user: null, session: null }, error: { message: 'Email and password are required.' } });
        return;
      }

      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT u.*, row_to_json(p.*) AS profile
         FROM auth.users u
         JOIN public.profiles p ON p.id = u.id
         WHERE LOWER(u.email) = $1
         LIMIT 1`,
        [email]
      );

      const userRow = rows[0];
      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({
          data: { user: null, session: null },
          error: { message: 'Invalid login credentials' },
        });
        return;
      }

      if (!userRow.is_active || !userRow.profile?.is_active) {
        res.status(403).json({
          data: { user: null, session: null },
          error: { message: 'Account is inactive. Contact your SMVMCH HOD administrator.' },
        });
        return;
      }

      const session = await issueSession(userRow, userRow.profile, req);
      res.json({ data: { user: session.user, session, profile: userRow.profile }, error: null });
    } catch (err) {
      res.status(500).json({ data: { user: null, session: null }, error: { message: String(err) } });
    }
  });

  router.post('/signup', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const metadata = (req.body?.options?.data ?? req.body?.data ?? {}) as Record<string, any>;
      const requestedRole = String(metadata.role ?? req.body?.role ?? 'student').trim().toLowerCase();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ data: { user: null, session: null }, error: { message: 'A valid institutional email is required.' } });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ data: { user: null, session: null }, error: { message: 'Password must be at least 8 characters.' } });
        return;
      }

      const isCallerPrivileged = caller && ['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(caller.role);

      // SMVMCH Policy: Only HOD registration (unauthenticated) or HOD-authorized provisioning is allowed.
      // Public self-registration for students/mentors is strictly blocked.
      if (!isCallerPrivileged && requestedRole !== 'hod') {
        res.status(403).json({
          data: { user: null, session: null },
          error: {
            message: 'Public student or mentor self-registration is disabled. Accounts must be registered by your SMVMCH HOD.',
          },
        });
        return;
      }

      if (!['hod', 'mentor', 'student'].includes(requestedRole)) {
        res.status(403).json({
          data: { user: null, session: null },
          error: { message: 'Invalid role specified for provisioning.' },
        });
        return;
      }

      const fullName = String(metadata.full_name ?? metadata.name ?? email.split('@')[0]).trim();
      const deptCode = String(metadata.department_code ?? metadata.department ?? 'GENERAL').trim().toUpperCase();
      const phone = metadata.phone ? String(metadata.phone).trim() : null;
      const studentId = metadata.student_id ? String(metadata.student_id).trim() : null;
      const mentorId = metadata.mentor_id ? String(metadata.mentor_id).trim() : null;
      const mustChangePassword = Boolean(metadata.must_change_password ?? false);

      const passwordHash = hashPassword(password);
      const appMeta = { role: requestedRole, must_change_password: mustChangePassword };

      const created = await withDbContext(caller, async (client) => {
        const existing = await client.query(`SELECT id FROM auth.users WHERE LOWER(email) = $1 LIMIT 1`, [email]);
        if (existing.rows[0]) {
          throw new Error('USER_ALREADY_EXISTS');
        }

        const instRes = await client.query(
          `SELECT public.resolve_canonical_institution_id($1) AS inst_id`,
          [metadata.institution_id ?? CANONICAL_SMVMCH_INSTITUTION_ID]
        );
        const institutionId = instRes.rows[0].inst_id;

        const deptRes = await client.query(
          `SELECT id FROM public.departments WHERE institution_id = $1 AND UPPER(code) = UPPER($2) LIMIT 1`,
          [institutionId, deptCode]
        );
        const departmentId = deptRes.rows[0]?.id ?? null;

        const userInsert = await client.query(
          `INSERT INTO auth.users (email, password_hash, raw_app_meta_data, raw_user_meta_data)
           VALUES ($1, $2, $3::jsonb, $4::jsonb)
           RETURNING *`,
          [email, passwordHash, JSON.stringify(appMeta), JSON.stringify(metadata)]
        );
        const userRow = userInsert.rows[0];

        const profileInsert = await client.query(
          `INSERT INTO public.profiles (
             id, role, full_name, email, phone, institution_id, department_id, department_code,
             student_id, mentor_id, account_status, is_active, must_change_password
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', true, $11)
           RETURNING *`,
          [
            userRow.id,
            requestedRole,
            fullName,
            email,
            phone,
            institutionId,
            departmentId,
            deptCode,
            studentId,
            mentorId,
            mustChangePassword,
          ]
        );

        return { userRow, profileRow: profileInsert.rows[0] };
      });

      const session = isCallerPrivileged
        ? null
        : await issueSession(created.userRow, created.profileRow, req);

      res.status(201).json({
        data: {
          user: buildAuthUserPayload(created.userRow, created.profileRow),
          session,
          profile: created.profileRow,
        },
        error: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'USER_ALREADY_EXISTS') {
        res.status(409).json({
          data: { user: null, session: null },
          error: { message: 'User already registered with this email address.' },
        });
        return;
      }
      res.status(500).json({ data: { user: null, session: null }, error: { message: msg } });
    }
  });

  router.post('/refresh', async (req: Request, res: Response) => {
    try {
      const refreshToken = String(req.body?.refresh_token ?? '').trim();
      if (!refreshToken) {
        res.status(400).json({ data: { session: null }, error: { message: 'Refresh token is required.' } });
        return;
      }

      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT s.id AS session_id, s.expires_at, u.*, row_to_json(p.*) AS profile
         FROM auth.sessions s
         JOIN auth.users u ON u.id = s.user_id
         JOIN public.profiles p ON p.id = u.id
         WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
         LIMIT 1`,
        [hashToken(refreshToken)]
      );

      if (!rows[0] || !rows[0].profile?.is_active) {
        res.status(401).json({ data: { session: null }, error: { message: 'Invalid or expired refresh token.' } });
        return;
      }

      const row = rows[0];
      const { token: accessToken, expiresAt } = signAccessToken({
        sub: row.id,
        email: row.email,
        role: row.profile.role,
      });

      res.json({
        data: {
          session: {
            access_token: accessToken,
            refresh_token: refreshToken,
            expires_at: expiresAt,
            token_type: 'bearer',
            user: buildAuthUserPayload(row, row.profile),
            profile: row.profile,
          },
        },
        error: null,
      });
    } catch (err) {
      res.status(500).json({ data: { session: null }, error: { message: String(err) } });
    }
  });

  router.post('/signout', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      const refreshToken = req.body?.refresh_token ? String(req.body.refresh_token) : null;
      const scope = String(req.body?.scope ?? 'local');
      const pool = getDbPool();

      if (caller) {
        if (scope === 'others' && refreshToken) {
          await pool.query(
            `UPDATE auth.sessions SET revoked_at = NOW() WHERE user_id = $1 AND refresh_token_hash <> $2 AND revoked_at IS NULL`,
            [caller.id, hashToken(refreshToken)]
          );
        } else if (scope === 'global') {
          await pool.query(`UPDATE auth.sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
            caller.id,
          ]);
        } else if (refreshToken) {
          await pool.query(
            `UPDATE auth.sessions SET revoked_at = NOW() WHERE user_id = $1 AND refresh_token_hash = $2`,
            [caller.id, hashToken(refreshToken)]
          );
        }
      }

      res.json({ error: null });
    } catch (err) {
      res.status(500).json({ error: { message: String(err) } });
    }
  });

  router.patch('/user', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      if (!caller) {
        res.status(401).json({ data: { user: null }, error: { message: 'Authentication required.' } });
        return;
      }

      const password = req.body?.password ? String(req.body.password) : null;
      const dataPatch = req.body?.data && typeof req.body.data === 'object' ? req.body.data : null;

      if (password && password.length < 8) {
        res.status(400).json({ data: { user: null }, error: { message: 'Password must be at least 8 characters.' } });
        return;
      }

      const updated = await withDbContext(caller, async (client) => {
        if (password) {
          await client.query(`UPDATE auth.users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [
            hashPassword(password),
            caller.id,
          ]);
        }
        if (dataPatch) {
          const safeMeta = { ...dataPatch };
          delete safeMeta.role;
          delete safeMeta.is_active;
          await client.query(
            `UPDATE auth.users
             SET raw_user_meta_data = raw_user_meta_data || $1::jsonb, updated_at = NOW()
             WHERE id = $2`,
            [JSON.stringify(safeMeta), caller.id]
          );
        }
        const { rows } = await client.query(
          `SELECT u.*, row_to_json(p.*) AS profile
           FROM auth.users u JOIN public.profiles p ON p.id = u.id WHERE u.id = $1 LIMIT 1`,
          [caller.id]
        );
        return rows[0];
      });

      res.json({
        data: { user: buildAuthUserPayload(updated, updated?.profile ?? null) },
        error: null,
      });
    } catch (err) {
      res.status(500).json({ data: { user: null }, error: { message: String(err) } });
    }
  });

  router.post('/reset-password', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      if (!email) {
        res.status(400).json({ error: { message: 'Email is required.' } });
        return;
      }
      const pool = getDbPool();
      const { rows } = await pool.query(`SELECT id FROM auth.users WHERE LOWER(email) = $1 LIMIT 1`, [email]);
      if (rows[0]) {
        const rawToken = crypto.randomBytes(24).toString('hex');
        await pool.query(
          `INSERT INTO auth.password_reset_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
          [rows[0].id, hashToken(rawToken)]
        );
        await pool.query(
          `INSERT INTO public.audit_logs (institution_id, actor_id, actor_role, action, entity_type, entity_id, details, status)
           VALUES ($1, $2::text, 'system', 'PASSWORD_RESET_REQUEST', 'AuthUser', $2::text, $3::jsonb, 'SUCCESS')`,
          [CANONICAL_SMVMCH_INSTITUTION_ID, rows[0].id, JSON.stringify({ email })]
        );
      }
      res.json({ data: {}, error: null });
    } catch (err) {
      res.status(500).json({ error: { message: String(err) } });
    }
  });

  return router;
}

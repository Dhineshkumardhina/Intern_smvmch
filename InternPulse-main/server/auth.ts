import crypto from 'node:crypto';
import { Router, Request, Response } from 'express';
import { DbUserContext, getDbPool, withDbContext } from './db.js';

export const CANONICAL_SMVMCH_INSTITUTION_ID = 'a0000000-0000-0000-0000-000000000001';
const ACCESS_TOKEN_TTL_SECONDS = 28800;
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
  const configured =
    process.env.AUTH_TOKEN_SECRET?.trim() ||
    process.env.AUTH_JWT_SECRET?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    console.warn('[AuthSecurity] AUTH_TOKEN_SECRET / AUTH_JWT_SECRET not set; using ephemeral runtime secret.');
  }
  return FALLBACK_RUNTIME_SECRET;
}

// Sliding-window brute-force rate limiter for auth endpoints (OWASP A07)
const authRateLimiterStore = new Map<string, { count: number; resetAt: number }>();
const SIGNIN_WINDOW_MS = 15 * 60 * 1000;
const SIGNIN_MAX_FAILURES = 10;

function checkAuthRateLimit(key: string, maxAttempts: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = authRateLimiterStore.get(key);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxAttempts) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordAuthFailure(key: string, windowMs: number): void {
  const now = Date.now();
  const entry = authRateLimiterStore.get(key);
  if (!entry || entry.resetAt <= now) {
    authRateLimiterStore.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function clearAuthFailures(key: string): void {
  authRateLimiterStore.delete(key);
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
      const identifier = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!identifier || !password) {
        res.status(400).json({ data: { user: null, session: null }, error: { message: 'Email or ID and password are required.' } });
        return;
      }

      const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
      const rateKey = `signin:${clientIp}:${identifier}`;
      const rateCheck = checkAuthRateLimit(rateKey, SIGNIN_MAX_FAILURES, SIGNIN_WINDOW_MS);
      if (!rateCheck.allowed) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
        res.status(429).json({
          data: { user: null, session: null },
          error: { message: 'Too many failed login attempts. Please wait 15 minutes and try again.' },
        });
        return;
      }

      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT u.*, row_to_json(p.*) AS profile
         FROM auth.users u
         JOIN public.profiles p ON p.id = u.id
         WHERE LOWER(u.email) = $1
            OR UPPER(COALESCE(p.student_id, '')) = UPPER($1)
            OR UPPER(COALESCE(p.mentor_id, '')) = UPPER($1)
         ORDER BY (LOWER(u.email) = $1) DESC
         LIMIT 1`,
        [identifier]
      );

      const userRow = rows[0];
      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        recordAuthFailure(rateKey, SIGNIN_WINDOW_MS);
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

      clearAuthFailures(rateKey);
      const session = await issueSession(userRow, userRow.profile, req);
      res.json({ data: { user: session.user, session, profile: userRow.profile }, error: null });
    } catch (err) {
      console.error('[Auth /signin] Unexpected error:', err);
      res.status(500).json({ data: { user: null, session: null }, error: { message: 'Authentication service error. Please try again.' } });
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

      const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
      const signupRateKey = `signup:${clientIp}`;
      const signupRate = checkAuthRateLimit(signupRateKey, SIGNIN_MAX_FAILURES, SIGNIN_WINDOW_MS);
      if (!signupRate.allowed) {
        res.setHeader('Retry-After', String(signupRate.retryAfterSec));
        res.status(429).json({
          data: { user: null, session: null },
          error: { message: 'Too many registration requests. Please try again later.' },
        });
        return;
      }

      const isCallerPrivileged = caller && ['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(caller.role);

      // SMVMCH Policy: Public self-registration for students/mentors is strictly blocked.
      // Unauthenticated HOD registration is ONLY permitted for initial bootstrap when 0 active HODs exist.
      if (!isCallerPrivileged) {
        if (requestedRole !== 'hod') {
          recordAuthFailure(signupRateKey, SIGNIN_WINDOW_MS);
          res.status(403).json({
            data: { user: null, session: null },
            error: {
              message: 'Public student or mentor self-registration is disabled. Accounts must be registered by your SMVMCH HOD.',
            },
          });
          return;
        }
        const pool = getDbPool();
        const { rows: hodRows } = await pool.query(
          `SELECT COUNT(*)::int AS cnt FROM public.profiles WHERE role = 'hod' AND is_active = true`
        );
        if ((hodRows[0]?.cnt ?? 0) > 0) {
          recordAuthFailure(signupRateKey, SIGNIN_WINDOW_MS);
          res.status(403).json({
            data: { user: null, session: null },
            error: {
              message: 'Public HOD registration is disabled once an institutional HOD exists. Sign in as HOD to provision accounts.',
            },
          });
          return;
        }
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
      console.error('[Auth /signup] Unexpected error:', err);
      res.status(500).json({ data: { user: null, session: null }, error: { message: 'Account provisioning error. Please try again.' } });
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
      const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
      const resetRateKey = `reset:${clientIp}:${email}`;
      const resetRate = checkAuthRateLimit(resetRateKey, 5, SIGNIN_WINDOW_MS);
      if (!resetRate.allowed) {
        res.setHeader('Retry-After', String(resetRate.retryAfterSec));
        res.status(429).json({ error: { message: 'Too many password reset requests. Please try again later.' } });
        return;
      }
      recordAuthFailure(resetRateKey, SIGNIN_WINDOW_MS);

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
      console.error('[Auth /reset-password] Unexpected error:', err);
      res.status(500).json({ error: { message: 'Password reset service error. Please try again.' } });
    }
  });

  /**
   * HOD / Admin endpoint: update an existing Mentor or Student's login email, password, and profile metadata.
   * Prevents "User already registered with this email address." errors when editing existing people.
   */
  router.patch('/admin/user', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      if (!caller || !['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(caller.role)) {
        res.status(403).json({ data: null, error: { message: 'FORBIDDEN: HOD or Admin privileges required.' } });
        return;
      }

      const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
      const previousEmail = req.body?.previousEmail ? String(req.body.previousEmail).trim().toLowerCase() : '';
      const password = req.body?.password ? String(req.body.password) : '';
      const role = String(req.body?.role ?? 'student').trim().toLowerCase();
      if (!['student', 'mentor', 'hod'].includes(role)) {
        res.status(400).json({ data: null, error: { message: 'Invalid role specified.' } });
        return;
      }
      const fullName = req.body?.fullName ? String(req.body.fullName).trim() : null;
      const phone = req.body?.phone !== undefined ? (req.body.phone ? String(req.body.phone).trim() : null) : undefined;
      const departmentCode = req.body?.departmentCode ? String(req.body.departmentCode).trim().toUpperCase() : null;
      const studentId = req.body?.studentId ? String(req.body.studentId).trim() : null;
      const mentorId = req.body?.mentorId !== undefined ? (req.body.mentorId ? String(req.body.mentorId).trim() : null) : undefined;
      const batchName = req.body?.batchName !== undefined ? (req.body.batchName ? String(req.body.batchName).trim() : null) : undefined;

      if (password && password.length < 8) {
        res.status(400).json({ data: null, error: { message: 'Password must be at least 8 characters.' } });
        return;
      }

      const result = await withDbContext(caller, async (client) => {
        // Locate target user by previousEmail, current email, student_id, or mentor_id
        let targetUser: any = null;
        const lookupEmails = [previousEmail, email].filter(Boolean);
        if (lookupEmails.length > 0) {
          const r = await client.query(
            `SELECT u.id, u.email, p.role FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
             WHERE LOWER(u.email) = ANY($1) LIMIT 1`,
            [lookupEmails]
          );
          targetUser = r.rows[0] ?? null;
        }
        if (!targetUser && studentId) {
          const r = await client.query(
            `SELECT u.id, u.email, p.role FROM public.profiles p JOIN auth.users u ON u.id = p.id
             WHERE UPPER(p.student_id) = UPPER($1) LIMIT 1`,
            [studentId]
          );
          targetUser = r.rows[0] ?? null;
        }
        if (!targetUser && role === 'mentor' && mentorId) {
          const r = await client.query(
            `SELECT u.id, u.email, p.role FROM public.profiles p JOIN auth.users u ON u.id = p.id
             WHERE p.role = 'mentor' AND UPPER(p.mentor_id) = UPPER($1) LIMIT 1`,
            [mentorId]
          );
          targetUser = r.rows[0] ?? null;
        }

        // If user never had an auth account yet and a valid password is provided, create it cleanly
        if (!targetUser) {
          if (!email || !password) {
            return { user: null, profile: null, note: 'No existing auth account found; provide an 8+ character password to create login credentials.' };
          }
          const passwordHash = hashPassword(password);
          const appMeta = { role, must_change_password: false };
          const userIns = await client.query(
            `INSERT INTO auth.users (email, password_hash, raw_app_meta_data, raw_user_meta_data)
             VALUES ($1, $2, $3::jsonb, '{}'::jsonb) RETURNING *`,
            [email, passwordHash, JSON.stringify(appMeta)]
          );
          const newUser = userIns.rows[0];
          const profIns = await client.query(
            `INSERT INTO public.profiles (
               id, role, full_name, email, phone, institution_id, department_code,
               student_id, mentor_id, batch_name, account_status, is_active, must_change_password
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active', true, false)
             RETURNING *`,
            [
              newUser.id,
              role,
              fullName || email.split('@')[0],
              email,
              phone ?? null,
              CANONICAL_SMVMCH_INSTITUTION_ID,
              departmentCode || 'ALLIED',
              studentId,
              mentorId ?? null,
              batchName ?? null,
            ]
          );
          return { user: buildAuthUserPayload(newUser, profIns.rows[0]), profile: profIns.rows[0] };
        }

        // Check email collision against OTHER users before renaming email
        if (email && email !== String(targetUser.email).toLowerCase()) {
          const dup = await client.query(
            `SELECT id FROM auth.users WHERE LOWER(email) = $1 AND id <> $2 LIMIT 1`,
            [email, targetUser.id]
          );
          if (dup.rows[0]) {
            throw new Error('EMAIL_IN_USE');
          }
          await client.query(`UPDATE auth.users SET email = $1, updated_at = NOW() WHERE id = $2`, [email, targetUser.id]);
        }

        if (password) {
          await client.query(`UPDATE auth.users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [
            hashPassword(password),
            targetUser.id,
          ]);
        }

        const profileUpdates: string[] = ['updated_at = NOW()'];
        const params: unknown[] = [];
        const pushUpdate = (col: string, val: unknown) => {
          params.push(val);
          profileUpdates.push(`${col} = $${params.length}`);
        };

        if (fullName) pushUpdate('full_name', fullName);
        if (email) pushUpdate('email', email);
        if (phone !== undefined) pushUpdate('phone', phone);
        if (departmentCode) pushUpdate('department_code', departmentCode);
        if (studentId) pushUpdate('student_id', studentId);
        if (mentorId !== undefined) pushUpdate('mentor_id', mentorId);
        if (batchName !== undefined) pushUpdate('batch_name', batchName);

        params.push(targetUser.id);
        const profRes = await client.query(
          `UPDATE public.profiles SET ${profileUpdates.join(', ')} WHERE id = $${params.length} RETURNING *`,
          params
        );

        const userRes = await client.query(`SELECT * FROM auth.users WHERE id = $1 LIMIT 1`, [targetUser.id]);
        return {
          user: userRes.rows[0] ? buildAuthUserPayload(userRes.rows[0], profRes.rows[0]) : null,
          profile: profRes.rows[0] ?? null,
        };
      });

      res.json({ data: result, error: null });
    } catch (err: any) {
      if (err?.message === 'EMAIL_IN_USE') {
        res.status(409).json({ data: null, error: { message: 'Another account is already using this email address.' } });
        return;
      }
      console.error('[Auth PATCH /admin/user] Unexpected error:', err);
      res.status(500).json({ data: null, error: { message: 'Failed to update user account.' } });
    }
  });

  /**
   * HOD / Admin endpoint: cleanly delete a Mentor or Student across relational tables, profiles, and auth.users.
   */
  router.delete('/admin/user', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      if (!caller || !['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(caller.role)) {
        res.status(403).json({ data: null, error: { message: 'FORBIDDEN: HOD or Admin privileges required.' } });
        return;
      }

      const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
      const studentId = req.body?.studentId ? String(req.body.studentId).trim() : '';
      const mentorId = req.body?.mentorId ? String(req.body.mentorId).trim() : '';

      const deleted = await withDbContext(caller, async (client) => {
        let target: any = null;
        if (email) {
          const r = await client.query(
            `SELECT u.id, p.role FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE LOWER(u.email) = $1 LIMIT 1`,
            [email]
          );
          target = r.rows[0] ?? null;
        }
        if (!target && studentId) {
          const r = await client.query(
            `SELECT id, role FROM public.profiles WHERE UPPER(student_id) = UPPER($1) LIMIT 1`,
            [studentId]
          );
          target = r.rows[0] ?? null;
        }
        if (!target && mentorId) {
          const r = await client.query(
            `SELECT id, role FROM public.profiles WHERE role = 'mentor' AND UPPER(mentor_id) = UPPER($1) LIMIT 1`,
            [mentorId]
          );
          target = r.rows[0] ?? null;
        }

        if (target && target.id === caller.id) {
          throw new Error('CANNOT_DELETE_SELF');
        }
        if (target && ['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(String(target.role || ''))) {
          throw new Error('CANNOT_DELETE_PRIVILEGED');
        }

        if (studentId) {
          await client.query(`DELETE FROM public.students WHERE UPPER(student_id) = UPPER($1) OR UPPER(register_number) = UPPER($1)`, [studentId]);
        }
        if (mentorId) {
          await client.query(`UPDATE public.students SET mentor_id = NULL WHERE UPPER(mentor_id) = UPPER($1)`, [mentorId]);
          await client.query(`UPDATE public.profiles SET mentor_id = NULL WHERE role = 'student' AND UPPER(mentor_id) = UPPER($1)`, [mentorId]);
          await client.query(`DELETE FROM public.mentors WHERE UPPER(mentor_id) = UPPER($1)`, [mentorId]);
        }
        if (target?.id) {
          await client.query(`DELETE FROM public.students WHERE profile_id = $1`, [target.id]);
          await client.query(`DELETE FROM public.mentors WHERE profile_id = $1`, [target.id]);
          await client.query(`DELETE FROM public.profiles WHERE id = $1`, [target.id]);
          await client.query(`DELETE FROM auth.users WHERE id = $1`, [target.id]);
        }

        return { deletedUserId: target?.id ?? null };
      });

      res.json({ data: deleted, error: null });
    } catch (err: any) {
      if (err?.message === 'CANNOT_DELETE_SELF' || err?.message === 'CANNOT_DELETE_PRIVILEGED') {
        res.status(403).json({ data: null, error: { message: 'Cannot delete an HOD or Administrator account.' } });
        return;
      }
      console.error('[Auth DELETE /admin/user] Unexpected error:', err);
      res.status(500).json({ data: null, error: { message: 'Failed to delete user account.' } });
    }
  });

  return router;
}

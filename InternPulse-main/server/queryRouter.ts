import { Router, Request, Response } from 'express';
import { authenticateRequest, CANONICAL_SMVMCH_INSTITUTION_ID } from './auth.js';
import { DbUserContext, withDbContext } from './db.js';

const VALID_IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

const ALLOWED_TABLES = new Set([
  'institutions',
  'institution_id_aliases',
  'departments',
  'profiles',
  'mentors',
  'students',
  'internship_locations',
  'location_departments',
  'location_change_history',
  'internship_batches',
  'internship_assignments',
  'student_daily_logs',
  'attendance_sessions',
  'location_verifications',
  'verification_schedules',
  'notifications',
  'notices',
  'user_notification_preferences',
  'fcm_device_tokens',
  'audit_logs',
  'platform_audit_logs',
  'report_export_logs',
  'institution_registration_requests',
  'institution_lifecycle_logs',
  'system_health_checks',
]);

const ALLOWED_RPCS = new Set([
  'get_public_registration_departments',
  'complete_initial_password_change',
  'get_canonical_geofence',
  'get_student_geofence',
  'report_student_connection_status',
  'generate_daily_verification_schedule',
  'start_internship_session',
  'end_internship_session',
  'process_due_verification_checks',
  'get_student_attendance_session_progress',
  'get_supervisor_session_oversight',
  'hod_trigger_student_check',
  'submit_geofence_check_result',
  'review_attendance_exception',
  'update_smvmch_geofence_radius',
  'resolve_canonical_institution_id',
]);

const PUBLIC_READ_TABLES = new Set(['departments', 'institutions']);
const PUBLIC_RPCS = new Set(['get_public_registration_departments', 'get_canonical_geofence']);
const PRIVILEGED_ROLES = new Set(['hod', 'admin', 'super_admin', 'platform_super_admin']);
const HOD_ONLY_RPCS = new Set(['hod_trigger_student_check', 'update_smvmch_geofence_radius']);
const SUPERVISOR_RPCS = new Set([
  'review_attendance_exception',
  'get_supervisor_session_oversight',
  'process_due_verification_checks',
]);

export interface QueryFilter {
  op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'is' | 'ilike' | 'like' | 'or';
  column?: string;
  value: unknown;
}

export interface StructuredQueryBody {
  table: string;
  action: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  select?: string;
  count?: 'exact' | null;
  head?: boolean;
  data?: Record<string, unknown> | Array<Record<string, unknown>>;
  filters?: QueryFilter[];
  order?: Array<{ column: string; ascending?: boolean }>;
  limit?: number;
  offset?: number;
  onConflict?: string;
  returning?: boolean;
  single?: boolean;
  maybeSingle?: boolean;
}

function assertSafeIdentifier(ident: string): string {
  const clean = ident.trim();
  if (!VALID_IDENTIFIER.test(clean)) {
    throw new Error(`INVALID_IDENTIFIER: Unsafe identifier "${clean}"`);
  }
  return clean;
}

function normalizeCanonicalPayload(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...row };
  if (copy.institution_id === 'inst-smvec-001' || copy.institution_id === 'inst-smvmch-001' || copy.institution_id === 'a0000000-0000-0000-0000-000000000002') {
    copy.institution_id = CANONICAL_SMVMCH_INSTITUTION_ID;
  }
  if (table === 'internship_locations' && copy.id === 'loc-smvmch-permanent-001') {
    copy.id = 'c0000000-0000-0000-0000-000000000099';
  }
  if (copy.location_id === 'loc-smvmch-permanent-001') {
    copy.location_id = 'c0000000-0000-0000-0000-000000000099';
  }
  return copy;
}

function authorizeAccess(caller: DbUserContext | null, body: StructuredQueryBody): void {
  if (!ALLOWED_TABLES.has(body.table)) {
    throw new Error(`FORBIDDEN_TABLE: Table "${body.table}" is not exposed.`);
  }

  if (!caller) {
    if (body.action === 'select' && PUBLIC_READ_TABLES.has(body.table)) {
      return;
    }
    throw new Error('UNAUTHORIZED: Authentication is required.');
  }

  if (PRIVILEGED_ROLES.has(caller.role)) {
    return;
  }

  if (caller.role === 'student') {
    const studentReadable = new Set([
      'institutions',
      'departments',
      'internship_locations',
      'profiles',
      'students',
      'mentors',
      'internship_assignments',
      'attendance_sessions',
      'location_verifications',
      'verification_schedules',
      'notifications',
      'notices',
      'user_notification_preferences',
      'student_daily_logs',
      'fcm_device_tokens',
      'audit_logs',
    ]);
    if (body.action === 'select' && studentReadable.has(body.table)) {
      return;
    }
    const studentWritable = new Set([
      'profiles',
      'student_daily_logs',
      'notifications',
      'user_notification_preferences',
      'fcm_device_tokens',
      'audit_logs',
    ]);
    if ((body.action === 'insert' || body.action === 'update' || body.action === 'upsert') && studentWritable.has(body.table)) {
      if (body.table === 'profiles' && body.data && !Array.isArray(body.data)) {
        const forbiddenKeys = ['role', 'is_active', 'account_status', 'institution_id'];
        for (const k of forbiddenKeys) {
          if (k in body.data) {
            throw new Error(`FORBIDDEN: Students cannot modify protected field "${k}".`);
          }
        }
      }
      return;
    }
    if ((body.action === 'insert' || body.action === 'update' || body.action === 'upsert') && (body.table === 'attendance_sessions' || body.table === 'location_verifications')) {
      throw new Error(`FORBIDDEN: ${body.table} must be mutated through authorized server RPCs.`);
    }
    throw new Error(`FORBIDDEN: Students cannot perform ${body.action} on ${body.table}.`);
  }

  // Mentor permissions (department-level supervisor — strictly prevent privilege escalation & unauthorized deletes)
  const mentorBlockedTables = new Set([
    'departments',
    'institutions',
    'institution_registration_requests',
    'notices',
    'internship_locations',
    'platform_audit_logs',
  ]);
  if (body.action !== 'select' && mentorBlockedTables.has(body.table)) {
    throw new Error(`FORBIDDEN: Mentors cannot mutate ${body.table}.`);
  }
  if (
    (body.action === 'insert' || body.action === 'update' || body.action === 'upsert') &&
    (body.table === 'attendance_sessions' || body.table === 'location_verifications')
  ) {
    throw new Error(`FORBIDDEN: ${body.table} must be mutated through authorized server RPCs.`);
  }
  if (body.action === 'delete') {
    const mentorNoDeleteTables = new Set([
      'profiles',
      'mentors',
      'students',
      'attendance_sessions',
      'location_verifications',
      'verification_schedules',
      'internship_locations',
      'audit_logs',
    ]);
    if (mentorNoDeleteTables.has(body.table)) {
      throw new Error(`FORBIDDEN: Mentors cannot delete from ${body.table}.`);
    }
  }
  if (body.table === 'profiles' && (body.action === 'update' || body.action === 'upsert') && body.data && !Array.isArray(body.data)) {
    const forbiddenKeys = ['role', 'is_active', 'account_status', 'institution_id'];
    for (const k of forbiddenKeys) {
      if (k in body.data) {
        throw new Error(`FORBIDDEN: Mentors cannot modify protected field "${k}".`);
      }
    }
  }
}

function buildSelectClause(selectRaw: string | undefined): string {
  if (!selectRaw || selectRaw.trim() === '' || selectRaw.trim() === '*') {
    return '*';
  }

  // Strip nested PostgREST join expressions for primary SQL selection (expanded separately below)
  const topLevel = selectRaw.replace(/[a-z_][a-z0-9_]*\s*\([^)]*\)/gi, '').trim();
  const cols = topLevel
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  if (cols.length === 0 || cols.includes('*')) {
    return '*';
  }
  return cols.map(assertSafeIdentifier).join(', ');
}

function parseOrExpression(expr: string, params: unknown[]): string {
  const parts = expr.split(',').map((s) => s.trim()).filter(Boolean);
  const sqlParts: string[] = [];

  for (const part of parts) {
    const match = /^([a-z_][a-z0-9_]*)\.(eq|neq|ilike|like)\.(.*)$/i.exec(part);
    if (!match) {
      throw new Error(`INVALID_OR_EXPRESSION: Unsupported filter clause "${part}"`);
    }
    const [, col, op, rawVal] = match;
    assertSafeIdentifier(col);
    params.push(rawVal);
    const idx = params.length;
    if (op === 'eq') sqlParts.push(`${col} = $${idx}`);
    else if (op === 'neq') sqlParts.push(`${col} <> $${idx}`);
    else if (op === 'ilike') sqlParts.push(`${col} ILIKE $${idx}`);
    else sqlParts.push(`${col} LIKE $${idx}`);
  }

  return sqlParts.length > 0 ? `(${sqlParts.join(' OR ')})` : 'TRUE';
}

function buildWhereClause(filters: QueryFilter[] | undefined, params: unknown[]): string {
  if (!filters || filters.length === 0) {
    return '';
  }

  const clauses: string[] = [];
  for (const filter of filters) {
    if (filter.op === 'or') {
      clauses.push(parseOrExpression(String(filter.value), params));
      continue;
    }

    const col = assertSafeIdentifier(filter.column ?? '');
    if (filter.op === 'is') {
      if (filter.value === null) {
        clauses.push(`${col} IS NULL`);
      } else {
        clauses.push(`${col} IS ${filter.value ? 'TRUE' : 'FALSE'}`);
      }
      continue;
    }

    if (filter.op === 'in') {
      const arr = Array.isArray(filter.value) ? filter.value : [];
      if (arr.length === 0) {
        clauses.push('FALSE');
      } else {
        params.push(arr);
        clauses.push(`${col} = ANY($${params.length})`);
      }
      continue;
    }

    let value = filter.value;
    if (col === 'location_id' && value === 'loc-smvmch-permanent-001') {
      value = 'c0000000-0000-0000-0000-000000000099';
    }
    if (col === 'id' && value === 'loc-smvmch-permanent-001') {
      value = 'c0000000-0000-0000-0000-000000000099';
    }

    params.push(value);
    const pIdx = params.length;
    const opMap: Record<string, string> = {
      eq: '=',
      neq: '<>',
      gt: '>',
      gte: '>=',
      lt: '<',
      lte: '<=',
      ilike: 'ILIKE',
      like: 'LIKE',
    };
    const sqlOp = opMap[filter.op];
    if (!sqlOp) {
      throw new Error(`INVALID_FILTER_OP: Unsupported operator "${filter.op}"`);
    }
    clauses.push(`${col} ${sqlOp} $${pIdx}`);
  }

  return clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
}

async function expandNestedRelations(
  rows: Record<string, any>[],
  table: string,
  selectRaw: string | undefined,
  client: import('pg').PoolClient
): Promise<Record<string, any>[]> {
  if (!selectRaw || rows.length === 0) {
    return rows;
  }

  if (table === 'internship_assignments' && selectRaw.includes('internship_locations')) {
    const locIds = Array.from(new Set(rows.map((r) => r.location_id).filter(Boolean)));
    if (locIds.length > 0) {
      const { rows: locs } = await client.query(
        `SELECT * FROM public.internship_locations WHERE id = ANY($1)`,
        [locIds]
      );
      const locMap = new Map(locs.map((l) => [l.id, l]));
      for (const row of rows) {
        row.internship_locations = row.location_id ? locMap.get(row.location_id) ?? null : null;
      }
    }
  }

  if (table === 'profiles' && selectRaw.includes('students')) {
    const profileIds = rows.map((r) => r.id).filter(Boolean);
    if (profileIds.length > 0) {
      const { rows: studs } = await client.query(
        `SELECT * FROM public.students WHERE profile_id = ANY($1)`,
        [profileIds]
      );
      const studMap = new Map<string, Record<string, any>[]>();
      for (const s of studs) {
        const list = studMap.get(s.profile_id) ?? [];
        list.push(s);
        studMap.set(s.profile_id, list);
      }
      for (const row of rows) {
        row.students = studMap.get(row.id) ?? [];
      }
    }
  }

  return rows;
}

export function createQueryRouter(): Router {
  const router = Router();

  router.post('/query', async (req: Request, res: Response) => {
    try {
      const body = req.body as StructuredQueryBody;
      const caller = await authenticateRequest(req);
      authorizeAccess(caller, body);

      const table = assertSafeIdentifier(body.table);
      const result = await withDbContext(caller, async (client) => {
        const params: unknown[] = [];

        if (body.action === 'select') {
          const effectiveFilters: QueryFilter[] = [...(body.filters ?? [])];
          // Enforce server-side row isolation even when DB pool runs as owner
          if (caller?.role === 'student') {
            if (table === 'attendance_sessions' || table === 'verification_schedules' || table === 'location_verifications' || table === 'internship_assignments' || table === 'student_daily_logs') {
              effectiveFilters.push({ op: 'eq', column: 'student_id', value: caller.id });
            } else if (table === 'notifications') {
              effectiveFilters.push({ op: 'eq', column: 'recipient_id', value: caller.id });
            } else if (table === 'user_notification_preferences' || table === 'fcm_device_tokens') {
              effectiveFilters.push({ op: 'eq', column: 'user_id', value: caller.id });
            } else if (table === 'audit_logs') {
              effectiveFilters.push({ op: 'eq', column: 'actor_id', value: caller.id });
            }
          }

          const whereClause = buildWhereClause(effectiveFilters, params);
          if (body.head && body.count === 'exact') {
            const countRes = await client.query(
              `SELECT COUNT(*)::int AS total FROM public.${table} ${whereClause}`,
              params
            );
            return { data: null, count: countRes.rows[0]?.total ?? 0 };
          }

          const cols = buildSelectClause(body.select);
          const orderParts = (body.order ?? []).map(
            (o) => `${assertSafeIdentifier(o.column)} ${o.ascending === false ? 'DESC' : 'ASC'}`
          );
          const orderClause = orderParts.length > 0 ? `ORDER BY ${orderParts.join(', ')}` : '';
          const limitClause = typeof body.limit === 'number' ? `LIMIT ${Math.max(1, Math.min(body.limit, 1000))}` : '';
          const offsetClause = typeof body.offset === 'number' ? `OFFSET ${Math.max(0, body.offset)}` : '';

          const queryRes = await client.query(
            `SELECT ${cols} FROM public.${table} ${whereClause} ${orderClause} ${limitClause} ${offsetClause}`,
            params
          );
          const expanded = await expandNestedRelations(queryRes.rows, table, body.select, client);
          // Mask upcoming scheduled verification times for students on direct selects too
          if (caller?.role === 'student' && table === 'verification_schedules') {
            for (const row of expanded) {
              if (row.status === 'SCHEDULED') {
                row.scheduled_for = null;
                row.window_start = null;
                row.window_end = null;
              }
            }
          }
          return { data: expanded, count: body.count === 'exact' ? expanded.length : null };
        }

        if (body.action === 'insert' || body.action === 'upsert') {
          const inputRows = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
          if (inputRows.length === 0) {
            return { data: [], count: 0 };
          }

          const normalizedRows = inputRows.map((r) => {
            const copy = normalizeCanonicalPayload(table, r);
            // Enforce student ownership on inserts/upserts (OWASP A01 IDOR defense)
            if (caller?.role === 'student') {
              if (table === 'student_daily_logs') copy.student_id = caller.id;
              else if (table === 'user_notification_preferences' || table === 'fcm_device_tokens') copy.user_id = caller.id;
              else if (table === 'notifications') copy.recipient_id = caller.id;
              else if (table === 'audit_logs') copy.actor_id = caller.id;
              else if (table === 'profiles') copy.id = caller.id;
            }
            return copy;
          });
          const keys = Array.from(new Set(normalizedRows.flatMap((r) => Object.keys(r)))).map(assertSafeIdentifier);
          const valueTuples: string[] = [];

          for (const row of normalizedRows) {
            const placeholders: string[] = [];
            for (const key of keys) {
              const val = row[key];
              params.push(val === undefined ? null : val);
              placeholders.push(`$${params.length}`);
            }
            valueTuples.push(`(${placeholders.join(', ')})`);
          }

          let conflictClause = '';
          if (body.action === 'upsert') {
            const conflictCols = (body.onConflict || 'id')
              .split(',')
              .map(assertSafeIdentifier)
              .join(', ');
            const updateAssigns = keys
              .filter((k) => k !== 'id')
              .map((k) => `${k} = EXCLUDED.${k}`);
            conflictClause =
              updateAssigns.length > 0
                ? `ON CONFLICT (${conflictCols}) DO UPDATE SET ${updateAssigns.join(', ')}`
                : `ON CONFLICT (${conflictCols}) DO NOTHING`;
          }

          const returningClause = body.returning === false ? '' : `RETURNING ${buildSelectClause(body.select)}`;
          const sql = `INSERT INTO public.${table} (${keys.join(', ')}) VALUES ${valueTuples.join(', ')} ${conflictClause} ${returningClause}`;
          const writeRes = await client.query(sql, params);
          return { data: writeRes.rows, count: writeRes.rowCount };
        }

        if (body.action === 'update') {
          const patch = normalizeCanonicalPayload(table, (body.data ?? {}) as Record<string, unknown>);
          const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
          if (entries.length === 0) {
            return { data: [], count: 0 };
          }
          const sets = entries.map(([col, val]) => {
            params.push(val);
            return `${assertSafeIdentifier(col)} = $${params.length}`;
          });
          const effectiveUpdateFilters: QueryFilter[] = [...(body.filters ?? [])];
          // Enforce student and mentor ownership on updates (OWASP A01 IDOR defense)
          if (caller?.role === 'student') {
            if (table === 'profiles') effectiveUpdateFilters.push({ op: 'eq', column: 'id', value: caller.id });
            else if (table === 'notifications') effectiveUpdateFilters.push({ op: 'eq', column: 'recipient_id', value: caller.id });
            else if (table === 'user_notification_preferences' || table === 'fcm_device_tokens') effectiveUpdateFilters.push({ op: 'eq', column: 'user_id', value: caller.id });
            else if (table === 'student_daily_logs') effectiveUpdateFilters.push({ op: 'eq', column: 'student_id', value: caller.id });
            else if (table === 'audit_logs') effectiveUpdateFilters.push({ op: 'eq', column: 'actor_id', value: caller.id });
          } else if (caller?.role === 'mentor') {
            if (table === 'profiles') effectiveUpdateFilters.push({ op: 'eq', column: 'id', value: caller.id });
            else if (table === 'user_notification_preferences' || table === 'fcm_device_tokens') effectiveUpdateFilters.push({ op: 'eq', column: 'user_id', value: caller.id });
            else if (table === 'notifications') effectiveUpdateFilters.push({ op: 'eq', column: 'recipient_id', value: caller.id });
          }

          const whereClause = buildWhereClause(effectiveUpdateFilters, params);
          if (!whereClause) {
            throw new Error('UPDATE_REQUIRES_FILTER: Unscoped update operations are not permitted.');
          }
          const returningClause = body.returning === false ? '' : `RETURNING ${buildSelectClause(body.select)}`;
          const sql = `UPDATE public.${table} SET ${sets.join(', ')} ${whereClause} ${returningClause}`;
          const updateRes = await client.query(sql, params);
          return { data: updateRes.rows, count: updateRes.rowCount };
        }

        if (body.action === 'delete') {
          const whereClause = buildWhereClause(body.filters, params);
          if (!whereClause) {
            throw new Error('DELETE_REQUIRES_FILTER: Unscoped delete operations are not permitted.');
          }
          const sql = `DELETE FROM public.${table} ${whereClause} RETURNING *`;
          const delRes = await client.query(sql, params);
          return { data: delRes.rows, count: delRes.rowCount };
        }

        throw new Error(`UNSUPPORTED_ACTION: Unknown query action "${body.action}"`);
      });

      if (body.single) {
        const rows = Array.isArray(result.data) ? result.data : [];
        if (rows.length !== 1) {
          res.status(406).json({
            data: null,
            error: { message: rows.length === 0 ? 'Row not found' : 'Expected single row' },
          });
          return;
        }
        res.json({ data: rows[0], count: result.count, error: null });
        return;
      }

      if (body.maybeSingle) {
        const rows = Array.isArray(result.data) ? result.data : [];
        res.json({ data: rows[0] ?? null, count: result.count, error: null });
        return;
      }

      res.json({ data: result.data, count: result.count, error: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.startsWith('UNAUTHORIZED') ? 401 : msg.startsWith('FORBIDDEN') ? 403 : 400;
      res.status(status).json({ data: null, error: { message: msg } });
    }
  });

  router.post('/rpc/:fn', async (req: Request, res: Response) => {
    try {
      const fn = assertSafeIdentifier(String(req.params.fn ?? ''));
      if (!ALLOWED_RPCS.has(fn)) {
        res.status(403).json({ data: null, error: { message: `RPC "${fn}" is not permitted.` } });
        return;
      }

      const caller = await authenticateRequest(req);
      if (!caller && !PUBLIC_RPCS.has(fn)) {
        res.status(401).json({ data: null, error: { message: 'Authentication required for RPC execution.' } });
        return;
      }

      if (caller) {
        if (HOD_ONLY_RPCS.has(fn) && !PRIVILEGED_ROLES.has(caller.role)) {
          res.status(403).json({ data: null, error: { message: `FORBIDDEN: RPC "${fn}" requires HOD or Admin privileges.` } });
          return;
        }
        if (SUPERVISOR_RPCS.has(fn) && !PRIVILEGED_ROLES.has(caller.role) && caller.role !== 'mentor') {
          res.status(403).json({ data: null, error: { message: `FORBIDDEN: RPC "${fn}" requires Supervisor privileges.` } });
          return;
        }
      }

      const rpcParams = (req.body ?? {}) as Record<string, unknown>;
      const argEntries = Object.entries(rpcParams).filter(([, v]) => v !== undefined);
      const sqlArgs = argEntries.map(([k], idx) => `${assertSafeIdentifier(k)} => $${idx + 1}`);
      const values = argEntries.map(([, v]) => v);

      const data = await withDbContext(caller, async (client) => {
        const sql = `SELECT * FROM public.${fn}(${sqlArgs.join(', ')})`;
        const rpcRes = await client.query(sql, values);
        if (fn === 'get_public_registration_departments') {
          return rpcRes.rows;
        }
        if (rpcRes.rows.length === 1 && fn in rpcRes.rows[0]) {
          return rpcRes.rows[0][fn];
        }
        return rpcRes.rows.length === 1 ? rpcRes.rows[0] : rpcRes.rows;
      });

      if (data && typeof data === 'object' && !Array.isArray(data) && (data as any).rejected === true) {
        res.status(400).json({
          data: null,
          error: {
            message: (data as any).message || 'RPC operation rejected.',
            code: (data as any).error_code || 'REJECTED',
          },
        });
        return;
      }

      res.json({ data, error: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.includes('UNAUTHORIZED') ? 401 : msg.includes('FORBIDDEN') ? 403 : 400;
      res.status(status).json({ data: null, error: { message: msg } });
    }
  });

  return router;
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const appRoot = fs.existsSync(path.join(__dirname, 'package.json'))
  ? __dirname
  : path.resolve(__dirname, '..');

dotenv.config({ path: path.join(appRoot, '.env') });
dotenv.config({ path: path.resolve(appRoot, '..', '.env.local') });

const { Pool } = pg;

export interface DbUserContext {
  id: string;
  email: string;
  role: string;
  institutionId: string;
  departmentCode: string;
}

let poolInstance: pg.Pool | null = null;

/**
 * Returns the singleton node-postgres connection pool configured for Neon Lakebase Postgres.
 */
export function getDbPool(): pg.Pool {
  if (poolInstance) {
    return poolInstance;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required for Neon Postgres connectivity.');
  }

  poolInstance = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  return poolInstance;
}

/**
 * Runs a callback inside a transaction with Postgres session settings populated
 * so auth.uid(), auth.role(), and audit triggers resolve the active caller.
 */
export async function withDbContext<T>(
  ctx: DbUserContext | null,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const pool = getDbPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT
        set_config('app.current_user_id', $1, true),
        set_config('app.current_user_email', $2, true),
        set_config('app.current_user_role', $3, true)`,
      [ctx?.id ?? '', ctx?.email ?? '', ctx?.role ?? 'anon']
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Verifies live connectivity to Neon Postgres and returns database latency in milliseconds.
 */
export async function checkDatabaseHealth(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const startedAt = Date.now();
  try {
    const pool = getDbPool();
    await pool.query('SELECT 1 AS ok');
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function closeDbPool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}

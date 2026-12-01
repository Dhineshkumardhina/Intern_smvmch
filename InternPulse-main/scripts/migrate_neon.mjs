#!/usr/bin/env node
/**
 * Neon Lakebase Postgres Schema Migration Runner for InternPulse (SMVMCH)
 * Uses direct (non-pooled) connection string DATABASE_URL_DIRECT when provided.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(projectRoot, '.env') });
dotenv.config({ path: path.resolve(projectRoot, '..', '.env.local') });

const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('ERROR: DATABASE_URL_DIRECT or DATABASE_URL must be set.');
  process.exit(1);
}

const migrationsDir = path.join(projectRoot, 'database', 'migrations');
const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const client = new pg.Client({ connectionString });

async function main() {
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public._neon_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
      );
    `);

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      console.log(`[NeonMigrate] Applying ${file}...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO public._neon_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO UPDATE SET applied_at = NOW()`,
          [file]
        );
        await client.query('COMMIT');
        console.log(`[NeonMigrate] Applied ${file} successfully.`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    const res = await client.query(`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_schema IN ('auth', 'public')
      ORDER BY table_schema, table_name
    `);
    console.log(`[NeonMigrate] Verified ${res.rowCount} tables/views across auth and public schemas.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[NeonMigrate] Migration failed:', err);
  process.exit(1);
});

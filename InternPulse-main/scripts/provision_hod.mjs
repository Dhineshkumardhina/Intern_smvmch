#!/usr/bin/env node
/**
 * ============================================================================
 * INTERNPULSE (SMVMCH) — SECURE INITIAL HOD PROVISIONING CLI (NEON POSTGRES)
 * ============================================================================
 * Provisions an authorized Head of Department (HOD) account directly in
 * Neon Lakebase Postgres (auth.users + public.profiles) using DATABASE_URL.
 *
 * Security guarantees:
 *   - NEVER embeds or hardcodes passwords in source files.
 *   - Requires DATABASE_URL or DATABASE_URL_DIRECT via environment / .env.
 *   - Sets must_change_password = true so the HOD rotates their temporary
 *     password immediately upon first login.
 * ============================================================================
 */

import crypto from 'node:crypto';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(appRoot, '.env') });
dotenv.config({ path: path.resolve(appRoot, '..', '.env.local') });

const CANONICAL_SMVMCH_INSTITUTION_ID = 'a0000000-0000-0000-0000-000000000001';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = 'true';
      } else {
        args[key] = next;
        i += 1;
      }
    }
  }
  return args;
}

function generateStrongTemporaryPassword() {
  const bytes = crypto.randomBytes(18).toString('base64url');
  return `Smvmch!${bytes}9#`;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('ERROR: DATABASE_URL or DATABASE_URL_DIRECT environment variable is required.');
    process.exit(1);
  }

  let email = (args.email || '').trim().toLowerCase();
  let fullName = (args.name || '').trim();
  const departmentCode = (args.dept || 'ADMIN').trim().toUpperCase();
  const phone = (args.phone || '').trim() || null;

  if (!email || !fullName) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!email) email = (await rl.question('Authorized HOD Email (@smvmch.ac.in): ')).trim().toLowerCase();
      if (!fullName) fullName = (await rl.question('HOD Full Name: ')).trim();
    } finally {
      rl.close();
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 2) {
    console.error('ERROR: Valid --email and --name are required.');
    process.exit(1);
  }

  const temporaryPassword = process.env.HOD_TEMP_PASSWORD?.trim() || generateStrongTemporaryPassword();
  const generatedRandom = !process.env.HOD_TEMP_PASSWORD?.trim();
  const passwordHash = hashPassword(temporaryPassword);

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    await client.query('BEGIN');

    const appMeta = { role: 'hod', institution_id: CANONICAL_SMVMCH_INSTITUTION_ID, must_change_password: true };
    const userMeta = {
      role: 'hod',
      fullName,
      departmentCode,
      phone,
      institutionId: CANONICAL_SMVMCH_INSTITUTION_ID,
      institutionCode: 'SMVMCH',
      mustChangePassword: true,
    };

    const userRes = await client.query(
      `INSERT INTO auth.users (email, password_hash, raw_app_meta_data, raw_user_meta_data)
       VALUES ($1, $2, $3::jsonb, $4::jsonb)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         raw_app_meta_data = EXCLUDED.raw_app_meta_data,
         raw_user_meta_data = EXCLUDED.raw_user_meta_data,
         updated_at = NOW()
       RETURNING id`,
      [email, passwordHash, JSON.stringify(appMeta), JSON.stringify(userMeta)]
    );
    const userId = userRes.rows[0].id;

    await client.query(
      `INSERT INTO public.profiles (
         id, role, full_name, email, phone, department_code, institution_id, must_change_password, is_active, account_status
       ) VALUES ($1, 'hod', $2, $3, $4, $5, $6, true, true, 'active')
       ON CONFLICT (id) DO UPDATE SET
         role = 'hod',
         full_name = EXCLUDED.full_name,
         phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
         department_code = EXCLUDED.department_code,
         must_change_password = true,
         is_active = true,
         updated_at = NOW()`,
      [userId, fullName, email, phone, departmentCode, CANONICAL_SMVMCH_INSTITUTION_ID]
    );

    await client.query(
      `INSERT INTO public.audit_logs (institution_id, actor_id, actor_role, action, entity_type, entity_id, details, status)
       VALUES ($1, $2::text, 'hod', 'HOD_INITIAL_PROVISIONING', 'Profile', $2::text, $3::jsonb, 'SUCCESS')`,
      [
        CANONICAL_SMVMCH_INSTITUTION_ID,
        userId,
        JSON.stringify({ institution_code: 'SMVMCH', department_code: departmentCode, must_change_password: true }),
      ]
    );

    await client.query('COMMIT');

    console.log('\n=== SMVMCH Initial HOD Provisioned (Neon Postgres) ===');
    console.log(`User ID        : ${userId}`);
    console.log(`Email          : ${email}`);
    console.log(`Role           : hod (Super Administrator)`);
    console.log(`Department     : ${departmentCode}`);
    console.log(`Institution    : Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)`);
    console.log(`Temp Password  : ${temporaryPassword}`);
    console.log(`Password Mode  : ${generatedRandom ? 'Cryptographically generated (one-time)' : 'Provided via HOD_TEMP_PASSWORD env'}`);
    console.log('Security Notice: First login requires immediate password replacement.\n');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Fatal provisioning error:', err);
  process.exit(1);
});

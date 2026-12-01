#!/usr/bin/env node
/**
 * ============================================================================
 * INTERNPULSE (SMVMCH) — NEON DATABASE INSPECTION, BACKUP & SAFE CLEANUP UTILITY
 * ============================================================================
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(appRoot, '.env') });
dotenv.config({ path: path.resolve(appRoot, '..', '.env.local') });

const TABLES = [
  'institutions',
  'departments',
  'internship_locations',
  'profiles',
  'mentors',
  'students',
  'internship_batches',
  'internship_assignments',
  'attendance_sessions',
  'location_verifications',
  'notifications',
  'audit_logs',
];

const LEGACY_ENGINEERING_CODES = new Set([
  'CSEBS', 'IT', 'CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'BME', 'MECT', 'ICE',
]);

const DUMMY_EMAIL_PATTERNS = [
  /@smvec\.ac\.in$/i,
  /^hod\.csebs@/i,
  /^mentor\.csebs@/i,
  /^student\.csebs@/i,
  /^saravanan\.hod@/i,
  /^demo\./i,
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const [rawKey, inlineVal] = token.slice(2).split('=');
      if (inlineVal !== undefined) {
        args[rawKey] = inlineVal;
      } else {
        const next = argv[i + 1];
        if (!next || next.startsWith('--')) {
          args[rawKey] = 'true';
        } else {
          args[rawKey] = next;
          i += 1;
        }
      }
    }
  }
  return args;
}

function isDummyEmail(email) {
  if (!email) return false;
  return DUMMY_EMAIL_PATTERNS.some((re) => re.test(String(email).trim()));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('BLOCKED: DATABASE_URL or DATABASE_URL_DIRECT is required for Neon DB backup/inspection.');
    process.exit(1);
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    const snapshot = {
      generatedAt: new Date().toISOString(),
      provider: 'neon-postgres',
      tables: {},
    };

    console.log('\n--- Backing up Neon Postgres tables ---');
    for (const table of TABLES) {
      try {
        const res = await client.query(`SELECT * FROM public.${table}`);
        snapshot.tables[table] = { count: res.rows.length, rows: res.rows };
        console.log(`  ${table}: ${res.rows.length} rows`);
      } catch (err) {
        console.warn(`[WARN] Could not read ${table}: ${err.message}`);
        snapshot.tables[table] = { error: err.message, rows: [] };
      }
    }

    const backupDir = path.resolve(process.cwd(), 'backups');
    await fs.mkdir(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `smvmch-neon-backup-${stamp}.json`);
    await fs.writeFile(backupPath, JSON.stringify(snapshot, null, 2), 'utf8');
    console.log(`\nBackup saved: ${backupPath}`);

    const profileRows = snapshot.tables.profiles?.rows || [];
    const deptRows = snapshot.tables.departments?.rows || [];
    const studentRows = snapshot.tables.students?.rows || [];
    const mentorRows = snapshot.tables.mentors?.rows || [];
    const notifRows = snapshot.tables.notifications?.rows || [];

    const dummyProfiles = profileRows.filter((p) => isDummyEmail(p.email));
    const genuineProfiles = profileRows.filter((p) => !isDummyEmail(p.email));
    const dummyStudents = studentRows.filter((s) => isDummyEmail(s.email));
    const dummyMentors = mentorRows.filter((m) => isDummyEmail(m.email));
    const legacyDepts = deptRows.filter((d) => LEGACY_ENGINEERING_CODES.has(String(d.code || '').toUpperCase()));

    console.log('\n--- Classification Summary ---');
    console.log(`Genuine profiles preserved : ${genuineProfiles.length}`);
    console.log(`Dummy @smvec/demo profiles : ${dummyProfiles.length}`);
    console.log(`Dummy student rows         : ${dummyStudents.length}`);
    console.log(`Dummy mentor rows          : ${dummyMentors.length}`);
    console.log(`Legacy engineering depts   : ${legacyDepts.length}`);
    console.log(`Total notifications        : ${notifRows.length}`);

    if (args['execute-cleanup'] !== 'true') {
      console.log('\nDRY RUN ONLY — No database rows were modified or deleted.');
      return;
    }

    if (!args['confirm-backup']) {
      console.error('ERROR: --confirm-backup=<path-to-verified-backup> is required.');
      process.exit(1);
    }

    for (const s of dummyStudents) {
      await client.query(`DELETE FROM public.students WHERE id = $1`, [s.id]);
    }
    for (const m of dummyMentors) {
      await client.query(`DELETE FROM public.mentors WHERE id = $1`, [m.id]);
    }
    for (const p of dummyProfiles) {
      await client.query(`DELETE FROM auth.users WHERE id = $1`, [p.id]);
    }

    console.log('Approved dummy cleanup complete.');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Backup/cleanup failed:', err);
  process.exit(1);
});

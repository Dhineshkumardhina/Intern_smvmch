import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Phase 20G: Automated Backup & Disaster Recovery Verification Drill
 * Validates the complete encryption, checksum verification, tampering rejection,
 * decryption, and restoration cycle under controlled test isolation.
 */
describe('Phase 20G: Database Backup & Disaster Recovery Drill', () => {
  const drillDir = path.join(process.cwd(), 'backups', 'drill_test');
  const testPassphrase = 'smvec-internpulse-production-vault-key-2026';
  
  // Synthetic data payload mirroring database schema and row records
  const syntheticDatabaseDump = JSON.stringify({
    schema_version: '20261106000027',
    institution: 'Sri Manakula Vinayagar Engineering College (SMVEC)',
    exported_at: '2026-11-24T08:50:00Z',
    tables: {
      institutions: [
        { id: 'a0000000-0000-0000-0000-000000000001', code: 'SMVEC', name: 'Sri Manakula Vinayagar Engineering College' }
      ],
      departments: [
        { id: 'b0000000-0000-0000-0000-000000000001', code: 'CSE', name: 'Computer Science and Engineering' },
        { id: 'b0000000-0000-0000-0000-000000000002', code: 'IT', name: 'Information Technology' }
      ],
      users: [
        { id: 'u0000000-0000-0000-0000-000000000001', role: 'STUDENT', email: 'student1@smvec.ac.in' },
        { id: 'u0000000-0000-0000-0000-000000000002', role: 'MENTOR', email: 'mentor1@smvec.ac.in' },
        { id: 'u0000000-0000-0000-0000-000000000003', role: 'HOD', email: 'hod_cse@smvec.ac.in' }
      ],
      geofences: [
        { id: 'g0000000-0000-0000-0000-000000000001', name: 'SMVEC Campus Puducherry', radius_meters: 500 }
      ]
    }
  });

  beforeEach(() => {
    if (!fs.existsSync(drillDir)) {
      fs.mkdirSync(drillDir, { recursive: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(drillDir)) {
      fs.rmSync(drillDir, { recursive: true, force: true });
    }
  });

  function encryptPayload(plaintext: string, passphrase: string): Buffer {
    const salt = crypto.randomBytes(16);
    const key = crypto.pbkdf2Sync(passphrase, salt, 100000, 32, 'sha256');
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

    // OpenSSL compatible format: 'Salted__' (8 bytes) + salt (16 bytes) + iv (16 bytes) + ciphertext
    return Buffer.concat([
      Buffer.from('Salted__', 'utf8'),
      salt,
      iv,
      encrypted
    ]);
  }

  function decryptPayload(encryptedBuffer: Buffer, passphrase: string): string {
    const magic = encryptedBuffer.subarray(0, 8).toString('utf8');
    if (magic !== 'Salted__') {
      throw new Error('Invalid backup file header: missing magic Salted__ bytes');
    }
    const salt = encryptedBuffer.subarray(8, 24);
    const iv = encryptedBuffer.subarray(24, 40);
    const ciphertext = encryptedBuffer.subarray(40);

    const key = crypto.pbkdf2Sync(passphrase, salt, 100000, 32, 'sha256');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }

  it('generates encrypted backup archive, computes SHA-256, and restores original database snapshot without data loss', () => {
    const encFile = path.join(drillDir, 'drill_backup.dump.enc');
    const checksumFile = path.join(drillDir, 'drill_backup.dump.enc.sha256');

    // 1. Encrypt and write backup
    const encryptedBytes = encryptPayload(syntheticDatabaseDump, testPassphrase);
    fs.writeFileSync(encFile, encryptedBytes);

    // 2. Compute SHA-256 Checksum
    const sha256Hash = crypto.createHash('sha256').update(encryptedBytes).digest('hex');
    fs.writeFileSync(checksumFile, `${sha256Hash}  drill_backup.dump.enc\n`);

    expect(fs.existsSync(encFile)).toBe(true);
    expect(fs.statSync(encFile).size).toBeGreaterThan(0);
    expect(encryptedBytes.toString('utf8')).not.toContain('student1@smvec.ac.in'); // Plaintext is obscured

    // 3. Verify SHA-256 Checksum
    const readChecksumContent = fs.readFileSync(checksumFile, 'utf8').trim().split(/\s+/)[0];
    const actualHash = crypto.createHash('sha256').update(fs.readFileSync(encFile)).digest('hex');
    expect(actualHash).toBe(readChecksumContent);

    // 4. Decrypt and restore
    const decryptedContent = decryptPayload(fs.readFileSync(encFile), testPassphrase);
    expect(decryptedContent).toBe(syntheticDatabaseDump);

    // 5. Parse restored database payload and verify integrity of tables
    const restoredData = JSON.parse(decryptedContent);
    expect(restoredData.institution).toBe('Sri Manakula Vinayagar Engineering College (SMVEC)');
    expect(restoredData.tables.institutions).toHaveLength(1);
    expect(restoredData.tables.departments).toHaveLength(2);
    expect(restoredData.tables.users).toHaveLength(3);
    expect(restoredData.tables.geofences[0].radius_meters).toBe(500);
  });

  it('strictly rejects restoring an archive when the encrypted file has been tampered with', () => {
    const encFile = path.join(drillDir, 'tampered_backup.dump.enc');
    const checksumFile = path.join(drillDir, 'tampered_backup.dump.enc.sha256');

    const encryptedBytes = encryptPayload(syntheticDatabaseDump, testPassphrase);
    fs.writeFileSync(encFile, encryptedBytes);

    const initialSha256 = crypto.createHash('sha256').update(encryptedBytes).digest('hex');
    fs.writeFileSync(checksumFile, `${initialSha256}  tampered_backup.dump.enc\n`);

    // Simulate bit flip / malicious tampering on disk
    const tamperedBytes = Buffer.from(encryptedBytes);
    tamperedBytes[tamperedBytes.length - 1] = tamperedBytes[tamperedBytes.length - 1] ^ 0xff;
    fs.writeFileSync(encFile, tamperedBytes);

    // Checksum verification must detect mismatch
    const storedChecksum = fs.readFileSync(checksumFile, 'utf8').trim().split(/\s+/)[0];
    const tamperedHash = crypto.createHash('sha256').update(fs.readFileSync(encFile)).digest('hex');
    expect(tamperedHash).not.toBe(storedChecksum);

    // Decryption must throw cryptographic authentication/padding error
    expect(() => {
      decryptPayload(tamperedBytes, testPassphrase);
    }).toThrow();
  });

  it('strictly rejects restoration when an incorrect encryption passphrase is provided', () => {
    const encFile = path.join(drillDir, 'wrong_passphrase.dump.enc');
    const encryptedBytes = encryptPayload(syntheticDatabaseDump, testPassphrase);
    fs.writeFileSync(encFile, encryptedBytes);

    expect(() => {
      decryptPayload(fs.readFileSync(encFile), 'incorrect-wrong-passphrase');
    }).toThrow();
  });
});

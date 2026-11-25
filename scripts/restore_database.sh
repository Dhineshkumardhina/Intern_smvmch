#!/usr/bin/env bash
# ==============================================================================
# InternPulse Database Restoration Script
# Institution: Sri Manakula Vinayagar Engineering College (SMVEC)
# Standard: SHA-256 integrity check -> OpenSSL AES-256-CBC decryption -> pg_restore
# ==============================================================================

set -euo pipefail

ENC_BACKUP_FILE="${1:-}"
ENCRYPTION_PASSPHRASE="${BACKUP_ENCRYPTION_PASSPHRASE:-}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-postgres}"
DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="${DB_PASSWORD:-}"

log() {
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [INFO] $1"
}

err() {
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [ERROR] $1" >&2
}

if [ -z "${ENC_BACKUP_FILE}" ]; then
  err "Usage: $0 <path_to_encrypted_backup_file.dump.enc>"
  exit 1
fi

if [ ! -f "${ENC_BACKUP_FILE}" ]; then
  err "Encrypted backup file does not exist: ${ENC_BACKUP_FILE}"
  exit 1
fi

if [ -z "${ENCRYPTION_PASSPHRASE}" ]; then
  err "BACKUP_ENCRYPTION_PASSPHRASE environment variable is required."
  exit 1
fi

CHECKSUM_FILE="${ENC_BACKUP_FILE}.sha256"
DECRYPTED_TEMP_FILE="${ENC_BACKUP_FILE%.enc}"

log "Starting restoration procedure for '${ENC_BACKUP_FILE}'..."

# 1. Verify SHA-256 checksum if checksum file exists
if [ -f "${CHECKSUM_FILE}" ]; then
  log "Verifying SHA-256 integrity checksum..."
  EXPECTED_SUM=$(awk '{print $1}' "${CHECKSUM_FILE}")
  ACTUAL_SUM=$(sha256sum "${ENC_BACKUP_FILE}" | awk '{print $1}')
  if [ "${EXPECTED_SUM}" != "${ACTUAL_SUM}" ]; then
    err "Integrity check FAILED! File has been tampered with or corrupted."
    err "Expected: ${EXPECTED_SUM}, Got: ${ACTUAL_SUM}"
    exit 1
  fi
  log "SHA-256 checksum verified: ${ACTUAL_SUM}"
else
  log "Warning: No .sha256 file found next to backup; proceeding with decryption."
fi

# 2. Decrypt backup file
log "Decrypting database backup using AES-256-CBC (PBKDF2)..."
openssl enc -d -aes-256-cbc \
  -salt \
  -pbkdf2 \
  -iter 100000 \
  -in "${ENC_BACKUP_FILE}" \
  -out "${DECRYPTED_TEMP_FILE}" \
  -pass "pass:${ENCRYPTION_PASSPHRASE}"

if [ ! -s "${DECRYPTED_TEMP_FILE}" ]; then
  err "Decryption failed or resulted in an empty payload."
  rm -f "${DECRYPTED_TEMP_FILE}"
  exit 1
fi

log "Decryption successful. Restoring into ${DB_NAME} on ${DB_HOST}:${DB_PORT}..."

# 3. Restore using pg_restore
export PGPASSWORD="${DB_PASSWORD}"
pg_restore \
  -h "${DB_HOST}" \
  -p "${DB_PORT}" \
  -U "${DB_USER}" \
  -d "${DB_NAME}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --single-transaction \
  "${DECRYPTED_TEMP_FILE}"

RESTORE_STATUS=$?

# Securely wipe decrypted plaintext file
rm -f "${DECRYPTED_TEMP_FILE}"

if [ ${RESTORE_STATUS} -eq 0 ]; then
  log "Database restoration completed successfully!"
else
  err "pg_restore returned exit code ${RESTORE_STATUS}."
  exit ${RESTORE_STATUS}
fi

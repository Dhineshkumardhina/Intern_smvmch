#!/usr/bin/env bash
# ==============================================================================
# InternPulse Database Automated Encrypted Backup Script
# Institution: Sri Manakula Vinayagar Engineering College (SMVEC)
# Standard: AES-256-CBC with PBKDF2 (100,000 iterations) + SHA-256 integrity check
# ==============================================================================

set -euo pipefail

# Configuration with environment defaults
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-postgres}"
DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="${DB_PASSWORD:-}"
BACKUP_DIR="${BACKUP_DIR:-/backups/internpulse}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
ENCRYPTION_PASSPHRASE="${BACKUP_ENCRYPTION_PASSPHRASE:-}"

TIMESTAMP=$(date -u +"%Y%m%d_%H%M%SZ")
BACKUP_BASE_NAME="internpulse_backup_${TIMESTAMP}"
RAW_DUMP_FILE="${BACKUP_DIR}/${BACKUP_BASE_NAME}.dump"
ENC_DUMP_FILE="${BACKUP_DIR}/${BACKUP_BASE_NAME}.dump.enc"
CHECKSUM_FILE="${BACKUP_DIR}/${BACKUP_BASE_NAME}.dump.enc.sha256"
METADATA_FILE="${BACKUP_DIR}/${BACKUP_BASE_NAME}.meta.json"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

log() {
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [INFO] $1"
}

err() {
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] [ERROR] $1" >&2
}

if [ -z "${ENCRYPTION_PASSPHRASE}" ]; then
  err "BACKUP_ENCRYPTION_PASSPHRASE environment variable is required."
  exit 1
fi

log "Starting database backup for database '${DB_NAME}' on host '${DB_HOST}:${DB_PORT}'..."

# 1. Export database dump using custom compressed pg_dump format (-Fc)
export PGPASSWORD="${DB_PASSWORD}"
pg_dump \
  -h "${DB_HOST}" \
  -p "${DB_PORT}" \
  -U "${DB_USER}" \
  -d "${DB_NAME}" \
  -Fc \
  -Z 6 \
  -f "${RAW_DUMP_FILE}"

if [ ! -s "${RAW_DUMP_FILE}" ]; then
  err "Database dump failed or produced an empty file."
  rm -f "${RAW_DUMP_FILE}"
  exit 1
fi

RAW_SIZE=$(wc -c < "${RAW_DUMP_FILE}" | tr -d ' ')
log "Dump completed successfully. Raw size: ${RAW_SIZE} bytes."

# 2. Encrypt dump using OpenSSL AES-256-CBC with PBKDF2
log "Encrypting database dump with AES-256-CBC..."
openssl enc -aes-256-cbc \
  -salt \
  -pbkdf2 \
  -iter 100000 \
  -in "${RAW_DUMP_FILE}" \
  -out "${ENC_DUMP_FILE}" \
  -pass "pass:${ENCRYPTION_PASSPHRASE}"

# Wipe plain dump securely immediately
rm -f "${RAW_DUMP_FILE}"

ENC_SIZE=$(wc -c < "${ENC_DUMP_FILE}" | tr -d ' ')
log "Encryption completed. Encrypted size: ${ENC_SIZE} bytes."

# 3. Compute SHA-256 checksum of the encrypted backup file
log "Generating SHA-256 integrity checksum..."
sha256sum "${ENC_DUMP_FILE}" > "${CHECKSUM_FILE}"
CHECKSUM=$(awk '{print $1}' "${CHECKSUM_FILE}")

# 4. Write manifest metadata
cat <<EOF > "${METADATA_FILE}"
{
  "system": "InternPulse",
  "institution": "Sri Manakula Vinayagar Engineering College (SMVEC)",
  "timestampUtc": "${TIMESTAMP}",
  "database": "${DB_NAME}",
  "rawSizeBytes": ${RAW_SIZE},
  "encryptedSizeBytes": ${ENC_SIZE},
  "algorithm": "AES-256-CBC",
  "kdf": "PBKDF2",
  "kdfIterations": 100000,
  "sha256": "${CHECKSUM}",
  "retentionDays": ${RETENTION_DAYS}
}
EOF

log "Backup manifest generated at ${METADATA_FILE}."

# 5. Prune backups older than RETENTION_DAYS
log "Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}..."
find "${BACKUP_DIR}" -type f -name "internpulse_backup_*" -mtime "+${RETENTION_DAYS}" -exec rm -f {} +

log "Backup completed successfully: ${ENC_DUMP_FILE}"

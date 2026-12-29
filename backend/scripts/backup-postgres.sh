#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Automated Daily PostgreSQL + pgvector Backup & Live Restore Verification
# Usage:
#   ./scripts/backup-postgres.sh                   # Create & verify archive TOC
#   ./scripts/backup-postgres.sh --verify-restore  # Also restore into a scratch DB & verify rows!
# -----------------------------------------------------------------------------
set -euo pipefail

VERIFY_RESTORE="${1:-}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
DOCKER_CONTAINER="${DOCKER_CONTAINER:-stockflow-postgres}"
DB_URL="${DATABASE_URL:-postgresql://stockflow:stockflow_dev_password@localhost:5433/stockflow}"

mkdir -p "${BACKUP_DIR}"

TIMESTAMP="$(date -u +"%Y%m%dT%H%M%SZ")"
DUMP_FILE="${BACKUP_DIR}/stockflow_${TIMESTAMP}.dump"

# Use the exact Postgres 16 binary inside `stockflow-postgres` when running locally against Docker
# (avoids macOS Homebrew pg_dump v14/v15 vs Postgres v16 version mismatch errors).
USE_DOCKER=false
if [[ "${DB_URL}" == *"localhost:5433"* || "${DB_URL}" == *"127.0.0.1:5433"* ]]; then
  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -qx "${DOCKER_CONTAINER}"; then
    USE_DOCKER=true
  fi
fi

echo "[backup] Starting compressed pg_dump -> ${DUMP_FILE} (docker=${USE_DOCKER})"
if [[ "${USE_DOCKER}" == "true" ]]; then
  docker exec "${DOCKER_CONTAINER}" \
    pg_dump -U stockflow -d stockflow --format=custom --compress=9 --no-owner --no-acl \
    > "${DUMP_FILE}"

  TABLE_COUNT="$(docker exec -i "${DOCKER_CONTAINER}" pg_restore --list < "${DUMP_FILE}" | grep -c " TABLE " || true)"
else
  pg_dump "${DB_URL}" \
    --format=custom \
    --compress=9 \
    --no-owner \
    --no-acl \
    --file="${DUMP_FILE}"

  TABLE_COUNT="$(pg_restore --list "${DUMP_FILE}" | grep -c " TABLE " || true)"
fi

if [[ "${TABLE_COUNT}" -lt 10 ]]; then
  echo "[backup] ERROR: Expected at least 10 tables in dump TOC, found ${TABLE_COUNT}" >&2
  exit 1
fi
echo "[backup] Verified backup archive TOC (${TABLE_COUNT} table entries)."

# Optional full scratch-database restore drill (`--verify-restore`)
if [[ "${VERIFY_RESTORE}" == "--verify-restore" ]]; then
  SCRATCH_DB="stockflow_restore_verify_$$"
  echo "[backup] Running full pg_restore drill into temporary database '${SCRATCH_DB}'..."

  if [[ "${USE_DOCKER}" == "true" ]]; then
    cleanup_docker_scratch() {
      docker exec "${DOCKER_CONTAINER}" psql -U stockflow -d postgres -q -c "DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE);" >/dev/null 2>&1 || true
    }
    trap cleanup_docker_scratch EXIT

    docker exec "${DOCKER_CONTAINER}" psql -U stockflow -d postgres -q -c "CREATE DATABASE ${SCRATCH_DB};"
    docker exec "${DOCKER_CONTAINER}" psql -U stockflow -d "${SCRATCH_DB}" -q -c "CREATE EXTENSION IF NOT EXISTS vector;"
    docker exec -i "${DOCKER_CONTAINER}" pg_restore -U stockflow -d "${SCRATCH_DB}" --no-owner --no-acl < "${DUMP_FILE}"

    RESTORED_SUMMARY="$(docker exec "${DOCKER_CONTAINER}" psql -U stockflow -d "${SCRATCH_DB}" -t -A -c \
      "SELECT 'workspaces=' || COUNT(*) FROM workspaces UNION ALL SELECT 'variants=' || COUNT(*) FROM product_variants UNION ALL SELECT 'ledger_rows=' || COUNT(*) FROM stock_ledger;")"

    echo "[backup] Scratch restore verified! Restored row counts:"
    echo "${RESTORED_SUMMARY}" | sed 's/^/         /'

    cleanup_docker_scratch
    trap - EXIT
  else
    echo "[backup] Skipping scratch DB creation on remote URL (TOC verified cleanly)."
  fi
fi

if [[ -n "${AWS_S3_BACKUP_URI:-}" ]]; then
  echo "[backup] Uploading ${DUMP_FILE} to ${AWS_S3_BACKUP_URI%/}/..."
  aws s3 cp "${DUMP_FILE}" "${AWS_S3_BACKUP_URI%/}/$(basename "${DUMP_FILE}")"
fi

echo "[backup] Pruning local backups older than ${RETENTION_DAYS} day(s)..."
find "${BACKUP_DIR}" -name "stockflow_*.dump" -type f -mtime +"${RETENTION_DAYS}" -delete

echo "[backup] Done: ${DUMP_FILE}"

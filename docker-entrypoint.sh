#!/bin/sh
set -e

echo "==> [ACTIS] Initializing Application Environment with PostgreSQL..."

# Pastikan folder runtime tersedia
mkdir -p /app/public/uploads /app/data/updates

# Terapkan Offline Release Bundle yang tertunda sebelum server Next.js menyala
for PENDING_FILE in /app/data/updates/.pending-release /app/updates/.pending-release; do
  if [ -f "$PENDING_FILE" ]; then
    STAGING_DIR="$(tr -d '\r\n' < "$PENDING_FILE")"
    if [ -n "$STAGING_DIR" ] && [ -d "$STAGING_DIR" ]; then
      echo "==> [ACTIS] Applying staged Offline Update Bundle from $STAGING_DIR..."
      for ROOT_FILE in server.js package.json CHANGELOG.json build-info.json release-manifest.json docker-entrypoint.sh; do
        if [ -f "$STAGING_DIR/$ROOT_FILE" ]; then
          cp -f "$STAGING_DIR/$ROOT_FILE" "/app/$ROOT_FILE"
        fi
      done

      if [ -f "/app/docker-entrypoint.sh" ]; then
        chmod +x /app/docker-entrypoint.sh 2>/dev/null || true
      fi

      if [ -d "$STAGING_DIR/.next" ]; then
        rm -rf /app/.next
        cp -rf "$STAGING_DIR/.next" /app/.next
      fi

      for APP_DIR in prisma scripts; do
        if [ -d "$STAGING_DIR/$APP_DIR" ]; then
          mkdir -p "/app/$APP_DIR"
          cp -rf "$STAGING_DIR/$APP_DIR/." "/app/$APP_DIR/"
        fi
      done

      if [ -d "$STAGING_DIR/public" ]; then
        mkdir -p /app/public
        for PUB_ENTRY in "$STAGING_DIR/public"/*; do
          [ -e "$PUB_ENTRY" ] || continue
          BASENAME="$(basename "$PUB_ENTRY")"
          if [ "$BASENAME" = "uploads" ]; then
            continue
          fi
          rm -rf "/app/public/$BASENAME"
          cp -rf "$PUB_ENTRY" "/app/public/$BASENAME"
        done
      fi

      rm -rf "$STAGING_DIR" "$PENDING_FILE"
      echo "==> [ACTIS] Offline Update Bundle applied cleanly!"
    else
      rm -f "$PENDING_FILE"
    fi
  fi
done

run_prisma() {
  if [ -f "/opt/prisma/node_modules/prisma/build/index.js" ]; then
    node /opt/prisma/node_modules/prisma/build/index.js "$@"
  else
    npx prisma "$@"
  fi
}

# Sinkronisasi skema database PostgreSQL via Prisma (non-destruktif; tanpa --accept-data-loss)
if [ "$SKIP_DB_SYNC" = "true" ]; then
  echo "==> [ACTIS] SKIP_DB_SYNC=true -> Melewati sinkronisasi skema Prisma (database existing tidak disentuh)."
else
  # Terapkan kolom & unique index baru secara idempoten agar prisma db push tidak memicu false-positive warning data-loss
  echo "==> [ACTIS] Applying additive schema pre-sync for PostgreSQL..."
  run_prisma db execute --schema=./prisma/schema.prisma --stdin <<'SQL'
DO $actis$
DECLARE
  has_dup BOOLEAN := FALSE;
BEGIN
  IF to_regclass(format('%I.users', current_schema())) IS NOT NULL THEN
    ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" TEXT;
    ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "request_barang_access" BOOLEAN;
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM "users" WHERE "username" IS NOT NULL GROUP BY "username" HAVING COUNT(*) > 1)' INTO has_dup;
    IF NOT has_dup THEN
      EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS "users_username_key" ON "users"("username")';
    END IF;
  END IF;
  IF to_regclass(format('%I.network_devices', current_schema())) IS NOT NULL THEN
    ALTER TABLE "network_devices" ADD COLUMN IF NOT EXISTS "device_group" TEXT;
  END IF;
  IF to_regclass(format('%I.email_inbox_accounts', current_schema())) IS NOT NULL THEN
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_host" TEXT;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_port" INTEGER DEFAULT 465;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_encryption" TEXT DEFAULT 'ssl';
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_reject_unauthorized" BOOLEAN DEFAULT TRUE;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_username" TEXT;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_password_enc" TEXT;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "smtp_from_name" TEXT;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "is_default_sender" BOOLEAN DEFAULT FALSE;
    ALTER TABLE "email_inbox_accounts" ADD COLUMN IF NOT EXISTS "gdrive_sync_enabled" BOOLEAN DEFAULT TRUE;
  END IF;
  IF to_regclass(format('%I.received_emails', current_schema())) IS NOT NULL THEN
    ALTER TABLE "received_emails" ADD COLUMN IF NOT EXISTS "gdrive_status" TEXT DEFAULT 'PENDING';
    ALTER TABLE "received_emails" ADD COLUMN IF NOT EXISTS "gdrive_file_id" TEXT;
    ALTER TABLE "received_emails" ADD COLUMN IF NOT EXISTS "gdrive_file_url" TEXT;
    ALTER TABLE "received_emails" ADD COLUMN IF NOT EXISTS "gdrive_synced_at" TIMESTAMP(3);
    ALTER TABLE "received_emails" ADD COLUMN IF NOT EXISTS "gdrive_error" TEXT;
  END IF;
END $actis$;
SQL

  echo "==> [ACTIS] Synchronizing PostgreSQL Database Schema via Prisma..."
  run_prisma db push --skip-generate --schema=./prisma/schema.prisma
fi

# Jika variabel INITIAL_SEED=true diaktifkan, jalankan initial seed
if [ "$INITIAL_SEED" = "true" ]; then
  echo "==> [ACTIS] Running Initial Database Seed for PostgreSQL..."
  node prisma/seed.js || true
fi

echo "==> [ACTIS] Database synchronized! Starting Next.js Production Server..."
exec "$@"

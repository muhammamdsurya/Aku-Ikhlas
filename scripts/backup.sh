#!/bin/sh
# Encrypted backup of the database and the photos on Google Drive (NF-5). Guide: docs/PEMULIHAN.md
#   backup.sh save            every night, by .github/workflows/cadangan.yml
#   backup.sh list            what is on Drive
#   backup.sh restore FILE    into an empty project with the same migrations
# Runs in the image postgres:17-alpine with rclone. rclone encrypts names and contents with KUNCI_CADANGAN.
set -eu
set -o pipefail
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export RCLONE_CONFIG="$work/rclone.conf" # empty, the settings are below
touch "$RCLONE_CONFIG"

export RCLONE_CONFIG_DRIVE_TYPE="${RCLONE_CONFIG_DRIVE_TYPE:-drive}" # the restore test uses a folder instead
export RCLONE_CONFIG_DRIVE_SCOPE=drive.file                          # sees only its own files
export RCLONE_CONFIG_DRIVE_CLIENT_ID="${DRIVE_CLIENT_ID:-}"
export RCLONE_CONFIG_DRIVE_CLIENT_SECRET="${DRIVE_CLIENT_SECRET:-}"
export RCLONE_CONFIG_DRIVE_TOKEN="${DRIVE_TOKEN:-}"
export RCLONE_CONFIG_CADANGAN_TYPE=crypt
export RCLONE_CONFIG_CADANGAN_REMOTE='drive:Cadangan Keuangan'
RCLONE_CONFIG_CADANGAN_PASSWORD=$(printf %s "${KUNCI_CADANGAN:?}" | rclone obscure -)
export RCLONE_CONFIG_CADANGAN_PASSWORD
export RCLONE_CONFIG_FOTO_TYPE=s3
export RCLONE_CONFIG_FOTO_PROVIDER=Other
export RCLONE_CONFIG_FOTO_ENDPOINT="${SUPABASE_URL:-}/storage/v1/s3"
export RCLONE_CONFIG_FOTO_REGION="${STORAGE_REGION:-}"
export RCLONE_CONFIG_FOTO_ACCESS_KEY_ID="${STORAGE_KEY_ID:-}"
export RCLONE_CONFIG_FOTO_SECRET_ACCESS_KEY="${STORAGE_KEY_SECRET:-}"

# Old files go only after a good backup, so a broken job never empties the history.
keep_newest() {
  rclone lsf "cadangan:$1" | sort -r | tail -n "+$(($2 + 1))" | while read -r old; do rclone deletefile "cadangan:$1/$old"; done
}

save() {
  day=$(TZ=WIB-7 date +%F)
  # The structure comes from supabase/migrations, only rows are saved
  pg_dump "$DATABASE_URL" --data-only --no-owner --no-privileges -t 'public.*' -t auth.users -t auth.identities -Z gzip -f "$work/data"
  gzip -dc "$work/data" | tail -n 5 | grep -q 'dump complete'
  rclone copyto "$work/data" "cadangan:harian/$day.sql.gz"
  rclone cat "cadangan:harian/$day.sql.gz" | cmp - "$work/data" # read back and decrypted
  rclone copyto "$work/data" "cadangan:bulanan/${day%-*}.sql.gz" # ends up as the last one of the month
  # Photos never change, so only new ones travel (free egress is limited)
  rclone copy foto:bukti cadangan:lampiran --ignore-existing
  keep_newest harian 30
  keep_newest bulanan 12
  echo "Backup $day done"
}

restore() {
  if [ "$(psql "$DATABASE_URL" -Atc 'select (select count(*) from auth.users) + (select count(*) from public.mutasi_kas)')" != 0 ]; then
    echo 'Stopped: this project already has users or transactions.' >&2
    exit 1
  fi
  rclone copyto "cadangan:$1" "$work/data"
  {
    echo 'set session_replication_role = replica;' # no triggers, the rows are complete already
    echo "do \$\$ begin execute (select 'truncate ' || string_agg(format('public.%I', tablename), ', ') from pg_tables where schemaname = 'public'); end \$\$;"
    gzip -dc "$work/data"
  } | psql "$DATABASE_URL" -q -o /dev/null --single-transaction -v ON_ERROR_STOP=1
  rclone copy cadangan:lampiran foto:bukti
  psql "$DATABASE_URL" -c "select
    (select count(*) from public.pengguna) as pengguna,
    (select count(*) from public.penerimaan) as penerimaan,
    (select count(*) from public.pengajuan) as pengajuan,
    (select count(*) from public.lampiran) as lampiran,
    (select count(*) from storage.objects where bucket_id = 'bukti') as foto,
    (select sum(nilai) from public.mutasi_kas) as saldo_rekening,
    (select sum(nilai) from public.mutasi_dana) as saldo_dana"
}

case "${1:-}" in
  save) save ;;
  list) rclone lsl cadangan: --exclude 'lampiran/**' ;;
  restore) restore "${2:?file, for example harian/2027-01-31.sql.gz}" ;;
  *) sed -n 2,6p "$0" ;;
esac

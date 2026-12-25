# Backup and restore

## What happens every day

At `BACKUP_SCHEDULE` (03:00 in `TZ`) the `backup` service:

1. dumps the database with `pg_dump` in custom format, compressed with zstd;
2. checks that the file is readable, then **restores it into a scratch database** and
   compares the tables;
3. encrypts it, if `BACKUP_AGE_RECIPIENT` is set;
4. stores `platform_YYYY-MM-DD_HH-MM-SS.dump` and its SHA-256 in `BACKUP_STORAGE_PATH`, a
   directory on the server outside the database volume;
5. copies it to another place, if `BACKUP_RCLONE_REMOTE` is set;
6. deletes files older than `BACKUP_RETENTION_DAYS` (30). This runs only after a good
   backup, so a broken job never removes the last copies.

If any step fails, the owner gets a Telegram message and the admin shows it under *Tizim
holati*. A server that was off at the scheduled time makes its backup when it starts.

A dump contains the database only. **Not included**: uploaded files (see below) and `.env`.

## Commands

```bash
docker compose exec -u postgres backup backup-now                    # back up now
ls -lt backups | head                                                # what there is
docker compose exec -u postgres backup backup-verify                 # test the newest one
docker compose logs --since 48h backup                               # what happened
```

## Restoring

This **replaces the current data**. Take a backup first if anything in it may be needed.

```bash
docker compose stop platform platform-worker identity identity-worker bot
docker compose exec -u postgres backup backup-restore platform_2026-12-25_03-00-00.dump --yes
docker compose up -d --wait
```

The file is checked against its SHA-256 first, and everything runs in one transaction: a
failed restore leaves the database as it was. If the dump came from an older version, the
last command also applies newer migrations.

To look into a backup without touching live data, restore it under another name:

```bash
docker compose exec -u postgres backup backup-restore FILE --yes --database inspect
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" inspect'
docker compose exec postgres sh -c 'dropdb -U "$POSTGRES_USER" inspect'
```

### On a new server

1. Install Docker, clone the repository at the version that was running, and put back
   the saved `.env`. The database role names in it must stay the same.
2. `docker compose up -d --wait postgres redis backup`
3. Copy the dump and its `.sha256` file into `BACKUP_STORAGE_PATH` and restore as above.
4. Restore the media, then `docker compose up -d --wait`.

## Uploaded files

With `MEDIA_STORAGE=s3`, turn on versioning in the bucket. With local storage, add this to
the server's cron next to the database backup:

```bash
docker compose run --rm --no-deps -T -v axrorcloud_media:/media:ro --entrypoint tar backup \
  -C /media -czf - . > backups/media_$(date +%F).tar.gz
```

To put the files back:

```bash
docker compose run --rm --no-deps -T -v axrorcloud_media:/media --entrypoint tar backup \
  -C /media -xzpf - < backups/media_2026-12-25.tar.gz
```

The daily job does not delete these archives. An article whose file is missing stays
readable without its picture.

## Encryption

Recommended as soon as copies leave the server. Create the key **on your own computer**,
so that the server can encrypt but not read old backups:

```bash
age-keygen -o backup-key.txt      # prints the public key: age1…
```

Put the public key in `BACKUP_AGE_RECIPIENT`, keep `backup-key.txt` in a password manager,
and run `docker compose up -d backup`. Without the key the backups are lost.

To restore, bring the key for that one command:

```bash
docker compose run --rm --no-deps -v "$PWD/backup-key.txt:/key:ro" \
  -e BACKUP_AGE_IDENTITY_FILE=/key backup backup-restore FILE.dump.age --yes
```

The key file must be readable in the container (`chmod 644` for the moment, then delete it).

## Copies outside the server

A copy on the same disk does not survive the disk. Configure any
[rclone](https://rclone.org/docs/) destination, then:

```bash
BACKUP_RCLONE_CONFIG=/root/.config/rclone/rclone.conf
BACKUP_RCLONE_REMOTE=offsite:platform-backups
```

The configuration file must be readable by user 999, which runs the backup. Old copies
there are not deleted by this service; use the provider's lifecycle rule.

## Rehearsal

Every dump is test-restored automatically, and CI runs the whole path: back up, destroy
data, restore, and check that the site works (`tests/e2e/backup.sh`). Still, restore one
on another machine twice a year. That also proves that you have `.env` and the key.

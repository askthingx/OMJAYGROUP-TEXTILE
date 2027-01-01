# Om Jay Creation: textile job-work management

Tracks a client's cloth through the factory: check, production, stitch, value add and delivery.

> ### New to the team?
> **Start with [`docs/TEAM_ONBOARDING.md`](docs/TEAM_ONBOARDING.md)**, then read
> [`docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md`](docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md).

## Quick start

Needs Node 22+ and PostgreSQL 15+.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. `R2_ROOT` (optional) names a folder inside the R2 bucket, so several apps can share one; leave it empty in production.
   `DATABASE_URL` looks like `postgres://postgres:<password>@localhost:5432/om_jay_creation`.
3. Run. Nothing to do by hand: the database is created if it is missing, and the SQL files of
   `docs/database/changes/` that it has not had yet are run.

   ```bash
   npm run dev       # database, SQL files, super admin, then http://localhost:3000
   ```

You may remove the `SUPER_ADMIN_*` lines from `.env.local` once the account exists.

## Production

- `npm run build` then `npm start`, behind HTTPS and a reverse proxy that sets `X-Forwarded-For`.
- Passwords are stored only as bcrypt hashes; nobody can read them. A forgotten one is replaced by the super admin.
- Back up the database daily and test a restore.

### With Docker

Needs Docker, and a `.env` file next to `docker-compose.yml`. The app runs on port 3001, or on `PORT` if `.env` sets one.

```bash
bash deploy-docker.sh                      # pull, build and start; run again for every update
docker compose logs -f                     # logs
docker compose run --rm web npm run seed   # super admin, by hand
```

The container also runs the seed on every start. An existing super admin and password are left as they are.

`deploy.sh` does the same with PM2 instead. Use only one of them at a time.

## Database backup

Code in `scripts/backup/`. It backs up the database only (not the uploaded files), to a Cloudflare R2
bucket.

| Backup | When | Kept |
|---|---|---|
| Daily | 23:00 India time (the `backup` service of Docker) | newest 7 days |
| Restart | each start of the app container, before the SQL files run | newest 7 days, the latest of each day |

```
PROJECT_DB_BACKUP/7_days_backup/<repo>/BKP_<repo>_YYYY-MM-DD_HH:MM:SS-IST.dump
PROJECT_DB_BACKUP/restart_backup/<repo>/BKP_<repo>_YYYY-MM-DD_HH:MM:SS-IST.dump
```

- `<repo>` is `bkpName` of `package.json`: keep it the repository name. `BKP_PREFIX` renames the top folder; leave it
  empty for `PROJECT_DB_BACKUP`.
- Settings are the `BKP_` lines of `.env.example`. With no R2 settings nothing is backed up. The files are **not encrypted**: keep the bucket private,
  and give its token access to this bucket only.
- A file is uploaded only after PostgreSQL can read it, R2 verifies every byte, and a failed
  upload is tried 3 times. The new file is then downloaded again and compared; old files are removed only
  when it is exactly the same.
- A restart backup is also taken when the `backup` service starts, so a server reboot is covered.
- A restart replaces that day's restart file; the earlier days stay. A file under half the size of the newest one is
  not saved (delete the files in that folder in R2 if the database really became that small).
- If the server was off at 23:00, the backup is made when it is back. A failed one is tried again every hour.
- A failure shows only in the logs (`docker compose logs backup web`). No email is sent. Set
  `BKP_MONITOR_URL` to be warned when a night is missing.

### By hand

Needs `pg_dump` and `pg_restore` (PATH or `BKP_PG_BIN`), of the server's version or newer.

```bash
npm run bkp:daily
npm run bkp:restart
npm run bkp:list
npm run bkp:restore -- 2026-12-28 restored_db    # a daily file
npm run bkp:restore -- latest restored_db        # the newest restart file
```

With Docker put `docker compose run --rm backup` in front, for example
`docker compose run --rm backup npm run bkp:list`.

Restore always makes a **new** database and refuses a name that exists, so the live one is not touched.
Check it, then point `DATABASE_URL` at it. Try a restore once before you rely on the backups.

A restart backup also runs before every `npm run dev` and `npm start`.

With PM2 (`deploy.sh`) the server itself needs `pg_dump` and `pg_restore` (package `postgresql-client-19`). PM2 gets
the restart backup through `npm start`, but **no daily backup** until the scheduler runs too:

```bash
pm2 start npm --name backup-omjay-textile -- exec -- tsx --env-file-if-exists=.env scripts/backup/cli.ts scheduler
pm2 save
```

## Documentation

| File | Purpose |
|------|---------|
| [docs/TEAM_ONBOARDING.md](docs/TEAM_ONBOARDING.md) | **Start here.** Setup, branches, team rules |
| [docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md](docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md) | Architecture, sign in, roles, screens |
| [docs/database/changes/](docs/database/changes/) | SQL files, one per date |
| [docs/README.md](docs/README.md) | Documentation conventions |

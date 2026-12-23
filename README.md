# Om Jay Creation: textile job-work management

Tracks a client's cloth through the factory: check, production, stitch, value add and delivery.

> ### New to the team?
> **Start with [`docs/TEAM_ONBOARDING.md`](docs/TEAM_ONBOARDING.md)**, then read
> [`docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md`](docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md).

## Quick start

Needs Node 22+ and PostgreSQL 15+.

1. Create the database: `CREATE DATABASE om_jay_creation;`
2. Run the files in `docs/database/changes/` in date order (pgAdmin Query Tool on `om_jay_creation`).
3. Create `.env.local` with the variables listed in `CLAUDE.md`.
   `DATABASE_URL` looks like `postgres://postgres:<password>@localhost:5432/om_jay_creation`.
4. Run:

   ```bash
   npm install
   npm run dev       # seeds the super admin if missing, then http://localhost:3000
   ```

You may remove the `SUPER_ADMIN_*` lines from `.env.local` once the account exists. For production,
run `npm run seed` once.

## Production

- `npm run build` then `npm start`, behind HTTPS and a reverse proxy that sets `X-Forwarded-For`.
- Passwords are stored as plain text so the super admin can read them. Anyone who can open the
  database or a backup can read them too: restrict database access and encrypt backups.
- Back up the database daily and test a restore.

### With Docker

Needs Docker, and a `.env` file next to `docker-compose.yml`. The app runs on port 3001.

```bash
bash deploy-docker.sh                      # pull, build and start; run again for every update
docker compose logs -f                     # logs
docker compose run --rm web npm run seed   # super admin, by hand
```

The container also runs the seed on every start. An existing super admin and password are left as they are.

`deploy.sh` does the same with PM2 instead. Use only one of them at a time.

## Documentation

| File | Purpose |
|------|---------|
| [docs/TEAM_ONBOARDING.md](docs/TEAM_ONBOARDING.md) | **Start here.** Setup, branches, team rules |
| [docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md](docs/COMPREHENSIVE_APPLICATION_DOCUMENTATION.md) | Architecture, sign in, roles, screens |
| [docs/database/changes/](docs/database/changes/) | SQL files, one per date |
| [docs/README.md](docs/README.md) | Documentation conventions |

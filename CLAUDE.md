# CLAUDE.md

This file guides AI assistants working in this repository.

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Seed (if needed), then development server (http://localhost:3000)
npm run build        # Production build
npm run lint         # ESLint
npm run typecheck    # Type check
npm test             # Unit tests
npm run check:malicious  # Scan for injected or obfuscated code (build runs it)
npm run seed         # Super admin (needs env vars)
```

Never run a push command. SQL files in `docs/database/changes/` run by themselves when the app starts; every change is a new file (see Database).

## Environment Variables

Put real values in `.env.local`:

```
DATABASE_URL=
SUPER_ADMIN_NAME=
SUPER_ADMIN_EMAIL=
SUPER_ADMIN_MOBILE=
SUPER_ADMIN_PASSWORD=
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
```

## Architecture

Single-business textile job-work system. No organizations, outlets or modules to switch on.

### Layer Overview

```
Next.js Pages (src/app/)
    ↓ forms
Server Actions (src/app/**/actions.ts) and API routes (src/app/api/**)
    ↓ service calls
Service Layer (src/services/*.service.ts)
    ↓ Drizzle ORM
PostgreSQL
```

### Authentication

Email or mobile with password. A random session token in an httpOnly cookie, checked against the
`sessions` table on every request. Roles: `super_admin`, `admin`, `user`.

### Permission System

1. **Role**: `super_admin` and `admin` have every right.
2. **Rights**: a `user` has the rows ticked in `user_permissions`.

Who may manage whom: `src/lib/access-rules.ts`.

### Feature Structure

- `src/app/(app)/[feature]/page.tsx`: page
- `src/app/(app)/[feature]/actions.ts`: server actions (users, account, settings)
- `src/app/api/[feature]/`: routes of the work screens, each wrapped in `route()` from `src/lib/api.ts`
- `src/components/[feature]/`: UI
- `src/services/[feature].service.ts`: all queries
- `src/validators/[feature].ts`: input rules
- `docs/<side>/[feature]/`: documentation

### Database

Table definitions for the code: `src/db/schema.ts`. SQL to run: `docs/database/changes/`, one file
per date. Never change the database from the app. Full workflow: `docs/database/changes/README.md`.

Nothing is deleted: rows get `deleted_at` and `deleted_by`.

### UI Components

Tailwind classes, `src/app/globals.css` plus the theme values in `src/app/theme.css`, shared pieces in `src/components/ui/`.
Follow `DESIGN.md`. English, Gujarati and Hindi: every visible text goes in `src/lib/i18n.ts`.

### Path Alias

`@/*` maps to `./src/*`.

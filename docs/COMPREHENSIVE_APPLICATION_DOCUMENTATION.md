# Om Jay Creation: comprehensive application documentation

**Last Updated:** 2026-12-22
**Status:** In development

## Table of contents

1. What is it
2. Architecture
3. Authentication and authorization
4. Screens
5. Technical stack
6. Database
7. Key design decisions

## What is it

Tracks a client's cloth through the factory, with job work given outside and pieces sent back for
refinish. One business.

## Architecture

```
src/app/          pages, server actions and API routes (app/api)
src/components/   UI by feature
src/services/     all database access
src/validators/   input rules
src/lib/          pure rules and request context
src/db/           table definitions and connection
src/proxy.ts      early redirect to sign in
scripts/          seeder
tests/            unit tests
```

## Authentication and authorization

- Email or mobile with password.
- A random token in an httpOnly cookie; only its SHA-256 is stored. Sessions last 7 days.
- Deleting, deactivating or resetting a user ends their sessions.
- After 5 wrong tries for one login (30 per address) sign in is locked for 15 minutes.
- Roles and rights: `admin-side/users/README.md`.

## Screens

| Screen | Route | Docs |
|---|---|---|
| Sign in | `/login` | this file |
| First password | `/welcome` | `admin-side/users/README.md` |
| Dashboard, Overview, Refinish | `/` | `user-side/work/README.md` |
| Challan | `/challan/[id]` | `user-side/work/README.md` |
| Masters | `/masters` | `user-side/work/README.md` |
| Users and rights | `/users` | `admin-side/users/README.md` |
| Settings | `/settings` | `admin-side/settings/README.md` |

## Technical stack

Next.js (App Router), React, TypeScript, Tailwind CSS, Drizzle ORM, PostgreSQL, Zod.

## Database

`database/changes/`. Table definitions for the code are in `src/db/schema.ts`.

## Key design decisions

- Soft delete everywhere. `movements`, `refinish_movements` and `audit_log` are only added to.
- Pieces at each step are a view over `movements`, so the two cannot disagree.
- Document numbers come from sequences; a failed save can leave a gap, numbers never repeat.
- Passwords are stored as bcrypt hashes, the same kind the old app made.
- Work screens call API routes (`app/api`); sign in, users, account and settings use server actions.
- Design photos are stored in Cloudflare R2. New uploads sit under the current old outlet id when one is set
  (see `admin-side/settings/README.md`, "Image folder").

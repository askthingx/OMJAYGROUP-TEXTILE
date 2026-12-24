# Team onboarding

**Read this first.** For new developers and their AI assistants.

## 1. What is this?

A textile job-work system for one business, Om Jay Creation. Next.js, TypeScript, PostgreSQL,
Drizzle, Tailwind.

## 2. Branches and environments

| Environment | Branch | Notes |
|---|---|---|
| Production | `main` | live; merges are deliberate and reviewed |
| Staging | `staging` | features are tested together here; default base |
| Feature work | `feature/*` | one branch per feature |
| Hotfix | `hotfix/*` | urgent production fixes |

Branch from `staging`, merge back to `staging`, verify, then merge to `main`. There is a Dev and a
Prod database; schema changes go to Dev first, then Prod.

## 3. Local setup

Follow the root `README.md`.

## 4. Golden rules

### 4.1 Database

- Schema changes are SQL in `docs/database/changes/YYYY-MM-DD-<module>-<short-desc>.sql`, one new file per change.
- Every file in `changes/` runs once per database, when the app starts. Never edit or move one that has run.
- Never run a push command. Add a new SQL file in `docs/database/changes/`; it runs when the app starts.

### 4.2 Git is done by humans

Developers commit and push. AI assistants write code only.

### 4.3 Nothing is deleted

Use `deleted_at` and `deleted_by`, and leave deleted rows out of queries.

### 4.4 Documentation is part of done

Update the feature `README.md`, and the comprehensive document if the index changes.

### 4.5 Verify

`npm run check:malicious`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

### 4.6 Security

- Only the server connects to the database.
- Every action checks the session and rights on the server; hiding a button is not a check.
- Never send a password or its hash to the browser. Store it only through `hashPassword`.
- Never write a password into the audit log.

## 5. Architecture

See `COMPREHENSIVE_APPLICATION_DOCUMENTATION.md`.

## 6. Aligning your AI assistant

Point it at `CLAUDE.md`, this file, the comprehensive document and the `README.md` of the feature.

> "Read `docs/TEAM_ONBOARDING.md` and `docs/<side>/<feature>/README.md`, then help me with <task>.
> Schema changes go in a dated file in `docs/database/changes/`; you do not run them and you do not
> run git."

**Definition of done**

- [ ] Queries only in services, rights checked in actions
- [ ] Schema change written in today's SQL file
- [ ] Docs updated
- [ ] All checks in 4.5 pass
- [ ] Committed to the right branch by a person

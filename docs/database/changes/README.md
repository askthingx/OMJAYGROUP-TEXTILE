# Database changes

SQL files in this folder run **by themselves** when the app starts (`npm run dev`, `npm start`, Docker), in name
order, each one once. The table `migration_history` records what ran (`scripts/migrate.ts`; `npm run migrate` runs it
alone). A missing database is created first.

While `npm run dev` is running, a new file runs as soon as it is saved (`scripts/dev.mjs`); no restart. Name a file
you are still writing with a leading `_`, and rename it when it is ready. A deployed server runs files when it starts.

## Making a change

1. Copy `_TEMPLATE.sql` to a **new** file, `YYYY-MM-DD-<module>-<short-desc>.sql`, for example
   `2026-12-23-challan-add-due-date.sql`. A second change on the same day is a second file with a later name.
2. Write the SQL and update `src/db/schema.ts` to match.
3. Restart the app on your own database and test.
4. Commit and deploy. The server runs the file when it starts.

## Rules

- **Never edit, rename or move a file that has run.** An edit is not applied again, and a new name runs it again.
- A file runs inside one transaction: if any line fails, none of it is kept and the app does not start.
  Fix the file and start again.
- Do not use commands that cannot run in a transaction (`CREATE INDEX CONCURRENTLY`), and do not use a new enum value
  in the same file that adds it.
- A file that would delete data (`DROP TABLE` or column, `TRUNCATE`, `DELETE FROM`, `DROP ... CASCADE`) is not run
  and the app does not start.
- Take a backup of the live database before deploying a change.

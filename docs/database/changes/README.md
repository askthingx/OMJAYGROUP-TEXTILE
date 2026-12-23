# Database changes

| File / folder | Job |
|---|---|
| `docs/database/changes/YYYY-MM-DD-<module>-<short-desc>.sql` | every change made on that date, **one file per date**. Run these |
| `docs/database/changes/applied/` | files already run on the live database |
| `docs/DATABASE_SCHEMA.sql` | snapshot of the live schema, created at the first consolidation |

## Making a change

1. Open today's file, or copy `_TEMPLATE.sql` to `YYYY-MM-DD-<module>-<short-desc>.sql`.
Name it like `2026-12-22-core-schema.sql` or `2026-12-23-challan-add-due-date.sql`.
2. Add your SQL at the bottom with a short comment. Keep it re-runnable.
3. Run it on your own database and test. Update `src/db/schema.ts` to match.
4. Run it on the live database, then move the file into `applied/`.

Never edit a file that is in `applied/`. There is no migrate or push command.

## Fresh database

Run the snapshot if it exists, then the files in `applied/` not yet folded into it, then the files
in `changes/`, all in date order.

## Consolidation

At a release, one person folds the `applied/` files into `docs/DATABASE_SCHEMA.sql` and removes them.

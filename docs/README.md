# Documentation

> **New to the codebase?** Read [`TEAM_ONBOARDING.md`](TEAM_ONBOARDING.md) first, then
> [`COMPREHENSIVE_APPLICATION_DOCUMENTATION.md`](COMPREHENSIVE_APPLICATION_DOCUMENTATION.md).

## Structure

```
docs/
├── TEAM_ONBOARDING.md                          # start here
├── README.md                                   # this file
├── COMPREHENSIVE_APPLICATION_DOCUMENTATION.md  # app-wide architecture
├── database/changes/                           # one SQL file per change; runs on app start
├── user-side/                                  # everyday screens
│   └── work/
└── admin-side/                                 # super admin and admin only
    ├── users/
    └── settings/
```

A document that is not about one feature goes in `docs/additional/`.

## Feature documentation convention

Each feature folder has:

- `README.md`: the current state (screens, rules, data, rights). Always up to date.
- Dated files (`YYYY-MM-DD-feature-name.md`): written when new work starts, then folded back into
  `README.md` once the feature is settled.

A new feature:

1. Create `docs/user-side/<feature>/README.md` (or `admin-side/`).
2. Add it to the index in `COMPREHENSIVE_APPLICATION_DOCUMENTATION.md`.
3. Put any table changes in a new file in `database/changes/`.

## Database changes

1. Write the SQL in `database/changes/YYYY-MM-DD-<module>-<short-desc>.sql` (copy `_TEMPLATE.sql`).
2. Restart the app on Dev and test.
3. Deploy: Prod runs it when it starts.
4. Leave the file where it is: never edit, rename or move a file that has run.

Full rules: [`database/changes/README.md`](database/changes/README.md).

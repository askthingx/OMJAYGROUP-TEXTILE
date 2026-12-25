# Settings

Route `/settings`, super admin and admin only. One set of values for the business.

| Setting | Use |
|---|---|
| Company name | header and printed documents |
| GSTIN, address, phone | printed documents |
| Number prefix | start of every document number |
| Challan turns red after | overdue days |
| Value Add alert after | waiting days |
| Job work due after | default due date |

Code: `services/settings.service.ts`, `validators/settings.ts`, `app/(app)/settings/`.

## Image folder (outlet ID)

A card on the Settings screen (`/settings`) that only the super admin sees, saved with "Save changes". New design photos and thumbnails are stored as `<outlet id>/<usual key>`; with no value
the key is the usual one. A change affects new uploads only: stored keys never change and keep opening.

- The values are in `old_outlets` (`docs/database/changes/2026-12-24-old-outlets.sql`). The data import records the
  ticked old outlets there on the real run (not the check); the first ticked one becomes current.
- The super admin picks an imported outlet or types a value (letters, digits, `-`, `_`; 64 at most; empty = none).
  The change is audit logged, and "Run again" of the import then keeps it.
- The server accepts a key from the browser only without a folder or under a folder recorded in `old_outlets`; rows
  are never removed from that table.

Code: `services/image-folder.service.ts`, `lib/image-folder.ts`.

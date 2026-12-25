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

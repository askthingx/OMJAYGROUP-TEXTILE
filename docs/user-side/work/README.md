# Work screens

| Screen | Route | Who |
|---|---|---|
| Dashboard | `/` (Dashboard tab) | admins |
| Overview: challans by stage | `/` (Overview tab) | challan view or any step right |
| Refinish and From refinish | `/` (Refinish tab) | refinish view |
| Challan: every step, undo, remarks, history | `/challan/[id]` | same as Overview |
| Masters: Client, Design, Fabric, Jobwork | `/masters` | client or design view |

A person with only step rights opens straight into their own station. Excel import exists for
clients and designs; the client report (PDF) needs "View client report".

## Reports

| Report | Where | Who | What |
|---|---|---|---|
| Client report | Masters → Client | "View client report" | challans with design numbers, pieces, amount, status; PDF |
| Job work report | Masters → Jobwork | "View client report" | work sent to one person (by sent date): pending, received, overdue; PDF |
| Delivery history | Overview → Delivered (Today / Yesterday) | challan view | pieces marked Delivered, day by day; search, sort by any column, one day, a date range or all; PDF |

PDF headings are English, and the PDF font draws English letters only.

## Rules

- A challan design moves one step at a time; "All" moves every design at the slowest step.
- Undo needs a reason. A challan with a refinish cannot be changed or undone.
- After work starts, designs cannot be added or removed; pieces and rates can be corrected.
- Only admins delete delivered challans and delivered refinishes.
- Fabric and Jobwork follow the Design rights.
- In a challan row, the fabric box can be searched; a name that is not there can be added from it (needs design add).
- A refinish starts only from a finished challan or a delivered refinish.

## Data

Pieces per step come from `movements` (view `item_step_balances`). Job work is `job_orders`.
Remark and pieces/rate edits are recorded in `audit_log`. Numbers look like
`PREFIX-CH-DDMMYY-000001` (DS design, CH challan, RF refinish, FR from refinish, JW job work).

## Code

`components/work/`, `services/`, `app/api/`. Every API route checks the session and the right in
`lib/api.ts` and `lib/permissions.ts`.

## Photos

Design photos go to Cloudflare R2 (`R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`R2_BUCKET`). The bucket's CORS rules must allow `PUT` and `GET` from the app's address.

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

## Date filter and pages

- Every date filter starts on **Last 1 Year** (up to today). Delivery history opens on the day tapped, and picks one day from one
  calendar or several from a start and an end calendar.
- What a user picks is kept per user and per screen in this browser, through refresh and sign out, until they change it.
  A named choice ("Last 2 Months", "Last 1 Year") moves with the calendar; a Custom Range stays as picked.
- A list's rows load together, so turning a page asks the server for nothing. The photos of the next two pages are
  fetched ahead, and a photo keeps one link for the whole day so it is not downloaded again.
- Every list's search (challans, refinish, the masters, users, delivery history, the dashboard's "See all" lists) stays
  until the user clears it: after changing tab, refreshing, signing out or closing the browser. Each user has their own,
  on that device.
- Opening a challan and coming back keeps the list's stage card, party filter and page, until the browser tab is closed.
- With one page the bar shows just "1", without the back and next arrows.
- On a wide screen the Challan and Refinish tables sort from their column headings; on smaller screens, from the
  sort dropdown.

## Categories

- Every design line of a challan needs a category (4 of them; names in `src/lib/i18n.ts`). A category set in the
  design's add/edit form fills in by itself. Lines saved before categories use the design's, if it has one.
- A stage card counts and lists the designs whose status is its own: a design waiting for Value Add ("Stitch Done") is
  under Stitch, and one that has finished Value Add is under Ready for delivery.
- With a stage card picked, a challan shows only the designs at that stage, with their quantity and amount. Under Value
  Add, "Select category" narrows it further. Undo is hidden on such a row; open the challan to work on it.
- The Dashboard's Category analysis shows each category step by step.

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

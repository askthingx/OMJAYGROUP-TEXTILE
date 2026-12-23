# Design System: Om Jay Creation

## 1. Overview

The warm look: ivory surfaces on a soft teal, cream and blue wash. Tokens live in
`src/app/globals.css`, the only stylesheet.

## 2. Colors

| Token | Use |
|---|---|
| `bg-wash` | page background |
| `bg-card`, `border-line` | panels and inputs |
| `text-fg`, `text-muted` | text |
| `bg-primary` | unused by buttons; the main button uses `va` to `deliv` |
| `await`, `check`, `prod`, `stitch`, `va`, `deliv` | departments only |
| `danger` | delete and errors |

Every token has a light and a dark value. No raw colours in page components.

## 3. Typography

Inter. Numbers use `tabular-nums`.

## 4. Elevation

Soft warm shadow on panels only.

## 5. Components

- Panels `rounded-2xl`; inputs 40px and buttons 36px high, `rounded-lg`. Main button: teal to blue.
- `AuthCard` for sign in and first password.
- Header: brand, theme icon and the three-dot menu. No tabs. Inner screens use `PageHeader`;
  add and edit open in the page itself. No side panels.
- `components/ui`: styles, `Field`, `ActionForm`. Reuse before adding.
- Motion: `animate-rise` on entry; woven splash before sign in.

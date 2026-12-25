# Users and rights

Route `/users` (header menu), super admin and admin only. There is no separate admin panel.

| Role | Created by | Can do |
|---|---|---|
| Super admin (exactly one) | seeder | everything; resets every password; deletes users who have no records |
| Base admin (`users.is_base_admin`) | the first admin the super admin adds (automatic) | admin rights; no other admin can edit or delete this account |
| Admin | super admin or admin | every right; adds, edits, deletes admins and users and their rights |
| User | super admin or admin | only the rights ticked for them |

- Only the base admin is offered a password change at first sign in (and after a reset); it can be
  skipped. Everyone else goes straight into the app.
- A user named in any record (added, changed or was given something) cannot be deleted; switch Active off instead.
- Deleting is soft (`deleted_at`). The base admin cannot be deleted.

## Validation

Name (2+ letters), a valid email and a 10-digit mobile are required; a new account needs a password
of 8+ characters. Email and mobile must be unique among accounts that are not deleted.

## Passwords

- The super admin sets a new password for anyone, an admin for users and for themselves. In the edit form the current
  password sits behind dots (the eye button shows it) for exactly those people; users never see any password. Saving
  it unchanged changes nothing and signs nobody out. A reset by someone else signs the person out.
- Signing in uses the bcrypt hash in `users.password`. `users.password_readable` holds a copy encrypted with
  `PASSWORD_VIEW_KEY` (`lib/password-view.ts`), filled whenever a password is set and, for passwords set earlier or
  imported, the first time that person signs in. Without the key nothing is kept or shown.

## Your own account

There is no My account page. The super admin and admins edit their own "(you)" row in Users and rights; nobody deletes
themselves or changes their own role, status or rights. An admin changes their name, email, mobile and password, the
super admin only their password. Changing your own password keeps this session and ends the others. A user (role
`user`) cannot change anything of their own.

Code: `lib/access-rules.ts`, `services/user.service.ts`, `services/account.service.ts` (first-sign-in password), `lib/password-view.ts`.

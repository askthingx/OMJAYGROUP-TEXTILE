# Users and rights

Route `/users` (header menu), super admin and admin only. There is no separate admin panel.

| Role | Created by | Can do |
|---|---|---|
| Super admin (exactly one) | seeder | everything; resets every password; restores deleted users |
| Base admin (`users.is_base_admin`) | the first admin the super admin adds (automatic) | admin rights; no other admin can edit or delete this account |
| Admin | super admin or admin | every right; adds, edits, deletes admins and users and their rights |
| User | super admin or admin | only the rights ticked for them |

- Admins set the password of an account they create, but never reset passwords afterwards. Nobody can read a password.
- A password reset by the super admin signs the person out.
- Only the base admin is offered a password change at first sign in (and after a reset); it can be
  skipped. Everyone else goes straight into the app.
- Deleting is soft (`deleted_at`). The base admin cannot be deleted.

## Validation

Name (2+ letters), a valid email and a 10-digit mobile are required; a new account needs a password
of 8+ characters. Email and mobile must be unique among accounts that are not deleted.

## My account

Route `/account`. Change name, email, mobile or password. The current password is always required;
someone who forgot it asks the super admin. The super admin can change only their password.

Rights are saved now; each new screen must check them on the server when it is built.

Code: `lib/access-rules.ts`, `services/user.service.ts`, `services/account.service.ts`.

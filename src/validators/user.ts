import { z } from 'zod';
import { ASSIGNABLE_ROLES } from '../lib/access-rules';
import { normalizePermissions, PERMISSIONS } from '../lib/permissions';
import { email, loginMobile, name, optional, password } from './common';

export const userInput = z.object({
  id: optional(z.uuid()),
  name,
  email,
  mobile: loginMobile,
  password: optional(password),
  /** Absent for the super admin and the base admin, whose role never changes. */
  role: z.enum(ASSIGNABLE_ROLES).optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true'),
  permissions: z.array(z.enum(PERMISSIONS)).transform(normalizePermissions),
});

export type UserInput = z.infer<typeof userInput>;

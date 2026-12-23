import { z } from 'zod';
import { email, loginMobile, name, optional, password } from './common';

const current = z.string().min(1, 'required').max(72, 'wrongPassword');

export const accountInput = z.object({ name, email, mobile: loginMobile, currentPassword: current, newPassword: optional(password) });

export const firstPasswordInput = z
  .object({ currentPassword: current, newPassword: password })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ['newPassword'], message: 'samePassword' });

export type AccountInput = z.infer<typeof accountInput>;

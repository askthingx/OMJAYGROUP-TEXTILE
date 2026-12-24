import { z } from 'zod';
import { password } from './common';

const current = z.string().min(1, 'required').max(72, 'wrongPassword');

export const firstPasswordInput = z
  .object({ currentPassword: current, newPassword: password })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ['newPassword'], message: 'samePassword' });

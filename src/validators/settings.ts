import { z } from 'zod';
import { mobile, optional } from './common';

const days = z.coerce.number('badDays').int('badDays').min(1, 'badDays').max(365, 'badDays');

export const settingsInput = z.object({
  companyName: z.string().trim().min(2, 'badName').max(150, 'badName'),
  gstin: optional(z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'badGstin')),
  address: optional(z.string().trim().max(500, 'required')),
  phone: optional(mobile),
  numberPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, 'badPrefix'),
  overdueDays: days,
  valueAddAlertDays: days,
  jobWorkDueDays: days,
});

export type SettingsInput = z.infer<typeof settingsInput>;

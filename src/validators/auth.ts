import { z } from 'zod';

export const credentials = z.object({
  loginId: z.string().trim().toLowerCase().min(1).max(150).refine((id) => !/^\d+$/.test(id) || id.length === 10),
  password: z.string().min(1).max(72),
});

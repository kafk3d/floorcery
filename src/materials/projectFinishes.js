import { z } from 'zod';
export const projectFinishesSchema = z
  .object({
    wallColor: z.string().regex(/^#[0-9a-f]{6}$/i),
    ceilingColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  })
  .strict();
export const defaultFinishes = Object.freeze({ wallColor: '#f4eee5', ceilingColor: '#fbfaf7' });

import { z } from 'zod';

export const NameSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(
    z
      .string()
      .min(1, 'Name must contain between 1 and 100 characters.')
      .max(100, 'Name must contain between 1 and 100 characters.'),
  );

export const EmailSchema = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .pipe(
    z
      .string()
      .max(254, 'Email address is invalid.')
      .refine((e) => e.includes('@'), 'Email address is invalid.')
      .refine((e) => !e.startsWith('@'), 'Email address is invalid.')
      .refine((e) => !e.endsWith('@'), 'Email address is invalid.'),
  );

export const PasswordSchema = z
  .string()
  .min(8, 'Password must contain between 8 and 128 characters.')
  .max(128, 'Password must contain between 8 and 128 characters.');

const PHONE_INVALID = 'Phone number is invalid.';

// '' becomes null; stored trimmed, not normalised.
export const PhoneSchema = z
  .string()
  .trim()
  .transform((s) => s || null)
  .refine((s) => {
    if (s === null) return true;
    const digits = s.replace(/\D/g, '').length;
    return /^\+?[0-9 ()-]+$/.test(s) && s.length <= 30 && digits >= 6 && digits <= 15;
  }, PHONE_INVALID)
  .nullable();

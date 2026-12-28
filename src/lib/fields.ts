import { z } from 'zod';

/** A web link. Plain `.url()` also accepts `javascript:` and `data:` links, which must never be stored. */
export const httpUrl = z
  .string()
  .trim()
  .url('Enter a valid link')
  .refine((value) => /^https?:\/\//i.test(value), 'Link must start with http:// or https://');

/** Optional phone number: digits, spaces and + - ( ) only, with 10 to 15 digits. */
export const optionalPhone = z
  .string()
  .trim()
  .max(20)
  .refine((value) => {
    if (!value) return true;
    const digits = value.replace(/\D/g, '').length;
    return /^\+?[\d\s().-]+$/.test(value) && digits >= 10 && digits <= 15;
  }, 'Enter a valid phone number (10 to 15 digits)');

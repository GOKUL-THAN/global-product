import { z } from 'zod';

/** Passwords everyone guesses first. Matched anywhere in the password, ignoring case and symbols. */
const COMMON = ['password', 'passw0rd', 'p4ssword', 'qwerty', 'asdfgh', '123456', '654321', 'abc123', 'letmein', 'welcome', 'iloveyou', 'admin123', 'globalminds', 'changeme', 'student123', 'teacher123', 'india123'];

export const PASSWORD_HINT = 'At least 12 characters, with an uppercase letter, a lowercase letter, a number and a symbol.';

export const newPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Passwords are at most 128 characters')
  .regex(/[A-Z]/, 'Must contain an uppercase letter')
  .regex(/[a-z]/, 'Must contain a lowercase letter')
  .regex(/[0-9]/, 'Must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Must contain a symbol, such as ! or #')
  .refine((value) => {
    const plain = value.toLowerCase().replace(/[^a-z0-9]/g, '');
    return !COMMON.some((word) => plain.includes(word));
  }, 'That password is too common. Choose something harder to guess.');

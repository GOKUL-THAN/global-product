import { z } from 'zod';
import { optionalPhone } from './fields';
import { newPasswordSchema } from './passwordPolicy';

export const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Must contain an uppercase letter')
    .regex(/[a-z]/, 'Must contain a lowercase letter')
    .regex(/[0-9]/, 'Must contain a number'),
  phone: optionalPhone.optional(),
  role: z.enum(['STUDENT', 'PARENT']).default('STUDENT'),
  stream: z.string().trim().max(100).optional(),
  school: z.string().trim().max(200).optional(),
  boardId: z.string().optional(),
  classId: z.string().optional(),
});

export const LOGIN_ID = /^(STU|PAR|TEA|ADM)-[A-Z0-9]{6}$/i;

export const loginSchema = z.object({
  // An email address, or the portal ID the academy issued.
  email: z
    .string({ required_error: 'Enter your email address or user ID' })
    .trim()
    .min(1, 'Enter your email address or user ID')
    .max(254, 'That is too long')
    .toLowerCase()
    .refine((value) => LOGIN_ID.test(value) || z.string().email().safeParse(value).success, 'Enter a valid email address or user ID'),
  password: z
    .string({ required_error: 'Enter your password' })
    .min(1, 'Enter your password')
    .max(128, 'Passwords are at most 128 characters'),
  mfaCode: z.string().trim().max(20, 'That code is too long').optional(),
  remember: z.boolean().optional(),
});

export type LoginErrors = { email?: string; password?: string; mfaCode?: string };

/** The same rules the server applies, so a sign-in form can point at the wrong field before sending. */
export function loginErrors(values: { email: string; password: string; mfaCode?: string }): LoginErrors {
  const parsed = loginSchema.safeParse(values);
  const found = parsed.success ? {} : parsed.error.flatten().fieldErrors;
  const errors: LoginErrors = {};
  if (found.email) errors.email = found.email[0];
  if (found.password) errors.password = found.password[0];
  if (found.mfaCode) errors.mfaCode = found.mfaCode[0];
  else if (values.mfaCode !== undefined && values.mfaCode.trim().length < 6) errors.mfaCode = 'Enter the 6-digit code or a backup code';
  return errors;
}

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: newPasswordSchema,
});

export const enquirySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(200),
  email: z
    .string()
    .trim()
    .email('Valid email is required')
    .optional()
    .or(z.literal('')),
  // Spaces, dashes and brackets are accepted and removed, so a typed number is never rejected for its format.
  phone: z
    .string()
    .transform((value) => value.replace(/[\s().-]/g, ''))
    .pipe(z.string().regex(/^\+?\d{10,15}$/, 'Enter a valid phone number (10 to 15 digits)')),
  interest: z.string().trim().max(200).optional(),
  studentClass: z.string().trim().max(50).optional(),
  board: z.string().trim().max(100).optional(),
  learningFormat: z.string().trim().max(100).optional(),
  source: z.string().trim().max(100).optional(),
  message: z.string().max(2000).optional(),
  consentGiven: z
    .boolean()
    .refine((val) => val === true, 'Consent is required'),
});

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(200),
  email: z.string().trim().email('Valid email is required'),
  subject: z.string().trim().min(1, 'Subject is required').max(200),
  message: z
    .string()
    .trim()
    .min(10, 'Message must be at least 10 characters')
    .max(5000),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type EnquiryInput = z.infer<typeof enquirySchema>;
export type ContactInput = z.infer<typeof contactSchema>;

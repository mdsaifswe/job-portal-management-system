import { z } from 'zod';
import { ROLES } from '../config/constants.js';

export const registerSchema = z
  .object({
    email: z.string().trim().email('Valid email is required.').max(255).toLowerCase(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .max(128, 'Password must not exceed 128 characters.')
      .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
      .regex(/\d/, 'Password must contain at least one digit.'),
    fullName: z.string().trim().min(2, 'Full name is required.').max(120),
    role: z.enum([ROLES.JOB_SEEKER, ROLES.EMPLOYER]),
    companyName: z.string().trim().min(2).max(150).optional()
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === ROLES.EMPLOYER && !data.companyName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['companyName'],
        message: 'Company name is required for employer accounts.'
      });
    }
  });

export const loginSchema = z
  .object({
    email: z.string().trim().email('Valid email is required.').max(255).toLowerCase(),
    password: z.string().min(1, 'Password is required.').max(128)
  })
  .strict();

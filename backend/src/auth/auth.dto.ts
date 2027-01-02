import { z } from "zod";
import { isValidIanaTimezone } from "../workspaces/timezone.util.js";

export const registerSchema = z.object({
  email: z.string().trim().email("Must be a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters"),
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120),
  workspaceName: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(100)
    .optional(),
  currencyCode: z
    .string()
    .trim()
    .length(3, "Currency code must be a 3-letter ISO code (e.g. NGN, USD)")
    .transform((v) => v.toUpperCase())
    .default("NGN"),
  industry: z
    .string()
    .trim()
    .min(2, "Industry must be at least 2 characters")
    .max(80)
    .optional(),
  country: z
    .string()
    .trim()
    .min(2, "Country must be at least 2 characters")
    .max(80)
    .optional(),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80)
    .optional(),
  timezone: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .refine(
      isValidIanaTimezone,
      "Must be a valid IANA timezone (e.g. Africa/Lagos, America/New_York)",
    )
    .optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email("Must be a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const verifyEmailSchema = z.object({
  token: z
    .string()
    .trim()
    .min(20, "Invalid verification token")
    .max(256, "Invalid verification token"),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({
  email: z.string().trim().email("Must be a valid email address"),
});

export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;

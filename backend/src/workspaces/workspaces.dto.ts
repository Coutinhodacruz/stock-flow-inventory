import { z } from "zod";
import { PERMISSIONS } from "./permissions.js";
import { isValidIanaTimezone } from "./timezone.util.js";

export const workspaceRoleSchema = z.enum(["ADMIN", "MANAGER", "VIEWER"]);
export const permissionSchema = z.enum(PERMISSIONS);

export const permissionsOverrideSchema = z
  .object({
    grant: z.array(permissionSchema).optional(),
    revoke: z.array(permissionSchema).optional(),
  })
  .superRefine((val, ctx) => {
    const grantSet = new Set(val.grant ?? []);
    const overlaps = (val.revoke ?? []).filter((p) => grantSet.has(p));
    if (overlaps.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Permissions cannot appear in both grant and revoke: ${overlaps.join(", ")}`,
        path: ["revoke"],
      });
    }
  });

export type PermissionsOverrideInput = z.infer<
  typeof permissionsOverrideSchema
>;

const optionalShortText = (label: string, max = 80) =>
  z
    .string()
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(max)
    .nullable()
    .optional();

const optionalBusinessEmail = z
  .string()
  .trim()
  .email("Must be a valid business email address")
  .max(160)
  .nullable()
  .optional();

const optionalPhone = z
  .string()
  .trim()
  .min(3, "Phone number must be at least 3 characters")
  .max(40)
  .nullable()
  .optional();

const optionalAddress = z
  .string()
  .trim()
  .min(2, "Address must be at least 2 characters")
  .max(300)
  .nullable()
  .optional();

const optionalLogoUrl = z
  .string()
  .trim()
  .url("Logo URL must be a valid URL")
  .refine(
    (u) => /^https?:\/\//i.test(u),
    "Logo URL must start with http:// or https://",
  )
  .nullable()
  .optional();

const optionalTaxId = z
  .string()
  .trim()
  .min(2, "Tax ID must be at least 2 characters")
  .max(64)
  .nullable()
  .optional();

const optionalTimezone = z
  .string()
  .trim()
  .min(2, "Timezone must be at least 2 characters")
  .max(64)
  .refine(
    isValidIanaTimezone,
    "Must be a valid IANA timezone (e.g. Africa/Lagos, America/New_York)",
  )
  .optional();

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(100),
  currencyCode: z
    .string()
    .trim()
    .length(3, "Currency code must be a 3-letter ISO code (e.g. NGN, USD)")
    .transform((v) => v.toUpperCase())
    .default("NGN"),
  industry: optionalShortText("Industry"),
  country: optionalShortText("Country"),
  city: optionalShortText("City"),
  timezone: optionalTimezone,
  businessEmail: optionalBusinessEmail,
  phone: optionalPhone,
  address: optionalAddress,
  logoUrl: optionalLogoUrl,
  taxId: optionalTaxId,
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Workspace name must be at least 2 characters")
      .max(100)
      .optional(),
    industry: optionalShortText("Industry"),
    country: optionalShortText("Country"),
    city: optionalShortText("City"),
    timezone: optionalTimezone,
    businessEmail: optionalBusinessEmail,
    phone: optionalPhone,
    address: optionalAddress,
    logoUrl: optionalLogoUrl,
    taxId: optionalTaxId,
  })
  .refine(
    (val) => Object.keys(val).length > 0,
    "At least one workspace setting field must be provided",
  );

export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

export const inviteMemberSchema = z.object({
  email: z.string().trim().email("Must be a valid email address"),
  fullName: z.string().trim().min(2).max(120).optional(),
  role: workspaceRoleSchema.default("VIEWER"),
  permissionsOverride: permissionsOverrideSchema.optional(),
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const updateMemberRoleSchema = z.object({
  role: workspaceRoleSchema,
});

export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

export const updateMemberPermissionsSchema = permissionsOverrideSchema;

export type UpdateMemberPermissionsInput = z.infer<
  typeof updateMemberPermissionsSchema
>;

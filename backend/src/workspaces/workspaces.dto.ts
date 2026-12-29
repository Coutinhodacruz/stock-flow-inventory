import { z } from "zod";

export const workspaceRoleSchema = z.enum(["ADMIN", "MANAGER", "VIEWER"]);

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
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const inviteMemberSchema = z.object({
  email: z.string().trim().email("Must be a valid email address"),
  fullName: z.string().trim().min(2).max(120).optional(),
  role: workspaceRoleSchema.default("VIEWER"),
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const updateMemberRoleSchema = z.object({
  role: workspaceRoleSchema,
});

export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

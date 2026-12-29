import { z } from "zod";

export const demoLoginSchema = z
  .object({
    /** Allows recruiters/buyers to preview RBAC behavior as ADMIN, MANAGER, or VIEWER in 1 click */
    role: z.enum(["ADMIN", "MANAGER", "VIEWER"]).default("ADMIN"),
  })
  .default({ role: "ADMIN" });

export type DemoLoginInput = z.infer<typeof demoLoginSchema>;

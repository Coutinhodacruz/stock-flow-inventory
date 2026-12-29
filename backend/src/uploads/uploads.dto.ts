import { z } from "zod";

export const uploadProductImageSchema = z.object({
  /** Accepts `data:image/png;base64,...` data URLs or raw base64 bytes (up to 5 MB decoded) */
  imageBase64: z
    .string()
    .trim()
    .min(16, "imageBase64 payload is too short")
    .max(8_000_000, "Encoded image exceeds maximum 5 MB upload size"),
  /** Optional product UUID to immediately attach the uploaded imageUrl to */
  productId: z.string().uuid("productId must be a valid UUID").optional(),
});

export type UploadProductImageInput = z.infer<typeof uploadProductImageSchema>;

export const presignProductImageSchema = z.object({
  contentType: z.enum(["image/png", "image/jpeg", "image/webp"]),
});

export type PresignProductImageInput = z.infer<
  typeof presignProductImageSchema
>;

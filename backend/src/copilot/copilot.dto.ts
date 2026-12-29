import { z } from "zod";

export const ingestDocumentSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(2, "fileName must be at least 2 characters")
      .max(180),
    /** Direct plain/markdown text (e.g. extracted supplier table or notes) */
    contentText: z.string().trim().min(10).max(500_000).optional(),
    /** Base64-encoded binary PDF file */
    pdfBase64: z.string().trim().min(20).max(15_000_000).optional(),
    supplierName: z.string().trim().max(140).optional(),
    effectiveDate: z.string().trim().max(40).optional(),
  })
  .refine((val) => Boolean(val.contentText || val.pdfBase64), {
    message: "Provide either contentText or pdfBase64",
  });

export type IngestDocumentInput = z.infer<typeof ingestDocumentSchema>;

export const copilotChatSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, "Question must be at least 3 characters")
    .max(2000),
  topK: z.number().int().min(1).max(12).default(4),
  horizonDays: z.number().int().min(1).max(90).default(14),
});

export type CopilotChatInput = z.infer<typeof copilotChatSchema>;

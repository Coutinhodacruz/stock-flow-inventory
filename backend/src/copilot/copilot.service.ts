import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { WorkspaceRole } from "../auth/auth.types.js";
import { formatMinorMoney } from "../common/money.js";
import { DRIZZLE_DB } from "../db/db.module.js";
import { activityLogs, documents, type Database } from "../db/index.js";
import type { CopilotChatInput, IngestDocumentInput } from "./copilot.dto.js";
import { embedTexts } from "./embeddings.util.js";
import {
  InventoryToolsService,
  type StockoutForecastItem,
} from "./inventory-tools.service.js";
import { chunkDocumentText, extractTextFromPdfBuffer } from "./pdf-text.util.js";

import {
  hasPermission,
  resolvePermissionList,
  type Permission,
} from "../workspaces/permissions.js";

type RoleOrPermissions = WorkspaceRole | ReadonlyArray<Permission>;

export interface CopilotCitation {
  documentId: string;
  fileName: string;
  chunkIndex: number;
  similarity: number;
  excerpt: string;
  metadata: Record<string, unknown>;
}

export type LlmProviderName = "anthropic" | "openai" | "local-grounded";

@Injectable()
export class CopilotService {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(InventoryToolsService)
    private readonly inventoryTools: InventoryToolsService,
  ) {}

  getPromptSuggestions() {
    return [
      "Which SKUs will run out in the next 14 days based on recent sales?",
      "Compare supplier unit costs and MOQs across our uploaded price lists.",
      "Summarize our current low-stock alerts and recommended reorder quantities.",
      "What is our current total inventory stock health across active SKUs?",
    ];
  }

  async ingestDocument(
    workspaceId: string,
    userId: string,
    input: IngestDocumentInput,
  ) {
    let rawText = input.contentText?.trim() ?? "";

    if (!rawText && input.pdfBase64) {
      let pdfBuffer: Buffer;
      try {
        const cleanedB64 = input.pdfBase64.replace(
          /^data:application\/pdf;base64,/,
          "",
        );
        pdfBuffer = Buffer.from(cleanedB64, "base64");
      } catch {
        throw new BadRequestException("Invalid base64 encoding in pdfBase64");
      }

      try {
        rawText = extractTextFromPdfBuffer(pdfBuffer);
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error ? err.message : "Failed to parse PDF file",
        );
      }
    }

    if (rawText.length < 10) {
      throw new BadRequestException(
        "Could not extract enough readable text from document (ensure the PDF contains selectable text rather than scanned images)",
      );
    }

    const chunks = chunkDocumentText(rawText, {
      chunkSize: 700,
      chunkOverlap: 120,
    });

    if (chunks.length === 0) {
      throw new BadRequestException("Document produced 0 text chunks");
    }

    const { vectors, provider: embeddingProvider } = await embedTexts(chunks);

    await this.db.transaction(async (tx) => {
      // Idempotently replace previous chunks for the same fileName in this workspace
      await tx
        .delete(documents)
        .where(
          and(
            eq(documents.workspaceId, workspaceId),
            eq(documents.fileName, input.fileName),
          ),
        );

      await tx.insert(documents).values(
        chunks.map((chunkText, idx) => ({
          workspaceId,
          fileName: input.fileName,
          chunkIndex: idx,
          contentText: chunkText,
          embedding: vectors[idx],
          metadata: {
            supplierName: input.supplierName ?? null,
            effectiveDate: input.effectiveDate ?? null,
            totalChunks: chunks.length,
            embeddingProvider,
          },
        })),
      );

      await tx.insert(activityLogs).values({
        workspaceId,
        actorUserId: userId,
        eventType: "DOCUMENT_INGESTED",
        summary: `Indexed "${input.fileName}" (${chunks.length} vector chunk${chunks.length === 1 ? "" : "s"}) into AI Co-Pilot`,
        metadata: {
          fileName: input.fileName,
          chunkCount: chunks.length,
          embeddingProvider,
        },
      });
    });

    return {
      fileName: input.fileName,
      chunkCount: chunks.length,
      embeddingProvider,
      preview: rawText.slice(0, 240),
    };
  }

  async listDocuments(workspaceId: string) {
    return this.db
      .select({
        fileName: documents.fileName,
        chunkCount: sql<number>`COUNT(${documents.id})::int`,
        uploadedAt: sql<Date>`MAX(${documents.createdAt})`,
      })
      .from(documents)
      .where(eq(documents.workspaceId, workspaceId))
      .groupBy(documents.fileName)
      .orderBy(desc(sql`MAX(${documents.createdAt})`), asc(documents.fileName));
  }

  async deleteDocument(
    workspaceId: string,
    fileName: string,
    userId: string,
  ) {
    const deleted = await this.db
      .delete(documents)
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documents.fileName, fileName),
        ),
      )
      .returning({ id: documents.id });

    if (deleted.length === 0) {
      throw new NotFoundException(
        `Document "${fileName}" not found in this workspace`,
      );
    }

    await this.db.insert(activityLogs).values({
      workspaceId,
      actorUserId: userId,
      eventType: "DOCUMENT_DELETED",
      summary: `Removed "${fileName}" (${deleted.length} chunk${deleted.length === 1 ? "" : "s"}) from AI Co-Pilot`,
      metadata: { fileName, deletedChunks: deleted.length },
    });

    return {
      fileName,
      deletedChunks: deleted.length,
    };
  }

  /**
   * Tenant-isolated `pgvector` HNSW cosine similarity search (`<=>`).
   * Strict `WHERE workspace_id = $1` guarantees zero cross-tenant vector leakage.
   */
  async searchDocumentChunks(
    workspaceId: string,
    question: string,
    topK: number,
  ): Promise<CopilotCitation[]> {
    const { vectors } = await embedTexts([question]);
    const queryVector = vectors[0];
    if (!queryVector || queryVector.some((n) => !Number.isFinite(n))) {
      throw new Error("Invalid query embedding vector");
    }

    const vectorLiteral = `[${queryVector.join(",")}]`;
    const distanceExpr = sql`(${documents.embedding} <=> ${vectorLiteral}::vector)`;

    const rows = await this.db
      .select({
        id: documents.id,
        fileName: documents.fileName,
        chunkIndex: documents.chunkIndex,
        contentText: documents.contentText,
        metadata: documents.metadata,
        similarity: sql<number>`ROUND((1 - (${documents.embedding} <=> ${vectorLiteral}::vector))::numeric, 4)::float8`,
      })
      .from(documents)
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          sql`${documents.embedding} IS NOT NULL`,
        ),
      )
      .orderBy(distanceExpr)
      .limit(topK);

    return rows.map((r) => ({
      documentId: r.id,
      fileName: r.fileName,
      chunkIndex: r.chunkIndex,
      similarity: Number(r.similarity ?? 0),
      excerpt: r.contentText,
      metadata: r.metadata ?? {},
    }));
  }

  private async generateLlmAnswer(params: {
    question: string;
    workspaceName: string;
    currencyCode: string;
    canReadMargins: boolean;
    horizonDays: number;
    citations: CopilotCitation[];
    stockoutRisks: StockoutForecastItem[];
    matchingSkus: Awaited<
      ReturnType<InventoryToolsService["findRelevantSkus"]>
    >;
    snapshot: Awaited<
      ReturnType<InventoryToolsService["getWorkspaceSnapshot"]>
    >;
  }): Promise<{ answer: string; provider: LlmProviderName }> {
    const systemPrompt = [
      `You are StockPulse AI Co-Pilot, a precise B2B inventory and purchasing analyst for "${params.workspaceName}" (currency: ${params.currencyCode}).`,
      "Answer strictly using ONLY the Live SQL Inventory Data and Uploaded Supplier Document Excerpts provided below.",
      "Cite supplier documents inline as [Source: <fileName> #<chunkIndex>]. Never invent prices, SKUs, or stock counts.",
      !params.canReadMargins
        ? "Caller does not have 'margins:read' permission: never estimate or reveal internal cost prices or profit margins."
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const contextBlock = JSON.stringify(
      {
        workspaceSnapshot: {
          ...params.snapshot,
          retailStockValueFormatted: formatMinorMoney(
            params.snapshot.retailStockValueMinor,
            params.currencyCode,
          ),
          costStockValueFormatted:
            params.snapshot.costStockValueMinor !== null
              ? formatMinorMoney(
                  params.snapshot.costStockValueMinor,
                  params.currencyCode,
                )
              : null,
        },
        stockoutForecastHorizonDays: params.horizonDays,
        stockoutRisks: params.stockoutRisks,
        matchingCatalogSkus: params.matchingSkus.map((s) => ({
          sku: s.sku,
          productName: s.productName,
          currentStock: s.currentStock,
          lowStockThreshold: s.lowStockThreshold,
          sellingPrice: formatMinorMoney(
            s.sellingPriceMinor,
            params.currencyCode,
          ),
          costPrice:
            s.costPriceMinor !== null
              ? formatMinorMoney(s.costPriceMinor, params.currencyCode)
              : "REDACTED_FOR_ROLE",
        })),
        supplierDocumentCitations: params.citations.map((c) => ({
          sourceTag: `[Source: ${c.fileName} #${c.chunkIndex}]`,
          similarity: c.similarity,
          excerpt: c.excerpt,
          metadata: c.metadata,
        })),
      },
      null,
      2,
    );

    const userMessage = `Merchant Question: ${params.question}\n\nGrounded Workspace Context:\n${contextBlock}`;

    // 1. Anthropic Claude API (if ANTHROPIC_API_KEY is configured)
    const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (anthropicKey) {
      const model =
        process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest";
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 900,
          system: systemPrompt,
          messages: [{ role: "user", content: userMessage }],
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          content?: Array<{ type: string; text?: string }>;
        };
        const text = data.content
          ?.filter((b) => b.type === "text" && b.text)
          .map((b) => b.text)
          .join("\n")
          .trim();
        if (text) {
          return { answer: text, provider: "anthropic" };
        }
      }
    }

    // 2. OpenAI Chat Completions API (if OPENAI_API_KEY is configured)
    const openAiKey = process.env.OPENAI_API_KEY?.trim();
    if (openAiKey) {
      const model = process.env.OPENAI_CHAT_MODEL?.trim() || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) {
          return { answer: text, provider: "openai" };
        }
      }
    }

    // 3. Deterministic Grounded Synthesizer (works offline, in CI, and in zero-cost Demo Mode!)
    const sections: string[] = [];

    sections.push(
      `**Inventory Snapshot (${params.workspaceName}):** ${params.snapshot.totalUnitsInStock} total unit(s) across ${params.snapshot.variantsCount} SKU(s) (${params.snapshot.lowStockVariantsCount} low-stock; retail value ${formatMinorMoney(params.snapshot.retailStockValueMinor, params.currencyCode)}).`,
    );

    if (params.stockoutRisks.length > 0) {
      const riskLines = params.stockoutRisks.slice(0, 5).map((r) => {
        const daysLabel =
          r.estimatedDaysRemaining !== null
            ? `~${r.estimatedDaysRemaining} day(s) left at ${r.dailySalesVelocity}/day`
            : `at/below threshold (${r.lowStockThreshold})`;
        return `- **${r.sku}** (${r.productName}): **${r.currentStock}** in stock (${daysLabel}) → recommended reorder: **${r.recommendedReorderQty} unit(s)**`;
      });
      sections.push(
        `**${params.horizonDays}-Day Stockout & Low-Stock Forecast:**\n${riskLines.join("\n")}`,
      );
    } else {
      sections.push(
        `**${params.horizonDays}-Day Stockout Forecast:** No active SKUs are projected to stock out within ${params.horizonDays} days.`,
      );
    }

    if (params.matchingSkus.length > 0) {
      const skuLines = params.matchingSkus.slice(0, 5).map((s) => {
        const costPart =
          s.costPriceMinor !== null
            ? `, cost ${formatMinorMoney(s.costPriceMinor, params.currencyCode)}`
            : "";
        return `- **${s.sku}** (${s.productName}): ${s.currentStock} in stock, selling ${formatMinorMoney(s.sellingPriceMinor, params.currencyCode)}${costPart}`;
      });
      sections.push(`**Matching Live Catalog SKUs:**\n${skuLines.join("\n")}`);
    }

    if (params.citations.length > 0) {
      const docLines = params.citations.map(
        (c) =>
          `- **[Source: ${c.fileName} #${c.chunkIndex}]** *(similarity ${c.similarity.toFixed(2)})*: "${c.excerpt.slice(0, 220)}${c.excerpt.length > 220 ? "..." : ""}"`,
      );
      sections.push(
        `**Relevant Supplier Document Excerpts:**\n${docLines.join("\n")}`,
      );
    } else {
      sections.push(
        "**Supplier Documents:** No supplier PDFs or price lists have been uploaded to this workspace yet.",
      );
    }

    return {
      answer: sections.join("\n\n"),
      provider: "local-grounded",
    };
  }

  async chat(
    workspaceId: string,
    workspaceMeta: { name: string; currencyCode: string },
    roleOrPermissions: RoleOrPermissions,
    input: CopilotChatInput,
  ) {
    const canReadMargins = hasPermission(
      resolvePermissionList(roleOrPermissions),
      "margins:read",
    );

    const [citations, stockoutRisks, matchingSkus, snapshot] =
      await Promise.all([
        this.searchDocumentChunks(workspaceId, input.question, input.topK),
        this.inventoryTools.forecastStockouts(workspaceId, input.horizonDays),
        this.inventoryTools.findRelevantSkus(
          workspaceId,
          roleOrPermissions,
          input.question,
        ),
        this.inventoryTools.getWorkspaceSnapshot(
          workspaceId,
          roleOrPermissions,
        ),
      ]);

    const { answer, provider } = await this.generateLlmAnswer({
      question: input.question,
      workspaceName: workspaceMeta.name,
      currencyCode: workspaceMeta.currencyCode,
      canReadMargins,
      horizonDays: input.horizonDays,
      citations,
      stockoutRisks,
      matchingSkus,
      snapshot,
    });

    return {
      answer,
      provider,
      citations,
      liveInsights: {
        horizonDays: input.horizonDays,
        snapshot,
        stockoutRisks,
        matchingSkus,
      },
    };
  }
}

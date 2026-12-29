import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { DRIZZLE_DB } from "../db/db.module.js";
import { activityLogs, products, type Database } from "../db/index.js";
import { detectVerifiedImageFormat } from "./image-signature.util.js";
import {
  createS3PresignedPutUrl,
  getS3ConfigFromEnv,
} from "./s3-presign.util.js";
import type {
  PresignProductImageInput,
  UploadProductImageInput,
} from "./uploads.dto.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PRODUCT_UPLOADS_ROOT = path.resolve(
  __dirname,
  "../../uploads/products",
);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const uuidSchema = z.string().uuid();
const safeFileNameRegex = /^[a-f0-9-]{36}\.(png|jpg|webp)$/;

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

@Injectable()
export class UploadsService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  createPresignedUpload(
    workspaceId: string,
    baseOrigin: string,
    input: PresignProductImageInput,
  ) {
    const ext =
      input.contentType === "image/png"
        ? "png"
        : input.contentType === "image/jpeg"
          ? "jpg"
          : "webp";
    const objectKey = `products/${workspaceId}/${randomUUID()}.${ext}`;

    const s3Config = getS3ConfigFromEnv();
    if (s3Config) {
      return createS3PresignedPutUrl({
        config: s3Config,
        objectKey,
        contentType: input.contentType,
      });
    }

    return {
      storage: "local-direct" as const,
      directUploadEndpoint: `${baseOrigin}/workspaces/${workspaceId}/uploads/product-image`,
      maxBytes: MAX_IMAGE_BYTES,
      acceptedContentTypes: ["image/png", "image/jpeg", "image/webp"],
    };
  }

  async uploadProductImage(params: {
    workspaceId: string;
    userId: string;
    baseOrigin: string;
    input: UploadProductImageInput;
  }) {
    const stripped = params.input.imageBase64.replace(
      /^data:[^;]+;base64,/,
      "",
    );

    if (!/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
      throw new BadRequestException("Invalid base64 characters in imageBase64");
    }

    const buffer = Buffer.from(stripped, "base64");
    if (buffer.length < 12) {
      throw new BadRequestException("Image payload is empty or truncated");
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException(
        `Image exceeds maximum size of 5 MB (${buffer.length} bytes)`,
      );
    }

    // Verify actual binary magic bytes (blocks disguised SVG/HTML XSS payloads!)
    const verifiedFormat = detectVerifiedImageFormat(buffer);
    if (!verifiedFormat) {
      throw new BadRequestException(
        "Unsupported or unsafe file signature: only genuine PNG, JPEG, and WebP binary images are allowed",
      );
    }

    if (params.input.productId) {
      const [existingProduct] = await this.db
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.id, params.input.productId),
            eq(products.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!existingProduct) {
        throw new NotFoundException("Product not found in this workspace");
      }
    }

    const fileName = `${randomUUID()}.${verifiedFormat.ext}`;
    const workspaceDir = path.resolve(PRODUCT_UPLOADS_ROOT, params.workspaceId);
    if (!workspaceDir.startsWith(PRODUCT_UPLOADS_ROOT + path.sep)) {
      throw new BadRequestException("Invalid workspace upload directory");
    }

    await mkdir(workspaceDir, { recursive: true });
    const targetPath = path.resolve(workspaceDir, fileName);
    await writeFile(targetPath, buffer);

    const imageUrl = `${params.baseOrigin}/uploads/products/${params.workspaceId}/${fileName}`;

    if (params.input.productId) {
      await this.db.transaction(async (tx) => {
        await tx
          .update(products)
          .set({
            imageUrl,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(products.id, params.input.productId!),
              eq(products.workspaceId, params.workspaceId),
            ),
          );

        await tx.insert(activityLogs).values({
          workspaceId: params.workspaceId,
          actorUserId: params.userId,
          eventType: "PRODUCT_IMAGE_UPLOADED",
          summary: `Uploaded ${verifiedFormat.ext.toUpperCase()} image (${Math.ceil(buffer.length / 1024)} KB) for product`,
          metadata: {
            productId: params.input.productId,
            fileName,
            sizeBytes: buffer.length,
          },
        });
      });
    }

    return {
      storage: "local" as const,
      fileName,
      mimeType: verifiedFormat.mimeType,
      sizeBytes: buffer.length,
      imageUrl,
      updatedProductId: params.input.productId ?? null,
    };
  }

  async openProductImageStream(workspaceId: string, fileName: string) {
    if (!uuidSchema.safeParse(workspaceId).success) {
      throw new BadRequestException("Invalid workspaceId");
    }
    if (!safeFileNameRegex.test(fileName)) {
      throw new BadRequestException("Invalid image filename");
    }

    const resolvedPath = path.resolve(
      PRODUCT_UPLOADS_ROOT,
      workspaceId,
      fileName,
    );
    if (!resolvedPath.startsWith(PRODUCT_UPLOADS_ROOT + path.sep)) {
      throw new BadRequestException("Invalid file path");
    }

    try {
      const info = await stat(resolvedPath);
      if (!info.isFile()) {
        throw new NotFoundException("Image not found");
      }
    } catch {
      throw new NotFoundException("Image not found");
    }

    const ext = fileName.split(".").pop() ?? "png";
    const mimeType = EXT_TO_MIME[ext] ?? "application/octet-stream";

    return {
      stream: createReadStream(resolvedPath),
      mimeType,
    };
  }
}

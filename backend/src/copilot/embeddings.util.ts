import { createHash } from "node:crypto";

export const EMBEDDING_DIMENSIONS = 1536;

export type EmbeddingProviderName = "openai" | "local-hash-1536";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "was",
  "were",
  "will",
  "our",
  "your",
  "what",
  "which",
  "across",
  "into",
  "have",
  "has",
]);

/**
 * Deterministic 1536-d Signed Feature Hashing (Weinberger et al.) fallback embedder.
 *
 * Maps word unigrams, bigrams, and SKU tokens into an L2-normalized 1536-dimensional
 * unit vector so real `pgvector` HNSW cosine similarity (`<=>`) works identically in
 * local dev, CI tests, and zero-cost Demo Mode even when `OPENAI_API_KEY` is unset!
 */
export function computeLocalFeatureEmbedding(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIMENSIONS);
  const cleaned = text.toLowerCase().replace(/[^a-z0-9₦$-]+/g, " ");
  const rawTokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const features: Array<{ term: string; weight: number }> = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    // Boost SKU-like alphanumeric/hyphenated codes (e.g. USBC-65W-BLK, ANKARA-DRESS-M)
    const isSkuLike = /[0-9-]/.test(tok);
    features.push({ term: `u:${tok}`, weight: isSkuLike ? 2.5 : 1.0 });

    if (i + 1 < rawTokens.length) {
      features.push({
        term: `b:${tok}_${rawTokens[i + 1]}`,
        weight: 1.25,
      });
    }
  }

  if (features.length === 0) {
    vec[0] = 1;
    return Array.from(vec);
  }

  for (const feat of features) {
    const digest = createHash("sha256").update(feat.term).digest();
    // Project each feature onto 2 signed coordinates to minimize hash collisions
    const idx1 = digest.readUInt16BE(0) % EMBEDDING_DIMENSIONS;
    const sign1 = (digest[2] & 1) === 0 ? 1 : -1;
    const idx2 = digest.readUInt16BE(4) % EMBEDDING_DIMENSIONS;
    const sign2 = (digest[6] & 1) === 0 ? 1 : -1;

    vec[idx1] += sign1 * feat.weight;
    vec[idx2] += sign2 * feat.weight * 0.5;
  }

  // L2 normalize so cosine distance (`1 - u·v`) is exact
  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;

  const normalized = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    normalized[i] = Number((vec[i] / norm).toFixed(6));
  }
  return normalized;
}

export async function embedTexts(texts: string[]): Promise<{
  vectors: number[][];
  provider: EmbeddingProviderName;
}> {
  if (texts.length === 0) {
    return { vectors: [], provider: "local-hash-1536" };
  }

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    const model =
      process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small";

    const response = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${openAiKey}`,
      },
      body: JSON.stringify({
        model,
        input: texts,
        dimensions: EMBEDDING_DIMENSIONS,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(
        `OpenAI embeddings API failed (${response.status}): ${errText.slice(0, 300)}`,
      );
    }

    const body = (await response.json()) as {
      data: Array<{ index: number; embedding: number[] }>;
    };
    const sorted = [...body.data].sort((a, b) => a.index - b.index);
    return {
      vectors: sorted.map((d) => d.embedding),
      provider: "openai",
    };
  }

  return {
    vectors: texts.map((t) => computeLocalFeatureEmbedding(t)),
    provider: "local-hash-1536",
  };
}

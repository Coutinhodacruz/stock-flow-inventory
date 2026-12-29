import { inflateRawSync, inflateSync } from "node:zlib";

/**
 * Unescapes PostScript / PDF literal string sequences: `\(`, `\)`, `\\`, `\n`, `\r`, `\t`, and octal `\ddd`.
 */
function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }

    const next = raw[++i];
    if (next === undefined) break;

    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next >= "0" && next <= "7") {
      let octal = next;
      for (let k = 0; k < 2; k++) {
        const peek = raw[i + 1];
        if (peek !== undefined && peek >= "0" && peek <= "7") {
          octal += peek;
          i++;
        } else {
          break;
        }
      }
      out += String.fromCharCode(parseInt(octal, 8));
    } else {
      out += next;
    }
  }
  return out;
}

/**
 * Extracts PostScript text operators (`(...) Tj`, `'`, `"`, and `[...] TJ`) from a decoded PDF content stream.
 */
function extractTextOperatorsFromStream(streamText: string): string {
  const pieces: string[] = [];
  // Match BT ... ET text blocks (or scan whole stream if BT/ET spans lines)
  const btBlocks = streamText.match(/BT[\s\S]*?ET/g) ?? [streamText];

  for (const block of btBlocks) {
    const blockTokens: string[] = [];

    // 1. Extract TJ arrays: `[(Hello ) -120 (World)] TJ`
    const tjArrayRegex = /\[((?:[^\]\\]|\\.|\\\])*)\]\s*TJ/g;
    let arrMatch: RegExpExecArray | null;
    while ((arrMatch = tjArrayRegex.exec(block)) !== null) {
      const inner = arrMatch[1];
      const strRegex = /\(((?:[^()\\]|\\.)*)\)/g;
      let strMatch: RegExpExecArray | null;
      let joined = "";
      while ((strMatch = strRegex.exec(inner)) !== null) {
        joined += decodePdfLiteralString(strMatch[1]);
      }
      if (joined.trim()) {
        blockTokens.push(joined);
      }
    }

    // 2. Extract standalone literal strings: `(Invoice #123) Tj`
    const tjSingleRegex = /\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")/g;
    let singleMatch: RegExpExecArray | null;
    while ((singleMatch = tjSingleRegex.exec(block)) !== null) {
      const decoded = decodePdfLiteralString(singleMatch[1]);
      if (decoded.trim()) {
        blockTokens.push(decoded);
      }
    }

    if (blockTokens.length > 0) {
      pieces.push(blockTokens.join(" "));
    }
  }

  return pieces.join("\n");
}

function tryDecompressFlate(rawStream: Buffer): string | null {
  // Trim leading \r\n or \n after `stream` keyword and trailing newline before `endstream`
  let start = 0;
  if (rawStream[0] === 0x0d && rawStream[1] === 0x0a) start = 2;
  else if (rawStream[0] === 0x0a) start = 1;

  let end = rawStream.length;
  if (rawStream[end - 2] === 0x0d && rawStream[end - 1] === 0x0a) end -= 2;
  else if (rawStream[end - 1] === 0x0a || rawStream[end - 1] === 0x0d) end -= 1;

  const slice = rawStream.subarray(start, end);
  try {
    return inflateSync(slice).toString("latin1");
  } catch {
    try {
      return inflateRawSync(slice).toString("latin1");
    } catch {
      return null;
    }
  }
}

/**
 * Extracts readable text from a PDF 1.4+ binary buffer (supporting both uncompressed
 * streams and `FlateDecode` zlib-compressed streams) with zero external dependencies.
 */
export function extractTextFromPdfBuffer(pdfBuffer: Buffer): string {
  const rawLatin1 = pdfBuffer.toString("latin1");
  if (!rawLatin1.startsWith("%PDF-")) {
    throw new Error("Invalid PDF file: missing %PDF- header");
  }

  const extractedSegments: string[] = [];
  const streamRegex = /<<([\s\S]*?)>>\s*stream\b/g;
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(rawLatin1)) !== null) {
    const dict = match[1];
    const streamDataStart = match.index + match[0].length;
    const endStreamIdx = rawLatin1.indexOf("endstream", streamDataStart);
    if (endStreamIdx === -1) break;

    // Skip image/font binary streams
    if (/\/Subtype\s*\/Image/.test(dict)) {
      continue;
    }

    const rawSlice = pdfBuffer.subarray(streamDataStart, endStreamIdx);
    let decodedStream: string | null = null;

    if (/\/Filter\s*(?:\[\s*)?\/FlateDecode/.test(dict)) {
      decodedStream = tryDecompressFlate(rawSlice);
    } else if (!/\/Filter/.test(dict)) {
      decodedStream = rawSlice.toString("latin1");
    }

    if (decodedStream) {
      const text = extractTextOperatorsFromStream(decodedStream);
      if (text.trim()) {
        extractedSegments.push(text.trim());
      }
    }
  }

  return extractedSegments
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Splits supplier price lists & catalogs into overlapping chunks so items near
 * chunk boundaries keep surrounding table/header context for vector retrieval.
 */
export function chunkDocumentText(
  rawText: string,
  options: { chunkSize?: number; chunkOverlap?: number } = {},
): string[] {
  const chunkSize = options.chunkSize ?? 700;
  const chunkOverlap = Math.min(
    options.chunkOverlap ?? 120,
    Math.floor(chunkSize / 2),
  );

  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) {
    return [];
  }

  if (normalized.length <= chunkSize) {
    return [normalized];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + chunkSize, normalized.length);

    if (end < normalized.length) {
      // Prefer breaking on a newline or sentence/space boundary in the last 30% of the window
      const minBreak = start + Math.floor(chunkSize * 0.7);
      const newlineBreak = normalized.lastIndexOf("\n", end);
      const spaceBreak = normalized.lastIndexOf(" ", end);

      if (newlineBreak >= minBreak) {
        end = newlineBreak;
      } else if (spaceBreak >= minBreak) {
        end = spaceBreak;
      }
    }

    const piece = normalized.slice(start, end).trim();
    if (piece) {
      chunks.push(piece);
    }

    if (end >= normalized.length) {
      break;
    }

    start = Math.max(start + 1, end - chunkOverlap);
  }

  return chunks;
}

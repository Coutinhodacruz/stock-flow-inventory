/**
 * Zero-dependency PDF 1.4 generator for branded A4 Sales Invoices & Purchase Orders.
 *
 * Uses built-in PDF Type1 fonts (Helvetica, Helvetica-Bold, Courier) with WinAnsi-safe
 * currency formatting (e.g. `NGN 15,000.00`, `USD 29.00`) so documents render cleanly
 * in macOS Preview, Chrome, iOS WhatsApp PDF preview, and Adobe Reader with zero
 * headless browser overhead.
 */

export interface OrderPdfLineItem {
  sku: string;
  description: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface OrderPdfDocumentInput {
  documentTitle: "INVOICE" | "PURCHASE ORDER";
  workspaceName: string;
  workspaceDetails?: string | null;
  currencyCode: string;
  orderNumber: string;
  orderChannel?: string | null;
  status: string;
  issueDateIso: string;
  counterpartyLabel: "BILL TO" | "SUPPLIER";
  counterpartyName: string;
  counterpartyContact?: string | null;
  notes?: string | null;
  items: OrderPdfLineItem[];
  totalAmountMinor: number;
}

function formatPdfMoney(amountMinor: number, currencyCode: string): string {
  const code = currencyCode.toUpperCase();
  const formattedNumber = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
  return `${code} ${formattedNumber}`;
}

/**
 * Sanitizes text to printable ASCII/WinAnsi and escapes PDF string delimiters `\`, `(`, `)`.
 */
function pdfEscape(raw: string): string {
  const asciiSafe = raw
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  return asciiSafe;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars - 3)}...`;
}

function drawText(
  x: number,
  y: number,
  font: "F1" | "F2" | "F3",
  size: number,
  text: string,
  rgb: [number, number, number] = [0.11, 0.14, 0.2],
): string {
  return [
    "BT",
    `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`,
    `/${font} ${size} Tf`,
    `1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`,
    `(${pdfEscape(text)}) Tj`,
    "ET",
  ].join("\n");
}

export function generateOrderPdfBuffer(input: OrderPdfDocumentInput): Buffer {
  // A4 dimensions in PostScript points (72 pt = 1 inch): 595.28 x 841.89
  const ops: string[] = [];

  // 1. Top dark-navy branded header band
  ops.push("0.086 0.153 0.267 rg");
  ops.push("0 752 595.28 90 re f");

  ops.push(
    drawText(
      42,
      798,
      "F2",
      20,
      truncateText(input.workspaceName, 34),
      [1, 1, 1],
    ),
  );
  ops.push(
    drawText(
      42,
      778,
      "F1",
      10,
      "StockPulse Inventory & Order Management",
      [0.76, 0.84, 0.95],
    ),
  );
  if (input.workspaceDetails) {
    ops.push(
      drawText(
        42,
        762,
        "F1",
        8.5,
        truncateText(input.workspaceDetails, 72),
        [0.76, 0.84, 0.95],
      ),
    );
  }
  ops.push(
    drawText(400, 798, "F2", 16, input.documentTitle, [1, 1, 1]),
  );
  ops.push(
    drawText(
      400,
      778,
      "F1",
      10,
      `#${input.orderNumber}`,
      [0.82, 0.89, 0.98],
    ),
  );

  // 2. Counterparty & Order Metadata block
  ops.push(
    drawText(42, 718, "F2", 9, input.counterpartyLabel, [0.38, 0.45, 0.55]),
  );
  ops.push(
    drawText(
      42,
      701,
      "F2",
      12,
      truncateText(input.counterpartyName, 44),
    ),
  );
  if (input.counterpartyContact) {
    ops.push(
      drawText(
        42,
        685,
        "F1",
        10,
        truncateText(input.counterpartyContact, 48),
        [0.33, 0.38, 0.46],
      ),
    );
  }

  ops.push(drawText(370, 718, "F2", 9, "ORDER DETAILS", [0.38, 0.45, 0.55]));
  ops.push(
    drawText(370, 702, "F1", 10, `Date: ${input.issueDateIso.slice(0, 10)}`),
  );
  ops.push(drawText(370, 687, "F1", 10, `Status: ${input.status}`));
  ops.push(
    drawText(
      370,
      672,
      "F1",
      10,
      `Currency: ${input.currencyCode.toUpperCase()}`,
    ),
  );
  if (input.orderChannel) {
    ops.push(
      drawText(370, 657, "F1", 10, `Channel: ${input.orderChannel}`),
    );
  }

  // 3. Line-items table header
  const tableTopY = 635;
  ops.push("0.941 0.957 0.976 rg");
  ops.push(`42 ${tableTopY - 6} 511 24 re f`);

  ops.push(drawText(48, tableTopY + 2, "F2", 9, "SKU"));
  ops.push(drawText(155, tableTopY + 2, "F2", 9, "ITEM DESCRIPTION"));
  ops.push(drawText(355, tableTopY + 2, "F2", 9, "QTY"));
  ops.push(drawText(400, tableTopY + 2, "F2", 9, "UNIT PRICE"));
  ops.push(drawText(482, tableTopY + 2, "F2", 9, "LINE TOTAL"));

  // 4. Table rows (up to 20 visible rows on single A4 summary sheet, with remainder summary if larger)
  let currentY = tableTopY - 24;
  const maxRows = 20;
  const visibleItems = input.items.slice(0, maxRows);

  for (let idx = 0; idx < visibleItems.length; idx++) {
    const item = visibleItems[idx];
    if (idx % 2 === 1) {
      ops.push("0.976 0.980 0.988 rg");
      ops.push(`42 ${currentY - 6} 511 20 re f`);
    }

    ops.push(drawText(48, currentY, "F3", 8.5, truncateText(item.sku, 16)));
    ops.push(
      drawText(155, currentY, "F1", 9.5, truncateText(item.description, 34)),
    );
    ops.push(drawText(358, currentY, "F1", 9.5, String(item.quantity)));
    ops.push(
      drawText(
        400,
        currentY,
        "F1",
        9,
        formatPdfMoney(item.unitPriceMinor, input.currencyCode),
      ),
    );
    ops.push(
      drawText(
        482,
        currentY,
        "F2",
        9,
        formatPdfMoney(item.lineTotalMinor, input.currencyCode),
      ),
    );

    currentY -= 20;
  }

  if (input.items.length > maxRows) {
    ops.push(
      drawText(
        48,
        currentY,
        "F1",
        9,
        `+ ${input.items.length - maxRows} additional line item(s) included in total`,
        [0.4, 0.45, 0.52],
      ),
    );
    currentY -= 20;
  }

  // Divider line below table
  ops.push("0.82 0.85 0.90 RG 0.8 w");
  ops.push(`42 ${currentY + 6} m 553 ${currentY + 6} l S`);

  // 5. Total summary box
  const totalBoxY = currentY - 34;
  ops.push("0.941 0.957 0.976 rg");
  ops.push(`345 ${totalBoxY - 8} 208 28 re f`);
  ops.push(drawText(355, totalBoxY + 2, "F2", 10.5, "TOTAL AMOUNT:"));
  ops.push(
    drawText(
      450,
      totalBoxY + 2,
      "F2",
      10.5,
      formatPdfMoney(input.totalAmountMinor, input.currencyCode),
      [0.086, 0.153, 0.267],
    ),
  );

  // 6. Optional notes & footer
  if (input.notes) {
    ops.push(
      drawText(42, totalBoxY - 28, "F2", 9, "NOTES:", [0.38, 0.45, 0.55]),
    );
    ops.push(
      drawText(
        42,
        totalBoxY - 42,
        "F1",
        9.5,
        truncateText(input.notes, 90),
        [0.25, 0.3, 0.38],
      ),
    );
  }

  ops.push("0.88 0.90 0.93 RG 0.6 w");
  ops.push("42 56 m 553 56 l S");
  ops.push(
    drawText(
      42,
      40,
      "F1",
      8.5,
      `Generated automatically by StockPulse Inventory  |  Order ${input.orderNumber}`,
      [0.45, 0.5, 0.58],
    ),
  );

  const contentStream = ops.join("\n");
  const contentByteLength = Buffer.byteLength(contentStream, "latin1");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n",
    `7 0 obj\n<< /Length ${contentByteLength} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  const header = "%PDF-1.4\n";
  const offsets: number[] = [];
  let cursor = Buffer.byteLength(header, "latin1");

  for (const obj of objects) {
    offsets.push(cursor);
    cursor += Buffer.byteLength(obj, "latin1");
  }

  const xrefStart = cursor;
  const xrefLines = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((off) => `${off.toString().padStart(10, "0")} 00000 n `),
  ];
  // PDF spec requires each xref entry line to be exactly 20 bytes (18 chars + \r\n or space+\n)
  const xrefSection = `${xrefLines.join("\n")}\n`;
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(
    header + objects.join("") + xrefSection + trailer,
    "latin1",
  );
}

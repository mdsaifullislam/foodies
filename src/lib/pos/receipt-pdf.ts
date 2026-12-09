/**
 * Hand-rolled single-page PDF for the thermal receipt.
 *
 * Why: browsers treat `@page { size: 80mm }` as a suggestion — printer
 * and fax drivers override it with their own paper size, so the slip
 * kept landing on a full sheet. A PDF carries its page size inside the
 * file (MediaBox), so every viewer and printer sees an 80mm page.
 *
 * 80mm = 226.77pt wide. Courier at 8pt is 4.8pt per character, so the
 * 42-column thermal text fits the 72mm printable width exactly.
 * Built-in Type1 Courier / Courier-Bold — no font embedding needed.
 */

const PAGE_WIDTH_PT = 226.77; // 80mm
const MARGIN_PT = 11.34; // 4mm
const FONT_SIZE = 8;
const LEADING = 11;

function escapePdfText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildReceiptPdf(rawText: string): Uint8Array {
  // Courier Type1 here is Latin-1-ish; keep the document pure ASCII so
  // string offsets below are exact byte offsets for the xref table.
  const text = rawText.replace(/[^\x20-\x7E\n]/g, '?');
  const lines = text.replace(/\n$/, '').split('\n');
  const pageHeight = Math.ceil(MARGIN_PT * 2 + lines.length * LEADING);
  const isBold = (line: string, i: number) => i === 0 || line.startsWith('TOTAL');

  let content = '';
  let y = pageHeight - MARGIN_PT - FONT_SIZE;
  for (let i = 0; i < lines.length; i++) {
    const font = isBold(lines[i], i) ? 'F2' : 'F1';
    content += `BT /${font} ${FONT_SIZE} Tf ${MARGIN_PT} ${y.toFixed(2)} Td (${escapePdfText(lines[i])}) Tj ET\n`;
    y -= LEADING;
  }

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH_PT} ${pageHeight}] ` +
      `/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

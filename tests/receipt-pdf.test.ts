import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReceiptPdf } from '../src/lib/pos/receipt-pdf';
import { formatReceiptText } from '../src/lib/pos/receipt';

const text = formatReceiptText(
  {
    id: 10, type: 'TAKEAWAY', createdAt: new Date('2026-12-09T08:00:00'),
    subtotal: 100, discountPercent: 0, discountAmount: 0, taxPercent: 5, taxAmount: 5,
    total: 105, paymentStatus: 'PAID', branchName: 'Main Branch', branchAddress: 'Dhaka',
    items: [{ name: 'Cold Coffee', quantity: 1, unitPrice: 100, lineTotal: 100 }],
    payments: [{ method: 'CASH', amount: 105 }],
  },
  'Foodies Restaurant',
);

test('receipt PDF: valid header and exactly 80mm page width', () => {
  const pdf = new TextDecoder().decode(buildReceiptPdf(text));
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.match(pdf, /\/MediaBox \[0 0 226\.77 \d+\]/);
  assert.match(pdf, /%%EOF$/);
});

test('receipt PDF: contains the receipt lines and a consistent xref', () => {
  const bytes = buildReceiptPdf(text);
  const pdf = new TextDecoder().decode(bytes);
  assert.ok(pdf.includes('FOODIES RESTAURANT'));
  assert.ok(pdf.includes('TOTAL \\(BDT\\)')); // parentheses are escaped in PDF strings
  // startxref must point at the xref table
  const m = pdf.match(/startxref\n(\d+)\n%%EOF$/);
  assert.ok(m, 'startxref present');
  assert.equal(pdf.slice(Number(m[1]), Number(m[1]) + 4), 'xref');
  // every object offset in the xref must land on its object header
  const xrefBody = pdf.slice(Number(m[1]));
  const entries = [...xrefBody.matchAll(/(\d{10}) 00000 n/g)].map((x) => Number(x[1]));
  assert.equal(entries.length, 6);
  entries.forEach((off, i) => {
    assert.ok(pdf.startsWith(`${i + 1} 0 obj`, off), `object ${i + 1} at offset ${off}`);
  });
});

test('receipt PDF: taller receipts get taller pages (auto length)', () => {
  const short = new TextDecoder().decode(buildReceiptPdf('A\nB'));
  const hShort = Number(short.match(/\/MediaBox \[0 0 226\.77 (\d+)\]/)![1]);
  const hLong = Number(new TextDecoder().decode(buildReceiptPdf(text)).match(/\/MediaBox \[0 0 226\.77 (\d+)\]/)![1]);
  assert.ok(hLong > hShort);
});

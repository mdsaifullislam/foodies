/**
 * Exact thermal-receipt formatting — ESC/POS style fixed-width text.
 *
 * Standard 80mm thermal paper, Font A: 42 columns per line.
 * The receipt is built as plain monospace lines (like a real thermal
 * printer receives), so columns line up exactly on any printer and in
 * the browser print preview. Amounts are plain numbers — thermal fonts
 * have no ৳ glyph; the currency is stated once as BDT in the totals.
 */
export const THERMAL_WIDTH = 42;

const money = (n: unknown) =>
  Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function center(text: string, width = THERMAL_WIDTH): string {
  const t = text.length > width ? text.slice(0, width) : text;
  const pad = Math.floor((width - t.length) / 2);
  return ' '.repeat(pad) + t;
}

/** One line: label on the left, value flush right. Value always fits. */
export function row(left: string, right: string, width = THERMAL_WIDTH): string {
  const r = String(right);
  const maxLeft = width - r.length - 1;
  const l = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  return l + ' '.repeat(width - l.length - r.length) + r;
}

const sep = (ch: string, width = THERMAL_WIDTH) => ch.repeat(width);

export interface ReceiptOrder {
  id: number;
  type: string;
  createdAt: Date | string;
  subtotal: unknown;
  discountPercent: number;
  discountAmount: unknown;
  taxPercent: number;
  taxAmount: unknown;
  total: unknown;
  paymentStatus: string;
  branchName: string;
  branchAddress?: string | null;
  tableName?: string | null;
  customerName?: string | null;
  cashierName?: string | null;
  items: { name: string; quantity: number; unitPrice: unknown; lineTotal: unknown }[];
  payments: { method: string; amount: unknown }[];
}

export function formatReceiptText(order: ReceiptOrder, restaurantName: string): string {
  const W = THERMAL_WIDTH;
  const lines: string[] = [];
  const d = new Date(order.createdAt);
  const date = d.toLocaleDateString('en-GB'); // DD/MM/YYYY
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  // Header — centred, like a thermal printer's header block.
  lines.push(center(restaurantName.toUpperCase()));
  lines.push(center(order.branchName));
  if (order.branchAddress) lines.push(center(order.branchAddress));
  lines.push(sep('='));

  // Meta block.
  lines.push(row(`Order #: ${order.id}`, order.type.replace('_', '-')));
  lines.push(row('Date: ' + date, time));
  if (order.tableName) lines.push(`Table: ${order.tableName}`);
  if (order.customerName) lines.push(`Customer: ${order.customerName}`);
  if (order.cashierName) lines.push(`Served by: ${order.cashierName}`);
  lines.push(sep('-'));

  // Items: name on its own line (wraps), then "qty x unit" left, total right.
  lines.push(row('ITEM', 'AMOUNT'));
  lines.push(sep('-'));
  for (const item of order.items) {
    let name = item.name;
    while (name.length > W) {
      lines.push(name.slice(0, W));
      name = '  ' + name.slice(W);
    }
    lines.push(name);
    lines.push(row(`  ${item.quantity} x ${money(item.unitPrice)}`, money(item.lineTotal)));
  }
  lines.push(sep('-'));

  // Totals.
  lines.push(row('Subtotal', money(order.subtotal)));
  if (Number(order.discountAmount) > 0 || order.discountPercent > 0) {
    lines.push(row(`Discount (${order.discountPercent}%)`, '-' + money(order.discountAmount)));
  }
  lines.push(row(`Tax (${order.taxPercent}%)`, money(order.taxAmount)));
  lines.push(sep('='));
  lines.push(row('TOTAL (BDT)', money(order.total)));
  lines.push(sep('='));

  // Payments.
  for (const p of order.payments) {
    lines.push(row(`Paid (${p.method})`, money(p.amount)));
  }
  lines.push(row('Payment status', order.paymentStatus));
  lines.push(sep('-'));

  // Footer.
  lines.push(center('Thank you for dining with us!'));
  lines.push(center('Please come again'));
  lines.push('');

  return lines.join('\n');
}

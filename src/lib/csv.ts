/**
 * CSV building for report exports.
 *
 * Cells are always quoted and embedded quotes doubled. String cells whose
 * value starts with a formula-leading character (=, +, -, @, tab, carriage
 * return) are prefixed with an apostrophe so spreadsheet apps treat them as
 * text instead of evaluating them as formulas (CSV formula injection via
 * user-controlled names, e.g. a product called "=2+2"). Numeric cells are
 * never prefixed, so legitimate negative numbers stay numeric, and normal
 * values are byte-identical to plain quoting.
 */
export function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const keys = Object.keys(rows[0]);
  return [keys.join(','), ...rows.map((r) => keys.map((k) => csvCell(r[k])).join(','))].join('\n');
}

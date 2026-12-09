'use client';

/**
 * Prints the receipt as a STANDALONE thermal document.
 *
 * Printing the app page directly can never be exact: the browser sizes
 * the sheet from the page (A4/Letter) and the app shell shares it.
 * So this opens a clean window whose only content is the receipt text,
 * with `@page { size: 80mm auto; margin: 0 }` as that document's page
 * rule — the print dialog then offers an 80mm thermal page and nothing
 * else: no app layout, no A4 sheet, no browser header/footer.
 */
export default function ThermalPrintButton({ text, orderId }: { text: string; orderId: number }) {
  const printThermal = () => {
    const w = window.open('', '_blank', 'width=420,height=640');
    if (!w) {
      // Popup blocked — fall back to printing the current page.
      window.print();
      return;
    }
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    w.document.open();
    w.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8" /><title>Receipt #${orderId}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  html, body { width: 80mm; margin: 0; padding: 0; background: #fff; }
  pre {
    margin: 0; padding: 3mm 4mm 5mm;
    font-family: 'Courier New', Courier, monospace;
    font-size: 12px; font-weight: 600; line-height: 1.45;
    white-space: pre; color: #000;
  }
</style></head>
<body><pre>${escaped}</pre>
<script>
  window.onload = function () {
    window.focus();
    window.print();
  };
<\/script>
</body></html>`);
    w.document.close();
  };

  return (
    <button type="button" className="btn noPrint" onClick={printThermal}>
      Print Thermal Receipt
    </button>
  );
}

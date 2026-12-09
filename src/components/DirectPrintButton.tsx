'use client';

/**
 * Direct print — one click, straight to the print dialog, no download,
 * no new tab, no popup window.
 *
 * The receipt is written into a hidden iframe whose document contains
 * ONLY the thermal slip and `@page { size: 80mm auto; margin: 0 }`.
 * Printing that frame gives the dialog a single 80mm page. (Browsers
 * always show the print dialog — silent printing needs kiosk mode or a
 * native print bridge; the dialog is the browser's security rule.)
 */
export default function DirectPrintButton({ text, label = 'Print Receipt' }: { text: string; label?: string }) {
  const directPrint = () => {
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      window.print();
      return;
    }
    doc.open();
    doc.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8" /><title>Receipt</title>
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
<body><pre>${escaped}</pre></body></html>`);
    doc.close();

    const cleanup = () => setTimeout(() => iframe.remove(), 1000);
    iframe.contentWindow?.addEventListener('afterprint', cleanup);
    // Give the frame a tick to lay out, then print IT (not the app page).
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      // Fallback cleanup if afterprint never fires.
      setTimeout(() => iframe.remove(), 60000);
    }, 250);
  };

  return (
    <button type="button" className="btn noPrint" onClick={directPrint}>
      {label}
    </button>
  );
}

'use client';

export default function PrintButton({ label = 'Print Receipt' }: { label?: string }) {
  return (
    <button type="button" className="btn noPrint" onClick={() => window.print()}>
      {label}
    </button>
  );
}

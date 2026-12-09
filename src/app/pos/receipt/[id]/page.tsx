import { ProtectedRoute } from '@/components/rbac/CanAccess';
import DirectPrintButton from '@/components/DirectPrintButton';
import { prisma } from '@/lib/prisma';
import { canAccessBranch } from '@/lib/rbac/engine';
import { formatReceiptText } from '@/lib/pos/receipt';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await ProtectedRoute('orders.view');
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true, payments: true, branch: true, table: true, customer: true, createdBy: { include: { employee: true } } },
  });
  if (!order || !canAccessBranch(access, order.branchId)) notFound();
  const setting = await prisma.setting.findFirst({ where: { key: 'restaurant_name', branchId: null } });
  const cashier = order.createdBy.employee
    ? `${order.createdBy.employee.firstName} ${order.createdBy.employee.lastName}`.trim()
    : order.createdBy.username;
  const text = formatReceiptText(
    {
      id: order.id,
      type: order.type,
      createdAt: order.createdAt,
      subtotal: order.subtotal,
      discountPercent: order.discountPercent,
      discountAmount: order.discountAmount,
      taxPercent: order.taxPercent,
      taxAmount: order.taxAmount,
      total: order.total,
      paymentStatus: order.paymentStatus,
      branchName: order.branch.name,
      branchAddress: order.branch.address,
      tableName: order.table?.name ?? null,
      customerName: order.customer?.name ?? null,
      cashierName: cashier,
      items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.lineTotal })),
      payments: order.payments.map((p) => ({ method: p.method, amount: p.amount })),
    },
    setting?.value ?? 'Foodies Restaurant',
  );
  return (
    <div className="receipt">
      <pre className="thermalSlip">{text}</pre>
      <div className="noPrint" style={{ textAlign: 'center', marginTop: 12 }}>
        <DirectPrintButton text={text} label="Print Receipt" />
        <p className="muted" style={{ fontSize: 12 }}>
          Direct print — one click to the print dialog, thermal page only. In the dialog choose your thermal printer.
          {' '}Prefer a file? <a href={`/pos/receipt/${order.id}/pdf`} target="_blank" rel="noreferrer">Download 80mm PDF</a>
        </p>
      </div>
    </div>
  );
}

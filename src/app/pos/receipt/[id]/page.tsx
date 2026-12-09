import { ProtectedRoute } from '@/components/rbac/CanAccess';
import PrintButton from '@/components/PrintButton';
import { prisma } from '@/lib/prisma';
import { canAccessBranch } from '@/lib/rbac/engine';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

const fmt = (n: unknown) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await ProtectedRoute('orders.view');
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true, payments: true, branch: true, table: true, customer: true } });
  if (!order || !canAccessBranch(access, order.branchId)) notFound();
  const setting = await prisma.setting.findFirst({ where: { key: 'restaurant_name', branchId: null } });
  return (
    <div className="receipt">
      <div className="receiptHead">
        <h2>{setting?.value ?? 'Foodies Restaurant'}</h2>
        <p>{order.branch.name} · Order #{order.id}<br />{order.createdAt.toLocaleString()} · {order.type}{order.table ? ` · Table ${order.table.name}` : ''}{order.customer ? ` · ${order.customer.name}` : ''}</p>
      </div>
      <table className="receiptItems"><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
        <tbody>{order.items.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.quantity}</td><td>৳{fmt(i.lineTotal)}</td></tr>)}</tbody></table>
      <table className="receiptTotals"><tbody>
        <tr><td>Subtotal</td><td>৳{fmt(order.subtotal)}</td></tr>
        <tr><td>Discount ({String(order.discountPercent)}%)</td><td>−৳{fmt(order.discountAmount)}</td></tr>
        <tr><td>Tax ({String(order.taxPercent)}%)</td><td>৳{fmt(order.taxAmount)}</td></tr>
        <tr className="receiptGrand"><td>Total</td><td>৳{fmt(order.total)}</td></tr>
        <tr><td>Payment</td><td>{order.paymentStatus}{order.payments[0] ? ` (${order.payments[0].method})` : ''}</td></tr>
      </tbody></table>
      <p className="receiptThanks">Thank you for dining with us!</p>
      <div className="noPrint" style={{ textAlign: 'center', marginTop: 12 }}>
        <PrintButton />
      </div>
    </div>
  );
}

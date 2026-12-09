import { ProtectedRoute } from '@/components/rbac/CanAccess';
import { prisma } from '@/lib/prisma';
import { canAccessBranch } from '@/lib/rbac/engine';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await ProtectedRoute('orders.view');
  const id = Number((await params).id);
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true, payments: true, branch: true, table: true, customer: true } });
  if (!order || !canAccessBranch(access, order.branchId)) notFound();
  const setting = await prisma.setting.findFirst({ where: { key: 'restaurant_name', branchId: null } });
  return (
    <div className="receipt">
      <h2>{setting?.value ?? 'Foodies Restaurant'}</h2>
      <p>{order.branch.name} · Order #{order.id}<br />{order.createdAt.toLocaleString()} · {order.type}{order.table ? ` · Table ${order.table.name}` : ''}{order.customer ? ` · ${order.customer.name}` : ''}</p>
      <table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
        <tbody>{order.items.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.quantity}</td><td>৳{Number(i.lineTotal).toLocaleString()}</td></tr>)}</tbody></table>
      <p>Subtotal ৳{Number(order.subtotal).toLocaleString()}<br />Discount ({order.discountPercent}%): −৳{Number(order.discountAmount).toLocaleString()}<br />Tax ({order.taxPercent}%): ৳{Number(order.taxAmount).toLocaleString()}<br /><strong>Total: ৳{Number(order.total).toLocaleString()}</strong><br />Payment: {order.paymentStatus}{order.payments[0] ? ` (${order.payments[0].method})` : ''}</p>
      <p>Thank you for dining with us!</p>
      <p className="noPrint muted">Use your browser&apos;s Print (Ctrl+P) to print this receipt.</p>
    </div>
  );
}

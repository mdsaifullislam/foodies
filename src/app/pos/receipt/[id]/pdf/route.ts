import { requirePermission } from '@/lib/rbac/auth';
import { handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch } from '@/lib/rbac/engine';
import { prisma } from '@/lib/prisma';
import { formatReceiptText } from '@/lib/pos/receipt';
import { buildReceiptPdf } from '@/lib/pos/receipt-pdf';

/**
 * The receipt as a real PDF whose page IS 80mm wide — the document
 * itself is the thermal page, so no printer/dialog can stretch it
 * onto a full sheet the way browser @page sizing can be overridden.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('orders.view');
    const id = Number((await params).id);
    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: true, payments: true, branch: true, table: true, customer: true, createdBy: { include: { employee: true } } },
    });
    if (!order || !canAccessBranch(access, order.branchId)) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }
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
    const pdf = buildReceiptPdf(text);
    return new Response(Buffer.from(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="receipt-${order.id}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    return handleError(e);
  }
}

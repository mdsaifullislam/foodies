import { getSessionAccess } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { AuthError, canDecideApproval } from '@/lib/rbac/engine';
import { computeTotals, netPaidTotal } from '@/lib/pos/logic';
import { reverseOrderEffects } from '@/lib/pos/server';

/** Apply the business effect of an approved request (discount, refund, paid-order cancel, stock adjustment). */
async function applyApprovedEffect(request: { action: string; payload: unknown; branchId: number | null }, deciderId: number) {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  if (request.action === 'pos.apply_discount' && payload.orderId) {
    const order = await prisma.order.findUnique({ where: { id: Number(payload.orderId) }, include: { items: true } });
    if (order && order.status === 'PENDING_APPROVAL') {
      const totals = computeTotals(order.items.map((i) => ({ productId: i.productId, unitPrice: Number(i.unitPrice), quantity: i.quantity })), Number(payload.discountPercent ?? 0), Number(payload.taxPercent ?? order.taxPercent));
      await prisma.order.update({ where: { id: order.id }, data: { discountPercent: Number(payload.discountPercent ?? 0), discountAmount: totals.discountAmount, taxAmount: totals.taxAmount, total: totals.total, status: 'CONFIRMED', approvalRequestId: null } });
    }
  } else if (request.action === 'orders.refund' && payload.orderId) {
    // Same reversal as the direct refund endpoint: claim PAID -> REFUNDED
    // atomically, then reversing payment + stock restore + table release.
    // The claim makes re-applying (e.g. after a failed decide) a no-op.
    const orderId = Number(payload.orderId);
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, tableId: true } });
      if (!order) return;
      const claimed = await tx.order.updateMany({
        where: { id: orderId, paymentStatus: 'PAID' },
        data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
      });
      if (claimed.count === 0) return;
      await reverseOrderEffects(tx, order, deciderId, 'refund');
    });
  } else if (request.action === 'pos.cancel_order' && payload.orderId) {
    const orderId = Number(payload.orderId);
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, tableId: true } });
      if (!order) return;
      const payments = await tx.payment.findMany({ where: { orderId }, select: { amount: true } });
      const netPaid = netPaidTotal(payments.map((p) => Number(p.amount)));
      const claimed = await tx.order.updateMany({
        where: { id: orderId, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
        data: { status: 'CANCELLED', ...(netPaid > 0 ? { paymentStatus: 'REFUNDED' as const } : {}) },
      });
      if (claimed.count === 0) return;
      await reverseOrderEffects(tx, order, deciderId, 'cancel');
    });
  } else if (request.action === 'inventory.adjust_stock' && payload.inventoryItemId) {
    const item = await prisma.inventoryItem.findUnique({ where: { id: Number(payload.inventoryItemId) } });
    if (item) {
      const delta = Number(payload.delta ?? 0);
      await prisma.inventoryItem.update({ where: { id: item.id }, data: { quantity: Math.max(0, item.quantity + delta) } });
      await prisma.stockMovement.create({ data: { inventoryItemId: item.id, type: 'ADJUSTMENT', quantity: delta, note: 'Approved stock adjustment', createdById: deciderId } });
    }
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getSessionAccess();
    if (!access) throw new AuthError(401, 'Unauthorized');
    const id = Number((await params).id);
    const { decision, reason } = await req.json() as { decision: 'APPROVED' | 'REJECTED'; reason?: string };
    if (decision !== 'APPROVED' && decision !== 'REJECTED') return Response.json({ error: 'decision must be APPROVED or REJECTED' }, { status: 400 });
    const request = await prisma.approvalRequest.findUnique({ where: { id } });
    if (!request) return Response.json({ error: 'Approval request not found' }, { status: 404 });
    if (request.status !== 'PENDING') return Response.json({ error: 'Request already decided' }, { status: 400 });
    const policy = await prisma.approvalPolicy.findUnique({ where: { action: request.action } });
    const policyLike = policy ?? { action: request.action, requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' };
    if (!canDecideApproval(access, policyLike, request.requestedById)) throw new AuthError(403, 'Forbidden: you cannot decide this approval (approver permission required, no self-approval)');
    // Refund/cancel effects are claim-guarded and idempotent, so apply them
    // before marking the request decided: a failure then leaves the request
    // PENDING and retryable instead of APPROVED with no effect. (Full
    // decide atomicity for the other actions is tracked in #6.)
    const effectFirst = decision === 'APPROVED' && (request.action === 'orders.refund' || request.action === 'pos.cancel_order');
    if (effectFirst) await applyApprovedEffect(request, access.userId);
    const updated = await prisma.approvalRequest.update({ where: { id }, data: { status: decision, approverId: access.userId, decisionReason: reason ?? null, decidedAt: new Date() } });
    if (decision === 'APPROVED' && !effectFirst) await applyApprovedEffect(request, access.userId);
    if (decision === 'REJECTED' && request.action === 'pos.apply_discount') {
      const payload = (request.payload ?? {}) as Record<string, unknown>;
      if (payload.orderId) await prisma.order.update({ where: { id: Number(payload.orderId) }, data: { status: 'CONFIRMED', approvalRequestId: null } }).catch(() => undefined);
    }
    await audit(access, { action: `approvals.${decision.toLowerCase()}`, module: 'approvals', recordId: id, previousValue: { status: 'PENDING' }, newValue: { status: decision, appliedEffect: decision === 'APPROVED' ? request.action : undefined }, reason: reason ?? null, branchId: request.branchId });
    return Response.json({ request: updated });
  } catch (e) { return handleError(e); }
}

import type { Prisma } from '@prisma/client';
import { getSessionAccess } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { AuthError, canAccessBranch, canDecideApproval, APPROVAL_ACTION_DEFAULTS } from '@/lib/rbac/engine';
import { approvalRecordRef } from '@/lib/approvals';
import { computeTotals } from '@/lib/pos/logic';

type Tx = Prisma.TransactionClient;
interface ApprovalLike { id: number; action: string; payload: unknown; branchId: number | null }

/**
 * Apply the business effect of an approved request inside the decision
 * transaction. State is re-checked here and violations throw (rolling back
 * the decision, leaving the request PENDING) — errors are never swallowed,
 * so an APPROVED request always means the effect actually happened.
 */
async function applyApprovedEffect(tx: Tx, request: ApprovalLike, deciderId: number) {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  if (request.action === 'pos.apply_discount') {
    const order = await tx.order.findUnique({ where: { id: Number(payload.orderId) }, include: { items: true } });
    if (!order || order.status !== 'PENDING_APPROVAL' || order.approvalRequestId !== request.id) {
      throw new AuthError(409, 'Order is no longer pending this discount approval');
    }
    const totals = computeTotals(order.items.map((i) => ({ productId: i.productId, unitPrice: Number(i.unitPrice), quantity: i.quantity })), Number(payload.discountPercent ?? 0), Number(payload.taxPercent ?? order.taxPercent));
    await tx.order.update({ where: { id: order.id }, data: { discountPercent: Number(payload.discountPercent ?? 0), discountAmount: totals.discountAmount, taxAmount: totals.taxAmount, total: totals.total, status: 'CONFIRMED', approvalRequestId: null } });
  } else if (request.action === 'orders.refund') {
    const order = await tx.order.findUnique({ where: { id: Number(payload.orderId) } });
    if (!order || order.paymentStatus !== 'PAID' || order.status === 'REFUNDED' || order.status === 'CANCELLED') {
      throw new AuthError(409, 'Order is no longer refundable');
    }
    await tx.order.update({ where: { id: order.id }, data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' } });
  } else if (request.action === 'pos.cancel_order') {
    const order = await tx.order.findUnique({ where: { id: Number(payload.orderId) } });
    if (!order || order.status === 'CANCELLED' || order.status === 'REFUNDED') {
      throw new AuthError(409, 'Order is already closed');
    }
    await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
    if (order.tableId) await tx.diningTable.update({ where: { id: order.tableId }, data: { status: 'FREE' } });
  } else if (request.action === 'inventory.adjust_stock') {
    const item = await tx.inventoryItem.findUnique({ where: { id: Number(payload.inventoryItemId) } });
    if (!item) throw new AuthError(409, 'Inventory item no longer exists');
    const delta = Number(payload.delta ?? 0);
    if (!Number.isFinite(delta) || delta === 0) throw new AuthError(409, 'Invalid stock adjustment delta');
    await tx.inventoryItem.update({ where: { id: item.id }, data: { quantity: Math.max(0, item.quantity + delta) } });
    await tx.stockMovement.create({ data: { inventoryItemId: item.id, type: 'ADJUSTMENT', quantity: delta, note: 'Approved stock adjustment', createdById: deciderId } });
  }
  // Unknown/legacy actions have no effect handler; the decision is recorded only.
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
    // Missing policy row fails closed to the known-action default (issue #6).
    const policyLike = policy
      ?? APPROVAL_ACTION_DEFAULTS.find((p) => p.action === request.action)
      ?? { action: request.action, requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' };
    if (!canDecideApproval(access, policyLike, request.requestedById)) throw new AuthError(403, 'Forbidden: you cannot decide this approval (approver permission required, no self-approval)');

    // Branch checks (issue #6): decider must access the request's branch and
    // the payload record's branch; they must agree. Null-branch (legacy)
    // requests are decidable by all-branches users only.
    if (request.branchId === null) {
      if (!access.allBranches) throw new AuthError(403, 'Forbidden: no access to this branch');
    } else if (!canAccessBranch(access, request.branchId)) {
      throw new AuthError(403, 'Forbidden: no access to this branch');
    }
    const ref = approvalRecordRef(request.action, request.payload);
    if (ref) {
      const record = ref.field === 'orderId'
        ? await prisma.order.findUnique({ where: { id: ref.id }, select: { branchId: true } })
        : await prisma.inventoryItem.findUnique({ where: { id: ref.id }, select: { branchId: true } });
      if (record) {
        if (!canAccessBranch(access, record.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
        if (request.branchId !== null && record.branchId !== request.branchId) {
          throw new AuthError(403, 'Forbidden: request branch does not match the record branch');
        }
      }
    }

    // Claim + effect atomically: the conditional updateMany is the claim, so
    // two concurrent deciders cannot both apply the effect — the loser gets
    // count 0 and a 409. Effect errors roll the decision back.
    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.approvalRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: decision, approverId: access.userId, decisionReason: reason ?? null, decidedAt: new Date() },
      });
      if (claimed.count === 0) throw new AuthError(409, 'Request already decided');
      if (decision === 'APPROVED') {
        await applyApprovedEffect(tx, request, access.userId);
      } else if (request.action === 'pos.apply_discount') {
        // Rejected discount: order proceeds at full price — but only the
        // order actually tied to THIS request (a fabricated rejection must
        // not resurrect an unrelated order).
        const payload = (request.payload ?? {}) as Record<string, unknown>;
        if (payload.orderId) {
          await tx.order.updateMany({
            where: { id: Number(payload.orderId), status: 'PENDING_APPROVAL', approvalRequestId: request.id },
            data: { status: 'CONFIRMED', approvalRequestId: null },
          });
        }
      }
      return tx.approvalRequest.findUnique({ where: { id } });
    });
    await audit(access, { action: `approvals.${decision.toLowerCase()}`, module: 'approvals', recordId: id, previousValue: { status: 'PENDING' }, newValue: { status: decision, appliedEffect: decision === 'APPROVED' ? request.action : undefined }, reason: reason ?? null, branchId: request.branchId });
    return Response.json({ request: updated });
  } catch (e) { return handleError(e); }
}

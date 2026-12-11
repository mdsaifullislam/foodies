import { prisma } from './prisma';
import { APPROVAL_REQUEST_ACTIONS, approvalRecordRef, canAccessBranch, type EffectiveAccess } from './rbac/engine';

/**
 * Approval-request creation rules shared by POST /api/approvals and the gated
 * business flows (refund / cancel / stock adjust), issue #6. The action
 * whitelist and record-ref extraction are pure and live in rbac/engine.
 */
export { APPROVAL_REQUEST_ACTIONS, approvalRecordRef };

/**
 * True when a PENDING request already exists for the same record — across
 * ALL mutually exclusive actions, not just the same action. A paid order
 * must not hold PENDING refund + cancel (or discount) simultaneously: both
 * could be approved, or the loser strands PENDING forever blocking fresh
 * requests. (Creation-time check; decide also auto-rejects siblings, which
 * covers legacy rows and the residual create race — no unique constraint is
 * possible over the JSON payload.)
 */
export async function hasPendingDuplicate(action: string, payload: unknown): Promise<boolean> {
  const ref = approvalRecordRef(action, payload);
  if (!ref) return false;
  const actions = APPROVAL_REQUEST_ACTIONS.filter(
    (a) => approvalRecordRef(a, { [ref.field]: ref.id })?.field === ref.field,
  );
  const existing = await prisma.approvalRequest.findFirst({
    where: { action: { in: [...actions] }, status: 'PENDING', payload: { path: [ref.field], equals: ref.id } },
    select: { id: true },
  });
  return existing !== null;
}

export type ApprovalValidation =
  | { ok: true; payload: Record<string, unknown>; branchId: number }
  | { ok: false; status: number; error: string };

const fail = (status: number, error: string): ApprovalValidation => ({ ok: false, status, error });

/**
 * Validate a client-submitted approval request: whitelisted action, payload
 * record exists, belongs to a branch the requester can access, and is in a
 * decidable state (mirroring the gated refund/cancel/adjust/POS flows). The
 * stored payload is rebuilt from known fields only — arbitrary client fields
 * are dropped — and branchId is taken from the record, never the client.
 */
export async function validateApprovalRequest(
  access: EffectiveAccess,
  action: unknown,
  payloadIn: unknown,
): Promise<ApprovalValidation> {
  if (typeof action !== 'string' || !(APPROVAL_REQUEST_ACTIONS as readonly string[]).includes(action)) {
    return fail(400, `action must be one of: ${APPROVAL_REQUEST_ACTIONS.join(', ')}`);
  }
  const payload = (payloadIn ?? {}) as Record<string, unknown>;
  const ref = approvalRecordRef(action, payload);
  if (!ref) return fail(400, 'payload must reference a valid record id');

  if (ref.field === 'inventoryItemId') {
    const item = await prisma.inventoryItem.findUnique({ where: { id: ref.id } });
    if (!item) return fail(404, 'Inventory item not found');
    if (!canAccessBranch(access, item.branchId)) return fail(403, 'Forbidden: no access to this branch');
    const delta = Number(payload.delta);
    if (!Number.isFinite(delta) || delta === 0) return fail(400, 'delta must be a non-zero number');
    return { ok: true, payload: { inventoryItemId: item.id, delta }, branchId: item.branchId };
  }

  const order = await prisma.order.findUnique({ where: { id: ref.id } });
  if (!order) return fail(404, 'Order not found');
  if (!canAccessBranch(access, order.branchId)) return fail(403, 'Forbidden: no access to this branch');
  if (action === 'pos.apply_discount') {
    if (order.status !== 'PENDING_APPROVAL') return fail(400, 'Order is not pending discount approval');
    const discountPercent = Number(payload.discountPercent);
    if (!Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 100) {
      return fail(400, 'discountPercent must be between 0 and 100');
    }
    const taxPercent = payload.taxPercent === undefined ? Number(order.taxPercent) : Number(payload.taxPercent);
    if (!Number.isFinite(taxPercent) || taxPercent < 0) return fail(400, 'taxPercent must be a non-negative number');
    return { ok: true, payload: { orderId: order.id, discountPercent, taxPercent }, branchId: order.branchId };
  }
  if (action === 'orders.refund') {
    if (order.paymentStatus !== 'PAID') return fail(400, 'Only paid orders can be refunded');
    if (order.status === 'REFUNDED' || order.status === 'CANCELLED') return fail(400, 'Order already closed');
    return { ok: true, payload: { orderId: order.id, total: Number(order.total) }, branchId: order.branchId };
  }
  // pos.cancel_order — approval is only for cancelling a PAID order.
  if (order.status === 'CANCELLED' || order.status === 'REFUNDED') return fail(400, 'Order already closed');
  if (order.paymentStatus !== 'PAID') return fail(400, 'Only paid orders need cancel approval');
  return { ok: true, payload: { orderId: order.id }, branchId: order.branchId };
}

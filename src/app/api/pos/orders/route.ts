import { requirePermission, requireBranchAccess } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { requiresApproval } from '@/lib/rbac/engine';
import { computeTotals, paymentStatusFor } from '@/lib/pos/logic';
import { resolveBranchId, getTaxPercent, deductStockForOrder, dec } from '@/lib/pos/server';

export async function POST(req: Request) {
  try {
    const access = await requirePermission('pos.create_order');
    const body = await req.json();
    // Optional idempotency: header wins, body fallback. Bounded length.
    const rawKey = req.headers.get('idempotency-key') ?? body.idempotencyKey;
    const idempotencyKey = typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim().slice(0, 200) : null;
    const branchId = resolveBranchId(access, body.branchId ? Number(body.branchId) : undefined);
    await requireBranchAccess(branchId);
    if (idempotencyKey) {
      const existing = await prisma.order.findUnique({ where: { idempotencyKey }, include: { items: true, payments: true } });
      if (existing) {
        if (existing.branchId !== branchId) return Response.json({ error: 'Idempotency-Key already used for another branch' }, { status: 409 });
        return Response.json({ order: dec(existing), payment: dec(existing.payments[existing.payments.length - 1] ?? null), idempotentReplay: true }, { status: 200 });
      }
    }
    const discountPercent = Number(body.discountPercent ?? 0);
    const itemsIn: { productId: number; quantity: number }[] = Array.isArray(body.items) ? body.items : [];

    // Legacy/total-only path (kept from the RBAC proof endpoint).
    if (itemsIn.length === 0 && typeof body.total === 'number') {
      const order = await prisma.order.create({ data: { branchId, createdById: access.userId, total: body.total, subtotal: body.total, discountPercent: 0, status: 'CONFIRMED' } });
      await audit(access, { action: 'pos.create_order', module: 'pos', recordId: order.id, newValue: { total: body.total }, branchId });
      return Response.json({ order: dec(order) }, { status: 201 });
    }
    if (itemsIn.length === 0) return Response.json({ error: 'items are required' }, { status: 400 });

    // Prices are loaded from the DB — client-sent prices/totals are never trusted.
    const productIds = itemsIn.map((i) => Number(i.productId));
    const products = await prisma.product.findMany({ where: { id: { in: productIds }, isActive: true } });
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines = [];
    for (const it of itemsIn) {
      const p = byId.get(Number(it.productId));
      if (!p) return Response.json({ error: `Product ${it.productId} not found` }, { status: 400 });
      if (!p.isAvailable) return Response.json({ error: `${p.name} is not available` }, { status: 400 });
      if (p.branchId && p.branchId !== branchId) return Response.json({ error: `${p.name} does not belong to this branch` }, { status: 400 });
      const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
      lines.push({ product: p, quantity: qty, unitPrice: Number(p.price) });
    }
    const taxPercent = await getTaxPercent(branchId);
    const totals = computeTotals(lines.map((l) => ({ productId: l.product.id, unitPrice: l.unitPrice, quantity: l.quantity })), discountPercent, taxPercent);

    const orderData = {
      branchId, createdById: access.userId,
      type: (['DINE_IN', 'TAKEAWAY', 'DELIVERY'].includes(body.type) ? body.type : 'DINE_IN') as 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY',
      tableId: body.tableId ? Number(body.tableId) : null,
      customerId: body.customerId ? Number(body.customerId) : null,
      subtotal: totals.subtotal, discountPercent, discountAmount: totals.discountAmount,
      taxPercent, taxAmount: totals.taxAmount, total: totals.total,
      notes: body.notes ?? null,
      idempotencyKey,
    };
    const itemsData = lines.map((l) => ({ productId: l.product.id, name: l.product.name, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: Math.round(l.unitPrice * l.quantity * 100) / 100 }));

    // Discount approval gate (policy-driven, threshold from ApprovalPolicy).
    if (discountPercent > 0) {
      const discAccess = await requirePermission('pos.apply_discount').catch(() => null);
      if (!discAccess) return Response.json({ error: 'Forbidden: missing permission pos.apply_discount' }, { status: 403 });
      const policies = await prisma.approvalPolicy.findMany();
      const policy = requiresApproval(policies, 'pos.apply_discount', discountPercent);
      if (policy) {
        const noDiscount = computeTotals(lines.map((l) => ({ productId: l.product.id, unitPrice: l.unitPrice, quantity: l.quantity })), 0, taxPercent);
        // Approval request + pending order commit together or not at all.
        const { approval, order } = await prisma.$transaction(async (tx) => {
          const approval = await tx.approvalRequest.create({ data: { action: 'pos.apply_discount', module: 'pos', payload: { discountPercent, total: totals.total }, reason: body.reason ?? null, requestedById: access.userId, branchId } });
          const order = await tx.order.create({ data: { ...orderData, discountPercent: 0, discountAmount: 0, taxAmount: noDiscount.taxAmount, total: noDiscount.total, status: 'PENDING_APPROVAL', approvalRequestId: approval.id, items: { create: itemsData } }, include: { items: true } });
          // store intended discount in the approval payload for apply-on-approve
          await tx.approvalRequest.update({ where: { id: approval.id }, data: { payload: { orderId: order.id, discountPercent, taxPercent } } });
          return { approval, order };
        });
        await audit(access, { action: 'pos.create_order.approval_required', module: 'pos', recordId: order.id, newValue: { discountPercent, approvalRequestId: approval.id }, branchId });
        return Response.json({ status: 'approval_required', approvalRequestId: approval.id, order: dec(order) }, { status: 202 });
      }
    }

    // Optional immediate payment (cash/card/mobile). The permission is
    // checked BEFORE any write, so a forbidden payment cannot leave a live
    // order behind for a client retry to duplicate.
    const wantsPayment = Boolean(body.payment && Number(body.payment.amount) > 0);
    if (wantsPayment) {
      const payAccess = await requirePermission('pos.process_payment').catch(() => null);
      if (!payAccess) return Response.json({ error: 'Forbidden: missing permission pos.process_payment' }, { status: 403 });
    }

    // Order + table occupation + payment + payment status + stock deduction
    // are one transaction: a failure midway rolls everything back instead of
    // leaving a paid order without stock movements (or vice versa).
    let order, payment;
    try {
      ({ order, payment } = await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({ data: { ...orderData, status: 'CONFIRMED', items: { create: itemsData } }, include: { items: true } });
      if (orderData.tableId) await tx.diningTable.updateMany({ where: { id: orderData.tableId }, data: { status: 'OCCUPIED' } });
      let payment = null;
      if (wantsPayment) {
        const method = (['CASH', 'CARD', 'MOBILE'].includes(body.payment.method) ? body.payment.method : 'CASH') as 'CASH' | 'CARD' | 'MOBILE';
        payment = await tx.payment.create({ data: { orderId: order.id, method, amount: Number(body.payment.amount), recordedById: access.userId } });
        const ps = paymentStatusFor(totals.total, Number(payment.amount));
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: ps } });
        if (ps === 'PAID') await deductStockForOrder(tx, order.id, access.userId);
      }
      return { order, payment };
      }));
    } catch (e) {
      // Concurrent retry won the unique-key race: replay its order.
      if (idempotencyKey && (e as { code?: string })?.code === 'P2002') {
        const existing = await prisma.order.findUnique({ where: { idempotencyKey }, include: { items: true, payments: true } });
        if (existing && existing.branchId === branchId) {
          return Response.json({ order: dec(existing), payment: dec(existing.payments[existing.payments.length - 1] ?? null), idempotentReplay: true }, { status: 200 });
        }
      }
      throw e;
    }
    await audit(access, { action: 'pos.create_order', module: 'pos', recordId: order.id, newValue: { total: totals.total, discountPercent, type: orderData.type }, branchId });
    const full = await prisma.order.findUnique({ where: { id: order.id }, include: { items: true, payments: true } });
    return Response.json({ order: dec(full), payment: dec(payment) }, { status: 201 });
  } catch (e) { return handleError(e); }
}

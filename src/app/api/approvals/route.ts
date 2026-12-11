import type { Prisma } from '@prisma/client';
import { requirePermission, branchScopeWhere } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { hasPendingDuplicate, validateApprovalRequest } from '@/lib/approvals';

export async function GET() {
  try {
    const access = await requirePermission('approvals.view');
    const scope = branchScopeWhere(access) as { branchId?: { in: number[] } };
    const requests = await prisma.approvalRequest.findMany({
      // Branch viewers see only their branches' requests. Null-branch rows
      // (legacy/fabricated) are visible to all-branches users only.
      where: access.allBranches ? {} : { branchId: scope.branchId ?? { in: [] } },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    return Response.json({ requests });
  } catch (e) { return handleError(e); }
}

export async function POST(req: Request) {
  try {
    // Issue #6: creating a request requires approvals.create (previously any
    // authenticated user could fabricate requests with arbitrary payloads).
    const access = await requirePermission('approvals.create');
    const body = await req.json();
    const { action, payload, reason } = body;
    // Whitelisted action + payload record exists, is in the requester's
    // branch and in a decidable state; stored payload/branchId are derived
    // server-side from the record.
    const validated = await validateApprovalRequest(access, action, payload);
    if (!validated.ok) return Response.json({ error: validated.error }, { status: validated.status });
    if (await hasPendingDuplicate(String(action), validated.payload)) {
      return Response.json({ error: 'A pending approval request already exists for this record' }, { status: 409 });
    }
    const request = await prisma.approvalRequest.create({
      data: {
        action: String(action),
        module: String(action).split('.')[0],
        payload: validated.payload as Prisma.InputJsonValue,
        reason: reason ?? null,
        requestedById: access.userId,
        branchId: validated.branchId,
      },
    });
    await audit(access, { action: 'approvals.create', module: 'approvals', recordId: request.id, newValue: { action }, branchId: validated.branchId });
    return Response.json({ request }, { status: 201 });
  } catch (e) { return handleError(e); }
}

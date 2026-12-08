import { prisma } from './prisma';

export interface AuditInput {
  userId?: number | null;
  employeeName: string;
  action: string;
  module: string;
  recordId?: string | number | null;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  branchId?: number | null;
}

/** Append-only audit logging. There is intentionally no update/delete helper. */
export async function writeAuditLog(input: AuditInput) {
  return prisma.auditLog.create({
    data: {
      userId: input.userId ?? null,
      employeeName: input.employeeName,
      action: input.action,
      module: input.module,
      recordId: input.recordId != null ? String(input.recordId) : null,
      previousValue: (input.previousValue ?? undefined) as never,
      newValue: (input.newValue ?? undefined) as never,
      reason: input.reason ?? null,
      branchId: input.branchId ?? null,
    },
  });
}

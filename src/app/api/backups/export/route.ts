import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { scope, dec } from '@/lib/pos/server';

// Full JSON backup of the business data the app manages (scoped to the
// requester's branches). Users/password hashes are intentionally excluded.
export async function GET() {
  try {
    const access = await requirePermission('backups.create');
    const s = scope(access);
    const data = {
      exportedAt: new Date().toISOString(),
      settings: dec(await prisma.setting.findMany({ where: { OR: [{ branchId: null }, s] } })),
      categories: dec(await prisma.category.findMany({ where: { OR: [{ branchId: null }, s] } })),
      products: dec(await prisma.product.findMany({ where: { OR: [{ branchId: null }, s] } })),
      customers: dec(await prisma.customer.findMany({ where: { OR: [{ branchId: null }, s] } })),
      tables: dec(await prisma.diningTable.findMany({ where: s })),
      inventory: dec(await prisma.inventoryItem.findMany({ where: s })),
    };
    await audit(access, { action: 'backups.create', module: 'settings', newValue: { counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.length : v])) } });
    return new Response(JSON.stringify(data, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="foodies-backup.json"' } });
  } catch (e) { return handleError(e); }
}

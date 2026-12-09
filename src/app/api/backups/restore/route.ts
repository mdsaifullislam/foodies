import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId } from '@/lib/pos/server';

// Restore re-imports settings, categories, products, customers, tables and
// inventory from a backup JSON produced by /api/backups/export. Records are
// matched by name/key inside the target branch and created or updated.
// Orders, payments, users and audit logs are NOT restored (documented in README).
export async function POST(req: Request) {
  try {
    const access = await requirePermission('backups.restore');
    const data = await req.json();
    const branchId = resolveBranchId(access, data.branchId ? Number(data.branchId) : undefined);
    const counts = { settings: 0, categories: 0, products: 0, customers: 0, tables: 0, inventory: 0 };
    const catIds = new Map<number, number>();
    for (const c of data.categories ?? []) {
      const existing = await prisma.category.findFirst({ where: { name: c.name, branchId } });
      const row = existing ?? await prisma.category.create({ data: { name: c.name, branchId, sortOrder: c.sortOrder ?? 0 } });
      catIds.set(c.id, row.id); counts.categories++;
    }
    for (const p of data.products ?? []) {
      const existing = await prisma.product.findFirst({ where: { name: p.name, branchId } });
      const payload = { name: p.name, description: p.description ?? null, price: Number(p.price), cost: p.cost !== null && p.cost !== undefined ? Number(p.cost) : null, categoryId: p.categoryId ? (catIds.get(p.categoryId) ?? null) : null, branchId, isAvailable: p.isAvailable ?? true };
      if (existing) await prisma.product.update({ where: { id: existing.id }, data: payload }); else await prisma.product.create({ data: payload });
      counts.products++;
    }
    for (const cu of data.customers ?? []) {
      const existing = cu.phone ? await prisma.customer.findFirst({ where: { phone: cu.phone, branchId } }) : null;
      if (!existing) { await prisma.customer.create({ data: { name: cu.name, phone: cu.phone ?? null, email: cu.email ?? null, address: cu.address ?? null, branchId } }); counts.customers++; }
    }
    for (const t of data.tables ?? []) {
      await prisma.diningTable.upsert({ where: { branchId_name: { branchId, name: t.name } }, update: { seats: t.seats ?? 4 }, create: { name: t.name, seats: t.seats ?? 4, branchId } });
      counts.tables++;
    }
    for (const inv of data.inventory ?? []) {
      const existing = await prisma.inventoryItem.findFirst({ where: { branchId, name: inv.name } });
      if (existing) await prisma.inventoryItem.update({ where: { id: existing.id }, data: { quantity: Number(inv.quantity), reorderLevel: Number(inv.reorderLevel ?? 0), unit: inv.unit ?? 'pcs' } });
      else await prisma.inventoryItem.create({ data: { name: inv.name, unit: inv.unit ?? 'pcs', quantity: Number(inv.quantity), reorderLevel: Number(inv.reorderLevel ?? 0), branchId } });
      counts.inventory++;
    }
    for (const st of data.settings ?? []) {
      const bid = st.branchId ? branchId : null;
      const existing = await prisma.setting.findFirst({ where: { key: st.key, branchId: bid } });
      if (existing) await prisma.setting.update({ where: { id: existing.id }, data: { value: String(st.value) } }); else await prisma.setting.create({ data: { key: st.key, value: String(st.value), branchId: bid } });
      counts.settings++;
    }
    await audit(access, { action: 'backups.restore', module: 'settings', newValue: counts, branchId });
    return Response.json({ ok: true, counts });
  } catch (e) { return handleError(e); }
}

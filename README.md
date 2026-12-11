# Foodies — Restaurant POS & Management System

A Next.js 15 + TypeScript + Prisma 6 + PostgreSQL application whose core is a
**complete, database-driven RBAC (role-based access control) architecture**.
Every API route enforces permissions on the server; the frontend only hides
what the server would reject anyway.

## Run it

```bash
cp .env.example .env        # set DATABASE_URL and SESSION_SECRET
npm install
npx prisma migrate dev      # or: npx prisma db push
DEMO_MODE=true npm run db:seed   # + demo users/data (omit DEMO_MODE for production)
npm run dev
npm test                    # RBAC test suite (node:test + tsx)
npm run build
```

## Seed accounts (demo mode only — `DEMO_MODE=true` when seeding, `NEXT_PUBLIC_DEMO_MODE=true` for login chips; never in production)

Password for all demo accounts: `password` (bcrypt-hashed).

| Username | Role |
|---|---|
| superadmin | Super Admin (all permissions, all branches) |
| restaurantowner | Restaurant Owner |
| generalmanager | General Manager |
| branchmanager | Branch Manager (Main branch) |
| cashier | Cashier |
| waiter | Waiter |
| kitchenmanager | Kitchen Manager |
| kitchenstaff | Kitchen Staff |
| inventorymanager | Inventory Manager |
| accountant | Accountant |
| hrmanager | HR Manager |

Branches: `MAIN` (Dhaka) and `CTG` (Chattogram).

## RBAC architecture

- **Registry** — `src/lib/rbac/permissions.ts` is the single source of truth:
  granular `module.resource.action` keys with descriptions and module
  grouping. It is seeded into the `Permission` table; the admin matrix UI is
  generated from the database, never hardcoded per role in components.
- **Roles are data** — `Role` / `RolePermission` rows. Default templates live
  in `src/lib/rbac/defaults.ts` and are applied by the seed only; admins can
  create, edit, duplicate, activate/deactivate and delete (unused, custom
  only) roles at runtime, and assign permissions individually or per module.
- **Engine** — `src/lib/rbac/engine.ts` (pure, unit-tested):
  - *Multi-role aggregation:* effective permissions = **union** across all of
    the user's active roles.
  - *Individual overrides:* `UserPermission` GRANT adds a permission;
    **DENY always wins** — a DENY overrides role grants and individual grants.
  - *Branch access:* effective access = permission **∩** branch. A user acts
    on a branch only with `allBranches` or an explicit `UserBranch` row.
    `branchScopeWhere()` scopes list queries; an unassigned user matches
    nothing.
- **Server authorization** — `src/lib/rbac/auth.ts`: `hasPermission`,
  `requirePermission` (throws typed `AuthError`: **401** unauthenticated,
  **403** missing permission), `getUserPermissions`, `hasAnyPermission`,
  `hasAllPermissions`, `getUserBranchIds`, `requireBranchAccess`. The user is
  derived only from the verified HMAC-signed session cookie
  (`src/lib/rbac/session.ts`, 8h expiry); permissions are re-loaded from the
  DB on every request, so changes take effect immediately. Client-submitted
  user ids, role values, permission lists and branch ids are never trusted —
  branch ids are re-verified against the session user's assignments.
- **Frontend guards (UX only)** — `CanAccess` (server component),
  `PermissionGuard` / `ProtectedAction` (client, fed by `/api/auth/me`),
  `ProtectedRoute` page helper.
- **Approvals** — `ApprovalPolicy` rows configure which actions need approval,
  thresholds (e.g. discount > 10%), and the approver permission.
  `ApprovalRequest` records requester, approver, reason and decision time.
  Approvers cannot approve their own requests. Example: `POST /api/pos/orders`
  with a discount above threshold returns **202 approval_required** and parks
  the order as `PENDING_APPROVAL` instead of applying the discount.
- **Audit logs** — `src/lib/audit.ts` appends `AuditLog` rows (user, employee
  name, action, module, record id, previous/new value, branch, reason,
  timestamp) for logins (incl. failures, also in `LoginHistory`), role and
  permission changes, employee role changes, price changes, order events,
  approvals, and more. There is deliberately **no update/delete path** for
  audit logs in application code.

## Modules (all RBAC-enforced, branch-scoped)

| Module | Page | API |
|---|---|---|
| Dashboard | `/dashboard` — today's sales/orders, pending kitchen, low stock, recent orders | `GET /api/dashboard` |
| POS | `/pos` — category/search product grid, cart, dine-in table / takeaway / delivery, discount (policy threshold → approval), cash/card/mobile payment, receipt at `/pos/receipt/[id]` | `POST /api/pos/orders`, `POST /api/pos/orders/[id]/pay` |
| Orders | `/orders` — filter by status, pay, cancel, refund | `GET /api/orders`, `GET/PATCH /api/orders/[id]`, `POST /api/orders/[id]/cancel` (paid → approval), `POST /api/orders/[id]/refund` (→ approval) |
| Kitchen (KDS) | `/kitchen` — board CONFIRMED → PREPARING → READY → SERVED, auto-refresh | `GET /api/kitchen`, `PATCH /api/kitchen/[id]` (`kitchen.update_status` only) |
| Products | `/products` — categories CRUD, products CRUD, availability toggle, audited price change | `/api/categories`, `/api/products`, `/api/products/[id]/price` |
| Inventory | `/inventory` — items, low-stock, wastage, purchases create/receive (receiving adds stock) | `/api/inventory`, `/api/inventory/[id]/adjust` (approval-gated), `/api/wastage`, `/api/purchases`, `/api/purchases/[id]/receive` |
| Customers | `/customers` — CRUD + per-customer order history | `/api/customers`, `/api/customers/[id]` |
| Tables | `/tables` — CRUD + FREE/OCCUPIED/RESERVED | `/api/tables`, `/api/tables/[id]` |
| Finance | `/finance` — daily sales/expenses/net summary, expenses CRUD | `/api/finance`, `/api/expenses` |
| Reports | `/reports` — sales by day/branch, top products, orders by status, inventory status, print view | `/api/reports`, `/api/reports/export?type=sales|products|orders|inventory` (CSV, `reports.export`) |
| Settings | `/settings` — restaurant name, currency (BDT), tax %, phone, address; branch overrides via API | `/api/settings` (`settings.manage`) |
| Backups | `/settings` — JSON export download; restore re-imports settings/categories/products/customers/tables/inventory matched by name into a branch. Orders, payments, users and audit logs are NOT restored. | `/api/backups/export` (`backups.create`), `/api/backups/restore` (`backups.restore`) |
| Admin | `/admin/roles` (permission matrix), `/admin/roles/compare`, `/admin/employees`, `/admin/approvals`, `/admin/audit-logs` | `/api/roles`, `/api/employees`, `/api/approvals`, `/api/audit-logs` |

Order totals, status transitions and stock deduction are pure logic in
`src/lib/pos/logic.ts` (unit-tested in `tests/pos.test.ts`): totals are always
recomputed on the server from database prices; recipe stock is deducted when
an order becomes PAID; approved approval-requests apply their effect
(discount applied, refund executed, paid order cancelled, stock adjusted)
from the decide endpoint.

Seed data (demo only): 6 categories, 16 menu products with BDT prices,
9 tables, 4 customers, 13 inventory items with recipes, 6 orders across
statuses, 4 expenses, 2 purchases, global settings (tax 5%, currency BDT).

## Deployment (Railway + PostgreSQL)

Docker deployment following the erpGEN playbook: `Dockerfile` (Next.js
standalone), `docker-entrypoint.sh` runs `prisma migrate deploy` at boot and
seeds only when `RUN_SEED=true`, `railway.json` selects the Dockerfile
builder.

Railway setup:
1. New Railway project (e.g. `foodies`) → add a PostgreSQL service.
2. Add the app service from this GitHub repo (`main`), Dockerfile builder.
3. Service variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}` (reference
   var), `SESSION_SECRET=<generate a long random value>`, `HOSTNAME=0.0.0.0`,
   and `RUN_SEED=true` for the first deploy only.
4. Generate a public `*.up.railway.app` domain.
5. After verifying login + seeded data live, remove `RUN_SEED` and redeploy;
   data persists in the PostgreSQL service.

**Live URL:** _pending — deployment was prepared and verified locally
against a real PostgreSQL (migrate deploy + seed + production server +
end-to-end API checks), but creating the Railway project requires an
interactive Railway login (`railway login`) in Saiful's account, which had
not been completed when this was written. Once deployed, put the URL here._

Local real-database verification (2026-12-09): PostgreSQL 19 (embedded
binaries, local instance) → `prisma migrate deploy` applied
`20261209000000_init_full_pos`, seed succeeded (and re-ran idempotently),
standalone production server: login 200, dashboard stats from seeded data,
cashier POS order 201 with server-computed totals, kitchen advance 200,
kitchenstaff 403 on `/api/reports` + `/api/finance`, anonymous 401,
cashier 403 creating an order on the CTG branch (branch isolation),
20% discount → 202 approval-required, receipt page 200, CSV export 200.

## Acceptance criteria checklist

1. ✅ Every protected operation has server-side permission enforcement — all
   route handlers call `requirePermission` before business logic; 401/403 JSON.
2. ✅ Roles and permissions are manageable dynamically — `/admin/roles` matrix
   (search, select-all, per-module select/clear, unsaved-changes warning),
   duplicate/activate/delete, `/admin/roles/compare`.
3. ✅ Permission changes take effect immediately — permissions are loaded from
   the DB per request; no permission data is baked into the session token.
4. ✅ Branch-level access isolation — `UserBranch` + `requireBranchAccess` +
   scoped queries; tested for Branch A vs Branch B.
5. ✅ Sensitive actions support approval workflows — policies + requests +
   decide endpoint with approver checks and no self-approval.
6. ✅ Audit logs record all important changes — see above; viewable only with
   `audit_logs.view` at `/admin/audit-logs`.
7. ✅ Automated authorization tests pass — `npm test` covers authorized /
   unauthorized / missing permission, permission & role changes, GRANT/DENY
   overrides, branch isolation, approval thresholds and decider rules, direct
   guard access, and session expiry/tampering.

## Layout

```
prisma/schema.prisma        normalized RBAC + full POS models (Category, Order/OrderItem, Payment, Table, Customer, Inventory, Purchase, Expense, Setting)
prisma/seed.ts              registry, role templates, branches, demo users
src/lib/rbac/permissions.ts permission registry
src/lib/rbac/defaults.ts    role templates + approval policies (data)
src/lib/rbac/engine.ts      pure aggregation / branch / approval logic
src/lib/rbac/session.ts     HMAC-signed session tokens
src/lib/rbac/auth.ts        server session + requirePermission utilities
src/lib/audit.ts            append-only audit helper
src/app/api/**              all endpoints server-enforced (401/403)
src/app/admin/**            roles matrix, compare, employees, approvals, audit logs
src/components/rbac/**      CanAccess, PermissionGuard, ProtectedAction, ProtectedRoute
tests/rbac.test.ts          authorization test suite
public/images/              original repo images (also kept in images/)
```

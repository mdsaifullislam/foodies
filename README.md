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
npm run db:seed             # permissions, 11 roles, 2 branches, demo users, approval policies
npm run dev
npm test                    # RBAC test suite (node:test + tsx)
npm run build
```

## Seed accounts (password for all: `password`, bcrypt-hashed)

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
prisma/schema.prisma        normalized RBAC + Product/Order proof models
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

'use client';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

function Icon({ d, extra }: { d: string; extra?: ReactNode }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />{extra}
    </svg>
  );
}

interface NavItem { href: string; label: string; icon: ReactNode }
const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: <Icon d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /> },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/pos', label: 'POS', icon: <Icon d="M2.5 3.5h2.8l2.5 11.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20.5 7H6" extra={<><circle cx="10" cy="20" r="1.5" /><circle cx="17.5" cy="20" r="1.5" /></>} /> },
      { href: '/orders', label: 'Orders', icon: <Icon d="M8.5 6h12M8.5 12h12M8.5 18h12" extra={<><circle cx="4" cy="6" r="1.2" fill="currentColor" /><circle cx="4" cy="12" r="1.2" fill="currentColor" /><circle cx="4" cy="18" r="1.2" fill="currentColor" /></>} /> },
      { href: '/kitchen', label: 'Kitchen', icon: <Icon d="M12 2.8c.9 3.9-3.9 5.3-3.9 9.1a4.9 4.9 0 0 0 9.8 0c0-1.4-.4-2.5-1-3.6-1.1.9-1.8 1.7-2.1 3.1-.9-2.4-2.3-4.9-2.8-7.6z" /> },
    ],
  },
  {
    title: 'Manage',
    items: [
      { href: '/products', label: 'Products', icon: <Icon d="M20.6 13.4L11 3.8A2 2 0 0 0 9.6 3.2H4.5a1.3 1.3 0 0 0-1.3 1.3v5.1c0 .5.2 1 .6 1.4l9.6 9.6a2 2 0 0 0 2.8 0l4.4-4.4a2 2 0 0 0 0-2.8z" extra={<circle cx="8" cy="8" r="1.6" />} /> },
      { href: '/inventory', label: 'Inventory', icon: <Icon d="M21 8L12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" /> },
      { href: '/customers', label: 'Customers', icon: <Icon d="M2.8 20c.8-3.3 3.3-5.2 6.4-5.2s5.6 1.9 6.4 5.2M15.5 5.6a3.4 3.4 0 0 1 0 6.3M17.8 15.1c2 .6 3.4 2.2 3.9 4.9" extra={<circle cx="9.2" cy="8.2" r="3.4" />} /> },
      { href: '/tables', label: 'Tables', icon: <Icon d="M3.5 3.5h17v17h-17zM3.5 12h17M12 3.5V21" /> },
      { href: '/finance', label: 'Finance', icon: <Icon d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11z" extra={<circle cx="16.8" cy="12" r="1.4" fill="currentColor" stroke="none" />} /> },
      { href: '/reports', label: 'Reports', icon: <Icon d="M4 20V11M9.5 20V4M15 20v-6M20.5 20V8" /> },
    ],
  },
  {
    title: 'System',
    items: [
      { href: '/settings', label: 'Settings', icon: <Icon d="M4 7h9M17 7h3M4 17h3M11 17h9" extra={<><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /><path d="M4 12h16" /></>} /> },
      { href: '/admin/roles', label: 'Roles', icon: <Icon d="M12 2.5l7.5 2.8v6.1c0 4.8-3.2 8.4-7.5 10.1C7.7 19.8 4.5 16.2 4.5 11.4V5.3L12 2.5z" extra={<path d="M8.8 11.8l2.3 2.3 4.2-4.3" />} /> },
      { href: '/admin/employees', label: 'Employees', icon: <Icon d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13zM15.5 9.3h3.7M15.5 13h3.7" extra={<><circle cx="8.3" cy="10.6" r="2.1" /><path d="M5.2 17c.6-1.7 1.7-2.6 3.1-2.6s2.5.9 3.1 2.6" /></>} /> },
      { href: '/admin/approvals', label: 'Approvals', icon: <Icon d="M8.2 12.4l2.6 2.6 5-5.4" extra={<circle cx="12" cy="12" r="9" />} /> },
      { href: '/admin/audit-logs', label: 'Audit Logs', icon: <Icon d="M12 7v5.2l3.2 2" extra={<circle cx="12" cy="12" r="9" />} /> },
    ],
  },
];
const ALL = SECTIONS.flatMap((s) => s.items);

interface Me { name?: string; username?: string; roles?: string[] }

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (pathname === '/login' || pathname.startsWith('/pos/receipt/')) return;
    fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then((d) => d && setMe(d)).catch(() => {});
  }, [pathname]);
  // Login and the thermal receipt render WITHOUT the app shell — the
  // receipt page must be only the slip, so printing it can never pull
  // the sidebar/layout onto the sheet.
  if (pathname === '/login' || pathname.startsWith('/pos/receipt/')) return <>{children}</>;

  const current = ALL.find((n) => pathname === n.href || pathname.startsWith(n.href + '/'));
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const displayName = me?.name || me?.username || 'Signed in';
  const initials = displayName.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('') || 'F';
  const roleLabel = (me?.roles?.[0] ?? '').replace(/-/g, ' ');

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/login';
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <a href="/dashboard" className="brand">
          <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="#d96f1e" /><path d="M12 4.2c.7 3-3 4.1-3 7a3.8 3.8 0 0 0 7.6 0c0-1.1-.3-1.9-.8-2.8-.8.7-1.4 1.3-1.6 2.4-.7-1.9-1.8-3.8-2.2-5.9z" fill="#fff" /></svg>
          <span>Foodies<small>RESTAURANT POS</small></span>
        </a>
        <nav>
          {SECTIONS.map((sec) => (
            <div key={sec.title} style={{ display: 'contents' }}>
              <div className="navSection">{sec.title}</div>
              {sec.items.map((n) => (
                <a key={n.href} href={n.href} className={`navLink${pathname === n.href || pathname.startsWith(n.href + '/') ? ' active' : ''}`}>
                  {n.icon}<span>{n.label}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sideUser">
          <div className="userCard">
            <span className="avatar">{initials}</span>
            <span>
              <span className="uname" style={{ display: 'block' }}>{displayName}</span>
              {roleLabel && <span className="urole" style={{ display: 'block' }}>{roleLabel}</span>}
            </span>
            <button className="logoutBtn" onClick={logout} title="Sign out">Logout</button>
          </div>
          <div className="sideNote">Server-side RBAC on every page.<br />Data scoped to your branches.</div>
        </div>
      </aside>
      <div className="main">
        <header className="mainTop">
          <span className="mtTitle">{current?.label ?? 'Foodies'}</span>
          <span className="mtMeta"><span className="liveDot" aria-hidden="true" /> {today}</span>
          {/* The sidebar user card (with Logout) is hidden at <=860px, so
              small screens get a compact logout here instead. CSS shows
              this only in that breakpoint. */}
          <button className="mobileLogout" onClick={logout} title="Sign out">Logout</button>
        </header>
        <main className="container">{children}</main>
      </div>
    </div>
  );
}

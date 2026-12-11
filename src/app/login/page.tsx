'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const DEMO = ['superadmin', 'restaurantowner', 'generalmanager', 'branchmanager', 'cashier', 'waiter', 'kitchenmanager', 'kitchenstaff', 'inventorymanager', 'accountant', 'hrmanager'];
// Demo accounts are only advertised when explicitly enabled (local/demo
// deployments). Never set NEXT_PUBLIC_DEMO_MODE=true in production.
const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState(DEMO_MODE ? 'superadmin' : '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      if (res.ok) router.push('/dashboard'); else setError((await res.json()).error ?? 'Login failed');
    } finally { setBusy(false); }
  }
  return (
    <div className="authShell">
      <div className="loginCard">
        <div className="loginHero">
          <img src="/images/hero.png" alt="Fresh cooking at Foodies" />
          <div className="heroCaption">Foodies Restaurant<br /><span style={{ fontSize: 14, fontWeight: 500, opacity: 0.9 }}>POS &amp; Management System</span></div>
        </div>
        <div className="loginForm">
          <h1>Welcome back</h1>
          <p className="muted" style={{ marginTop: 0 }}>Sign in with your employee account. Access is role-based and branch-scoped.</p>
          <form onSubmit={submit}>
            <label>Username</label><input value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" />
            <label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            {error && <p className="alertError" role="alert">{error}</p>}
            <p><button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></p>
          </form>
          {DEMO_MODE && (
            <div style={{ borderTop: '1px solid var(--line)', marginTop: 22, paddingTop: 14 }}>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>Demo accounts — tap one to fill it in, password <code>password</code>:</p>
              <div className="demoChips">
                {DEMO.map((u) => <button key={u} type="button" className={username === u ? 'on' : ''} onClick={() => setUsername(u)}>{u}</button>)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

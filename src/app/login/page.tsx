'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('superadmin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError('');
    const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
    if (res.ok) router.push('/dashboard'); else setError((await res.json()).error ?? 'Login failed');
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
            {error && <p className="dirty">{error}</p>}
            <p><button type="submit">Sign in</button></p>
          </form>
          <p className="muted" style={{ fontSize: 13 }}>Demo accounts: superadmin, restaurantowner, generalmanager, branchmanager, cashier, waiter, kitchenmanager, kitchenstaff, inventorymanager, accountant, hrmanager — password <code>password</code>.</p>
        </div>
      </div>
    </div>
  );
}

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
    <div className="card" style={{ maxWidth: 420, margin: '48px auto' }}>
      <img src="/images/hero.png" alt="Foodies" style={{ width: '100%', borderRadius: 8, maxHeight: 220, objectFit: 'cover' }} />
      <h1>Foodies — Sign in</h1>
      <p className="muted">Demo accounts: superadmin, restaurantowner, generalmanager, branchmanager, cashier, waiter, kitchenmanager, kitchenstaff, inventorymanager, accountant, hrmanager — password <code>password</code>.</p>
      <form onSubmit={submit}>
        <label>Username</label><input value={username} onChange={(e) => setUsername(e.target.value)} required style={{ width: '100%' }} />
        <label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ width: '100%' }} />
        {error && <p className="dirty">{error}</p>}
        <p><button type="submit" style={{ width: '100%' }}>Sign in</button></p>
      </form>
    </div>
  );
}

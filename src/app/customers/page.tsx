'use client';
import { useEffect, useState } from 'react';
interface Customer { id: number; name: string; phone?: string | null; email?: string | null; address?: string | null }
interface CustDetail extends Customer { orders: { id: number; total: number; status: string; createdAt: string }[] }
export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [detail, setDetail] = useState<CustDetail | null>(null);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '' });
  function load() { fetch('/api/customers').then((r) => r.json()).then((d) => setCustomers(d.customers ?? [])); }
  useEffect(load, []);
  async function create() { const r = await fetch('/api/customers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); const d = await r.json(); setMsg(r.ok ? 'Customer created.' : d.error); if (r.ok) setForm({ name: '', phone: '', email: '', address: '' }); load(); }
  async function view(c: Customer) { const r = await fetch(`/api/customers/${c.id}`); const d = await r.json(); if (r.ok) setDetail(d.customer); else setMsg(d.error); }
  async function del(c: Customer) { if (!confirm(`Delete ${c.name}?`)) return; const r = await fetch(`/api/customers/${c.id}`, { method: 'DELETE' }); if (!r.ok) setMsg((await r.json()).error); load(); }
  return (<div><h1>Customers</h1>{msg && <p className="notice">{msg}</p>}
    <div className="card"><div className="row"><input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /><input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /><input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /><button onClick={create}>Add customer</button></div></div>
    <div className="card"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Address</th><th>Actions</th></tr></thead><tbody>{customers.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.phone ?? '—'}</td><td>{c.email ?? '—'}</td><td>{c.address ?? '—'}</td><td><span className="row"><button className="secondary" onClick={() => view(c)}>History</button><button className="danger" onClick={() => del(c)}>Delete</button></span></td></tr>)}</tbody></table></div>
    {detail && <div className="card"><h3>{detail.name} — order history</h3>{detail.orders.length === 0 ? <p className="muted">No orders yet.</p> : <table><thead><tr><th>#</th><th>When</th><th>Total ৳</th><th>Status</th></tr></thead><tbody>{detail.orders.map((o) => <tr key={o.id}><td>{o.id}</td><td>{new Date(o.createdAt).toLocaleString()}</td><td>{Number(o.total).toLocaleString()}</td><td>{o.status}</td></tr>)}</tbody></table>}</div>}</div>);
}

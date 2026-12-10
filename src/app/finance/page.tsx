'use client';
import { useEffect, useState } from 'react';
interface Expense { id: number; title: string; category: string; amount: number; spentAt: string; note?: string | null }
interface Day { date: string; sales: number; expenses: number; net: number }
export default function FinancePage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [daily, setDaily] = useState<Day[]>([]);
  const [summary, setSummary] = useState<{ totalSales: number; totalExpenses: number; net: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ title: '', category: 'General', amount: '', note: '' });
  function load() {
    fetch('/api/expenses').then(async (r) => { const d = await r.json(); if (r.ok) setExpenses(d.expenses); else setMsg(d.error); });
    fetch('/api/finance?days=30').then(async (r) => { const d = await r.json(); if (r.ok) { setDaily(d.daily); setSummary(d.summary); } });
  }
  useEffect(load, []);
  async function create() { const r = await fetch('/api/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, amount: Number(form.amount) }) }); const d = await r.json(); setMsg(r.ok ? 'Expense added.' : d.error); load(); }
  async function del(e: Expense) { if (!confirm(`Delete expense "${e.title}"?`)) return; const r = await fetch(`/api/expenses/${e.id}`, { method: 'DELETE' }); if (!r.ok) setMsg((await r.json()).error); load(); }
  return (<div><h1>Finance &amp; Expenses</h1>{msg && <p className="notice">{msg}</p>}
    {summary && <div className="grid"><div className="card stat"><span>Sales (30d, paid)</span><strong>৳{summary.totalSales.toLocaleString()}</strong></div><div className="card stat"><span>Expenses (30d)</span><strong>৳{summary.totalExpenses.toLocaleString()}</strong></div><div className="card stat"><span>Net</span><strong>৳{summary.net.toLocaleString()}</strong></div></div>}
    <div className="card"><h3>Daily summary</h3><table><thead><tr><th>Date</th><th>Sales ৳</th><th>Expenses ৳</th><th>Net ৳</th></tr></thead><tbody>{daily.map((d) => <tr key={d.date}><td>{d.date}</td><td>{d.sales.toLocaleString()}</td><td>{d.expenses.toLocaleString()}</td><td>{d.net.toLocaleString()}</td></tr>)}</tbody></table></div>
    <div className="card"><h3>Expenses</h3><div className="row"><input placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /><input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /><input placeholder="Amount ৳" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /><input placeholder="Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /><button onClick={create}>Add expense</button></div>
    <table><thead><tr><th>When</th><th>Title</th><th>Category</th><th>Amount ৳</th><th></th></tr></thead><tbody>{expenses.map((e) => <tr key={e.id}><td>{new Date(e.spentAt).toLocaleDateString()}</td><td>{e.title}<br /><small>{e.note ?? ''}</small></td><td>{e.category}</td><td>{Number(e.amount).toLocaleString()}</td><td><button className="danger" onClick={() => del(e)}>Delete</button></td></tr>)}</tbody></table></div></div>);
}

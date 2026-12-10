'use client';
import { useEffect, useState } from 'react';
interface Branch { id: number; name: string; code: string }
interface Tbl { id: number; name: string; seats: number; status: string; branchId: number }
export default function TablesPage() {
  const [tables, setTables] = useState<Tbl[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ name: '', seats: '4', branchId: '' });
  function load() { fetch('/api/tables').then((r) => r.json()).then((d) => setTables(d.tables ?? [])); fetch('/api/branches').then((r) => r.json()).then((d) => setBranches(d.branches ?? [])); }
  useEffect(load, []);
  async function create() { const r = await fetch('/api/tables', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.name, seats: Number(form.seats), branchId: form.branchId ? Number(form.branchId) : undefined }) }); const d = await r.json(); setMsg(r.ok ? 'Table created.' : d.error); load(); }
  async function setStatus(t: Tbl, status: string) { const r = await fetch(`/api/tables/${t.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }); if (!r.ok) setMsg((await r.json()).error); load(); }
  async function del(t: Tbl) { if (!confirm(`Delete table ${t.name}?`)) return; const r = await fetch(`/api/tables/${t.id}`, { method: 'DELETE' }); if (!r.ok) setMsg((await r.json()).error); load(); }
  const branchName = (id: number) => branches.find((b) => b.id === id)?.code ?? id;
  return (<div><h1>Dining Tables</h1>{msg && <p className="notice">{msg}</p>}
    <div className="card"><div className="row"><input placeholder="Table name (e.g. T7)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="Seats" type="number" value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} /><select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}><option value="">My first branch</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select><button onClick={create}>Add table</button></div></div>
    <div className="grid">{tables.map((t) => <div key={t.id} className="card"><h3>{t.name} · {branchName(t.branchId)}</h3><p>{t.seats} seats — <span className={`badge ${t.status}`}>{t.status}</span></p><div className="row">{['FREE', 'OCCUPIED', 'RESERVED'].map((s) => <button key={s} className="secondary" onClick={() => setStatus(t, s)}>{s}</button>)}<button className="danger" onClick={() => del(t)}>Delete</button></div></div>)}</div></div>);
}

'use client';
import { useEffect, useState } from 'react';
interface Role { id: number; name: string }
export default function ComparePage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [a, setA] = useState<number>(0); const [b, setB] = useState<number>(0);
  const [pa, setPa] = useState<Set<string>>(new Set()); const [pb, setPb] = useState<Set<string>>(new Set());
  const [all, setAll] = useState<string[]>([]);
  useEffect(() => { fetch('/api/roles').then((r) => r.json()).then((d) => setRoles(d.roles ?? [])); fetch('/api/permissions').then((r) => r.json()).then((d) => setAll((d.permissions ?? []).map((x: { key: string }) => x.key))); }, []);
  useEffect(() => { if (a) fetch(`/api/roles/${a}/permissions`).then((r) => r.json()).then((d) => setPa(new Set(d.permissions ?? []))); }, [a]);
  useEffect(() => { if (b) fetch(`/api/roles/${b}/permissions`).then((r) => r.json()).then((d) => setPb(new Set(d.permissions ?? []))); }, [b]);
  return (<div><h1>Role Comparison</h1><div className="card"><div className="row">
    <select value={a} onChange={(e) => setA(Number(e.target.value))}><option value={0}>Select role A</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
    <select value={b} onChange={(e) => setB(Number(e.target.value))}><option value={0}>Select role B</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
    <table><thead><tr><th>Permission</th><th>Role A</th><th>Role B</th><th>Diff</th></tr></thead><tbody>
      {all.map((k) => <tr key={k}><td><code>{k}</code></td><td>{pa.has(k) ? '✓' : '—'}</td><td>{pb.has(k) ? '✓' : '—'}</td><td>{pa.has(k) !== pb.has(k) ? 'differs' : ''}</td></tr>)}
    </tbody></table></div></div>);
}

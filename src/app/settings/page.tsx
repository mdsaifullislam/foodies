'use client';
import { useEffect, useRef, useState } from 'react';
interface Setting { id: number; key: string; value: string; branchId?: number | null }
const FIELDS: [string, string][] = [['restaurant_name', 'Restaurant name'], ['currency', 'Currency'], ['tax_percent', 'Tax %'], ['phone', 'Phone'], ['address', 'Address']];
export default function SettingsPage() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  function load() { fetch('/api/settings').then(async (r) => { const d = await r.json(); if (!r.ok) { setMsg(d.error); return; } setSettings(d.settings); const v: Record<string, string> = {}; for (const s of d.settings as Setting[]) if (s.branchId === null) v[s.key] = s.value; setValues((prev) => ({ ...Object.fromEntries(FIELDS.map(([k]) => [k, v[k] ?? (k === 'currency' ? 'BDT' : k === 'tax_percent' ? '5' : '')])), ...prev })); }); }
  useEffect(load, []);
  async function save() {
    for (const [key] of FIELDS) {
      const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value: values[key] ?? '' }) });
      if (!r.ok) { setMsg((await r.json()).error); return; }
    }
    setMsg('Settings saved.'); load();
  }
  async function restore(file: File) {
    const data = JSON.parse(await file.text());
    const r = await fetch('/api/backups/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const d = await r.json();
    setMsg(r.ok ? `Restore complete: ${JSON.stringify(d.counts)}` : d.error);
  }
  return (<div><h1>Settings &amp; Backups</h1>{msg && <p className="notice">{msg}</p>}
    <div className="card"><h3>Restaurant settings (global)</h3>
      {FIELDS.map(([key, label]) => <div key={key}><label>{label}</label><input value={values[key] ?? ''} onChange={(e) => setValues({ ...values, [key]: e.target.value })} /></div>)}
      <p><button onClick={save}>Save settings</button></p>
      <p className="muted">Branch-specific settings saved via the API override globals for that branch. Tax % is used by the POS when creating orders.</p></div>
    <div className="card"><h3>Backups</h3>
      <p><a className="btn" href="/api/backups/export">Download JSON backup</a></p>
      <p className="muted">Backup covers settings, categories, products, customers, tables and inventory for your branches. It does not include users, password hashes, orders or audit logs.</p>
      <label>Restore from a backup file (requires backups.restore — Super Admin)</label>
      <input type="file" accept="application/json" ref={fileRef} onChange={(e) => { const f = e.target.files?.[0]; if (f && confirm('Restore this backup into your first branch? Existing records matched by name will be updated.')) restore(f); }} />
    </div>
    <div className="card"><h3>All settings rows</h3><table><thead><tr><th>Key</th><th>Value</th><th>Branch</th></tr></thead><tbody>{settings.map((s) => <tr key={s.id}><td>{s.key}</td><td>{s.value}</td><td>{s.branchId ?? 'global'}</td></tr>)}</tbody></table></div></div>);
}

'use client';
import { useEffect, useMemo, useState } from 'react';

interface Perm { id: number; key: string; module: string; action: string; description: string }
interface Role { id: number; name: string; slug: string; description?: string | null; isBuiltIn: boolean; isActive: boolean; _count?: { userRoles: number; rolePermissions: number } }

export default function RolesPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [perms, setPerms] = useState<Perm[]>([]);
  const [roleId, setRoleId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const dirty = useMemo(() => selected.size !== saved.size || [...selected].some((k) => !saved.has(k)), [selected, saved]);

  useEffect(() => {
    fetch('/api/roles').then((r) => r.json()).then((d) => { setRoles(d.roles ?? []); if (d.roles?.[0]) setRoleId(d.roles[0].id); }).catch(() => setMsg('Failed to load roles (403 if your role lacks roles.view)'));
    fetch('/api/permissions').then((r) => r.json()).then((d) => setPerms(d.permissions ?? []));
  }, []);
  useEffect(() => {
    if (!roleId) return;
    fetch(`/api/roles/${roleId}/permissions`).then((r) => r.json()).then((d) => { const s = new Set<string>(d.permissions ?? []); setSelected(s); setSaved(new Set(s)); });
  }, [roleId]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const byModule = useMemo(() => {
    const out: Record<string, Perm[]> = {};
    for (const perm of perms) if (!search || perm.key.includes(search) || perm.description.toLowerCase().includes(search.toLowerCase())) (out[perm.module] ??= []).push(perm);
    return out;
  }, [perms, search]);

  function toggle(key: string, on: boolean) { setSelected((prev) => { const n = new Set(prev); if (on) n.add(key); else n.delete(key); return n; }); }
  function moduleToggle(module: string, on: boolean) { setSelected((prev) => { const n = new Set(prev); for (const perm of perms.filter((x) => x.module === module)) { if (on) n.add(perm.key); else n.delete(perm.key); } return n; }); }

  async function save() {
    if (!roleId) return;
    const res = await fetch(`/api/roles/${roleId}/permissions`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ permissions: [...selected] }) });
    if (res.ok) { setSaved(new Set(selected)); setMsg('Saved. Changes take effect immediately (permissions are loaded fresh per request).'); } else setMsg(`Save failed: ${(await res.json()).error}`);
  }
  async function duplicate() { if (roleId) { const r = await fetch(`/api/roles/${roleId}/duplicate`, { method: 'POST' }); if (r.ok) location.reload(); else setMsg((await r.json()).error); } }
  async function remove() { if (roleId && confirm('Delete this role? Only unused custom roles can be deleted.')) { const r = await fetch(`/api/roles/${roleId}`, { method: 'DELETE' }); if (r.ok) location.reload(); else setMsg((await r.json()).error); } }
  async function toggleActive() { const role = roles.find((r) => r.id === roleId); if (!role) return; const r = await fetch(`/api/roles/${roleId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: !role.isActive }) }); if (r.ok) location.reload(); else setMsg((await r.json()).error); }
  async function createRole() { const name = prompt('New role name'); if (!name) return; const r = await fetch('/api/roles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); if (r.ok) location.reload(); else setMsg((await r.json()).error); }

  const role = roles.find((r) => r.id === roleId);
  return (
    <div>
      <h1>Roles &amp; Permission Matrix {dirty && <span className="dirty">• Unsaved changes</span>}</h1>
      <div className="card">
        <div className="row">
          <select value={roleId ?? ''} onChange={(e) => { if (dirty && !confirm('You have unsaved changes. Switch role anyway?')) return; setRoleId(Number(e.target.value)); }}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({r._count?.userRoles ?? 0} employees)</option>)}
          </select>
          <input placeholder="Search permissions…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button onClick={() => setSelected(new Set(perms.map((x) => x.key)))}>Select all permissions</button>
          <button className="secondary" onClick={createRole}>Create role</button>
          <button className="secondary" onClick={duplicate}>Duplicate role</button>
          <button className="secondary" onClick={toggleActive}>{role?.isActive ? 'Deactivate' : 'Activate'} role</button>
          <button className="danger" onClick={remove}>Delete role</button>
          <a className="btn secondary" href="/admin/roles/compare">Compare roles</a>
        </div>
        {role && <p className="muted">{role.description} {role.isBuiltIn ? '• Built-in template (editable)' : '• Custom role'}</p>}
        {msg && <p>{msg}</p>}
      </div>
      {Object.entries(byModule).map(([module, list]) => (
        <div className="card" key={module}>
          <div className="row"><h3 style={{ textTransform: 'capitalize', margin: 0 }}>{module}</h3>
            <button className="secondary" onClick={() => moduleToggle(module, true)}>Select all in module</button>
            <button className="secondary" onClick={() => moduleToggle(module, false)}>Clear module</button></div>
          <table><thead><tr><th>Permission</th><th>Description</th><th>Granted</th></tr></thead>
            <tbody>{list.map((perm) => <tr key={perm.key}><td><code>{perm.key}</code></td><td>{perm.description}</td><td><input type="checkbox" checked={selected.has(perm.key)} onChange={(e) => toggle(perm.key, e.target.checked)} /></td></tr>)}</tbody></table>
        </div>
      ))}
      <p><button onClick={save} disabled={!dirty}>Save changes</button> {dirty && <span className="dirty">You have unsaved changes — they will be lost if you leave.</span>}</p>
    </div>
  );
}

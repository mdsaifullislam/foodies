'use client';
import { useEffect, useState } from 'react';
interface Emp { id: number; firstName: string; lastName: string; isActive: boolean; branch?: { name: string } | null; user: { username: string; isActive: boolean; allBranches: boolean; userRoles: { role: { id: number; name: string } }[]; userBranches: { branchId: number }[] } }
interface Role { id: number; name: string }
export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Emp[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { fetch('/api/employees').then((r) => r.json()).then((d) => setEmployees(d.employees ?? [])).catch(() => setMsg('Failed to load (employees.manage required)')); fetch('/api/roles').then((r) => r.json()).then((d) => setRoles(d.roles ?? [])); }, []);
  async function patch(id: number, body: unknown) { const r = await fetch(`/api/employees/${id}/role`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); setMsg(r.ok ? 'Saved — takes effect on the employee’s next request.' : (await r.json()).error); if (r.ok) setTimeout(() => location.reload(), 600); }
  return (<div><h1>Employees</h1>{msg && <p>{msg}</p>}<div className="card"><table>
    <thead><tr><th>Employee</th><th>Username</th><th>Role</th><th>Branches</th><th>All branches</th><th>Active</th></tr></thead>
    <tbody>{employees.map((e) => <tr key={e.id}><td>{e.firstName} {e.lastName}</td><td>{e.user.username}</td>
      <td><select defaultValue={e.user.userRoles[0]?.role.id ?? ''} onChange={(ev) => patch(e.id, { roleIds: [Number(ev.target.value)] })}><option value="">—</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></td>
      <td>{e.user.allBranches ? 'All' : e.user.userBranches.map((b) => b.branchId).join(', ') || e.branch?.name || '—'} <input style={{ width: 90 }} placeholder="IDs e.g. 1,2" onBlur={(ev) => { if (ev.target.value) patch(e.id, { branchIds: ev.target.value.split(',').map((x) => Number(x.trim())).filter(Boolean) }); }} /></td>
      <td><input type="checkbox" defaultChecked={e.user.allBranches} onChange={(ev) => patch(e.id, { allBranches: ev.target.checked })} /></td>
      <td><input type="checkbox" defaultChecked={e.user.isActive} onChange={(ev) => patch(e.id, { isActive: ev.target.checked })} /></td></tr>)}</tbody></table></div></div>);
}

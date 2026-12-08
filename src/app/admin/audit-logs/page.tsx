'use client';
import { useEffect, useState } from 'react';
interface Log { id: number; employeeName: string; action: string; module: string; recordId?: string | null; reason?: string | null; branchId?: number | null; createdAt: string; previousValue?: unknown; newValue?: unknown }
export default function AuditLogsPage() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { fetch('/api/audit-logs').then(async (r) => { if (!r.ok) { setMsg((await r.json()).error); return; } setLogs((await r.json()).logs ?? []); }); }, []);
  return (<div><h1>Audit Logs</h1><p className="muted">Append-only. There is no edit or delete operation for audit logs in the application.</p>{msg && <p className="dirty">{msg}</p>}
    <div className="card"><table><thead><tr><th>When</th><th>Employee</th><th>Action</th><th>Module</th><th>Record</th><th>Branch</th><th>Previous → New</th></tr></thead>
    <tbody>{logs.map((l) => <tr key={l.id}><td>{new Date(l.createdAt).toLocaleString()}</td><td>{l.employeeName}</td><td><code>{l.action}</code></td><td>{l.module}</td><td>{l.recordId ?? '—'}</td><td>{l.branchId ?? '—'}</td><td><small>{JSON.stringify(l.previousValue ?? '')} → {JSON.stringify(l.newValue ?? '')}</small></td></tr>)}</tbody></table></div></div>);
}

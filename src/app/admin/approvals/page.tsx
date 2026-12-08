'use client';
import { useEffect, useState } from 'react';
interface Req { id: number; action: string; module: string; status: string; reason?: string | null; payload: unknown; requestedById: number; branchId?: number | null; createdAt: string }
export default function ApprovalsPage() {
  const [requests, setRequests] = useState<Req[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { fetch('/api/approvals').then(async (r) => { if (!r.ok) { setMsg((await r.json()).error); return; } setRequests((await r.json()).requests ?? []); }); }, []);
  async function decide(id: number, decision: string) { const reason = prompt('Reason for this decision (optional)') ?? undefined; const r = await fetch(`/api/approvals/${id}/decide`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision, reason }) }); setMsg(r.ok ? `Request ${decision.toLowerCase()}.` : (await r.json()).error); if (r.ok) setTimeout(() => location.reload(), 500); }
  return (<div><h1>Approval Requests</h1>{msg && <p>{msg}</p>}<div className="card"><table><thead><tr><th>When</th><th>Action</th><th>Payload</th><th>Requested by</th><th>Branch</th><th>Status</th><th>Decide</th></tr></thead>
    <tbody>{requests.map((q) => <tr key={q.id}><td>{new Date(q.createdAt).toLocaleString()}</td><td><code>{q.action}</code><br /><small>{q.reason ?? ''}</small></td><td><small>{JSON.stringify(q.payload)}</small></td><td>user #{q.requestedById}</td><td>{q.branchId ?? '—'}</td><td>{q.status}</td>
    <td>{q.status === 'PENDING' && <span className="row"><button onClick={() => decide(q.id, 'APPROVED')}>Approve</button><button className="danger" onClick={() => decide(q.id, 'REJECTED')}>Reject</button></span>}</td></tr>)}</tbody></table></div></div>);
}

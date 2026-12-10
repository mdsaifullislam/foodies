'use client';
import { useCallback, useEffect, useState } from 'react';
interface Order { id: number; type: string; status: string; paymentStatus: string; total: number; discountPercent: number; createdAt: string; items: { name: string; quantity: number }[]; table?: { name: string } | null; customer?: { name: string } | null }
const STATUSES = ['', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED', 'PAID', 'CANCELLED', 'REFUNDED', 'PENDING_APPROVAL'];
export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { fetch(`/api/orders${status ? `?status=${status}` : ''}`).then(async (r) => { const d = await r.json(); if (!r.ok) { setMsg(d.error); return; } setOrders(d.orders); }); }, [status]);
  useEffect(load, [load]);
  async function act(id: number, kind: 'cancel' | 'refund') {
    const reason = prompt(`Reason for ${kind} (optional)`) ?? undefined;
    const r = await fetch(`/api/orders/${id}/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
    const d = await r.json();
    setMsg(r.status === 202 ? `Approval required — request #${d.approvalRequestId} created for a manager.` : r.ok ? `Order ${kind === 'cancel' ? 'cancelled' : 'refunded'}.` : d.error);
    load();
  }
  async function pay(id: number) {
    const amount = prompt('Payment amount (BDT)'); if (!amount) return;
    const method = prompt('Method: CASH, CARD or MOBILE', 'CASH') ?? 'CASH';
    const r = await fetch(`/api/pos/orders/${id}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: Number(amount), method }) });
    const d = await r.json(); setMsg(r.ok ? 'Payment recorded.' : d.error); load();
  }
  return (<div><h1>Orders</h1>{msg && <p className="notice">{msg}</p>}
    <div className="row"><label>Status</label><select value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{s || 'All'}</option>)}</select><button className="secondary" onClick={load}>Refresh</button></div>
    <div className="card"><table><thead><tr><th>#</th><th>When</th><th>Type</th><th>Items</th><th>Total ৳</th><th>Status</th><th>Payment</th><th>Actions</th></tr></thead>
    <tbody>{orders.map((o) => <tr key={o.id}><td>{o.id}</td><td>{new Date(o.createdAt).toLocaleString()}</td><td>{o.type}{o.table ? ` · ${o.table.name}` : ''}{o.customer ? ` · ${o.customer.name}` : ''}</td><td>{o.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</td><td>{Number(o.total).toLocaleString()}</td><td><span className={`badge ${o.status}`}>{o.status}</span></td><td><span className={`badge ${o.paymentStatus}`}>{o.paymentStatus}</span></td>
      <td><span className="row">{o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED' && <button className="secondary" onClick={() => pay(o.id)}>Pay</button>}{!['CANCELLED', 'REFUNDED'].includes(o.status) && <button className="secondary" onClick={() => act(o.id, 'cancel')}>Cancel</button>}{o.paymentStatus === 'PAID' && <button className="danger" onClick={() => act(o.id, 'refund')}>Refund</button>}<a href={`/pos/receipt/${o.id}`} target="_blank">Receipt</a></span></td></tr>)}</tbody></table></div></div>);
}

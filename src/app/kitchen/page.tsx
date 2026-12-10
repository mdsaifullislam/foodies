'use client';
import { useCallback, useEffect, useState } from 'react';
interface KOrder { id: number; status: string; type: string; createdAt: string; items: { name: string; quantity: number }[]; table?: { name: string } | null }
const COLS = ['CONFIRMED', 'PREPARING', 'READY'] as const;
const NEXT: Record<string, string> = { CONFIRMED: 'PREPARING', PREPARING: 'READY', READY: 'SERVED' };
export default function KitchenPage() {
  const [orders, setOrders] = useState<KOrder[]>([]);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { fetch('/api/kitchen').then(async (r) => { const d = await r.json(); if (!r.ok) { setMsg(d.error); return; } setOrders(d.orders); }); }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  async function advance(o: KOrder) {
    const r = await fetch(`/api/kitchen/${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: NEXT[o.status] }) });
    const d = await r.json(); if (!r.ok) setMsg(d.error); load();
  }
  return (<div><h1>Kitchen Display</h1>{msg && <p className="notice">{msg}</p>}<button className="secondary" onClick={load}>Refresh</button>
    <div className="kdsCols">{COLS.map((col) => <div key={col} className={`card kdsCol kds-${col}`}><h3>{col} <span className={`badge ${col}`}>{orders.filter((o) => o.status === col).length}</span></h3>
      {orders.filter((o) => o.status === col).map((o) => <div key={o.id} className="kdsCard"><strong>#{o.id}</strong> · {o.type}{o.table ? ` · Table ${o.table.name}` : ''}<br /><small>{new Date(o.createdAt).toLocaleTimeString()}</small><ul>{o.items.map((i, ix) => <li key={ix}>{i.name} ×{i.quantity}</li>)}</ul><button onClick={() => advance(o)}>Move to {NEXT[o.status]}</button></div>)}
      {orders.filter((o) => o.status === col).length === 0 && <p className="muted">No orders</p>}</div>)}</div></div>);
}

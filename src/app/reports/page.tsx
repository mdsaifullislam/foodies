'use client';
import { useEffect, useState } from 'react';
interface Report { salesByDay: { date: string; sales: number }[]; salesByBranch: { branch: string; sales: number }[]; ordersByStatus: { status: string; count: number }[]; topProducts: { name: string; qty: number; revenue: number }[]; inventory: { name: string; quantity: number; unit: string; lowStock: boolean }[] }
export default function ReportsPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { fetch('/api/reports').then(async (r) => { const d = await r.json(); if (!r.ok) { setMsg(d.error); return; } setReport(d.report); }); }, []);
  if (!report) return <div><h1>Reports</h1><p className="card">{msg || 'Loading…'}</p></div>;
  const maxSales = Math.max(1, ...report.salesByDay.map((d) => d.sales));
  return (<div><h1>Reports <small className="muted">(last 30 days, your branches)</small></h1>
    <div className="row noPrint">{['sales', 'products', 'orders', 'inventory'].map((t) => <a key={t} className="btn secondary" href={`/api/reports/export?type=${t}`}>Export {t} CSV</a>)}<button onClick={() => window.print()}>Print report</button></div>
    <div className="card"><h3>Sales by day</h3>{report.salesByDay.map((d) => <div key={d.date} className="barRow"><span>{d.date}</span><div className="bar" style={{ width: `${(d.sales / maxSales) * 100}%` }} /><strong>৳{d.sales.toLocaleString()}</strong></div>)}{report.salesByDay.length === 0 && <p className="muted">No paid sales in the period.</p>}</div>
    <div className="grid">
      <div className="card"><h3>Sales by branch</h3><table><tbody>{report.salesByBranch.map((b) => <tr key={b.branch}><td>{b.branch}</td><td>৳{b.sales.toLocaleString()}</td></tr>)}</tbody></table></div>
      <div className="card"><h3>Orders by status</h3><table><tbody>{report.ordersByStatus.map((s) => <tr key={s.status}><td>{s.status}</td><td>{s.count}</td></tr>)}</tbody></table></div>
    </div>
    <div className="card"><h3>Top products</h3><table><thead><tr><th>Product</th><th>Qty sold</th><th>Revenue ৳</th></tr></thead><tbody>{report.topProducts.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.qty}</td><td>{p.revenue.toLocaleString()}</td></tr>)}</tbody></table></div>
    <div className="card"><h3>Inventory status</h3><table><thead><tr><th>Item</th><th>Qty</th><th>Status</th></tr></thead><tbody>{report.inventory.map((i) => <tr key={i.name}><td>{i.name}</td><td>{i.quantity} {i.unit}</td><td>{i.lowStock ? <strong className="dirty">LOW</strong> : 'OK'}</td></tr>)}</tbody></table></div></div>);
}

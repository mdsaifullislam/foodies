'use client';
import { useEffect, useMemo, useState } from 'react';
interface Product { id: number; name: string; price: number; categoryId?: number | null; isAvailable: boolean }
interface Category { id: number; name: string }
interface Branch { id: number; name: string; code: string }
interface DiningTable { id: number; name: string; status: string; branchId: number }
interface Customer { id: number; name: string }
interface CartLine { product: Product; qty: number }

export default function PosPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cat, setCat] = useState<number | 0>(0);
  const [q, setQ] = useState('');
  const [branchId, setBranchId] = useState<number | 0>(0);
  const [type, setType] = useState('DINE_IN');
  const [tableId, setTableId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [discount, setDiscount] = useState(0);
  const [method, setMethod] = useState('CASH');
  const [payNow, setPayNow] = useState(true);
  const [msg, setMsg] = useState('');
  const [lastOrder, setLastOrder] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/products').then((r) => r.json()).then((d) => setProducts(d.products ?? []));
    fetch('/api/categories').then((r) => r.json()).then((d) => setCategories(d.categories ?? []));
    fetch('/api/branches').then((r) => r.json()).then((d) => { setBranches(d.branches ?? []); if (d.branches?.[0]) setBranchId(d.branches[0].id); });
    fetch('/api/tables').then((r) => r.json()).then((d) => setTables(d.tables ?? []));
    fetch('/api/customers').then((r) => r.json()).then((d) => setCustomers(d.customers ?? []));
  }, []);
  const visible = useMemo(() => products.filter((p) => (cat === 0 || p.categoryId === cat) && p.name.toLowerCase().includes(q.toLowerCase())), [products, cat, q]);
  const subtotal = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const total = subtotal * (1 - discount / 100) * 1.05;
  function add(p: Product) { setCart((c) => { const ex = c.find((l) => l.product.id === p.id); return ex ? c.map((l) => l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l) : [...c, { product: p, qty: 1 }]; }); }
  function setQty(id: number, qty: number) { setCart((c) => qty <= 0 ? c.filter((l) => l.product.id !== id) : c.map((l) => l.product.id === id ? { ...l, qty } : l)); }
  async function checkout() {
    setMsg('');
    const r = await fetch('/api/pos/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ branchId: branchId || undefined, type, tableId: tableId ? Number(tableId) : undefined, customerId: customerId ? Number(customerId) : undefined, discountPercent: discount, items: cart.map((l) => ({ productId: l.product.id, quantity: l.qty })), payment: payNow ? { method, amount: Math.round(total * 100) / 100 } : undefined }) });
    const d = await r.json();
    if (r.status === 202) { setMsg(`Discount needs manager approval — request #${d.approvalRequestId} created, order #${d.order.id} is pending approval.`); setLastOrder(d.order.id); setCart([]); return; }
    if (!r.ok) { setMsg(d.error ?? 'Checkout failed'); return; }
    setMsg(`Order #${d.order.id} created — total ৳${Number(d.order.total).toLocaleString()} (${d.order.paymentStatus}).`);
    setLastOrder(d.order.id); setCart([]); setDiscount(0);
  }
  return (<div><h1>POS Terminal</h1>{msg && <p className="card">{msg}{lastOrder && <> · <a href={`/pos/receipt/${lastOrder}`} target="_blank">Print receipt</a></>}</p>}
    <div className="posLayout">
      <div>
        <div className="row"><input placeholder="Search menu…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className={cat === 0 ? '' : 'secondary'} onClick={() => setCat(0)}>All</button>
          {categories.map((c) => <button key={c.id} className={cat === c.id ? '' : 'secondary'} onClick={() => setCat(c.id)}>{c.name}</button>)}</div>
        <div className="grid" style={{ marginTop: 12 }}>
          {visible.map((p) => <button key={p.id} className="card menuItem" disabled={!p.isAvailable} onClick={() => add(p)}><strong>{p.name}</strong><br />৳{Number(p.price).toLocaleString()}{!p.isAvailable && <><br /><small>Unavailable</small></>}</button>)}
        </div>
      </div>
      <div className="card cartBox">
        <h3>Cart</h3>
        {cart.map((l) => <div key={l.product.id} className="row"><span style={{ flex: 1 }}>{l.product.name}</span><input type="number" min={0} value={l.qty} style={{ width: 64 }} onChange={(e) => setQty(l.product.id, Number(e.target.value))} /><span>৳{(l.product.price * l.qty).toLocaleString()}</span></div>)}
        {cart.length === 0 && <p className="muted">Tap menu items to add them.</p>}
        <label>Branch</label><select value={branchId} onChange={(e) => setBranchId(Number(e.target.value))}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</select>
        <label>Order type</label><select value={type} onChange={(e) => setType(e.target.value)}><option>DINE_IN</option><option>TAKEAWAY</option><option>DELIVERY</option></select>
        {type === 'DINE_IN' && <><label>Table</label><select value={tableId} onChange={(e) => setTableId(e.target.value)}><option value="">—</option>{tables.filter((t) => !branchId || t.branchId === branchId).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.status})</option>)}</select></>}
        <label>Customer</label><select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">Walk-in</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <label>Discount % (over the policy threshold needs approval)</label><input type="number" min={0} max={100} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
        <label className="row"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> Take payment now</label>
        {payNow && <><label>Payment method</label><select value={method} onChange={(e) => setMethod(e.target.value)}><option>CASH</option><option>CARD</option><option>MOBILE</option></select></>}
        <p>Subtotal ৳{subtotal.toLocaleString()} · Total incl. 5% tax (server recalculates): <strong>৳{Math.round(total).toLocaleString()}</strong></p>
        <button disabled={cart.length === 0} onClick={checkout}>Complete order</button>
      </div>
    </div></div>);
}

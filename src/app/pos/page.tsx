'use client';
import { useEffect, useMemo, useState } from 'react';
import { productPhoto } from '@/lib/menu-photos';
interface Product { id: number; name: string; price: number; categoryId?: number | null; isAvailable: boolean; imageUrl?: string | null; category?: { name: string } | null }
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
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastOrder, setLastOrder] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/products').then((r) => r.json()).then((d) => setProducts(d.products ?? [])).finally(() => setLoading(false));
    fetch('/api/categories').then((r) => r.json()).then((d) => setCategories(d.categories ?? []));
    fetch('/api/branches').then((r) => r.json()).then((d) => { setBranches(d.branches ?? []); if (d.branches?.[0]) setBranchId(d.branches[0].id); });
    fetch('/api/tables').then((r) => r.json()).then((d) => setTables(d.tables ?? []));
    fetch('/api/customers').then((r) => r.json()).then((d) => setCustomers(d.customers ?? []));
  }, []);
  const visible = useMemo(() => products.filter((p) => (cat === 0 || p.categoryId === cat) && p.name.toLowerCase().includes(q.toLowerCase())), [products, cat, q]);
  const subtotal = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const discountAmount = subtotal * (discount / 100);
  const taxAmount = (subtotal - discountAmount) * 0.05;
  const total = subtotal - discountAmount + taxAmount;
  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const qtyOf = (id: number) => cart.find((l) => l.product.id === id)?.qty ?? 0;
  function add(p: Product) { setCart((c) => { const ex = c.find((l) => l.product.id === p.id); return ex ? c.map((l) => l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l) : [...c, { product: p, qty: 1 }]; }); }
  function setQty(id: number, qty: number) { setCart((c) => qty <= 0 ? c.filter((l) => l.product.id !== id) : c.map((l) => l.product.id === id ? { ...l, qty } : l)); }
  async function checkout() {
    setMsg(''); setBusy(true);
    try {
      const r = await fetch('/api/pos/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ branchId: branchId || undefined, type, tableId: tableId ? Number(tableId) : undefined, customerId: customerId ? Number(customerId) : undefined, discountPercent: discount, items: cart.map((l) => ({ productId: l.product.id, quantity: l.qty })), payment: payNow ? { method, amount: Math.round(total * 100) / 100 } : undefined }) });
      const d = await r.json();
      if (r.status === 202) { setMsg(`Discount needs manager approval — request #${d.approvalRequestId} created, order #${d.order.id} is pending approval.`); setLastOrder(d.order.id); setCart([]); return; }
      if (!r.ok) { setMsg(d.error ?? 'Checkout failed'); return; }
      setMsg(`Order #${d.order.id} created — total ৳${Number(d.order.total).toLocaleString()} (${d.order.paymentStatus}).`);
      setLastOrder(d.order.id); setCart([]); setDiscount(0);
    } finally { setBusy(false); }
  }
  return (<div>
    <div className="pageHead">
      <div><h1>POS Terminal</h1><p className="sub">{loading ? 'Loading the menu…' : `${products.length} menu items · tap a dish to build the order.`}</p></div>
      {lastOrder && <div className="headActions"><a className="btn secondary" href={`/pos/receipt/${lastOrder}`} target="_blank">Last receipt · #{lastOrder}</a></div>}
    </div>
    {msg && <div className="notice"><span>{msg}</span>{lastOrder && <a href={`/pos/receipt/${lastOrder}`} target="_blank">Print receipt →</a>}</div>}
    <div className="posLayout">
      <div>
        <div className="posToolbar">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input placeholder="Search menu…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '1 1 auto' }} aria-label="Search menu" />
            <span className="chip" style={{ whiteSpace: 'nowrap' }}>{loading ? 'Loading…' : `${visible.length} shown`}</span>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className={`chipBtn${cat === 0 ? ' active' : ''}`} onClick={() => setCat(0)}>All</button>
            {categories.map((c) => <button key={c.id} className={`chipBtn${cat === c.id ? ' active' : ''}`} onClick={() => setCat(c.id)}>{c.name}</button>)}
          </div>
        </div>
        <div className="menuGrid">
          {loading && <div className="card emptyState" style={{ gridColumn: '1 / -1' }}><strong>Loading menu…</strong>Fetching the latest dishes and prices.</div>}
          {visible.map((p) => {
            const photo = productPhoto(p);
            const qty = qtyOf(p.id);
            return (
              <div key={p.id} className={`menuCard${p.isAvailable ? '' : ' unavailable'}`}>
                <div className="photoWrap">
                  {photo ? <img className="photo" src={photo} alt={p.name} loading="lazy" /> : <div className="noPhoto">{p.name.charAt(0)}</div>}
                  {!p.isAvailable && <span className="badge bad" style={{ position: 'absolute', top: 10, left: 10 }}>Unavailable</span>}
                  {qty > 0 && <span className="qtyBadge" aria-label={`${qty} in cart`}>{qty}</span>}
                </div>
                <div className="menuCardBody">
                  <span className="pcat">{p.category?.name ?? categories.find((c) => c.id === p.categoryId)?.name ?? 'Menu'}</span>
                  <span className="pname">{p.name}</span>
                  <div className="menuCardFoot">
                    <span className="price">৳{Number(p.price).toLocaleString()}</span>
                    {qty > 0 ? (
                      <span className="stepper">
                        <button aria-label={`Remove one ${p.name}`} onClick={() => setQty(p.id, qty - 1)}>−</button>
                        <span className="qty">{qty}</span>
                        <button aria-label={`Add one ${p.name}`} disabled={!p.isAvailable} onClick={() => add(p)}>+</button>
                      </span>
                    ) : (
                      <button className="addBtn" disabled={!p.isAvailable} onClick={() => add(p)}>Add</button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {!loading && visible.length === 0 && <div className="card emptyState" style={{ gridColumn: '1 / -1' }}><strong>No menu items match</strong>Try a different search or category.</div>}
        </div>
      </div>
      <div className="card cartBox">
        <div className="cartHead">
          <h3>Cart</h3>
          {cartCount > 0 && <span className="badge info">{cartCount} item{cartCount === 1 ? '' : 's'}</span>}
          {cart.length > 0 && <button className="secondary small clearBtn" onClick={() => setCart([])}>Clear</button>}
        </div>
        {cart.map((l) => {
          const photo = productPhoto(l.product);
          return (
            <div key={l.product.id} className="cartLine">
              {photo ? <img src={photo} alt="" /> : <span className="thumbNone" style={{ width: 46, height: 46 }}>{l.product.name.charAt(0)}</span>}
              <span className="cname">{l.product.name}</span>
              <span className="stepper">
                <button aria-label="Decrease quantity" onClick={() => setQty(l.product.id, l.qty - 1)}>−</button>
                <span className="qty">{l.qty}</span>
                <button aria-label="Increase quantity" onClick={() => setQty(l.product.id, l.qty + 1)}>+</button>
              </span>
              <span style={{ fontWeight: 700 }}>৳{(l.product.price * l.qty).toLocaleString()}</span>
            </div>
          );
        })}
        {cart.length === 0 && <div className="emptyState"><strong>Cart is empty</strong>Tap Add on a menu item to start an order.</div>}
        <label>Branch</label><select value={branchId} onChange={(e) => setBranchId(Number(e.target.value))} style={{ width: '100%' }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</select>
        <label>Order type</label><select value={type} onChange={(e) => setType(e.target.value)} style={{ width: '100%' }}><option>DINE_IN</option><option>TAKEAWAY</option><option>DELIVERY</option></select>
        {type === 'DINE_IN' && <><label>Table</label><select value={tableId} onChange={(e) => setTableId(e.target.value)} style={{ width: '100%' }}><option value="">—</option>{tables.filter((t) => !branchId || t.branchId === branchId).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.status})</option>)}</select></>}
        <label>Customer</label><select value={customerId} onChange={(e) => setCustomerId(e.target.value)} style={{ width: '100%' }}><option value="">Walk-in</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <label>Discount % (over the policy threshold needs approval)</label><input type="number" min={0} max={100} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} style={{ width: '100%' }} />
        <label className="row"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> Take payment now</label>
        {payNow && <><label>Payment method</label><select value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: '100%' }}><option>CASH</option><option>CARD</option><option>MOBILE</option></select></>}
        <div className="cartTotals">
          <div className="trow"><span>Subtotal</span><span>৳{subtotal.toLocaleString()}</span></div>
          {discount > 0 && <div className="trow"><span>Discount ({discount}%)</span><span>− ৳{Math.round(discountAmount).toLocaleString()}</span></div>}
          <div className="trow"><span>Tax (5%)</span><span>৳{Math.round(taxAmount).toLocaleString()}</span></div>
          <div className="trow grand"><span>Total</span><strong>৳{Math.round(total).toLocaleString()}</strong></div>
          <span className="muted" style={{ fontSize: 12.5 }}>The server recalculates the total on checkout.</span>
        </div>
        <button disabled={cart.length === 0 || busy} onClick={checkout} style={{ width: '100%', padding: 13, fontSize: 15, marginTop: 12 }}>{busy ? 'Placing order…' : 'Complete order'}</button>
      </div>
    </div></div>);
}

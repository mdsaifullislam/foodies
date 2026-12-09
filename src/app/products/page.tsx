'use client';
import { useEffect, useState } from 'react';
interface Category { id: number; name: string }
interface Product { id: number; name: string; description?: string | null; price: number; cost?: number | null; categoryId?: number | null; isAvailable: boolean; category?: Category | null }
export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ name: '', price: '', cost: '', categoryId: '', description: '' });
  const [newCat, setNewCat] = useState('');
  function load() { fetch('/api/products').then((r) => r.json()).then((d) => setProducts(d.products ?? [])); fetch('/api/categories').then((r) => r.json()).then((d) => setCategories(d.categories ?? [])); }
  useEffect(load, []);
  async function createProduct() {
    const r = await fetch('/api/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.name, price: Number(form.price), cost: form.cost ? Number(form.cost) : undefined, categoryId: form.categoryId ? Number(form.categoryId) : undefined, description: form.description || undefined }) });
    const d = await r.json(); setMsg(r.ok ? 'Product created.' : d.error); if (r.ok) { setForm({ name: '', price: '', cost: '', categoryId: '', description: '' }); load(); }
  }
  async function createCategory() { const r = await fetch('/api/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newCat }) }); const d = await r.json(); setMsg(r.ok ? 'Category created.' : d.error); setNewCat(''); load(); }
  async function toggle(p: Product) { const r = await fetch(`/api/products/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isAvailable: !p.isAvailable }) }); if (!r.ok) setMsg((await r.json()).error); load(); }
  async function changePrice(p: Product) { const v = prompt(`New price for ${p.name} (BDT)`, String(p.price)); if (!v) return; const r = await fetch(`/api/products/${p.id}/price`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ price: Number(v) }) }); const d = await r.json(); setMsg(r.ok ? 'Price updated (audited).' : d.error); load(); }
  async function del(p: Product) { if (!confirm(`Delete ${p.name}?`)) return; const r = await fetch(`/api/products/${p.id}`, { method: 'DELETE' }); if (!r.ok) setMsg((await r.json()).error); load(); }
  async function delCat(c: Category) { if (!confirm(`Delete category ${c.name}?`)) return; const r = await fetch(`/api/categories/${c.id}`, { method: 'DELETE' }); if (!r.ok) setMsg((await r.json()).error); load(); }
  return (<div><h1>Products &amp; Menu</h1>{msg && <p className="card">{msg}</p>}
    <div className="card"><h3>Categories</h3><div className="row">{categories.map((c) => <span key={c.id} className="chip">{c.name} <button className="secondary" onClick={() => delCat(c)}>×</button></span>)}<input placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} /><button onClick={createCategory}>Add category</button></div></div>
    <div className="card"><h3>Add product</h3><div className="row">
      <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input placeholder="Price ৳" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
      <input placeholder="Cost ৳" type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
      <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <button onClick={createProduct}>Create</button></div></div>
    <div className="card"><table><thead><tr><th>Name</th><th>Category</th><th>Price ৳</th><th>Cost ৳</th><th>Available</th><th>Actions</th></tr></thead>
      <tbody>{products.map((p) => <tr key={p.id}><td>{p.name}<br /><small>{p.description ?? ''}</small></td><td>{p.category?.name ?? '—'}</td><td>{Number(p.price).toLocaleString()}</td><td>{p.cost !== null && p.cost !== undefined ? Number(p.cost).toLocaleString() : '—'}</td><td>{p.isAvailable ? 'Yes' : 'No'}</td>
      <td><span className="row"><button className="secondary" onClick={() => toggle(p)}>{p.isAvailable ? 'Disable' : 'Enable'}</button><button className="secondary" onClick={() => changePrice(p)}>Price</button><button className="danger" onClick={() => del(p)}>Delete</button></span></td></tr>)}</tbody></table></div></div>);
}

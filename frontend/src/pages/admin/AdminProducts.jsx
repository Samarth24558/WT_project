import React, { useEffect, useRef, useState } from 'react';
import { Plus, X, Upload, Download } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import './Admin.css';

export default function AdminProducts() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '', brand: '', price: '', compare_price: '', cost_price: '',
    stock: '', sku: '', category_id: '', description: '', short_description: '',
    tags: '', is_active: true, is_featured: false,
  });
  const [saving, setSaving] = useState(false);
  const [imageFiles, setImageFiles] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const imageInputRef = useRef();
  const [csvImporting, setCsvImporting] = useState(false);
  const csvInputRef = useRef();

  const downloadSampleCSV = () => {
    const csv = `name,price,brand,category,description,short_description,stock,sku,compare_price,is_featured,tags
Samsung Galaxy S25,899.99,Samsung,Phones,Latest flagship phone,Galaxy S25 smartphone,100,SGS25-001,999.99,false,phone|android
Sony WH-1000XM6,349.99,Sony,Audio,Best noise cancelling headphones,Sony XM6 headphones,50,SWXM6-001,399.99,true,audio|headphones`;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'sample_products.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  const [importReport, setImportReport] = useState(null);

  const handleCSVImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setCsvImporting(true);
    setImportReport(null);
    try {
      const formData = new FormData();
      formData.append('csv', file);
      const token = localStorage.getItem('token');
      const res = await api.post('/admin/import-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data', 'Authorization': `Bearer ${token}` }
      });
      const { success: s, skipped, failed, errors } = res.data.data || {};
      setImportReport({ message: res.data.message, success: s, skipped, failed, errors: errors || [] });
      if (failed === 0 && skipped === 0) toast.success(res.data.message);
      else toast.error(`Import done with issues — see report below`);
      load();
    } catch (err) {
      const msg = err.response?.data?.message || 'Import failed';
      console.error('CSV Import Error:', err.response?.data || err.message);
      toast.error(msg);
      setImportReport({ message: msg, success: 0, skipped: 0, failed: 1, errors: [msg] });
    } finally {
      setCsvImporting(false);
      e.target.value = '';
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/products?page=${page}&limit=15&search=${search}`);
      setProducts(res.data.data || []);
      setPagination(res.data.pagination || {});
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [page, search]);
  useEffect(() => { api.get('/admin/categories').then(r => setCategories(r.data.data || [])); }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', brand: '', price: '', compare_price: '', cost_price: '', stock: '', sku: '', category_id: '', description: '', short_description: '', tags: '', is_active: true, is_featured: false });
    setImageFiles([]);
    setImagePreviews([]);
    setShowModal(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      name: p.name, brand: p.brand || '', price: p.price, compare_price: p.compare_price || '',
      cost_price: p.cost_price || '', stock: p.stock, sku: p.sku || '',
      category_id: p.category_id?._id || p.category_id || '',
      description: p.description || '', short_description: p.short_description || '',
      tags: (p.tags || []).join(', '), is_active: p.is_active, is_featured: p.is_featured,
    });
    setImageFiles([]);
    setImagePreviews(p.images || []);
    setShowModal(true);
  };

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    setImageFiles(prev => [...prev, ...files]);
    const previews = files.map(f => URL.createObjectURL(f));
    setImagePreviews(prev => [...prev, ...previews]);
  };

  const removeImage = (index) => {
    setImageFiles(prev => prev.filter((_, i) => i !== index));
    setImagePreviews(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const formData = new FormData();
      Object.entries(form).forEach(([k, v]) => formData.append(k, v));
      imageFiles.forEach(f => formData.append('images', f));
      if (editing) {
        const existingUrls = imagePreviews.filter(p => typeof p === 'string' && p.startsWith('/'));
        existingUrls.forEach(url => formData.append('existing_images', url));
        await api.put(`/admin/products/${editing._id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Product updated');
      } else {
        await api.post('/admin/products', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Product created');
      }
      setShowModal(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Deactivate this product?')) return;
    try {
      await api.delete(`/admin/products/${id}`);
      toast.success('Product deactivated');
      load();
    } catch { toast.error('Failed'); }
  };

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <div>
      <h1 className="admin-page-title">Products</h1>
      <div className="admin-card">
        <div className="table-toolbar">
          <input className="toolbar-search" placeholder="Search products..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            <button onClick={downloadSampleCSV} style={{ background: '#f8fafc', color: '#475569', border: '1.5px solid #e2e8f0', padding: '0.5rem 1.1rem', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem', height: '38px' }}>
              <Download size={15} /> Sample CSV
            </button>
            <input ref={csvInputRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={handleCSVImport} />
            <button onClick={() => csvInputRef.current.click()} disabled={csvImporting} style={{ background: '#10b981', color: '#fff', border: 'none', padding: '0.5rem 1.1rem', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem', height: '38px' }}>
              <Upload size={15} /> {csvImporting ? 'Importing...' : 'Import CSV'}
            </button>
            <button onClick={openAdd} style={{ background: '#3b82f6', color: '#fff', border: 'none', padding: '0.5rem 1.1rem', borderRadius: '8px', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem', height: '38px' }}>
              <Plus size={15} /> Add Product
            </button>
          </div>
        </div>

        {/* Import Report */}
        {importReport && (
          <div style={{ margin: '1rem 1rem 0', padding: '1rem', borderRadius: '10px', background: importReport.failed > 0 || importReport.skipped > 0 ? '#fff7ed' : '#f0fdf4', border: `1px solid ${importReport.failed > 0 || importReport.skipped > 0 ? '#fed7aa' : '#bbf7d0'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <strong style={{ color: '#1e293b', fontSize: '0.9rem' }}>📊 Import Report</strong>
              <button onClick={() => setImportReport(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', fontSize: '1.1rem' }}>×</button>
            </div>
            <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '0.75rem', fontSize: '0.85rem' }}>
              <span style={{ color: '#16a34a', fontWeight: '600' }}>✅ {importReport.success} Added</span>
              <span style={{ color: '#d97706', fontWeight: '600' }}>⚠️ {importReport.skipped} Skipped</span>
              <span style={{ color: '#dc2626', fontWeight: '600' }}>❌ {importReport.failed} Failed</span>
            </div>
            {importReport.errors.length > 0 && (
              <div style={{ background: '#fff', borderRadius: '6px', border: '1px solid #e2e8f0', maxHeight: '160px', overflowY: 'auto', padding: '0.5rem' }}>
                {importReport.errors.map((err, i) => (
                  <div key={i} style={{ fontSize: '0.8rem', color: err.includes('Warning') ? '#d97706' : '#dc2626', padding: '0.2rem 0', borderBottom: i < importReport.errors.length - 1 ? '1px solid #f1f5f9' : 'none' }}>
                    {err.includes('Warning') ? '⚠️' : '❌'} {err}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {loading ? <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Loading...</div> : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th><th>Brand</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map(p => (
                <tr key={p._id}>
                  <td className="product-name-cell">{p.name}</td>
                  <td>{p.brand}</td>
                  <td>{p.category_id?.name || '—'}</td>
                  <td>${p.price?.toFixed(2)}</td>
                  <td className={p.stock <= 5 ? 'low-stock' : ''}>{p.stock}</td>
                  <td><span className={`status-badge ${p.is_active ? 'green' : 'gray'}`}>{p.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div className="action-cell">
                      <button className="btn-edit" onClick={() => openEdit(p)}>Edit</button>
                      <button className="btn-delete" onClick={() => handleDelete(p._id)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="table-pagination">
          <span>Showing {products.length} of {pagination.total}</span>
          <button className="page-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Prev</button>
          <span>Page {page}</span>
          <button className="page-btn" disabled={products.length < 15} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal">
            <div className="modal-header">
              <h2>{editing ? 'Edit Product' : 'Add Product'}</h2>
              <button className="modal-close" onClick={() => setShowModal(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="admin-form-grid">
                <div className="admin-form-group full"><label>Name *</label><input required value={form.name} onChange={set('name')} /></div>
                <div className="admin-form-group"><label>Brand</label><input value={form.brand} onChange={set('brand')} /></div>
                <div className="admin-form-group"><label>SKU</label><input value={form.sku} onChange={set('sku')} /></div>
                <div className="admin-form-group"><label>Price *</label><input type="number" step="0.01" required value={form.price} onChange={set('price')} /></div>
                <div className="admin-form-group"><label>Compare Price</label><input type="number" step="0.01" value={form.compare_price} onChange={set('compare_price')} /></div>
                <div className="admin-form-group"><label>Cost Price</label><input type="number" step="0.01" value={form.cost_price} onChange={set('cost_price')} /></div>
                <div className="admin-form-group"><label>Stock *</label><input type="number" required value={form.stock} onChange={set('stock')} /></div>
                <div className="admin-form-group"><label>Category</label>
                  <select value={form.category_id} onChange={set('category_id')}>
                    <option value="">— None —</option>
                    {categories.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="admin-form-group full"><label>Tags (comma-separated)</label><input value={form.tags} onChange={set('tags')} placeholder="laptop, gaming, rgb" /></div>
                <div className="admin-form-group full"><label>Short Description</label><input value={form.short_description} onChange={set('short_description')} /></div>
                <div className="admin-form-group full"><label>Description</label><textarea rows={3} value={form.description} onChange={set('description')} /></div>
                <div className="admin-form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '0.5rem' }}>
                  <input type="checkbox" id="is_active" checked={form.is_active} onChange={set('is_active')} />
                  <label htmlFor="is_active">Active</label>
                </div>
                <div className="admin-form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '0.5rem' }}>
                  <input type="checkbox" id="is_featured" checked={form.is_featured} onChange={set('is_featured')} />
                  <label htmlFor="is_featured">Featured</label>
                </div>
                <div className="admin-form-group full">
                  <label>Product Images</label>
                  <input ref={imageInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={handleImageChange} />
                  <button type="button" onClick={() => imageInputRef.current.click()} style={{ background: '#f1f5f9', border: '1px dashed #94a3b8', borderRadius: '8px', padding: '0.6rem 1.2rem', cursor: 'pointer', color: '#475569', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Upload size={15} /> Click to upload images
                  </button>
                  {imagePreviews.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
                      {imagePreviews.map((src, i) => (
                        <div key={i} style={{ position: 'relative', width: '80px', height: '80px' }}>
                          <img src={src.startsWith('/') ? `http://localhost:5000${src}` : src} alt="" style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '6px', border: '1px solid #e2e8f0' }} />
                          <button type="button" onClick={() => removeImage(i)} style={{ position: 'absolute', top: '-6px', right: '-6px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: '20px', height: '20px', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-cancel" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn-save" disabled={saving}>{saving ? 'Saving...' : 'Save Product'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

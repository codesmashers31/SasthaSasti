import React, { useState, useEffect, useCallback, memo } from 'react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { readSwrCache, writeSwrCache } from '../../utils/swrCache';

const SubCategoryCard = memo(function SubCategoryCard({ subcat, onEdit, onDelete }) {
  return (
    <div className="cv-card bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between hover:border-amber-400 transition-all">
      <div>
        <div className="flex items-center justify-between mb-3">
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-mono font-semibold text-xs border border-amber-200">
            {subcat.code}
          </span>
          <span className="text-[10px] uppercase tracking-wider font-semibold text-amber-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
            {subcat.category_name || 'Category'}
          </span>
        </div>

        <h3 className="text-base font-semibold text-slate-900 mb-1.5">{subcat.name}</h3>
        <p className="text-xs text-slate-500 line-clamp-2">
          {subcat.description || 'Deity form and catalog classification.'}
        </p>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
        <span className="text-xs text-slate-500 font-semibold flex items-center gap-1">
          <i className="fas fa-box text-amber-600"></i> {subcat.product_count || 0} items
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(subcat)}
            title="Edit Subcategory"
            className="p-2 rounded-lg bg-slate-100 hover:bg-amber-100 text-amber-800 text-xs cursor-pointer transition-colors"
          >
            <i className="fas fa-edit"></i>
          </button>
          <button
            type="button"
            onClick={() => onDelete(subcat._id || subcat.id, subcat.name)}
            title="Delete Subcategory"
            className="p-2 rounded-lg bg-slate-100 hover:bg-rose-50 text-rose-600 text-xs cursor-pointer transition-colors"
          >
            <i className="fas fa-trash-alt"></i>
          </button>
        </div>
      </div>
    </div>
  );
});

export default function SubCategoryList() {
  const { showToast } = useToast();
  const [subcategories, setSubcategories] = useState(() => readSwrCache('subcategories') || []);
  const [categories, setCategories] = useState(() => readSwrCache('categories') || readSwrCache('sastha_pos_categories') || []);
  const [loading, setLoading] = useState(() => readSwrCache('subcategories') === null);
  const [submitting, setSubmitting] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingSubcat, setEditingSubcat] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    category_id: '',
    description: '',
  });

  const loadData = useCallback(async (force = false) => {
    try {
      const [scRes, cRes] = await Promise.all([
        api.get('/subcategories', force ? { skipCache: true } : undefined),
        api.get('/categories', force ? { skipCache: true } : undefined),
      ]);
      if (scRes && scRes.data) {
        setSubcategories(scRes.data);
        writeSwrCache('subcategories', scRes.data);
      }
      if (cRes && cRes.data) {
        setCategories(cRes.data);
        writeSwrCache('categories', cRes.data);
        writeSwrCache('sastha_pos_categories', cRes.data);
        if (cRes.data.length > 0) {
          const firstId = cRes.data[0]._id || cRes.data[0].id || cRes.data[0].legacyId;
          setFormData((prev) => (prev.category_id ? prev : { ...prev, category_id: firstId }));
        }
      }
    } catch (err) {
      console.error(err);
      showToast('error', err.message || 'Failed to load subcategories');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenAdd = () => {
    setEditingSubcat(null);
    const defaultCatId = categories[0]?._id || categories[0]?.id || categories[0]?.legacyId || '';
    setFormData({
      name: '',
      code: '',
      category_id: defaultCatId,
      description: '',
    });
    setShowModal(true);
  };

  const handleEdit = useCallback((subcat) => {
    setEditingSubcat(subcat);
    setFormData({
      name: subcat.name,
      code: subcat.code || '',
      category_id: subcat.category_id || (categories[0]?._id || categories[0]?.id || ''),
      description: subcat.description || '',
    });
    setShowModal(true);
  }, [categories]);

  const handleDelete = useCallback(async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete subcategory "${name}"?`)) return;
    try {
      await api.delete(`/subcategories/${id}`);
      showToast('success', `Subcategory "${name}" deleted successfully.`);
      loadData(true);
    } catch (err) {
      showToast('error', err.message || 'Failed to delete subcategory');
    }
  }, [loadData, showToast]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast('warning', 'Subcategory Name is required.');
      return;
    }
    try {
      setSubmitting(true);
      if (editingSubcat) {
        await api.put(`/subcategories/${editingSubcat._id || editingSubcat.id}`, formData);
        showToast('success', 'Subcategory updated successfully!');
      } else {
        await api.post('/subcategories', formData);
        showToast('success', 'Subcategory created successfully!');
      }
      setShowModal(false);
      loadData();
    } catch (err) {
      showToast('error', err.message || 'Failed to save subcategory');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Subcategories (Deities & Sacred Forms)</h1>
          <p className="text-[13px] text-slate-500 font-normal mt-0.5">
            Classify specific god forms: Ganesha, Murugan, Shiva, Krishna, Lakshmi, Buddha, Deepams, etc.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="gold-btn px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
        >
          <i className="fas fa-plus"></i> Add Subcategory
        </button>
      </div>

      {/* Subcategories Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {loading ? (
          <div className="col-span-full py-16 text-center text-slate-400">
            <i className="fas fa-spinner fa-spin text-2xl text-amber-600 mb-2"></i>
            <p className="text-xs">Loading sacred deity subcategories...</p>
          </div>
        ) : subcategories.length === 0 ? (
          <div className="col-span-full py-16 text-center bg-white border border-dashed border-slate-200 rounded-2xl">
            <div className="w-16 h-16 mx-auto mb-4 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-600 shadow-sm">
              <i className="fas fa-sitemap text-2xl"></i>
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No subcategories found</h3>
            <p className="text-xs text-slate-400 mt-1">Get started by clicking "Add Subcategory" above.</p>
          </div>
        ) : (
          subcategories.map((s) => (
            <SubCategoryCard
              key={s._id || s.id}
              subcat={s}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>

      {/* Add / Edit Subcategory Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-md shadow-2xl relative animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                {editingSubcat ? 'Edit Subcategory' : 'Add Subcategory'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Parent Category *</label>
                <select
                  required
                  value={formData.category_id}
                  onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:border-amber-500 outline-none cursor-pointer"
                >
                  {categories.map((c) => (
                    <option key={c._id || c.id} value={c._id || c.id || c.legacyId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Subcategory Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Lord Ganesha (Vinayagar)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Subcategory Code</label>
                <input
                  type="text"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  placeholder="e.g. GANESHA"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 outline-none focus:border-amber-500 uppercase"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows="3"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Sacred iconography, posture details, and festivals..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-500"
                ></textarea>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-200 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="gold-btn px-6 py-2.5 rounded-xl text-xs font-semibold shadow-md cursor-pointer flex items-center gap-2"
                >
                  {submitting && <i className="fas fa-spinner fa-spin text-xs"></i>}
                  <span>{submitting ? 'Saving...' : 'Save Subcategory'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

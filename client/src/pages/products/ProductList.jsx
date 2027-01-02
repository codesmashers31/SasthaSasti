import React, { useState, useEffect, useMemo, useRef, useDeferredValue, useCallback } from 'react';
import api from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { readSwrCache, writeSwrCache } from '../../utils/swrCache';

export default function ProductList() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('product-section'); // 'supplier-section', 'product-section', 'barcode-section', 'invoice-section'

  // Action Loading States for Buttons
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isSavingSupplier, setIsSavingSupplier] = useState(false);
  const [isSavingQuickSupplier, setIsSavingQuickSupplier] = useState(false);
  const [deletingSupplierId, setDeletingSupplierId] = useState(null);
  const [deletingProductId, setDeletingProductId] = useState(null);
  const [selectedSupplierIds, setSelectedSupplierIds] = useState([]);
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [bulkDeletingSuppliers, setBulkDeletingSuppliers] = useState(false);
  const [bulkDeletingProducts, setBulkDeletingProducts] = useState(false);
  const [visibleProductLimit, setVisibleProductLimit] = useState(50);

  // Data State (Instant SWR hydration from localStorage for 0ms initial paint)
  const [products, setProducts] = useState(() => readSwrCache('products_list') || readSwrCache('sastha_pos_catalog') || []);
  const [suppliers, setSuppliers] = useState(() => readSwrCache('suppliers_list') || []);
  const [categories, setCategories] = useState(() => readSwrCache('categories') || readSwrCache('sastha_pos_categories') || []);
  const [subcategories, setSubcategories] = useState(() => readSwrCache('subcategories') || []);
  const [supplierInvoices, setSupplierInvoices] = useState(() => readSwrCache('supplier_invoices') || []);
  const [loading, setLoading] = useState(() => readSwrCache('products_list') === null);
  const loadedTabsRef = useRef({ invoices: false, barcode: false });

  // Filters State
  const [productSearch, setProductSearch] = useState('');
  const [productCatFilter, setProductCatFilter] = useState('');
  const [productSupplierFilter, setProductSupplierFilter] = useState('');
  const [productStockFilter, setProductStockFilter] = useState('');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierStatusFilter, setSupplierStatusFilter] = useState('');
  const [supplierProductsFilter, setSupplierProductsFilter] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState('');

  // Modals State
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showSupplierSheetModal, setShowSupplierSheetModal] = useState(false);
  const [selectedSupplierForSheet, setSelectedSupplierForSheet] = useState(null);
  const [sheetSearch, setSheetSearch] = useState('');
  const [sheetStatusFilter, setSheetStatusFilter] = useState('');
  const [sheetEntryFilter, setSheetEntryFilter] = useState('');
  const [sheetDirectProducts, setSheetDirectProducts] = useState(false);

  // Supplier Combobox State in Product Modal
  const [supplierComboboxOpen, setSupplierComboboxOpen] = useState(false);
  const [supplierSearchTerm, setSupplierSearchTerm] = useState('');

  // Barcode Configuration State
  const [barcodePrefix, setBarcodePrefix] = useState('SS');
  const [barcodeSeparator, setBarcodeSeparator] = useState('-');
  const [barcodeDigits, setBarcodeDigits] = useState(4);
  const [barcodeLabelSize, setBarcodeLabelSize] = useState('50x25');
  const [savingBarcodeSettings, setSavingBarcodeSettings] = useState(false);
  const [barcodeSampleKey, setBarcodeSampleKey] = useState(0);

  // Barcode Section Filters & Pagination State
  const [barcodeSearch, setBarcodeSearch] = useState('');
  const [barcodeCatFilter, setBarcodeCatFilter] = useState('');
  const [barcodeSupplierFilter, setBarcodeSupplierFilter] = useState('');
  const [barcodePerPage, setBarcodePerPage] = useState(10);
  const [barcodeCurrentPage, setBarcodeCurrentPage] = useState(1);

  // Quick Add Category Modal State in Product Form
  const [showQuickCatModal, setShowQuickCatModal] = useState(false);
  const [quickCatTargetRowIdx, setQuickCatTargetRowIdx] = useState(null);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatStatus, setQuickCatStatus] = useState('active');
  const [quickCatSubmitting, setQuickCatSubmitting] = useState(false);

  // Quick Add Subcategory Modal State in Product Form
  const [showQuickSubcatModal, setShowQuickSubcatModal] = useState(false);
  const [quickSubcatTargetRowIdx, setQuickSubcatTargetRowIdx] = useState(null);
  const [quickSubcatParentCatId, setQuickSubcatParentCatId] = useState('');
  const [quickSubcatName, setQuickSubcatName] = useState('');
  const [quickSubcatStatus, setQuickSubcatStatus] = useState('active');
  const [quickSubcatSubmitting, setQuickSubcatSubmitting] = useState(false);

  // Active Combobox Dropdowns in Product Rows
  const [activeCatDropdownIdx, setActiveCatDropdownIdx] = useState(null);
  const [activeSubcatDropdownIdx, setActiveSubcatDropdownIdx] = useState(null);
  const [catHighlightIdx, setCatHighlightIdx] = useState(-1);
  const [subcatHighlightIdx, setSubcatHighlightIdx] = useState(-1);
  const [catFiltering, setCatFiltering] = useState(false);
  const [subcatFiltering, setSubcatFiltering] = useState(false);

  const getNextBarcode = (existingProducts = products, currentRows = []) => {
    let maxNum = 0;

    // Scan all existing products from database
    if (Array.isArray(existingProducts)) {
      for (const p of existingProducts) {
        if (!p || !p.barcode) continue;
        const bStr = String(p.barcode).trim();
        // Ignore old random 10+ digit barcodes (like 8904056413276)
        if (bStr.length >= 10 && /^\d+$/.test(bStr)) {
          continue;
        }
        const match = bStr.match(/(\d+)$/);
        if (match) {
          const val = parseInt(match[1], 10);
          if (val < 1000000 && val > maxNum) {
            maxNum = val;
          }
        }
      }
    }

    // Also scan all rows currently open in the form modal
    if (Array.isArray(currentRows)) {
      for (const r of currentRows) {
        if (!r || !r.barcode) continue;
        const bStr = String(r.barcode).trim();
        if (bStr.length >= 10 && /^\d+$/.test(bStr)) {
          continue;
        }
        const match = bStr.match(/(\d+)$/);
        if (match) {
          const val = parseInt(match[1], 10);
          if (val < 1000000 && val > maxNum) {
            maxNum = val;
          }
        }
      }
    }

    const nextVal = maxNum > 0 ? maxNum + 1 : (existingProducts && existingProducts.length > 0 ? existingProducts.length + 1 : 1);
    const savedPrefix = (barcodePrefix || '').trim();
    const cleanSep = barcodeSeparator === 'none' ? '' : (barcodeSeparator ?? '-');
    if (savedPrefix) {
      return `${savedPrefix.toUpperCase()}${cleanSep}${nextVal}`;
    }
    return String(nextVal);
  };

  // Multi-Product Entry Form State (Exact match to C:\xampp\htdocs\billing\billingsoftwaregod)
  const initialProductRow = (customBarcode) => ({
    id: '',
    name: '',
    category: '',
    subcategory: '',
    units: '',
    piece_rate: '',
    purchase_price: '',
    margin_percentage: 60.0,
    selling_price: '',
    gst: 0,
    barcode: customBarcode !== undefined ? customBarcode : '1',
  });

  const [productDetailForm, setProductDetailForm] = useState({
    supplier_id: '',
    supply_date: new Date().toISOString().split('T')[0],
    products: [initialProductRow('1')],
    total_amount_purchased: '',
    payment_methods: {
      Cash: false,
      Card: false,
      UPI: false,
      'Bank Transfer': false,
      Credit: false,
    },
    payment_amounts: {
      Cash: '',
      Card: '',
      UPI: '',
      'Bank Transfer': '',
      Credit: '',
    },
    total_amount_paid: '',
    balance_amount: 0,
    gst_percent: 0,
    tax_inclusive: 'Yes',
    notes: '',
  });

  // Supplier Full & Quick Modals State
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [showQuickSupplierModal, setShowQuickSupplierModal] = useState(false);
  const [showViewSupplierModal, setShowViewSupplierModal] = useState(false);
  const [selectedSupplierForView, setSelectedSupplierForView] = useState(null);

  const [fullSupplierForm, setFullSupplierForm] = useState({
    id: null,
    supplier_name: '',
    mobile_number: '',
    email: '',
    purchase_date: new Date().toISOString().split('T')[0],
    address: '',
    city: '',
    state: '',
    gst_number: '',
    status: 'Active',
    products: [],
    total_amount_purchased: 0,
    payment_methods: {
      Cash: false,
      Card: false,
      UPI: false,
      'Bank Transfer': false,
      Credit: false,
    },
    payment_amounts: {
      Cash: '',
      Card: '',
      UPI: '',
      'Bank Transfer': '',
      Credit: '',
    },
    total_amount_paid: 0,
    balance_amount: 0,
    payment_status: 'Unpaid',
  });

  const [quickSupplierForm, setQuickSupplierForm] = useState({
    name: '',
    mobile: '',
    city: '',
    gst_number: '',
  });

  // Supplier Payment Update Form
  const [paymentForm, setPaymentForm] = useState({
    paid_amount: 0,
    additional_amount: '',
    payment_status: 'Unpaid',
    payment_method: 'bank_transfer',
    payment_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  // Deferred search values so typing never stalls large table renders
  const deferredProductSearch = useDeferredValue(productSearch);
  const deferredSupplierSearch = useDeferredValue(supplierSearch);
  const deferredBarcodeSearch = useDeferredValue(barcodeSearch);

  const fetchTabExtras = useCallback(async (tab, force = false) => {
    try {
      if (tab === 'invoice-section' && (force || !loadedTabsRef.current.invoices)) {
        const siRes = await api.get('/billing/supplier-invoices', force ? { skipCache: true } : undefined).catch(() => ({ data: [] }));
        const siData = Array.isArray(siRes) ? siRes : (siRes?.data || []);
        setSupplierInvoices(siData);
        writeSwrCache('supplier_invoices', siData);
        loadedTabsRef.current.invoices = true;
      }
      if (tab === 'barcode-section' && (force || !loadedTabsRef.current.barcode)) {
        const bRes = await api.get('/barcode/settings', force ? { skipCache: true } : undefined).catch(() => ({ data: {} }));
        if (bRes && bRes.data) {
          if (bRes.data.prefix) setBarcodePrefix(bRes.data.prefix);
          if (bRes.data.separator !== undefined) setBarcodeSeparator(bRes.data.separator);
          if (bRes.data.numberLength) setBarcodeDigits(bRes.data.numberLength);
        }
        loadedTabsRef.current.barcode = true;
      }
    } catch (err) {
      console.error('Error fetching tab data:', err);
    }
  }, []);

  const fetchInitialData = useCallback(async (force = false) => {
    const reqOpts = force ? { skipCache: true } : undefined;
    try {
      // Only fetch core catalog data upfront; barcode settings & supplier invoices load lazily per tab
      const [pRes, sRes, cRes, scRes] = await Promise.all([
        api.get('/products?limit=500', reqOpts),
        api.get('/suppliers?limit=500', reqOpts),
        api.get('/categories', reqOpts),
        api.get('/subcategories', reqOpts),
      ]);

      const pData = Array.isArray(pRes) ? pRes : (pRes?.data || []);
      const sData = Array.isArray(sRes) ? sRes : (sRes?.data || []);
      const cData = Array.isArray(cRes) ? cRes : (cRes?.data || []);
      const scData = Array.isArray(scRes) ? scRes : (scRes?.data || []);

      setProducts(pData);
      setSuppliers(sData);
      setCategories(cData);
      setSubcategories(scData);

      writeSwrCache('products_list', pData);
      writeSwrCache('suppliers_list', sData);
      writeSwrCache('categories', cData);
      writeSwrCache('sastha_pos_categories', cData);
      writeSwrCache('subcategories', scData);

      if (force) {
        if (loadedTabsRef.current.invoices) fetchTabExtras('invoice-section', true);
        if (loadedTabsRef.current.barcode) fetchTabExtras('barcode-section', true);
      }
    } catch (err) {
      console.error('Error fetching catalog data:', err);
    } finally {
      setLoading(false);
    }
  }, [fetchTabExtras]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // Lazy-load secondary tab endpoints only when user opens that tab
  useEffect(() => {
    if (activeTab === 'invoice-section' || activeTab === 'barcode-section') {
      fetchTabExtras(activeTab);
    }
  }, [activeTab, fetchTabExtras]);

  // Close Category & Subcategory comboboxes on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.cat-combobox-wrapper') && !e.target.closest('.subcat-combobox-wrapper')) {
        setActiveCatDropdownIdx(null);
        setActiveSubcatDropdownIdx(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Quick Add Category Handlers
  const openQuickAddCategoryModal = (rowIdx, initialName = '') => {
    setQuickCatTargetRowIdx(rowIdx);
    setQuickCatName(initialName || '');
    setQuickCatStatus('active');
    setShowQuickCatModal(true);
  };

  const submitQuickCategory = async (e) => {
    e.preventDefault();
    if (!quickCatName.trim()) {
      showToast('warning', 'Category Name is required.');
      return;
    }
    try {
      setQuickCatSubmitting(true);
      const res = await api.post('/categories', {
        name: quickCatName.trim(),
        status: quickCatStatus,
      });
      if (res && res.data) {
        const newCat = res.data;
        setCategories((prev) => [...prev, newCat]);
        if (quickCatTargetRowIdx !== null) {
          handleProductRowChange(quickCatTargetRowIdx, 'category', newCat.name);
        }
        showToast('success', `Category "${newCat.name}" added successfully!`);
        setShowQuickCatModal(false);
      }
    } catch (err) {
      showToast('error', err.message || 'Failed to add category');
    } finally {
      setQuickCatSubmitting(false);
    }
  };

  // Quick Add Subcategory Handlers
  const openQuickAddSubcategoryModal = (rowIdx, initialName = '', parentCatName = '') => {
    setQuickSubcatTargetRowIdx(rowIdx);
    setQuickSubcatName(initialName || '');
    setQuickSubcatStatus('active');

    // Auto-select parent category if entered in the adjacent category field
    let matchedParentId = '';
    if (parentCatName) {
      const found = categories.find(
        (c) => c.name.toLowerCase() === parentCatName.toLowerCase()
      );
      if (found) matchedParentId = found._id || found.id || found.legacyId;
    }
    if (!matchedParentId && categories.length > 0) {
      matchedParentId = categories[0]._id || categories[0].id || categories[0].legacyId;
    }
    setQuickSubcatParentCatId(matchedParentId);
    setShowQuickSubcatModal(true);
  };

  const submitQuickSubcategory = async (e) => {
    e.preventDefault();
    if (!quickSubcatName.trim()) {
      showToast('warning', 'Subcategory Name is required.');
      return;
    }
    try {
      setQuickSubcatSubmitting(true);
      const res = await api.post('/subcategories', {
        name: quickSubcatName.trim(),
        category_id: quickSubcatParentCatId,
        status: quickSubcatStatus,
      });
      if (res && res.data) {
        const newSubcat = res.data;
        setSubcategories((prev) => [...prev, newSubcat]);
        if (quickSubcatTargetRowIdx !== null) {
          handleProductRowChange(quickSubcatTargetRowIdx, 'subcategory', newSubcat.name);
        }
        showToast('success', `Subcategory "${newSubcat.name}" added successfully!`);
        setShowQuickSubcatModal(false);
      }
    } catch (err) {
      showToast('error', err.message || 'Failed to add subcategory');
    } finally {
      setQuickSubcatSubmitting(false);
    }
  };

  // Barcode Configuration Save Handler
  const saveBarcodeConfiguration = async (e) => {
    if (e) e.preventDefault();
    try {
      setSavingBarcodeSettings(true);
      await api.post('/barcode/settings', {
        prefix: barcodePrefix,
        separator: barcodeSeparator,
        numberLength: barcodeDigits,
      });
      showToast('success', 'Barcode customization settings saved successfully!');
    } catch (err) {
      showToast('error', err.message || 'Failed to save barcode settings');
    } finally {
      setSavingBarcodeSettings(false);
    }
  };

  // Live 4-sample barcodes generator
  const sampleBarcodes = useMemo(() => {
    const min = Math.pow(10, Math.max(2, barcodeDigits - 1));
    const max = Math.pow(10, Math.max(2, barcodeDigits)) - 1;
    const cleanSep = barcodeSeparator === 'none' ? '' : barcodeSeparator;
    return [
      `${(barcodePrefix || 'SS').toUpperCase()}${cleanSep}${Math.floor(min + Math.random() * (max - min + 1))}`,
      `${(barcodePrefix || 'SS').toUpperCase()}${cleanSep}${Math.floor(min + Math.random() * (max - min + 1))}`,
      `${(barcodePrefix || 'SS').toUpperCase()}${cleanSep}${Math.floor(min + Math.random() * (max - min + 1))}`,
      `${(barcodePrefix || 'SS').toUpperCase()}${cleanSep}${Math.floor(min + Math.random() * (max - min + 1))}`,
    ];
  }, [barcodePrefix, barcodeSeparator, barcodeDigits, barcodeSampleKey]);

  // -------------------------------------------------------------------------
  // Product Detail Modal Handlers
  // -------------------------------------------------------------------------
  const openProductModal = (forSupplierId = null) => {
    setEditingProductId(null);
    const localNextBc = getNextBarcode(products, []);
    const initialRow = initialProductRow(localNextBc);

    setProductDetailForm({
      supplier_id: forSupplierId || (suppliers[0]?._id || suppliers[0]?.legacyId || ''),
      supply_date: new Date().toISOString().split('T')[0],
      products: [initialRow],
      total_amount_purchased: '',
      payment_methods: {
        Cash: false,
        Card: false,
        UPI: false,
        'Bank Transfer': false,
        Credit: false,
      },
      payment_amounts: {
        Cash: '',
        Card: '',
        UPI: '',
        'Bank Transfer': '',
        Credit: '',
      },
      total_amount_paid: '',
      balance_amount: 0,
      gst_percent: 0,
      tax_inclusive: 'Yes',
      notes: '',
    });
    setSupplierSearchTerm('');
    setSupplierComboboxOpen(false);
    // Open immediately (0ms) instead of blocking on /products/next-barcode
    setShowProductModal(true);

    // Sync exact sequential barcode from server in the background
    api.get('/products/next-barcode', { skipCache: true })
      .then((res) => {
        if (res?.nextBarcode) {
          try {
            localStorage.setItem('sastha_last_next_barcode', res.nextBarcode);
          } catch {}
          if (res.nextBarcode !== localNextBc) {
            setProductDetailForm((prev) => {
              if (!prev.products?.length) return prev;
              const first = prev.products[0];
              if (first.barcode && first.barcode !== localNextBc) return prev;
              const nextProducts = [...prev.products];
              nextProducts[0] = { ...first, barcode: res.nextBarcode };
              return { ...prev, products: nextProducts };
            });
          }
        }
      })
      .catch(() => {});
  };

  const handleEditSingleProduct = (prod) => {
    setEditingProductId(prod._id || prod.id);
    const pieceRate = prod.piece_rate || (prod.current_stock > 0 ? prod.purchase_price / prod.current_stock : prod.purchase_price) || 0;
    const units = prod.current_stock !== undefined ? prod.current_stock : 1;
    const margin = prod.margin_percentage !== undefined ? prod.margin_percentage : 60;
    const purchaseTotal = units > 0 && pieceRate > 0 ? Math.round(units * pieceRate * 100) / 100 : (prod.purchase_price > 0 ? prod.purchase_price : 0);
    const sellingPrice = prod.selling_price || (pieceRate > 0 ? Math.round((pieceRate + pieceRate * (margin / 100)) * 100) / 100 : 0);

    const row = {
      id: prod._id || prod.id,
      name: prod.name || '',
      category: prod.category_name || '',
      subcategory: prod.subcategory_name || '',
      units: units,
      piece_rate: pieceRate,
      purchase_price: purchaseTotal,
      margin_percentage: margin,
      selling_price: sellingPrice,
      gst: prod.gst_percent !== undefined ? prod.gst_percent : 0,
      barcode: prod.barcode || prod.sku,
    };

    setProductDetailForm({
      supplier_id: prod.supplier_id || '',
      supply_date: new Date().toISOString().split('T')[0],
      products: [row],
      total_amount_purchased: purchaseTotal,
      payment_methods: {
        Cash: false,
        Card: false,
        UPI: false,
        'Bank Transfer': false,
        Credit: false,
      },
      payment_amounts: {
        Cash: '',
        Card: '',
        UPI: '',
        'Bank Transfer': '',
        Credit: '',
      },
      total_amount_paid: 0,
      balance_amount: purchaseTotal,
      gst_percent: prod.gst_percent !== undefined ? prod.gst_percent : 0,
      tax_inclusive: 'Yes',
      offer_available: 'No',
      offer_type: '%',
      offer_amount: '',
      offer_start: '',
      offer_end: '',
      status: prod.status || 'active',
    });
    setShowProductModal(true);
  };

  const addProductRow = () => {
    const nextBc = getNextBarcode(products, productDetailForm.products);
    const newRow = initialProductRow(nextBc);
    const updatedProducts = [...productDetailForm.products, newRow];
    recalculateBatchTotals(updatedProducts, productDetailForm.payment_amounts);
  };

  const removeProductRow = (index) => {
    if (productDetailForm.products.length <= 1) {
      alert('At least one product is required.');
      return;
    }
    const updatedProducts = productDetailForm.products.filter((_, i) => i !== index);
    recalculateBatchTotals(updatedProducts, productDetailForm.payment_amounts);
  };

  const handleProductRowChange = (index, field, value) => {
    const updated = [...productDetailForm.products];
    const row = { ...updated[index], [field]: value };

    if (field === 'units' || field === 'piece_rate') {
      const uStr = field === 'units' ? value : row.units;
      const prStr = field === 'piece_rate' ? value : row.piece_rate;
      const u = parseFloat(uStr);
      const pr = parseFloat(prStr);

      if (!isNaN(u) && !isNaN(pr) && u >= 0 && pr >= 0) {
        row.purchase_price = Math.round(u * pr * 100) / 100;
      } else {
        row.purchase_price = '';
      }

      const margin = parseFloat(row.margin_percentage) || 60;
      if (!isNaN(pr) && pr > 0) {
        row.selling_price = Math.round((pr + pr * (margin / 100)) * 100) / 100;
      } else {
        row.selling_price = '';
      }
    } else if (field === 'margin_percentage') {
      const margin = parseFloat(value) || 0;
      const pr = parseFloat(row.piece_rate);
      if (!isNaN(pr) && pr > 0) {
        row.selling_price = Math.round((pr + pr * (margin / 100)) * 100) / 100;
      }
    } else if (field === 'selling_price') {
      const sp = parseFloat(value);
      const pr = parseFloat(row.piece_rate);
      if (!isNaN(sp) && !isNaN(pr) && pr > 0) {
        row.margin_percentage = Math.round(((sp - pr) / pr) * 10000) / 100;
      }
    }

    updated[index] = row;
    recalculateBatchTotals(updated, productDetailForm.payment_amounts);
  };

  const recalculateBatchTotals = (
    updatedProducts,
    updatedPaymentAmounts,
    updatedPaymentMethods = productDetailForm.payment_methods
  ) => {
    const totalPurchased = updatedProducts.reduce(
      (sum, p) => sum + (parseFloat(p.purchase_price) || 0),
      0
    );

    const checkedMethods = Object.keys(updatedPaymentMethods).filter(
      (m) => updatedPaymentMethods[m]
    );

    let finalAmounts = { ...updatedPaymentAmounts };

    // If exactly 1 method is checked, automatically sync its amount to the new totalPurchased!
    if (checkedMethods.length === 1) {
      const soleMethod = checkedMethods[0];
      finalAmounts[soleMethod] = totalPurchased > 0 ? totalPurchased.toFixed(2) : '';
    }

    const totalPaid = checkedMethods.reduce(
      (sum, m) => sum + (parseFloat(finalAmounts[m]) || 0),
      0
    );

    const balance = Math.max(0, totalPurchased - totalPaid);

    setProductDetailForm((prev) => ({
      ...prev,
      products: updatedProducts,
      payment_methods: updatedPaymentMethods,
      payment_amounts: finalAmounts,
      total_amount_purchased: totalPurchased > 0 ? Math.round(totalPurchased * 100) / 100 : '',
      total_amount_paid: totalPaid > 0 ? Math.round(totalPaid * 100) / 100 : '',
      balance_amount: Math.round(balance * 100) / 100,
    }));
  };

  const handlePaymentCheckboxChange = (method) => {
    const isCurrentlyChecked = productDetailForm.payment_methods[method];
    const willBeChecked = !isCurrentlyChecked;
    const newMethods = { ...productDetailForm.payment_methods, [method]: willBeChecked };
    const newAmounts = { ...productDetailForm.payment_amounts };

    const totalPurchased = productDetailForm.products.reduce(
      (sum, p) => sum + (parseFloat(p.purchase_price) || 0),
      0
    );

    if (willBeChecked) {
      // Calculate how much was already paid/allocated to other checked methods
      const otherPaid = Object.keys(newMethods).reduce((sum, m) => {
        if (m !== method && newMethods[m]) {
          return sum + (parseFloat(newAmounts[m]) || 0);
        }
        return sum;
      }, 0);

      const remaining = Math.max(0, totalPurchased - otherPaid);

      if (remaining > 0) {
        newAmounts[method] = remaining.toFixed(2);
      } else if (otherPaid === 0 && totalPurchased > 0) {
        newAmounts[method] = totalPurchased.toFixed(2);
      } else {
        newAmounts[method] = '0.00';
      }
    } else {
      // Unchecked: clear this method's amount
      newAmounts[method] = '';

      // If exactly 1 method remains checked, transfer the full total purchased amount to it (matching PHP billingsoftwaregod)
      const remainingChecked = Object.keys(newMethods).filter((m) => newMethods[m]);
      if (remainingChecked.length === 1) {
        const soleMethod = remainingChecked[0];
        newAmounts[soleMethod] = totalPurchased > 0 ? totalPurchased.toFixed(2) : '';
      }
    }

    recalculateBatchTotals(productDetailForm.products, newAmounts, newMethods);
  };

  const handlePaymentAmountChange = (method, value) => {
    const newAmounts = { ...productDetailForm.payment_amounts, [method]: value };
    const totalPurchased = productDetailForm.products.reduce(
      (sum, p) => sum + (parseFloat(p.purchase_price) || 0),
      0
    );
    const checkedMethods = Object.keys(productDetailForm.payment_methods).filter(
      (m) => productDetailForm.payment_methods[m]
    );
    const totalPaid = checkedMethods.reduce(
      (sum, m) => sum + (parseFloat(newAmounts[m]) || 0),
      0
    );
    const balance = Math.max(0, totalPurchased - totalPaid);

    setProductDetailForm((prev) => ({
      ...prev,
      payment_amounts: newAmounts,
      total_amount_purchased: Math.round(totalPurchased * 100) / 100,
      total_amount_paid: Math.round(totalPaid * 100) / 100,
      balance_amount: Math.round(balance * 100) / 100,
    }));
  };

  const handleSaveProductDetail = async (e) => {
    e.preventDefault();

    if (!productDetailForm.products || productDetailForm.products.length === 0) {
      showToast('warning', 'At least one product entry is required.');
      return;
    }

    // MANDATORY: Product Name is the ONLY required field
    const hasInvalidName = productDetailForm.products.some((p) => !p.name || !p.name.trim());
    if (hasInvalidName) {
      showToast('warning', 'Product Name is mandatory for all products.');
      return;
    }

    let suppId = productDetailForm.supplier_id;
    if (!suppId && suppliers.length > 0) {
      suppId = suppliers[0]._id || suppliers[0].legacyId;
    }

    try {
      setIsSavingProduct(true);
      const isEdit = Boolean(editingProductId);
      const chosenMethods = Object.keys(productDetailForm.payment_methods).filter(
        (k) => productDetailForm.payment_methods[k]
      );

      const sanitizedProducts = productDetailForm.products.map((p) => ({
        ...p,
        id: p.id || (isEdit ? editingProductId : undefined),
        product_id: p.id || (isEdit ? editingProductId : undefined),
        is_edit: isEdit,
        name: p.name.trim(),
        category: (p.category || '').trim() || 'General',
        subcategory: (p.subcategory || '').trim(),
        units: parseInt(p.units) >= 0 ? parseInt(p.units) : 1,
        piece_rate: parseFloat(p.piece_rate) >= 0 ? parseFloat(p.piece_rate) : 0,
        purchase_price: parseFloat(p.purchase_price) >= 0 ? parseFloat(p.purchase_price) : 0,
        margin_percentage: parseFloat(p.margin_percentage) >= 0 ? parseFloat(p.margin_percentage) : 60,
        selling_price: parseFloat(p.selling_price) >= 0 ? parseFloat(p.selling_price) : 0,
        gst: parseFloat(p.gst) >= 0 ? parseFloat(p.gst) : 0,
        barcode: (p.barcode || '').trim(),
      }));

      const payload = {
        is_edit: isEdit,
        editing_product_id: editingProductId,
        supplier_id: suppId,
        supply_date: productDetailForm.supply_date || new Date().toISOString().split('T')[0],
        products: sanitizedProducts,
        total_amount_purchased: productDetailForm.total_amount_purchased,
        total_amount_paid: productDetailForm.total_amount_paid,
        balance_amount: productDetailForm.balance_amount,
        prod_payment_methods: chosenMethods,
        prod_payment_amount_cash: parseFloat(productDetailForm.payment_amounts.Cash) || 0,
        prod_payment_amount_card: parseFloat(productDetailForm.payment_amounts.Card) || 0,
        prod_payment_amount_upi: parseFloat(productDetailForm.payment_amounts.UPI) || 0,
        prod_payment_amount_bank: parseFloat(productDetailForm.payment_amounts['Bank Transfer']) || 0,
        prod_payment_amount_credit: parseFloat(productDetailForm.payment_amounts.Credit) || 0,
        prod_gst: productDetailForm.gst_percent,
        prod_tax_inclusive: productDetailForm.tax_inclusive,
        prod_offer_available: productDetailForm.offer_available,
        prod_offer_type: productDetailForm.offer_type,
        prod_offer_amount: productDetailForm.offer_amount,
        prod_offer_start: productDetailForm.offer_start,
        prod_offer_end: productDetailForm.offer_end,
        prod_status: productDetailForm.status,
      };

      const res = await api.post('/products/save-detail', payload);
      showToast('success', (res && res.message) || 'Product(s) saved successfully!');
      setShowProductModal(false);
      setEditingProductId(null);
      fetchInitialData(true);
    } catch (err) {
      console.error('Save product details error:', err);
      showToast('error', err.message || 'Failed to save product details');
    } finally {
      setIsSavingProduct(false);
    }
  };

  // -------------------------------------------------------------------------
  // Supplier CRUD & Workflows (Matching C:\xampp\htdocs\billing\billingsoftwaregod)
  // -------------------------------------------------------------------------
  const openAddSupplierModal = () => {
    setFullSupplierForm({
      id: null,
      supplier_name: '',
      contact_person: '',
      mobile_number: '',
      email: '',
      purchase_date: new Date().toISOString().split('T')[0],
      address: '',
      city: '',
      state: '',
      gst_number: '',
      status: 'Active',
      products: [],
      total_amount_purchased: 0,
      payment_methods: {
        Cash: false,
        Card: false,
        UPI: false,
        'Bank Transfer': false,
        Credit: false,
      },
      payment_amounts: {
        Cash: '',
        Card: '',
        UPI: '',
        'Bank Transfer': '',
        Credit: '',
      },
      total_amount_paid: 0,
      balance_amount: 0,
      payment_status: 'Unpaid',
    });
    setShowSupplierModal(true);
  };

  const openEditSupplierModal = (s) => {
    const suppProds = products.filter(
      (p) => String(p.supplier_id) === String(s._id) || String(p.supplier_id) === String(s.legacyId) || p.supplier_name === s.name
    );
    const suppRows = suppProds.map((p) => ({
      product_id: p._id,
      name: p.name,
      category: p.category_name || (p.category_id && p.category_id.name) || '',
      subcategory: p.subcategory_name || (p.subcategory_id && p.subcategory_id.name) || '',
      units: p.current_stock || 1,
      piece_rate: p.piece_rate || p.purchase_price || 0,
      purchase_price: p.purchase_price || (p.piece_rate * (p.current_stock || 1)) || 0,
      margin_percentage: p.margin_percentage !== undefined ? p.margin_percentage : 60,
      selling_price: p.selling_price || 0,
      gst: p.gst_percent !== undefined ? p.gst_percent : 0,
      barcode: p.barcode || '',
    }));

    const pmString = (s.payment_methods || 'Cash').toLowerCase();
    const pmState = {
      Cash: pmString.includes('cash'),
      Card: pmString.includes('card'),
      UPI: pmString.includes('upi'),
      'Bank Transfer': pmString.includes('bank') || pmString.includes('transfer'),
      Credit: pmString.includes('credit'),
    };

    const pmAmounts = {
      Cash: s.payment_amount_cash || (pmState.Cash ? s.total_paid : '') || '',
      Card: s.payment_amount_card || (pmState.Card ? s.total_paid : '') || '',
      UPI: s.payment_amount_upi || (pmState.UPI ? s.total_paid : '') || '',
      'Bank Transfer': s.payment_amount_bank || (pmState['Bank Transfer'] ? s.total_paid : '') || '',
      Credit: s.payment_amount_credit || (pmState.Credit ? s.total_paid : '') || '',
    };

    const totalPurch = s.total_purchased || (suppRows.reduce((sum, r) => sum + (parseFloat(r.purchase_price) || 0), 0)) || 0;
    const totalPaid = s.total_paid || 0;
    const balance = Math.max(0, totalPurch - totalPaid);

    setFullSupplierForm({
      id: s._id || s.id,
      supplier_name: s.name || s.supplier_name || '',
      contact_person: s.contact_person || '',
      mobile_number: s.mobile || s.mobile_number || '',
      email: s.email || '',
      purchase_date: s.purchase_date || new Date().toISOString().split('T')[0],
      address: s.address || '',
      city: s.city || '',
      state: s.state || '',
      gst_number: s.gst_number || s.gstin || '',
      status: (s.status || 'Active').toLowerCase() === 'active' ? 'Active' : 'Inactive',
      products: suppRows,
      total_amount_purchased: totalPurch,
      payment_methods: pmState,
      payment_amounts: pmAmounts,
      total_amount_paid: totalPaid,
      balance_amount: balance,
      payment_status: balance <= 0 ? 'Paid' : totalPaid > 0 ? 'Partially Paid' : 'Unpaid',
    });
    setShowSupplierModal(true);
  };

  const openViewSupplier = (s) => {
    setSelectedSupplierForView(s);
    setShowViewSupplierModal(true);
  };

  const handleDeleteSupplier = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete supplier "${name}"? This action cannot be undone.`)) return;
    const prevSuppliers = suppliers;
    const prevProducts = products;
    const targetId = String(id);
    const nextSuppliers = prevSuppliers.filter((s) => String(s._id || s.id) !== targetId);
    const nextProducts = prevProducts.filter((p) => String(p.supplier_id) !== targetId && p.supplier_name !== name);

    // Optimistic UI update (0ms)
    setSuppliers(nextSuppliers);
    setProducts(nextProducts);
    setSelectedSupplierIds((prev) => prev.filter((x) => x !== targetId));
    writeSwrCache('suppliers_list', nextSuppliers);
    writeSwrCache('products_list', nextProducts);
    showToast('success', `Supplier "${name}" deleted.`);

    try {
      await api.delete(`/suppliers/${id}`);
    } catch (err) {
      // Roll back on failure
      setSuppliers(prevSuppliers);
      setProducts(prevProducts);
      writeSwrCache('suppliers_list', prevSuppliers);
      writeSwrCache('products_list', prevProducts);
      showToast('error', err.message || 'Failed to delete supplier');
    } finally {
      setDeletingSupplierId(null);
    }
  };

  const toggleSelectSupplier = (id) => {
    const sid = String(id);
    setSelectedSupplierIds((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]
    );
  };

  const toggleSelectAllSuppliers = (visibleIds) => {
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedSupplierIds.includes(id));
    if (allSelected) {
      setSelectedSupplierIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedSupplierIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkDeleteSuppliers = async () => {
    if (!selectedSupplierIds.length) return;
    const idsToDelete = [...selectedSupplierIds];
    if (!window.confirm(`Delete ${idsToDelete.length} selected supplier(s) and their associated products? This cannot be undone.`)) return;

    const prevSuppliers = suppliers;
    const prevProducts = products;
    const idSet = new Set(idsToDelete);
    const deletedNames = new Set(prevSuppliers.filter((s) => idSet.has(String(s._id || s.id))).map((s) => s.name));
    const nextSuppliers = prevSuppliers.filter((s) => !idSet.has(String(s._id || s.id)));
    const nextProducts = prevProducts.filter((p) => !idSet.has(String(p.supplier_id)) && !deletedNames.has(p.supplier_name));

    // Optimistic UI update (0ms)
    setSuppliers(nextSuppliers);
    setProducts(nextProducts);
    setSelectedSupplierIds([]);
    writeSwrCache('suppliers_list', nextSuppliers);
    writeSwrCache('products_list', nextProducts);
    showToast('success', `${idsToDelete.length} supplier(s) deleted.`);

    try {
      setBulkDeletingSuppliers(true);
      await api.post('/suppliers/bulk-delete', { ids: idsToDelete });
    } catch (err) {
      setSuppliers(prevSuppliers);
      setProducts(prevProducts);
      writeSwrCache('suppliers_list', prevSuppliers);
      writeSwrCache('products_list', prevProducts);
      showToast('error', err.message || 'Failed to delete selected suppliers');
    } finally {
      setBulkDeletingSuppliers(false);
    }
  };

  const openQuickAddSupplierModal = () => {
    setQuickSupplierForm({
      name: '',
      mobile: '',
      city: '',
      gst_number: '',
    });
    setShowQuickSupplierModal(true);
  };

  const handleQuickSupplierSubmit = async (e) => {
    e.preventDefault();
    if (!quickSupplierForm.name.trim()) {
      showToast('error', 'Supplier name is required');
      return;
    }
    try {
      setIsSavingQuickSupplier(true);
      const payload = {
        name: quickSupplierForm.name.trim(),
        mobile: quickSupplierForm.mobile.trim(),
        city: quickSupplierForm.city.trim(),
        gst_number: quickSupplierForm.gst_number.trim().toUpperCase(),
        gstin: quickSupplierForm.gst_number.trim().toUpperCase(),
        status: 'active',
      };
      const res = await api.post('/suppliers', payload);
      showToast('success', 'Supplier registered and selected successfully!');
      setShowQuickSupplierModal(false);

      if (res && (res.data || res.supplier)) {
        const newSupp = res.data || res.supplier;
        setProductDetailForm((prev) => ({
          ...prev,
          supplier_id: newSupp._id || newSupp.legacyId || newSupp.id,
        }));
      }
      fetchInitialData();
    } catch (err) {
      showToast('error', err.message || 'Failed to save supplier');
    } finally {
      setIsSavingQuickSupplier(false);
    }
  };

  const handleFullSupplierSubmit = async (e) => {
    e.preventDefault();
    if (!fullSupplierForm.supplier_name.trim()) {
      showToast('error', 'Supplier name is required');
      return;
    }

    try {
      setIsSavingSupplier(true);

      const payload = {
        supplier_id: fullSupplierForm.id,
        supplier_name: fullSupplierForm.supplier_name.trim(),
        contact_person: (fullSupplierForm.contact_person || '').trim(),
        mobile_number: fullSupplierForm.mobile_number.trim(),
        email: (fullSupplierForm.email || '').trim(),
        purchase_date: fullSupplierForm.purchase_date || new Date().toISOString().split('T')[0],
        address: (fullSupplierForm.address || '').trim(),
        city: (fullSupplierForm.city || '').trim(),
        state: (fullSupplierForm.state || '').trim(),
        gst_number: (fullSupplierForm.gst_number || '').trim().toUpperCase(),
        status: (fullSupplierForm.status || 'Active').toLowerCase(),
        products: [],
      };

      await api.post('/suppliers/save-with-products', payload);
      showToast('success', fullSupplierForm.id ? 'Supplier updated successfully!' : 'Supplier registered successfully!');
      setShowSupplierModal(false);
      fetchInitialData();
    } catch (err) {
      showToast('error', err.message || 'Failed to save supplier');
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const handleDeleteProduct = async (id, name) => {
    if (!window.confirm(`Delete product "${name}" from catalog?`)) return;
    const prevProducts = products;
    const targetId = String(id);
    const nextProducts = prevProducts.filter((p) => String(p._id || p.id) !== targetId);

    // Optimistic UI update (0ms)
    setProducts(nextProducts);
    setSelectedProductIds((prev) => prev.filter((x) => x !== targetId));
    writeSwrCache('products_list', nextProducts);
    writeSwrCache('sastha_pos_catalog', nextProducts);
    showToast('success', `Product "${name}" deleted.`);

    try {
      await api.delete(`/products/${id}`);
    } catch (err) {
      setProducts(prevProducts);
      writeSwrCache('products_list', prevProducts);
      writeSwrCache('sastha_pos_catalog', prevProducts);
      showToast('error', err.message || 'Failed to delete product');
    } finally {
      setDeletingProductId(null);
    }
  };

  const toggleSelectProduct = (id) => {
    const pid = String(id);
    setSelectedProductIds((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  };

  const toggleSelectAllProducts = (visibleIds) => {
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedProductIds.includes(id));
    if (allSelected) {
      setSelectedProductIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedProductIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkDeleteProducts = async () => {
    if (!selectedProductIds.length) return;
    const idsToDelete = [...selectedProductIds];
    if (!window.confirm(`Delete ${idsToDelete.length} selected product(s) from catalog? This cannot be undone.`)) return;

    const prevProducts = products;
    const idSet = new Set(idsToDelete);
    const nextProducts = prevProducts.filter((p) => !idSet.has(String(p._id || p.id)));

    // Optimistic UI update (0ms)
    setProducts(nextProducts);
    setSelectedProductIds([]);
    writeSwrCache('products_list', nextProducts);
    writeSwrCache('sastha_pos_catalog', nextProducts);
    showToast('success', `${idsToDelete.length} product(s) deleted.`);

    try {
      setBulkDeletingProducts(true);
      await api.post('/products/bulk-delete', { ids: idsToDelete });
    } catch (err) {
      setProducts(prevProducts);
      writeSwrCache('products_list', prevProducts);
      writeSwrCache('sastha_pos_catalog', prevProducts);
      showToast('error', err.message || 'Failed to delete selected products');
    } finally {
      setBulkDeletingProducts(false);
    }
  };

  // -------------------------------------------------------------------------
  // Supplier Products Detailed Sheet Modal
  // -------------------------------------------------------------------------
  const openSupplierSheet = (supplier, { entryFilter = '', directAllProducts = false } = {}) => {
    setSelectedSupplierForSheet(supplier);
    setSheetEntryFilter(entryFilter);
    setSheetDirectProducts(directAllProducts);
    setSheetSearch('');
    setSheetStatusFilter('');
    setShowSupplierSheetModal(true);
  };

  // -------------------------------------------------------------------------
  // Memoized KPI Calculations & O(1) Supplier Lookup Maps
  // -------------------------------------------------------------------------
  const { totalCatalogItems, totalBoughtUnits, totalInvestedInvert, totalSoldValue } = useMemo(() => {
    let boughtUnits = 0;
    let investedInvert = 0;
    let soldValue = 0;
    for (const p of products) {
      const qty = parseInt(p.total_purchased_qty || p.current_stock) || 0;
      const cost = parseFloat(p.purchase_price) || 0;
      const sp = parseFloat(p.selling_price) || 0;
      const sold = parseInt(p.total_sold_qty) || 0;
      boughtUnits += qty;
      investedInvert += cost > 0 ? (cost * (p.current_stock > 0 ? 1 : 0)) : (parseFloat(p.piece_rate || 0) * qty);
      soldValue += sp * sold;
    }
    return {
      totalCatalogItems: products.length,
      totalBoughtUnits: boughtUnits,
      totalInvestedInvert: investedInvert,
      totalSoldValue: soldValue,
    };
  }, [products]);

  const supplierLookupMap = useMemo(() => {
    const byId = new Map();
    const byName = new Map();
    for (const s of suppliers) {
      if (s._id) byId.set(String(s._id), s);
      if (s.legacyId !== undefined && s.legacyId !== null) byId.set(String(s.legacyId), s);
      if (s.name) byName.set(s.name, s);
    }
    return { byId, byName };
  }, [suppliers]);

  // -------------------------------------------------------------------------
  // Filtered Tables (using deferred search queries for responsive typing)
  // -------------------------------------------------------------------------
  const filteredProducts = useMemo(() => {
    const q = deferredProductSearch.toLowerCase();
    return products.filter((p) => {
      const matchesSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.code?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.barcode?.toLowerCase().includes(q) ||
        p.supplier_name?.toLowerCase().includes(q) ||
        p.category_name?.toLowerCase().includes(q);

      const matchesCat = !productCatFilter || String(p.category_id) === String(productCatFilter) || p.category_name === productCatFilter;
      const matchesSupp = !productSupplierFilter || String(p.supplier_id) === String(productSupplierFilter) || p.supplier_name === productSupplierFilter;

      let matchesStock = true;
      const stock = parseInt(p.current_stock) || 0;
      if (productStockFilter === 'in_stock') matchesStock = stock > 0;
      if (productStockFilter === 'low_stock') matchesStock = stock <= (p.min_stock_alert || 2) && stock > 0;
      if (productStockFilter === 'out_of_stock') matchesStock = stock <= 0;

      return matchesSearch && matchesCat && matchesSupp && matchesStock;
    });
  }, [products, deferredProductSearch, productCatFilter, productSupplierFilter, productStockFilter]);

  const filteredProductTotals = useMemo(() => {
    let sold = 0;
    let stock = 0;
    let stockVal = 0;
    let invest = 0;
    let soldVal = 0;
    for (const p of filteredProducts) {
      const s = parseInt(p.total_sold_qty) || 0;
      const st = parseInt(p.current_stock) || 0;
      const bought = parseInt(p.total_purchased_qty || st + s) || st;
      const sp = parseFloat(p.selling_price) || 0;
      const pr = parseFloat(p.piece_rate || p.purchase_price) || 0;
      sold += s;
      stock += st;
      stockVal += st * sp;
      invest += bought * pr;
      soldVal += p.total_sales_revenue && p.total_sales_revenue > 0 ? parseFloat(p.total_sales_revenue) : s * sp;
    }
    return { sold, stock, stockVal, invest, soldVal };
  }, [filteredProducts]);

  const filteredSuppliers = useMemo(() => {
    const q = deferredSupplierSearch.toLowerCase();
    return suppliers.filter((s) => {
      const matchesSearch =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.mobile?.includes(deferredSupplierSearch) ||
        s.city?.toLowerCase().includes(q) ||
        s.gstin?.toLowerCase().includes(q) ||
        s.supplier_code?.toLowerCase().includes(q);

      const matchesStatus =
        !supplierStatusFilter ||
        (supplierStatusFilter.toLowerCase() === 'active' ? s.status?.toLowerCase() === 'active' : s.status?.toLowerCase() === 'inactive');

      let matchesProducts = true;
      const pCount = s.product_count || (s.products_supplied ? s.products_supplied.length : 0);
      if (supplierProductsFilter === 'with_products') matchesProducts = pCount > 0;
      if (supplierProductsFilter === 'no_products') matchesProducts = pCount === 0;

      return matchesSearch && matchesStatus && matchesProducts;
    });
  }, [suppliers, deferredSupplierSearch, supplierStatusFilter, supplierProductsFilter]);

  // Barcode Filtered Products
  const filteredBarcodeProducts = useMemo(() => {
    const q = deferredBarcodeSearch.toLowerCase().trim();
    return products.filter((p) => {
      const matchesSearch =
        !q ||
        p.barcode?.toLowerCase().includes(q) ||
        p.name?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q) ||
        p.supplier_name?.toLowerCase().includes(q) ||
        p.category_name?.toLowerCase().includes(q);

      const matchesCat =
        !barcodeCatFilter ||
        String(p.category_id) === String(barcodeCatFilter) ||
        p.category_name === barcodeCatFilter;

      const matchesSupp =
        !barcodeSupplierFilter ||
        String(p.supplier_id) === String(barcodeSupplierFilter) ||
        p.supplier_name === barcodeSupplierFilter;

      return matchesSearch && matchesCat && matchesSupp;
    });
  }, [products, deferredBarcodeSearch, barcodeCatFilter, barcodeSupplierFilter]);

  const totalBarcodePages = Math.ceil(filteredBarcodeProducts.length / barcodePerPage) || 1;
  const paginatedBarcodeProducts = useMemo(() => {
    const start = (barcodeCurrentPage - 1) * barcodePerPage;
    return filteredBarcodeProducts.slice(start, start + barcodePerPage);
  }, [filteredBarcodeProducts, barcodeCurrentPage, barcodePerPage]);

  const generatePseudoBarcodeBars = (str) => {
    const clean = String(str || '890123456789').replace(/[^a-zA-Z0-9]/g, '');
    const bars = [];
    bars.push('<div class="bar" style="width:2px;background:#000;height:100%;"></div>');
    bars.push('<div style="width:1.5px;"></div>');
    bars.push('<div class="bar" style="width:1.5px;background:#000;height:100%;"></div>');
    bars.push('<div style="width:2px;"></div>');

    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i);
      const w1 = (code % 3) + 1;
      const g = ((code >> 1) % 2) + 1;
      const w2 = ((code >> 2) % 3) + 1;
      bars.push(`<div class="bar" style="width:${w1}px;background:#000;height:100%;"></div>`);
      bars.push(`<div style="width:${g}px;"></div>`);
      bars.push(`<div class="bar" style="width:${w2}px;background:#000;height:100%;"></div>`);
      bars.push('<div style="width:1.5px;"></div>');
    }

    bars.push('<div class="bar" style="width:2px;background:#000;height:100%;"></div>');
    bars.push('<div style="width:1.5px;"></div>');
    bars.push('<div class="bar" style="width:2px;background:#000;height:100%;"></div>');
    return bars.join('');
  };

  const printSingleBarcode = (product) => {
    if (!product) return;
    const barcodeVal = product.barcode || product.sku || `${barcodePrefix}${barcodeSeparator}${product.legacyId || product._id}`;
    const win = window.open('', '_blank');
    if (!win) {
      showToast('error', 'Please allow popups to print barcode labels.');
      return;
    }
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Barcode Label - ${product.name}</title>
        <style>
          @page { size: auto; margin: 0; }
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            margin: 0;
            padding: 12px;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            background: #fff;
          }
          .label-box {
            border: 2px dashed #334155;
            border-radius: 8px;
            padding: 14px 18px;
            text-align: center;
            width: 280px;
            box-sizing: border-box;
          }
          .brand {
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 1.5px;
            text-transform: uppercase;
            color: #b45309;
            margin-bottom: 4px;
          }
          .title {
            font-size: 13px;
            font-weight: 700;
            color: #0f172a;
            margin: 4px 0 6px 0;
            line-height: 1.3;
          }
          .barcode-bars {
            display: flex;
            justify-content: center;
            align-items: flex-end;
            gap: 2px;
            height: 38px;
            margin: 6px auto 4px auto;
          }
          .barcode-val {
            font-family: monospace;
            font-size: 15px;
            font-weight: 900;
            letter-spacing: 3px;
            color: #0f172a;
          }
          .price {
            font-size: 16px;
            font-weight: 800;
            color: #047857;
            margin-top: 6px;
          }
        </style>
      </head>
      <body>
        <div class="label-box">
          <div class="brand">Sastha Sasti Pooja Stores</div>
          <div class="title">${product.name}</div>
          <div class="barcode-bars">
            ${generatePseudoBarcodeBars(barcodeVal)}
          </div>
          <div class="barcode-val">${barcodeVal}</div>
          <div class="price">₹${Number(product.selling_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
      </body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
      win.close();
    }, 400);
  };

  const printAllBarcodes = () => {
    const listToPrint = filteredBarcodeProducts;
    if (listToPrint.length === 0) {
      showToast('warning', 'No products to print.');
      return;
    }
    const win = window.open('', '_blank');
    if (!win) {
      showToast('error', 'Please allow popups to print barcode labels.');
      return;
    }
    const cardsHtml = listToPrint.map((p) => {
      const barcodeVal = p.barcode || p.sku || `${barcodePrefix}${barcodeSeparator}${p.legacyId || p._id}`;
      return `
        <div class="label-card">
          <div class="brand">Sastha Sasti Pooja Stores</div>
          <div class="title">${p.name}</div>
          <div class="barcode-bars">
            ${generatePseudoBarcodeBars(barcodeVal)}
          </div>
          <div class="barcode-val">${barcodeVal}</div>
          <div class="price">₹${Number(p.selling_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
      `;
    }).join('');

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>All Barcode Labels (${listToPrint.length})</title>
        <style>
          @page { size: auto; margin: 4mm; }
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            margin: 0;
            padding: 8px;
            background: #fff;
          }
          .label-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
          }
          .label-card {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 10px;
            width: 220px;
            text-align: center;
            box-sizing: border-box;
            page-break-inside: avoid;
          }
          .brand {
            font-size: 8px;
            font-weight: 800;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            color: #b45309;
          }
          .title {
            font-size: 11px;
            font-weight: 700;
            color: #1e293b;
            margin: 3px 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .barcode-bars {
            display: flex;
            justify-content: center;
            align-items: flex-end;
            gap: 1.5px;
            height: 28px;
            margin: 4px auto 2px auto;
          }
          .barcode-val {
            font-family: monospace;
            font-size: 12px;
            font-weight: 900;
            letter-spacing: 2px;
            color: #0f172a;
          }
          .price {
            font-size: 12px;
            font-weight: 800;
            color: #047857;
            margin-top: 3px;
          }
        </style>
      </head>
      <body>
        <div class="label-grid">
          ${cardsHtml}
        </div>
      </body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
      win.close();
    }, 400);
  };

  // Selected supplier name in combobox
  const selectedSupplierObj = suppliers.find(
    (s) => String(s._id) === String(productDetailForm.supplier_id) || String(s.legacyId) === String(productDetailForm.supplier_id) || String(s.id) === String(productDetailForm.supplier_id)
  );

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-12">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <i className="fas fa-boxes-stacked text-indigo-600 text-lg"></i>
            Product Management
          </h1>
          <p className="text-[13px] text-slate-500 font-normal mt-0.5">Select an entry module below to manage your catalog and billing details</p>
        </div>
      </div>

      {/* 4 Compact Module Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Supplier Details Card */}
        <button
          type="button"
          onClick={() => setActiveTab('supplier-section')}
          className={`group relative bg-white border rounded-xl p-3 sm:p-3.5 shadow-xs transition-all duration-200 flex items-center gap-3 text-left w-full outline-none cursor-pointer ${
            activeTab === 'supplier-section'
              ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-md'
              : 'border-slate-200 hover:border-indigo-300 hover:shadow-md'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-all ${
              activeTab === 'supplier-section'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-indigo-50 text-indigo-600 border-indigo-100 group-hover:bg-indigo-600 group-hover:text-white'
            }`}
          >
            <i className="fas fa-truck text-base"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-indigo-700 transition-colors truncate">
              Supplier Details
            </h3>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">Vendors & products</p>
          </div>
        </button>

        {/* Product Details Card */}
        <button
          type="button"
          onClick={() => setActiveTab('product-section')}
          className={`group relative bg-white border rounded-xl p-3 sm:p-3.5 shadow-xs transition-all duration-200 flex items-center gap-3 text-left w-full outline-none cursor-pointer ${
            activeTab === 'product-section'
              ? 'border-amber-500 ring-2 ring-amber-500/20 shadow-md'
              : 'border-slate-200 hover:border-amber-300 hover:shadow-md'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-all ${
              activeTab === 'product-section'
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-amber-50 text-amber-600 border-amber-100 group-hover:bg-amber-500 group-hover:text-white'
            }`}
          >
            <i className="fas fa-box-open text-base"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-amber-700 transition-colors truncate">
              Product Details
            </h3>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">Catalog & inventory</p>
          </div>
        </button>

        {/* Barcode Details Card */}
        <button
          type="button"
          onClick={() => setActiveTab('barcode-section')}
          className={`group relative bg-white border rounded-xl p-3 sm:p-3.5 shadow-xs transition-all duration-200 flex items-center gap-3 text-left w-full outline-none cursor-pointer ${
            activeTab === 'barcode-section'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md'
              : 'border-slate-200 hover:border-emerald-300 hover:shadow-md'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-all ${
              activeTab === 'barcode-section'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-emerald-50 text-emerald-600 border-emerald-100 group-hover:bg-emerald-600 group-hover:text-white'
            }`}
          >
            <i className="fas fa-barcode text-base"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-emerald-700 transition-colors truncate">
              Barcode Details
            </h3>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">Print labels & tags</p>
          </div>
        </button>

        {/* Invoice Details Card */}
        <button
          type="button"
          onClick={() => setActiveTab('invoice-section')}
          className={`group relative bg-white border rounded-xl p-3 sm:p-3.5 shadow-xs transition-all duration-200 flex items-center gap-3 text-left w-full outline-none cursor-pointer ${
            activeTab === 'invoice-section'
              ? 'border-rose-500 ring-2 ring-rose-500/20 shadow-md'
              : 'border-slate-200 hover:border-rose-300 hover:shadow-md'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-all ${
              activeTab === 'invoice-section'
                ? 'bg-rose-500 text-white border-rose-500'
                : 'bg-rose-50 text-rose-600 border-rose-100 group-hover:bg-rose-500 group-hover:text-white'
            }`}
          >
            <i className="fas fa-file-invoice-dollar text-base"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-rose-700 transition-colors truncate">
              Invoice Details
            </h3>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">Billing & payables</p>
          </div>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 1. SUPPLIER SECTION */}
      {/* ========================================================================= */}
      {activeTab === 'supplier-section' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5 animate-in fade-in">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div>
              <h4 className="text-xl font-semibold text-slate-900">Supplier Management</h4>
              <p className="text-xs text-slate-500 mt-1 font-medium">
                Add new suppliers and manage product associations.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddSupplierModal}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-6 rounded-xl text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer"
            >
              <i className="fas fa-plus"></i> Add Supplier
            </button>
          </div>

          {/* Supplier Search & Filters Bar */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-5 relative">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                <input
                  type="text"
                  value={supplierSearch}
                  onChange={(e) => setSupplierSearch(e.target.value)}
                  placeholder="Search by supplier name, mobile, city, GST..."
                  className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 font-normal"
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  value={supplierStatusFilter}
                  onChange={(e) => setSupplierStatusFilter(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-indigo-500 font-normal"
                >
                  <option value="">All Statuses</option>
                  <option value="Active">Active Only</option>
                  <option value="Inactive">Inactive Only</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  value={supplierProductsFilter}
                  onChange={(e) => setSupplierProductsFilter(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-indigo-500 font-normal"
                >
                  <option value="">All Suppliers</option>
                  <option value="with_products">Has Products (&gt; 0)</option>
                  <option value="no_products">No Products Associated (0)</option>
                </select>
              </div>

              <div className="lg:col-span-2 flex items-center justify-end gap-2">
                <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-1.5 rounded-lg border border-indigo-100 whitespace-nowrap">
                  {filteredSuppliers.length} Suppliers
                </span>
              </div>
            </div>
          </div>

          {/* Supplier Bulk Action Bar */}
          {selectedSupplierIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs">
              <span className="font-semibold text-rose-800 flex items-center gap-2">
                <i className="fas fa-check-square text-rose-600"></i>
                {selectedSupplierIds.length} supplier(s) selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSupplierIds([])}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={bulkDeletingSuppliers}
                  onClick={handleBulkDeleteSuppliers}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <i className={`fas ${bulkDeletingSuppliers ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
                  Delete Selected ({selectedSupplierIds.length})
                </button>
              </div>
            </div>
          )}

          {/* Supplier Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3 w-10 text-center">
                    {(() => {
                      const visIds = filteredSuppliers.map((x) => String(x._id || x.id)).filter(Boolean);
                      const allChecked = visIds.length > 0 && visIds.every((id) => selectedSupplierIds.includes(id));
                      return (
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={() => toggleSelectAllSuppliers(visIds)}
                          className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          title="Select All Suppliers"
                        />
                      );
                    })()}
                  </th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Mobile</th>
                  <th className="py-3 px-4">Products Associated</th>
                  <th className="py-3 px-4">GST Number</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="animate-pulse border-b border-slate-50">
                      <td className="py-4 px-3 text-center"><div className="h-4 w-4 bg-slate-200 rounded mx-auto"></div></td>
                      <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-28 mb-1"></div><div className="h-3 bg-slate-100 rounded w-16"></div></td>
                      <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-24"></div></td>
                      <td className="py-4 px-4"><div className="h-5 bg-slate-200 rounded-full w-20"></div></td>
                      <td className="py-4 px-4"><div className="h-4 bg-slate-200 rounded w-24"></div></td>
                      <td className="py-4 px-4"><div className="h-5 bg-slate-200 rounded-full w-14"></div></td>
                      <td className="py-4 px-4"><div className="h-6 bg-slate-200 rounded-lg w-16 ml-auto"></div></td>
                    </tr>
                  ))
                ) : filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-12 text-center text-slate-400">
                      <i className="fas fa-truck text-3xl mb-2 text-slate-300 block"></i>
                      <p className="font-medium text-slate-600 text-sm">No suppliers found</p>
                      <p className="text-xs mt-1">Click "Add Supplier" to create your first vendor.</p>
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => {
                    const suppId = String(s._id || s.id);
                    const isSelected = selectedSupplierIds.includes(suppId);
                    const suppProducts = products.filter(
                      (p) => String(p.supplier_id) === String(s.legacyId) || String(p.supplier_id) === String(s._id) || p.supplier_name === s.name
                    );
                    const count = suppProducts.length;

                    return (
                      <tr key={suppId} className={`transition-colors ${isSelected ? 'bg-rose-50/50' : 'hover:bg-slate-50'}`}>
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectSupplier(suppId)}
                            className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800 hover:text-indigo-600 transition-colors cursor-pointer" title="Supplier Name">{s.name}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-2">
                            <span><i className="fas fa-map-marker-alt text-slate-400 mr-1"></i>{s.city || 'Tamil Nadu'}</span>
                            {s.email && <span>• <i className="fas fa-envelope text-slate-400 mx-1"></i>{s.email}</span>}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-700">{s.mobile || '—'}</td>
                        <td className="py-3 px-4">
                          {count > 0 ? (
                            <button
                              type="button"
                              onClick={() => openSupplierSheet(s)}
                              className="group inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white transition-all font-semibold text-xs shadow-xs border border-indigo-200 hover:border-indigo-600 cursor-pointer"
                              title={`Click to view all ${count} products & sales sheet`}
                            >
                              <i className="fas fa-boxes text-indigo-500 group-hover:text-white transition-colors"></i>
                              <span>{count} Products</span>
                              <span className="text-[10px] bg-white text-indigo-700 group-hover:bg-indigo-500 group-hover:text-white px-1.5 py-0.5 rounded-md border border-indigo-200 group-hover:border-indigo-400 font-semibold uppercase tracking-wider transition-colors">
                                View Sheet
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openProductModal(s._id || s.legacyId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-amber-100 text-slate-500 hover:text-amber-800 transition-all font-semibold text-xs border border-slate-200 cursor-pointer"
                              title="No products associated yet. Click to add products"
                            >
                              <i className="fas fa-plus text-[10px]"></i>
                              <span>0 Products</span>
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600 font-semibold">{s.gstin || s.gst_number || 'N/A'}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                              (s.status || 'active').toLowerCase() === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {(s.status || 'active').toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openSupplierSheet(s)}
                              title="View Products & Sales Sheet"
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-indigo-600 hover:text-white text-indigo-600 text-xs flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                            >
                              <i className="fas fa-table"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => openViewSupplier(s)}
                              title="View Supplier Profile"
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-indigo-50 text-indigo-600 text-xs flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                            >
                              <i className="fas fa-eye"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSupplierModal(s)}
                              title="Edit Supplier"
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-amber-50 text-amber-600 text-xs flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                            >
                              <i className="fas fa-edit"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSupplier(s._id || s.id, s.name)}
                              disabled={deletingSupplierId === (s._id || s.id)}
                              title="Delete Supplier"
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-rose-50 text-rose-600 text-xs flex items-center justify-center transition-colors shadow-xs cursor-pointer disabled:opacity-50"
                            >
                              <i className={deletingSupplierId === (s._id || s.id) ? "fas fa-spinner fa-spin" : "fas fa-trash-alt"}></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. PRODUCT MANAGEMENT SECTION (Exact C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {activeTab === 'product-section' && (
        <div className="bg-amber-50/50 border border-amber-100 rounded-2xl p-6 shadow-inner space-y-5 animate-in fade-in">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left mb-2">
            <div>
              <h4 className="text-xl font-semibold text-amber-900">Product Management</h4>
              <p className="text-xs text-amber-600/80 mt-1 font-medium">
                View every product individually with supplier, live sold count, stock value, and investment.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openProductModal()}
              className="bg-amber-500 hover:bg-amber-600 text-white font-semibold py-2.5 px-6 rounded-xl text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2 transform hover:-translate-y-0.5 cursor-pointer"
            >
              <i className="fas fa-plus"></i> Add Products Detail
            </button>
          </div>

          {/* Product Overview KPI Cards: Evlo Vangunom, Evlo Invert, Evlo Sales */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-amber-200/90 rounded-xl p-3 shadow-xs">
              <span className="text-[10px] font-semibold uppercase text-amber-700/80 block">
                <i className="fas fa-boxes text-amber-500 mr-1"></i> Total Catalog Items
              </span>
              <span className="text-base sm:text-lg font-bold text-amber-950 font-mono">
                {totalCatalogItems} Products
              </span>
            </div>

            <div className="bg-white border border-indigo-200/90 rounded-xl p-3 shadow-xs">
              <span className="text-[10px] font-semibold uppercase text-indigo-700/80 block">
                <i className="fas fa-truck-loading text-indigo-500 mr-1"></i> Total Purchased
              </span>
              <span className="text-base sm:text-lg font-bold text-indigo-950 font-mono">
                {totalBoughtUnits} Units
              </span>
            </div>

            <div className="bg-white border border-amber-200/90 rounded-xl p-3 shadow-xs">
              <span className="text-[10px] font-semibold uppercase text-amber-700/80 block">
                <i className="fas fa-coins text-amber-600 mr-1"></i> Total Investment
              </span>
              <span className="text-base sm:text-lg font-bold text-amber-900 font-mono">
                ₹{totalInvestedInvert.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="bg-white border border-emerald-200/90 rounded-xl p-3 shadow-xs">
              <span className="text-[10px] font-semibold uppercase text-emerald-700/80 block">
                <i className="fas fa-chart-line text-emerald-600 mr-1"></i> Total Sales (Sold Value)
              </span>
              <span className="text-base sm:text-lg font-bold text-emerald-900 font-mono">
                ₹{totalSoldValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Product Search & Filter Controls */}
          <div className="bg-white p-4 rounded-xl border border-amber-200/90 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-4 relative">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search product name, SKU, barcode, supplier..."
                  className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500 font-normal"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                  >
                    <i className="fas fa-times-circle"></i>
                  </button>
                )}
              </div>

              <div className="lg:col-span-3">
                <select
                  value={productCatFilter}
                  onChange={(e) => setProductCatFilter(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-amber-500 font-normal"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c._id || c.id} value={c.legacyId || c.id || c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  value={productSupplierFilter}
                  onChange={(e) => setProductSupplierFilter(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-amber-500 font-normal"
                >
                  <option value="">All Suppliers</option>
                  {suppliers.map((s) => (
                    <option key={s._id || s.id} value={s.legacyId || s._id || s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  value={productStockFilter}
                  onChange={(e) => setProductStockFilter(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-amber-500 font-normal"
                >
                  <option value="">All Stock</option>
                  <option value="in_stock">In Stock (&gt; 0)</option>
                  <option value="low_stock">Low Stock (≤ Min)</option>
                  <option value="out_of_stock">Out of Stock (0)</option>
                </select>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-amber-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setProductSearch('');
                    setProductCatFilter('');
                    setProductSupplierFilter('');
                    setProductStockFilter('');
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fas fa-undo text-[10px]"></i> Reset Filters
                </button>
                <span className="text-[11px] font-semibold text-amber-900 bg-amber-100/80 px-2.5 py-1 rounded-lg border border-amber-200 whitespace-nowrap">
                  {filteredProducts.length} {filteredProducts.length === 1 ? 'Product' : 'Products'}
                </span>
              </div>
              {selectedProductIds.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                    {selectedProductIds.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedProductIds([])}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeletingProducts}
                    onClick={handleBulkDeleteProducts}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <i className={`fas ${bulkDeletingProducts ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
                    Delete Selected ({selectedProductIds.length})
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Individual Product List Table (one row per product with Supplier column) */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-[11px] text-slate-600 border-collapse">
              <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-semibold border-b border-slate-200 tracking-wide">
                <tr>
                  <th className="py-2.5 px-2.5 text-center w-9">
                    {(() => {
                      const visIds = filteredProducts.map((x) => String(x._id || x.id)).filter(Boolean);
                      const allChecked = visIds.length > 0 && visIds.every((id) => selectedProductIds.includes(id));
                      return (
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={() => toggleSelectAllProducts(visIds)}
                          className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          title="Select All Products"
                        />
                      );
                    })()}
                  </th>
                  <th className="py-2.5 px-2 text-center w-8">#</th>
                  <th className="py-2.5 px-2.5 min-w-[160px]">Product & SKU</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">
                    <i className="fas fa-barcode mr-1"></i>Barcode
                  </th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Supplier</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">Category</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Piece Rate</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Sell Price</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Sold</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Stock</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Stock Value</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Investment</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Sold Value</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="animate-pulse border-b border-slate-50">
                      <td className="py-3 px-2.5 text-center"><div className="h-4 w-4 bg-slate-200 rounded mx-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-3.5 bg-slate-200 rounded w-5 mx-auto"></div></td>
                      <td className="py-3 px-2.5"><div className="h-3.5 bg-slate-200 rounded w-32 mb-1"></div><div className="h-2.5 bg-slate-100 rounded w-20"></div></td>
                      <td className="py-3 px-2"><div className="h-5 bg-slate-200 rounded w-14 mx-auto"></div></td>
                      <td className="py-3 px-2.5"><div className="h-5 bg-slate-200 rounded w-24"></div></td>
                      <td className="py-3 px-2"><div className="h-5 bg-slate-200 rounded w-16"></div></td>
                      <td className="py-3 px-2"><div className="h-3.5 bg-slate-200 rounded w-14 ml-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-3.5 bg-slate-200 rounded w-14 ml-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-5 bg-slate-200 rounded w-8 mx-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-5 bg-slate-200 rounded w-8 mx-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-3.5 bg-slate-200 rounded w-16 ml-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-3.5 bg-slate-200 rounded w-16 ml-auto"></div></td>
                      <td className="py-3 px-2"><div className="h-3.5 bg-slate-200 rounded w-16 ml-auto"></div></td>
                      <td className="py-3 px-2.5"><div className="h-6 bg-slate-200 rounded w-20 ml-auto"></div></td>
                    </tr>
                  ))
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan="14" className="py-12 text-center text-amber-400">
                      <i className="fas fa-box-open text-3xl mb-3 block text-amber-300"></i>
                      <p className="font-medium text-amber-700 text-sm">No products found</p>
                      <p className="text-xs mt-1">Click "Add Products Detail" to add products under a supplier.</p>
                    </td>
                  </tr>
                ) : (
                  filteredProducts.slice(0, visibleProductLimit).map((p, index) => {
                    const sold = parseInt(p.total_sold_qty) || 0;
                    const stock = parseInt(p.current_stock) || 0;
                    const bought = parseInt(p.total_purchased_qty || stock + sold) || stock;
                    const pieceRate = parseFloat(p.piece_rate || p.purchase_price) || 0;
                    const sellingPrice = parseFloat(p.selling_price) || 0;
                    const invest = bought * pieceRate;
                    const stockVal = stock * sellingPrice;
                    const soldVal = p.total_sales_revenue && p.total_sales_revenue > 0 ? parseFloat(p.total_sales_revenue) : sold * sellingPrice;

                    const rawSupplierId = p.supplier_id;
                    const supplierId =
                      rawSupplierId && typeof rawSupplierId === 'object'
                        ? rawSupplierId._id || rawSupplierId.id || rawSupplierId.legacyId
                        : rawSupplierId;
                    const supplierName = (p.supplier_name || '').trim();
                    const supplier =
                      (supplierId != null ? supplierLookupMap.byId.get(String(supplierId)) : null) ||
                      (supplierName
                        ? supplierLookupMap.byName.get(supplierName) ||
                          supplierLookupMap.byName.get(supplierName.toLowerCase())
                        : null);
                    const resolvedSupplierName = supplier?.name || supplierName || 'Direct';
                    const supplierTarget = supplier || (resolvedSupplierName !== 'Direct' ? { _id: supplierId || resolvedSupplierName, name: resolvedSupplierName } : null);
                    const prodId = p._id || p.id;
                    const isProdSelected = selectedProductIds.includes(String(prodId));

                    return (
                      <tr key={prodId || index} className={`transition-colors ${isProdSelected ? 'bg-rose-50/50' : 'hover:bg-amber-50/40'}`}>
                        <td className="py-2.5 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isProdSelected}
                            onChange={() => toggleSelectProduct(prodId)}
                            className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-2 text-slate-400 font-mono text-center font-semibold">
                          {index + 1}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <div className="font-semibold text-slate-900 leading-snug">{p.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            SKU: {p.sku || p.code || 'N/A'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 text-[10px]">
                            <i className="fas fa-barcode text-slate-400"></i> {p.barcode || '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          {supplierTarget ? (
                            <button
                              type="button"
                              onClick={() => openSupplierSheet(supplierTarget, { directAllProducts: true })}
                              className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 hover:border-indigo-600 font-semibold text-[10px] transition-colors cursor-pointer inline-flex items-center gap-1"
                              title={`View all products from ${resolvedSupplierName}`}
                            >
                              <i className="fas fa-truck text-[9px]"></i>
                              <span>{resolvedSupplierName}</span>
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 font-semibold text-[10px] inline-flex items-center gap-1">
                              <i className="fas fa-truck text-slate-400 text-[9px]"></i>
                              <span>{resolvedSupplierName}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            {p.category_name || 'General'}
                          </span>
                          {p.subcategory_name && (
                            <div className="text-[10px] text-slate-400 font-medium mt-0.5">{p.subcategory_name}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold text-slate-800 text-right whitespace-nowrap">
                          ₹{pieceRate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold text-emerald-700 text-right whitespace-nowrap">
                          ₹{sellingPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span className={`inline-block font-mono font-semibold px-2 py-0.5 rounded text-[11px] ${sold > 0 ? 'bg-emerald-100 text-emerald-800' : 'text-slate-400'}`}>
                            {sold}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span className={`inline-block font-mono font-semibold px-2 py-0.5 rounded text-[11px] ${stock > 0 ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-800'}`}>
                            {stock}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold text-emerald-700 text-right whitespace-nowrap">
                          ₹{stockVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold text-amber-900 text-right whitespace-nowrap">
                          ₹{invest.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-semibold text-indigo-900 text-right whitespace-nowrap">
                          ₹{soldVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditSingleProduct(p)}
                              title="Edit Product"
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-500 text-amber-700 hover:text-white border border-amber-200 hover:border-amber-500 text-[10px] transition-colors cursor-pointer"
                            >
                              <i className="fas fa-edit"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => printSingleBarcode(p)}
                              title="Print Barcode"
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 text-[10px] transition-colors cursor-pointer"
                            >
                              <i className="fas fa-barcode"></i>
                            </button>
                            <button
                              type="button"
                              disabled={deletingProductId === prodId}
                              onClick={() => handleDeleteProduct(prodId, p.name)}
                              title="Delete Product"
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 hover:border-rose-600 text-[10px] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <i className={`fas ${deletingProductId === prodId ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {!loading && filteredProducts.length > 0 && (
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-semibold">
                  <tr>
                    <td colSpan="8" className="py-2.5 px-2.5 font-semibold text-slate-700 uppercase tracking-wider text-right text-[10px]">
                      Total Summary:
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-semibold text-emerald-800 text-[11px] bg-emerald-50 whitespace-nowrap">
                      {filteredProductTotals.sold}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-semibold text-amber-900 text-[11px] bg-amber-50 whitespace-nowrap">
                      {filteredProductTotals.stock}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-emerald-800 text-[11px] bg-emerald-50 whitespace-nowrap">
                      ₹{filteredProductTotals.stockVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-amber-900 text-[11px] bg-amber-50 whitespace-nowrap">
                      ₹{filteredProductTotals.invest.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-indigo-900 text-[11px] bg-indigo-50 whitespace-nowrap">
                      ₹{filteredProductTotals.soldVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-2.5"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {!loading && filteredProducts.length > visibleProductLimit && (
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setVisibleProductLimit((prev) => prev + 50)}
                className="px-4 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-50 text-amber-900 text-xs font-semibold shadow-xs cursor-pointer"
              >
                Load More ({filteredProducts.length - visibleProductLimit} remaining)
              </button>
              <button
                type="button"
                onClick={() => setVisibleProductLimit(filteredProducts.length)}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Show All ({filteredProducts.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. BARCODE DETAILS SECTION */}
      {/* ========================================================================= */}
      {activeTab === 'barcode-section' && (
        <div className="bg-white border border-emerald-200/90 rounded-2xl p-6 shadow-sm space-y-6 animate-in fade-in">
          {/* Header */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h4 className="text-xl font-semibold text-emerald-950 flex items-center gap-2">
                <i className="fas fa-barcode text-emerald-600"></i>
                Barcode Management
              </h4>
              <p className="text-xs text-slate-500 mt-1 font-medium">
                Generate and print barcode labels for products, idol inventory, and showroom shelves.
              </p>
            </div>
            <button
              type="button"
              onClick={printAllBarcodes}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-6 rounded-xl text-sm shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <i className="fas fa-barcode"></i> Print All Barcodes
            </button>
          </div>

          {/* Barcode Search & Filter Controls (Matching C:\xampp\htdocs\billing\billingsoftwaregod) */}
          <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-200/90 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              {/* Search Input */}
              <div className="lg:col-span-5 relative">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                <input
                  type="text"
                  value={barcodeSearch}
                  onChange={(e) => {
                    setBarcodeSearch(e.target.value);
                    setBarcodeCurrentPage(1);
                  }}
                  placeholder="Search Barcode No., Product Name, SKU, Supplier..."
                  className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-normal"
                />
                {barcodeSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setBarcodeSearch('');
                      setBarcodeCurrentPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                  >
                    <i className="fas fa-times-circle"></i>
                  </button>
                )}
              </div>

              {/* Category Filter */}
              <div className="lg:col-span-3">
                <select
                  value={barcodeCatFilter}
                  onChange={(e) => {
                    setBarcodeCatFilter(e.target.value);
                    setBarcodeCurrentPage(1);
                  }}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-normal"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c._id || c.id} value={c._id || c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Supplier Filter */}
              <div className="lg:col-span-2">
                <select
                  value={barcodeSupplierFilter}
                  onChange={(e) => {
                    setBarcodeSupplierFilter(e.target.value);
                    setBarcodeCurrentPage(1);
                  }}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-normal"
                >
                  <option value="">All Suppliers</option>
                  {suppliers.map((s) => (
                    <option key={s._id || s.id} value={s._id || s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reset & Badge */}
              <div className="lg:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBarcodeSearch('');
                    setBarcodeCatFilter('');
                    setBarcodeSupplierFilter('');
                    setBarcodeCurrentPage(1);
                  }}
                  title="Reset Filters"
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fas fa-undo text-[10px]"></i> Reset
                </button>
                <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 whitespace-nowrap">
                  {filteredBarcodeProducts.length} Barcodes
                </span>
              </div>
            </div>
          </div>

          {/* Barcode Products Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-100/90 text-slate-700 uppercase text-[10px] font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 min-w-[150px]">Barcode No.</th>
                  <th className="py-3 px-4 min-w-[220px]">Product Name & SKU</th>
                  <th className="py-3 px-4 min-w-[130px]">Category</th>
                  <th className="py-3 px-4 min-w-[140px]">Supplier Name</th>
                  <th className="py-3 px-4 text-center min-w-[80px]">Stock</th>
                  <th className="py-3 px-4 text-right min-w-[110px]">Selling Price</th>
                  <th className="py-3 px-4 text-right min-w-[120px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {paginatedBarcodeProducts.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-12 text-center text-slate-400">
                      <i className="fas fa-barcode text-3xl mb-3 block text-slate-300"></i>
                      <p className="font-medium text-slate-600 text-sm">No barcodes found</p>
                      <p className="text-xs mt-1">Add products or suppliers to generate barcodes.</p>
                    </td>
                  </tr>
                ) : (
                  paginatedBarcodeProducts.map((p) => {
                    const barcodeVal = p.barcode || p.sku || `${barcodePrefix}${barcodeSeparator}${p.legacyId || p._id}`;
                    return (
                      <tr key={p._id || p.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-mono font-semibold text-xs border border-emerald-200">
                            <i className="fas fa-barcode text-emerald-600"></i>
                            {barcodeVal}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <span className="font-mono text-[10px] text-slate-400">{p.sku || 'SKU-NONE'}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[10px]">
                            {p.category_name || 'General'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700">
                          {p.supplier_name || '—'}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-semibold">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] ${
                              (p.current_stock || 0) > 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {p.current_stock || 0}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700">
                          ₹{Number(p.selling_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => printSingleBarcode(p)}
                            className="bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-600 hover:text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <i className="fas fa-print text-[11px]"></i> Print Label
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Barcode Pagination Controls */}
          {filteredBarcodeProducts.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-500 font-medium">
                <span>
                  Showing {Math.min((barcodeCurrentPage - 1) * barcodePerPage + 1, filteredBarcodeProducts.length)} to{' '}
                  {Math.min(barcodeCurrentPage * barcodePerPage, filteredBarcodeProducts.length)} of{' '}
                  {filteredBarcodeProducts.length} entries
                </span>
                <span className="mx-1">•</span>
                <label className="flex items-center gap-1.5">
                  <span>Show</span>
                  <select
                    value={barcodePerPage}
                    onChange={(e) => {
                      setBarcodePerPage(Number(e.target.value));
                      setBarcodeCurrentPage(1);
                    }}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs outline-none focus:border-emerald-500 font-normal text-slate-700 cursor-pointer"
                  >
                    <option value="10">10</option>
                    <option value="25">25</option>
                    <option value="50">50</option>
                    <option value="100">100</option>
                  </select>
                  <span>per page</span>
                </label>
              </div>

              {totalBarcodePages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={barcodeCurrentPage <= 1}
                    onClick={() => setBarcodeCurrentPage((prev) => Math.max(1, prev - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-semibold text-xs"
                  >
                    Prev
                  </button>
                  <span className="px-2 font-semibold text-slate-700">
                    {barcodeCurrentPage} / {totalBarcodePages}
                  </span>
                  <button
                    type="button"
                    disabled={barcodeCurrentPage >= totalBarcodePages}
                    onClick={() => setBarcodeCurrentPage((prev) => Math.min(totalBarcodePages, prev + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-semibold text-xs"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. INVOICE DETAILS SECTION */}
      {/* ========================================================================= */}
      {activeTab === 'invoice-section' && (
        <div className="bg-white border border-rose-200/90 rounded-2xl p-6 shadow-sm space-y-6 animate-in fade-in">
          <div className="border-b border-slate-100 pb-4">
            <h4 className="text-xl font-semibold text-slate-900">Supplier Invoices Register</h4>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              Manage supplier purchase amounts, track payments, and update settlement status.
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3.5 px-4 font-semibold text-slate-700">Supplier</th>
                  <th className="py-3.5 px-4 font-semibold text-slate-700">Purchased Amount</th>
                  <th className="py-3.5 px-4 font-semibold text-slate-700">Paid Amount</th>
                  <th className="py-3.5 px-4 font-semibold text-slate-700">Balance Due</th>
                  <th className="py-3.5 px-4 font-semibold text-slate-700">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-12 text-center text-slate-400">
                      No supplier invoices available yet.
                    </td>
                  </tr>
                ) : (
                  suppliers.map((s) => (
                    <tr key={s._id || s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-slate-900">{s.name}</td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                        ₹{(s.total_purchased || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-emerald-700">
                        ₹{(s.total_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-rose-700">
                        ₹{(s.balance_due || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            s.payment_status === 'Paid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : s.payment_status === 'Partially Paid'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {s.payment_status || 'Unpaid'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* EXACT "Add Products Detail" MODAL (from C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {showProductModal && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-3 sm:p-6 py-8">
          <div className="bg-white rounded-2xl w-full max-w-5xl shadow-2xl relative animate-in fade-in zoom-in-95 my-auto max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white rounded-t-2xl z-20 shadow-xs">
              <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <i className="fas fa-box-open text-amber-600"></i>
                <span>{editingProductId ? 'Edit Product Details' : 'Add Products Detail'}</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowProductModal(false);
                  setEditingProductId(null);
                }}
                className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 p-2 rounded-xl transition-colors cursor-pointer"
              >
                <i className="fas fa-times text-lg"></i>
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleSaveProductDetail} id="product-detail-modal-form" className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
              {/* 1. Supplier Information */}
              <div className="bg-indigo-50/30 p-5 rounded-xl border border-indigo-100">
                <h4 className="text-sm font-semibold text-slate-800 border-b border-indigo-200 pb-2 mb-4 flex items-center gap-2">
                  <i className="fas fa-truck text-indigo-500"></i>
                  <span>1. Supplier Information</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Supplier Combobox */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Supplier Name
                      </label>
                      <button
                        type="button"
                        onClick={openQuickAddSupplierModal}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <i className="fas fa-plus-circle text-xs"></i> + New Supplier
                      </button>
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSupplierComboboxOpen(!supplierComboboxOpen)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-left flex items-center justify-between outline-none focus:border-indigo-500 hover:border-slate-300 shadow-xs cursor-pointer"
                      >
                        <span className={`truncate font-medium ${selectedSupplierObj ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
                          {selectedSupplierObj ? selectedSupplierObj.name : 'Select or search supplier...'}
                        </span>
                        <i className="fas fa-chevron-down text-xs text-slate-400"></i>
                      </button>

                      {supplierComboboxOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                          <div className="p-2 border-b border-slate-100 bg-slate-50 relative">
                            <i className="fas fa-search absolute left-4.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                            <input
                              type="text"
                              value={supplierSearchTerm}
                              onChange={(e) => setSupplierSearchTerm(e.target.value)}
                              placeholder="Search supplier by name, mobile, city..."
                              className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-500 font-normal"
                              autoFocus
                            />
                          </div>

                          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                            {suppliers
                              .filter((s) => !supplierSearchTerm || s.name?.toLowerCase().includes(supplierSearchTerm.toLowerCase()))
                              .map((s) => (
                                <button
                                  key={s._id || s.id}
                                  type="button"
                                  onClick={() => {
                                    setProductDetailForm((prev) => ({ ...prev, supplier_id: s._id || s.legacyId || s.id }));
                                    setSupplierComboboxOpen(false);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs hover:bg-indigo-50 transition-colors flex items-center justify-between cursor-pointer"
                                >
                                  <div>
                                    <strong className="text-slate-900 block">{s.name}</strong>
                                    <span className="text-[10px] text-slate-400 font-mono">{s.mobile || s.city || 'Vendor'}</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-indigo-700 font-semibold">{s.supplier_code || 'SUP'}</span>
                                </button>
                              ))}
                          </div>

                          <div className="p-2 border-t border-slate-100 bg-slate-50">
                            <button
                              type="button"
                              onClick={() => {
                                setSupplierComboboxOpen(false);
                                openQuickAddSupplierModal();
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors flex items-center justify-between border border-indigo-200 cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5">
                                <i className="fas fa-user-plus text-indigo-600"></i>
                                <span>+ Add New Supplier</span>
                              </span>
                              <span className="text-[10px] bg-white text-indigo-600 px-1.5 py-0.5 rounded font-mono uppercase tracking-wider font-semibold">
                                Quick Add
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Supply Date */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Supply / Purchase Date
                    </label>
                    <input
                      type="date"
                      value={productDetailForm.supply_date}
                      onChange={(e) => setProductDetailForm({ ...productDetailForm, supply_date: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono outline-none focus:border-indigo-500 transition-all cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Products Supplied (Multi-row dynamic fields) */}
              <div className="bg-slate-50/50 p-5 rounded-xl border border-slate-200 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                  <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                    <i className="fas fa-box-open text-amber-500"></i>
                    <span>2. Products Supplied</span>
                  </h4>
                  <button
                    type="button"
                    onClick={addProductRow}
                    className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <i className="fas fa-plus"></i> Add Another Product
                  </button>
                </div>

                <div className="space-y-4">
                  {productDetailForm.products.map((row, idx) => (
                    <div
                      key={idx}
                      className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-4 border border-amber-200 rounded-xl bg-white shadow-xs"
                    >
                      {productDetailForm.products.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeProductRow(idx)}
                          className="absolute -top-2 -right-2 bg-rose-100 text-rose-600 rounded-full w-6 h-6 flex items-center justify-center hover:bg-rose-500 hover:text-white transition-colors shadow-sm cursor-pointer z-10"
                          title="Remove product"
                        >
                          <i className="fas fa-times text-xs"></i>
                        </button>
                      )}

                      {/* Product Name - MANDATORY */}
                      <div className="md:col-span-1">
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">
                          Product Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={row.name}
                          onChange={(e) => handleProductRowChange(idx, 'name', e.target.value)}
                          placeholder="e.g. Brass Ganesha Idol"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-amber-500 font-normal text-slate-900"
                        />
                      </div>

                      {/* Category Combobox */}
                      {(() => {
                        const filteredCats = catFiltering && row.category
                          ? categories.filter((c) =>
                              c.name.toLowerCase().includes(row.category.toLowerCase())
                            )
                          : categories;
                        return (
                          <div className="relative cat-combobox-wrapper">
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[10px] font-medium text-slate-700">Category</label>
                              <button
                                type="button"
                                onClick={() => openQuickAddCategoryModal(idx, row.category)}
                                className="text-[10px] text-amber-700 hover:text-amber-800 font-semibold flex items-center gap-0.5 cursor-pointer"
                                title="Add new category"
                              >
                                <i className="fas fa-plus-circle text-[10px]"></i> New
                              </button>
                            </div>
                            <div className="relative">
                              <input
                                type="text"
                                value={row.category}
                                onFocus={() => {
                                  setActiveCatDropdownIdx(idx);
                                  setCatFiltering(false);
                                  setCatHighlightIdx(categories.length > 0 ? 0 : -1);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (activeCatDropdownIdx !== idx) {
                                      setActiveCatDropdownIdx(idx);
                                      setCatHighlightIdx(filteredCats.length > 0 ? 0 : -1);
                                    } else if (filteredCats.length > 0) {
                                      setCatHighlightIdx((prev) => {
                                        const cur = prev >= 0 && prev < filteredCats.length ? prev : -1;
                                        return (cur + 1) % filteredCats.length;
                                      });
                                    }
                                  } else if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (activeCatDropdownIdx !== idx) {
                                      setActiveCatDropdownIdx(idx);
                                      setCatHighlightIdx(filteredCats.length > 0 ? filteredCats.length - 1 : -1);
                                    } else if (filteredCats.length > 0) {
                                      setCatHighlightIdx((prev) =>
                                        prev <= 0 || prev >= filteredCats.length ? filteredCats.length - 1 : prev - 1
                                      );
                                    }
                                  } else if (e.key === 'Enter' && activeCatDropdownIdx === idx) {
                                    const safeIdx = catHighlightIdx >= 0 && catHighlightIdx < filteredCats.length ? catHighlightIdx : 0;
                                    if (filteredCats[safeIdx]) {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      handleProductRowChange(idx, 'category', filteredCats[safeIdx].name);
                                      setActiveCatDropdownIdx(null);
                                      setCatFiltering(false);
                                      setCatHighlightIdx(-1);
                                    }
                                  } else if (e.key === 'Escape' && activeCatDropdownIdx === idx) {
                                    e.stopPropagation();
                                    setActiveCatDropdownIdx(null);
                                    setCatHighlightIdx(-1);
                                  }
                                }}
                                onChange={(e) => {
                                  handleProductRowChange(idx, 'category', e.target.value);
                                  setActiveCatDropdownIdx(idx);
                                  setCatFiltering(Boolean(e.target.value));
                                  setCatHighlightIdx(0);
                                }}
                                placeholder="Search or type Category"
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 py-1.5 text-xs outline-none focus:border-amber-500 font-normal"
                              />
                              <button
                                type="button"
                                tabIndex={-1}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={(e) => {
                                  const isOpen = activeCatDropdownIdx === idx;
                                  if (isOpen) {
                                    setActiveCatDropdownIdx(null);
                                    setCatFiltering(false);
                                    setCatHighlightIdx(-1);
                                  } else {
                                    setActiveCatDropdownIdx(idx);
                                    setCatFiltering(false);
                                    setCatHighlightIdx(categories.length > 0 ? 0 : -1);
                                    e.currentTarget.previousElementSibling?.focus();
                                  }
                                }}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-700 px-1 py-0.5 cursor-pointer"
                                title="Show categories"
                              >
                                <i className={`fas fa-chevron-down text-[10px] transition-transform ${activeCatDropdownIdx === idx ? 'rotate-180' : ''}`}></i>
                              </button>
                            </div>
                            {activeCatDropdownIdx === idx && (
                              <div
                                className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto py-1 animate-in fade-in zoom-in-95"
                                onMouseDown={(e) => e.preventDefault()}
                              >
                                {filteredCats.map((c, cIdx) => (
                                  <div
                                    key={c._id || c.id}
                                    ref={(el) => {
                                      if (el && cIdx === catHighlightIdx && el.parentElement) {
                                        const p = el.parentElement;
                                        if (el.offsetTop < p.scrollTop) {
                                          p.scrollTop = el.offsetTop;
                                        } else if (el.offsetTop + el.offsetHeight > p.scrollTop + p.clientHeight) {
                                          p.scrollTop = el.offsetTop + el.offsetHeight - p.clientHeight;
                                        }
                                      }
                                    }}
                                    onMouseEnter={() => setCatHighlightIdx(cIdx)}
                                    onClick={() => {
                                      handleProductRowChange(idx, 'category', c.name);
                                      setActiveCatDropdownIdx(null);
                                      setCatFiltering(false);
                                      setCatHighlightIdx(-1);
                                    }}
                                    className={`px-3 py-1.5 text-xs cursor-pointer flex items-center justify-between transition-colors font-medium ${
                                      cIdx === catHighlightIdx
                                        ? 'bg-amber-100 text-amber-900'
                                        : 'text-slate-700 hover:bg-amber-50 hover:text-amber-900'
                                    }`}
                                  >
                                    <span>{c.name}</span>
                                    <span className="text-[10px] text-slate-400 font-mono">{c.code}</span>
                                  </div>
                                ))}

                                {filteredCats.length === 0 && (
                                  <div className="px-3 py-2 text-xs text-slate-400 italic bg-slate-50">
                                    No category found for "{row.category}"
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    openQuickAddCategoryModal(idx, row.category);
                                    setActiveCatDropdownIdx(null);
                                    setCatHighlightIdx(-1);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-100/70 border-t border-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <i className="fas fa-plus text-[10px]"></i> Add Category "{row.category || 'New'}"
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Subcategory Combobox */}
                      {(() => {
                        const filteredSubcats = subcategories.filter((s) => {
                          const matchesCat =
                            !row.category ||
                            !s.category_name ||
                            s.category_name.toLowerCase() === row.category.toLowerCase();
                          const matchesSearch =
                            !subcatFiltering ||
                            !row.subcategory ||
                            s.name.toLowerCase().includes(row.subcategory.toLowerCase());
                          return matchesCat && matchesSearch;
                        });
                        return (
                          <div className="relative subcat-combobox-wrapper">
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[10px] font-medium text-slate-700">Subcategory</label>
                              <button
                                type="button"
                                onClick={() => openQuickAddSubcategoryModal(idx, row.subcategory, row.category)}
                                className="text-[10px] text-amber-700 hover:text-amber-800 font-semibold flex items-center gap-0.5 cursor-pointer"
                                title="Add new subcategory"
                              >
                                <i className="fas fa-plus-circle text-[10px]"></i> New
                              </button>
                            </div>
                            <div className="relative">
                              <input
                                type="text"
                                value={row.subcategory}
                                onFocus={() => {
                                  setActiveSubcatDropdownIdx(idx);
                                  setSubcatFiltering(false);
                                  setSubcatHighlightIdx(filteredSubcats.length > 0 ? 0 : -1);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (activeSubcatDropdownIdx !== idx) {
                                      setActiveSubcatDropdownIdx(idx);
                                      setSubcatHighlightIdx(filteredSubcats.length > 0 ? 0 : -1);
                                    } else if (filteredSubcats.length > 0) {
                                      setSubcatHighlightIdx((prev) => {
                                        const cur = prev >= 0 && prev < filteredSubcats.length ? prev : -1;
                                        return (cur + 1) % filteredSubcats.length;
                                      });
                                    }
                                  } else if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (activeSubcatDropdownIdx !== idx) {
                                      setActiveSubcatDropdownIdx(idx);
                                      setSubcatHighlightIdx(filteredSubcats.length > 0 ? filteredSubcats.length - 1 : -1);
                                    } else if (filteredSubcats.length > 0) {
                                      setSubcatHighlightIdx((prev) =>
                                        prev <= 0 || prev >= filteredSubcats.length ? filteredSubcats.length - 1 : prev - 1
                                      );
                                    }
                                  } else if (e.key === 'Enter' && activeSubcatDropdownIdx === idx) {
                                    const safeIdx = subcatHighlightIdx >= 0 && subcatHighlightIdx < filteredSubcats.length ? subcatHighlightIdx : 0;
                                    if (filteredSubcats[safeIdx]) {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      handleProductRowChange(idx, 'subcategory', filteredSubcats[safeIdx].name);
                                      setActiveSubcatDropdownIdx(null);
                                      setSubcatFiltering(false);
                                      setSubcatHighlightIdx(-1);
                                    }
                                  } else if (e.key === 'Escape' && activeSubcatDropdownIdx === idx) {
                                    e.stopPropagation();
                                    setActiveSubcatDropdownIdx(null);
                                    setSubcatHighlightIdx(-1);
                                  }
                                }}
                                onChange={(e) => {
                                  handleProductRowChange(idx, 'subcategory', e.target.value);
                                  setActiveSubcatDropdownIdx(idx);
                                  setSubcatFiltering(Boolean(e.target.value));
                                  setSubcatHighlightIdx(0);
                                }}
                                placeholder="Search or type Subcat"
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 py-1.5 text-xs outline-none focus:border-amber-500 font-normal"
                              />
                              <button
                                type="button"
                                tabIndex={-1}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={(e) => {
                                  const isOpen = activeSubcatDropdownIdx === idx;
                                  if (isOpen) {
                                    setActiveSubcatDropdownIdx(null);
                                    setSubcatFiltering(false);
                                    setSubcatHighlightIdx(-1);
                                  } else {
                                    setActiveSubcatDropdownIdx(idx);
                                    setSubcatFiltering(false);
                                    setSubcatHighlightIdx(filteredSubcats.length > 0 ? 0 : -1);
                                    e.currentTarget.previousElementSibling?.focus();
                                  }
                                }}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-700 px-1 py-0.5 cursor-pointer"
                                title="Show subcategories"
                              >
                                <i className={`fas fa-chevron-down text-[10px] transition-transform ${activeSubcatDropdownIdx === idx ? 'rotate-180' : ''}`}></i>
                              </button>
                            </div>
                            {activeSubcatDropdownIdx === idx && (
                              <div
                                className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto py-1 animate-in fade-in zoom-in-95"
                                onMouseDown={(e) => e.preventDefault()}
                              >
                                {filteredSubcats.map((s, sIdx) => (
                                  <div
                                    key={s._id || s.id}
                                    ref={(el) => {
                                      if (el && sIdx === subcatHighlightIdx && el.parentElement) {
                                        const p = el.parentElement;
                                        if (el.offsetTop < p.scrollTop) {
                                          p.scrollTop = el.offsetTop;
                                        } else if (el.offsetTop + el.offsetHeight > p.scrollTop + p.clientHeight) {
                                          p.scrollTop = el.offsetTop + el.offsetHeight - p.clientHeight;
                                        }
                                      }
                                    }}
                                    onMouseEnter={() => setSubcatHighlightIdx(sIdx)}
                                    onClick={() => {
                                      handleProductRowChange(idx, 'subcategory', s.name);
                                      setActiveSubcatDropdownIdx(null);
                                      setSubcatFiltering(false);
                                      setSubcatHighlightIdx(-1);
                                    }}
                                    className={`px-3 py-1.5 text-xs cursor-pointer flex items-center justify-between transition-colors font-medium ${
                                      sIdx === subcatHighlightIdx
                                        ? 'bg-amber-100 text-amber-900'
                                        : 'text-slate-700 hover:bg-amber-50 hover:text-amber-900'
                                    }`}
                                  >
                                    <span>{s.name}</span>
                                    <span className="text-[10px] text-amber-700 bg-amber-50 px-1 rounded">
                                      {s.category_name || 'General'}
                                    </span>
                                  </div>
                                ))}

                                {filteredSubcats.length === 0 && (
                                  <div className="px-3 py-2 text-xs text-slate-400 italic bg-slate-50">
                                    No subcategory found for "{row.subcategory}"
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    openQuickAddSubcategoryModal(idx, row.subcategory, row.category);
                                    setActiveSubcatDropdownIdx(null);
                                    setSubcatHighlightIdx(-1);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-100/70 border-t border-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <i className="fas fa-plus text-[10px]"></i> Add Subcategory "{row.subcategory || 'New'}"
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Pieces Count */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">Pieces Count</label>
                        <input
                          type="number"
                          min="0"
                          value={row.units}
                          onChange={(e) => handleProductRowChange(idx, 'units', e.target.value)}
                          placeholder="e.g. 10"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-normal outline-none focus:border-amber-500"
                        />
                      </div>

                      {/* One Piece Rate */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">One Piece Rate (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.piece_rate}
                          onChange={(e) => handleProductRowChange(idx, 'piece_rate', e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono outline-none focus:border-amber-500"
                        />
                      </div>

                      {/* Total Purchase Price (Read-only) */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">Total Purchase Price (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.purchase_price}
                          readOnly
                          className="w-full bg-slate-100 border border-slate-200 text-slate-600 font-normal font-mono rounded-lg px-2.5 py-1.5 text-xs outline-none cursor-not-allowed"
                        />
                      </div>

                      {/* Margin Percentage */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">Margin Percentage (%)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={row.margin_percentage}
                          onChange={(e) => handleProductRowChange(idx, 'margin_percentage', e.target.value)}
                          placeholder="60.00"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono outline-none focus:border-amber-500"
                        />
                      </div>

                      {/* Selling Price */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">Selling Price (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.selling_price}
                          onChange={(e) => handleProductRowChange(idx, 'selling_price', e.target.value)}
                          className="w-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-normal font-mono rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                      </div>

                      {/* GST */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">GST (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          value={row.gst}
                          onChange={(e) => handleProductRowChange(idx, 'gst', e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono outline-none focus:border-amber-500"
                        />
                      </div>

                      {/* Barcode */}
                      <div>
                        <label className="block text-[10px] font-medium text-slate-700 mb-1">Barcode</label>
                        <div className="relative">
                          <input
                            type="text"
                            value={row.barcode}
                            onChange={(e) => handleProductRowChange(idx, 'barcode', e.target.value)}
                            placeholder="Scan or enter barcode"
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-800 font-mono font-normal outline-none focus:border-amber-500"
                          />
                          <i className="fas fa-barcode absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Datalists for categories and subcategories */}
                <datalist id="cat-datalist">
                  {categories.map((c) => (
                    <option key={c._id || c.id} value={c.name} />
                  ))}
                </datalist>
                <datalist id="subcat-datalist">
                  {subcategories.map((s) => (
                    <option key={s._id || s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              {/* 3. Payment Information */}
              <div className="bg-emerald-50/30 p-5 rounded-xl border border-emerald-100 space-y-4">
                <h4 className="text-sm font-semibold text-slate-800 border-b border-emerald-200 pb-2 flex items-center gap-2">
                  <i className="fas fa-credit-card text-emerald-500"></i>
                  <span>3. Payment Information</span>
                </h4>

                <div className="mb-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Total Amount Purchased (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={productDetailForm.total_amount_purchased}
                    readOnly
                    className="w-full md:w-1/3 bg-white border border-slate-200 text-slate-800 font-normal font-mono rounded-xl px-3 py-2 text-sm outline-none cursor-not-allowed"
                  />
                </div>

                <label className="block text-xs font-medium text-slate-700 mb-2">Select Payment Methods</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  {['Cash', 'Card', 'UPI', 'Bank Transfer', 'Credit'].map((method) => (
                    <div
                      key={method}
                      className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col gap-2 hover:border-emerald-300 transition-all"
                    >
                      <label className="flex items-center gap-2 cursor-pointer w-full">
                        <input
                          type="checkbox"
                          checked={productDetailForm.payment_methods[method]}
                          onChange={() => handlePaymentCheckboxChange(method)}
                          className="w-4 h-4 text-emerald-600 border-slate-300 rounded focus:ring-emerald-500 cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-slate-700">{method}</span>
                      </label>

                      {productDetailForm.payment_methods[method] && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={productDetailForm.payment_amounts[method]}
                          onChange={(e) => handlePaymentAmountChange(method, e.target.value)}
                          placeholder={`${method} (₹)`}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-emerald-500 font-mono font-normal animate-in fade-in"
                          autoFocus
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-emerald-200 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Total Amount Paid (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={productDetailForm.total_amount_paid}
                      readOnly
                      className="w-full bg-emerald-100 border border-emerald-300 text-emerald-900 font-normal font-mono rounded-xl px-3 py-2 text-sm outline-none cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Balance to Pay (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={productDetailForm.balance_amount}
                      readOnly
                      className="w-full bg-rose-50 border border-rose-200 text-rose-800 font-normal font-mono rounded-xl px-3 py-2 text-sm outline-none cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>
            </form>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl flex items-center justify-end gap-3 sticky bottom-0 z-20">
              <button
                type="button"
                onClick={() => {
                  setShowProductModal(false);
                  setEditingProductId(null);
                }}
                className="px-5 py-2.5 rounded-xl text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold transition-all shadow-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => openProductModal(productDetailForm.supplier_id)}
                className="px-5 py-2.5 rounded-xl text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold transition-all shadow-xs cursor-pointer"
              >
                Reset
              </button>
              <button
                type="submit"
                form="product-detail-modal-form"
                disabled={isSavingProduct || loading}
                className="px-6 py-2.5 rounded-xl text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-xs font-semibold shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer"
              >
                {isSavingProduct ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>Saving Product...</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-save"></i>
                    <span>Save Product</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. FULL SUPPLIER MODAL (Exact match to C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {showSupplierModal && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="min-h-full w-full flex items-center justify-center p-4 sm:p-6 py-10">
            <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl relative animate-in fade-in zoom-in-95 mx-auto border border-slate-200 overflow-hidden">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white rounded-t-2xl z-10">
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  {fullSupplierForm.id ? (
                    <>
                      <i className="fas fa-edit text-amber-500"></i> Edit Supplier
                    </>
                  ) : (
                    <>
                      <i className="fas fa-truck text-indigo-600"></i> Add Supplier
                    </>
                  )}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSupplierModal(false)}
                  className="text-slate-400 hover:text-rose-500 transition-colors p-1 cursor-pointer"
                >
                  <i className="fas fa-times text-xl"></i>
                </button>
              </div>

              {/* Form Content */}
              <form onSubmit={handleFullSupplierSubmit} className="p-6 space-y-6">
                <div className="bg-slate-50 p-5 rounded-xl border border-slate-200/80">
                  <h4 className="text-sm font-semibold text-slate-800 border-b border-slate-200 pb-2 mb-4 flex items-center">
                    <i className="fas fa-user-tag text-indigo-500 mr-2"></i>Supplier Information
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Supplier Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={fullSupplierForm.supplier_name}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, supplier_name: e.target.value })}
                        placeholder="Enter supplier name"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-normal text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Mobile Number
                      </label>
                      <input
                        type="tel"
                        value={fullSupplierForm.mobile_number}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, mobile_number: e.target.value })}
                        placeholder="Enter mobile number (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-mono font-normal text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
                      <input
                        type="text"
                        value={fullSupplierForm.contact_person || ''}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, contact_person: e.target.value })}
                        placeholder="Master Devasenapathy (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                      <input
                        type="email"
                        value={fullSupplierForm.email}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, email: e.target.value })}
                        placeholder="e.g. supplier@domain.com (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                      <input
                        type="text"
                        value={fullSupplierForm.city}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, city: e.target.value })}
                        placeholder="Enter city (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                      <input
                        type="text"
                        value={fullSupplierForm.state}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, state: e.target.value })}
                        placeholder="Enter state (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">GST Number</label>
                      <input
                        type="text"
                        value={fullSupplierForm.gst_number}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, gst_number: e.target.value.toUpperCase() })}
                        placeholder="e.g. 33AABCF9876K1Z2 (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 uppercase transition-all font-mono text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Status</label>
                      <select
                        value={fullSupplierForm.status}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, status: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all text-slate-900 font-normal"
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                      <input
                        type="text"
                        value={fullSupplierForm.address}
                        onChange={(e) => setFullSupplierForm({ ...fullSupplierForm, address: e.target.value })}
                        placeholder="Enter street address / workshop location (Optional)"
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all text-slate-900"
                      />
                    </div>
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowSupplierModal(false)}
                    className="px-5 py-2.5 rounded-xl text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 text-sm font-semibold transition-all shadow-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSupplier}
                    className="px-5 py-2.5 rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-semibold shadow-md hover:shadow-lg transition-all flex items-center gap-2 transform hover:-translate-y-0.5 cursor-pointer"
                  >
                    {isSavingSupplier ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>Saving Supplier...</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-save"></i>
                        <span>Save Supplier</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. QUICK REGISTER SUPPLIER MODAL (Exact match to C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {showQuickSupplierModal && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl relative animate-in fade-in zoom-in-95 border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-indigo-50/50">
              <h3 className="text-sm font-semibold text-indigo-950 flex items-center gap-2">
                <i className="fas fa-truck text-indigo-600"></i> Quick Register Supplier
              </h3>
              <button
                type="button"
                onClick={() => setShowQuickSupplierModal(false)}
                className="text-slate-400 hover:text-rose-500 p-1 rounded-lg transition-colors cursor-pointer"
              >
                <i className="fas fa-times text-sm"></i>
              </button>
            </div>

            <form onSubmit={handleQuickSupplierSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Supplier / Artisan Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={quickSupplierForm.name}
                  onChange={(e) => setQuickSupplierForm({ ...quickSupplierForm, name: e.target.value })}
                  placeholder="Enter supplier name"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-normal"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Mobile Number (Optional)
                </label>
                <input
                  type="tel"
                  value={quickSupplierForm.mobile}
                  onChange={(e) => setQuickSupplierForm({ ...quickSupplierForm, mobile: e.target.value })}
                  placeholder="e.g. 9876543210 (Optional)"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-mono font-normal"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">City / Town (Optional)</label>
                  <input
                    type="text"
                    value={quickSupplierForm.city}
                    onChange={(e) => setQuickSupplierForm({ ...quickSupplierForm, city: e.target.value })}
                    placeholder="Enter city (Optional)"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 font-normal"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">GST Number (Optional)</label>
                  <input
                    type="text"
                    value={quickSupplierForm.gst_number}
                    onChange={(e) => setQuickSupplierForm({ ...quickSupplierForm, gst_number: e.target.value.toUpperCase() })}
                    placeholder="GSTIN (optional)"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 font-mono uppercase"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowQuickSupplierModal(false)}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingQuickSupplier}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  {isSavingQuickSupplier ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i>
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-check"></i>
                      <span>Save & Select Supplier</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. VIEW SUPPLIER PROFILE MODAL (Exact match to C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {showViewSupplierModal && selectedSupplierForView && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="min-h-full w-full flex items-center justify-center p-4 sm:p-6 py-10">
            <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl relative animate-in fade-in zoom-in-95 mx-auto">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white rounded-t-2xl z-10">
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <i className="fas fa-eye text-indigo-600"></i> View Supplier Details
                </h3>
                <button
                  type="button"
                  onClick={() => setShowViewSupplierModal(false)}
                  className="text-slate-400 hover:text-rose-500 p-2 rounded-xl transition-colors cursor-pointer"
                >
                  <i className="fas fa-times text-lg"></i>
                </button>
              </div>

              <div className="p-6 space-y-6">
                {/* Supplier Profile Info Header */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {selectedSupplierForView.supplier_code || 'SUP-001'}
                    </span>
                    <h2 className="text-lg font-semibold text-slate-900 mt-1">{selectedSupplierForView.name}</h2>
                    <p className="text-xs text-slate-500 font-medium">
                      {selectedSupplierForView.city || 'Tamil Nadu'}, {selectedSupplierForView.state || 'Tamil Nadu'}
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                      (selectedSupplierForView.status || 'active').toLowerCase() === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {(selectedSupplierForView.status || 'Active').toUpperCase()}
                  </span>
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Mobile Number</span>
                    <strong className="font-mono text-slate-800 text-sm">{selectedSupplierForView.mobile || '—'}</strong>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Email Address</span>
                    <strong className="text-slate-800 text-sm truncate block">{selectedSupplierForView.email || '—'}</strong>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">GST Number</span>
                    <strong className="font-mono text-slate-800 text-sm">{selectedSupplierForView.gstin || selectedSupplierForView.gst_number || 'Unregistered'}</strong>
                  </div>
                  <div className="sm:col-span-2 md:col-span-3 bg-white p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Workshop / Business Address</span>
                    <strong className="text-slate-800 text-xs block mt-0.5">{selectedSupplierForView.address || '—'}</strong>
                  </div>
                </div>

                {/* Financial KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                    <span className="text-[10px] uppercase font-semibold text-indigo-700 block">Total Purchased</span>
                    <span className="text-base font-semibold text-indigo-950 font-mono">
                      ₹{parseFloat(selectedSupplierForView.total_purchased || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    <span className="text-[10px] uppercase font-semibold text-emerald-700 block">Total Paid</span>
                    <span className="text-base font-semibold text-emerald-950 font-mono">
                      ₹{parseFloat(selectedSupplierForView.total_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                    <span className="text-[10px] uppercase font-semibold text-rose-700 block">Outstanding Payable</span>
                    <span className="text-base font-semibold text-rose-950 font-mono">
                      ₹{parseFloat(selectedSupplierForView.outstanding_balance || selectedSupplierForView.balance_due || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Products Associated */}
                <div>
                  <h4 className="text-xs font-semibold uppercase text-slate-700 mb-2 flex items-center justify-between">
                    <span>Products Supplied</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowViewSupplierModal(false);
                        openSupplierSheet(selectedSupplierForView);
                      }}
                      className="text-indigo-600 hover:text-indigo-800 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <i className="fas fa-table text-[10px]"></i> Open Detailed Sheet
                    </button>
                  </h4>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-56 overflow-y-auto">
                    <table className="w-full text-left text-xs text-slate-600">
                      <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-semibold border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="py-2 px-3">Product Name</th>
                          <th className="py-2 px-3">Stock</th>
                          <th className="py-2 px-3">Cost Rate</th>
                          <th className="py-2 px-3">Selling Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {products
                          .filter(
                            (p) => String(p.supplier_id) === String(selectedSupplierForView._id) || String(p.supplier_id) === String(selectedSupplierForView.legacyId) || p.supplier_name === selectedSupplierForView.name
                          )
                          .map((p) => (
                            <tr key={p._id || p.id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-semibold text-slate-900">{p.name}</td>
                              <td className="py-2 px-3 font-mono">{p.current_stock || 0}</td>
                              <td className="py-2 px-3 font-mono">₹{p.piece_rate || p.purchase_price || 0}</td>
                              <td className="py-2 px-3 font-mono font-semibold text-emerald-700">₹{p.selling_price || 0}</td>
                            </tr>
                          ))}
                        {products.filter(
                          (p) => String(p.supplier_id) === String(selectedSupplierForView._id) || String(p.supplier_id) === String(selectedSupplierForView.legacyId) || p.supplier_name === selectedSupplierForView.name
                        ).length === 0 && (
                          <tr>
                            <td colSpan="4" className="py-6 text-center text-slate-400">
                              No products found for this supplier.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setShowViewSupplierModal(false)}
                  className="px-5 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-300 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUPPLIER DETAILED PRODUCTS SHEET MODAL (Full Screen / Drag-to-scroll) */}
      {/* ========================================================================= */}
      {showSupplierSheetModal && selectedSupplierForSheet && (() => {
        const suppProds = products.filter(
          (p) =>
            String(p.supplier_id) === String(selectedSupplierForSheet.legacyId) ||
            String(p.supplier_id) === String(selectedSupplierForSheet._id) ||
            p.supplier_name === selectedSupplierForSheet.name
        );

        // Header overarching calculations
        const totalItemsSold = suppProds.reduce((sum, p) => sum + (parseInt(p.total_sold_qty) || 0), 0);
        const totalStockRemaining = suppProds.reduce((sum, p) => sum + (parseInt(p.current_stock) || 0), 0);
        const totalInvestedInvert = suppProds.reduce((sum, p) => {
          const bought = parseInt(p.total_purchased_qty || (parseInt(p.current_stock) || 0) + (parseInt(p.total_sold_qty) || 0)) || (parseInt(p.current_stock) || 0);
          const pr = parseFloat(p.piece_rate || p.purchase_price) || 0;
          return sum + (bought * pr);
        }, 0);
        const totalSalesRevenue = suppProds.reduce((sum, p) => {
          const s = parseInt(p.total_sold_qty) || 0;
          const sp = parseFloat(p.selling_price) || 0;
          return sum + (p.total_sales_revenue && p.total_sales_revenue > 0 ? parseFloat(p.total_sales_revenue) : s * sp);
        }, 0);

        // Build unique Date & Time / Entry ID list for this supplier (newest first)
        const getEntryKey = (p) => {
          const eid = (p.entry_id || '').trim();
          if (eid) return eid;
          const d = p.createdAt ? new Date(p.createdAt) : null;
          if (d && !isNaN(d.getTime())) {
            const dPart = p.supply_date || d.toISOString().slice(0, 10);
            const tPart = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            return `DT:${dPart}_${tPart}`;
          }
          const eDate = p.supply_date || '';
          return eDate ? `DATE:${eDate}` : 'LEGACY';
        };

        const entryMap = new Map();
        suppProds.forEach((p) => {
          const key = getEntryKey(p);
          const createdObj = p.createdAt ? new Date(p.createdAt) : null;
          const validCreated = createdObj && !isNaN(createdObj.getTime()) ? createdObj : null;
          const eDate = p.supply_date || (validCreated ? validCreated.toISOString().slice(0, 10) : '');
          if (!entryMap.has(key)) {
            const eid = (p.entry_id || '').trim();
            entryMap.set(key, {
              key,
              label: eid || '',
              date: eDate,
              latestTime: validCreated,
              count: 0,
            });
          }
          const ent = entryMap.get(key);
          ent.count += 1;
          if (validCreated && (!ent.latestTime || validCreated > ent.latestTime)) {
            ent.latestTime = validCreated;
          }
        });
        const supplierEntries = Array.from(entryMap.values()).sort(
          (a, b) => (b.latestTime?.getTime() || 0) - (a.latestTime?.getTime() || 0)
        );

        // Filtered products for table
        const searchLow = (sheetSearch || '').toLowerCase().trim();
        const filteredProds = suppProds.filter((p) => {
          const pName = (p.name || '').toLowerCase();
          const pSku = (p.sku || p.code || '').toLowerCase();
          const pBc = (p.barcode || '').toLowerCase();
          const pCat = (p.category_name || '').toLowerCase();
          const pEntry = (p.entry_id || '').toLowerCase();

          if (searchLow && !pName.includes(searchLow) && !pSku.includes(searchLow) && !pBc.includes(searchLow) && !pCat.includes(searchLow) && !pEntry.includes(searchLow)) {
            return false;
          }

          if (sheetEntryFilter && getEntryKey(p) !== sheetEntryFilter) {
            return false;
          }

          const sold = parseInt(p.total_sold_qty) || 0;
          const stock = parseInt(p.current_stock) || 0;
          let saleStatus = 'in_stock';
          if (sold > 0 && stock === 0) saleStatus = 'sold_out';
          else if (sold > 0 && stock > 0) saleStatus = 'partially_sold';
          else if (sold === 0 && stock > 0) saleStatus = 'in_stock';
          else if (sold === 0 && stock === 0) saleStatus = 'out_of_stock';

          if (sheetStatusFilter && saleStatus !== sheetStatusFilter) {
            return false;
          }

          return true;
        });

        const filteredSoldUnits = filteredProds.reduce((sum, p) => sum + (parseInt(p.total_sold_qty) || 0), 0);
        const filteredStockUnits = filteredProds.reduce((sum, p) => sum + (parseInt(p.current_stock) || 0), 0);
        const filteredStockTotal = filteredProds.reduce((sum, p) => {
          const st = parseInt(p.current_stock) || 0;
          const sp = parseFloat(p.selling_price) || 0;
          return sum + (st * sp);
        }, 0);
        const filteredInvert = filteredProds.reduce((sum, p) => {
          const bought = parseInt(p.total_purchased_qty || (parseInt(p.current_stock) || 0) + (parseInt(p.total_sold_qty) || 0)) || (parseInt(p.current_stock) || 0);
          const pr = parseFloat(p.piece_rate || p.purchase_price) || 0;
          return sum + (bought * pr);
        }, 0);
        const filteredRevenue = filteredProds.reduce((sum, p) => {
          const s = parseInt(p.total_sold_qty) || 0;
          const sp = parseFloat(p.selling_price) || 0;
          return sum + (p.total_sales_revenue && p.total_sales_revenue > 0 ? parseFloat(p.total_sales_revenue) : s * sp);
        }, 0);

        return (
          <div className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-xs overflow-hidden p-2 sm:p-4 flex items-center justify-center">
            <div className="bg-white rounded-2xl w-full h-[96vh] max-w-[98vw] shadow-2xl relative animate-in fade-in flex flex-col overflow-hidden border border-slate-200">
              {/* Sticky Header: Supplier Identity & Single-Line Compact KPI Badges */}
              <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0 z-20 shadow-xs">
                {/* Supplier Profile */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-lg shadow-sm shrink-0">
                    <i className="fas fa-warehouse"></i>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900 truncate max-w-xs">{selectedSupplierForSheet.name}</h3>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        {selectedSupplierForSheet.supplier_code || 'SUP-001'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate max-w-md">
                      {selectedSupplierForSheet.mobile || '—'} • {selectedSupplierForSheet.city || 'Tamil Nadu'} • {selectedSupplierForSheet.gst_number || selectedSupplierForSheet.gstin ? `GST: ${selectedSupplierForSheet.gst_number || selectedSupplierForSheet.gstin}` : 'GST: N/A'}
                    </p>
                  </div>
                </div>

                {/* 5 Compact KPI Badges (Exact matching C:\xampp\htdocs\billing\billingsoftwaregod) */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center gap-2 shadow-2xs">
                    <i className="fas fa-cubes text-indigo-600 text-xs"></i>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold uppercase block leading-none">Products</span>
                      <span className="text-xs font-semibold text-indigo-900 font-mono leading-none">{suppProds.length}</span>
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center gap-2 shadow-2xs">
                    <i className="fas fa-shopping-bag text-emerald-600 text-xs"></i>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold uppercase block leading-none">Sold</span>
                      <span className="text-xs font-semibold text-emerald-900 font-mono leading-none">{totalItemsSold} Units</span>
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-100 flex items-center gap-2 shadow-2xs">
                    <i className="fas fa-layer-group text-amber-600 text-xs"></i>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold uppercase block leading-none">In Stock</span>
                      <span className="text-xs font-semibold text-amber-900 font-mono leading-none">{totalStockRemaining} Units</span>
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2 shadow-2xs">
                    <i className="fas fa-coins text-amber-600 text-xs"></i>
                    <div>
                      <span className="text-[10px] text-amber-700/80 font-semibold uppercase block leading-none">Total Investment</span>
                      <span className="text-xs font-semibold text-amber-950 font-mono leading-none">
                        ₹{totalInvestedInvert.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-100 flex items-center gap-2 shadow-2xs">
                    <i className="fas fa-receipt text-purple-600 text-xs"></i>
                    <div>
                      <span className="text-[10px] text-slate-400 font-semibold uppercase block leading-none">Sales Revenue</span>
                      <span className="text-xs font-semibold text-purple-900 font-mono leading-none">
                        ₹{totalSalesRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Header Action Controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <i className="fas fa-print"></i> Print Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSupplierSheetModal(false)}
                    className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-400 hover:text-rose-500 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <i className="fas fa-times text-base"></i>
                  </button>
                </div>
              </div>

              {/* Filter Sub-bar */}
              <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                  <div className="relative flex-1 max-w-xs">
                    <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                    <input
                      type="text"
                      value={sheetSearch}
                      onChange={(e) => setSheetSearch(e.target.value)}
                      placeholder={sheetDirectProducts ? 'Search product, SKU, barcode...' : 'Search product, SKU, barcode, Entry ID...'}
                      className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 font-normal"
                    />
                  </div>
                  {!sheetDirectProducts && (
                    <select
                      value={sheetEntryFilter}
                      onChange={(e) => setSheetEntryFilter(e.target.value)}
                      className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-500 font-normal"
                    >
                      <option value="">All Bill Entries ({supplierEntries.length})</option>
                      {supplierEntries.map((ent) => {
                        const dtLabel = ent.latestTime
                          ? `${ent.latestTime.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · ${ent.latestTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`
                          : (ent.date || 'Earlier');
                        return (
                          <option key={ent.key} value={ent.key}>
                            {dtLabel} {ent.label ? `(${ent.label})` : ''} · {ent.count} items
                          </option>
                        );
                      })}
                    </select>
                  )}
                  <select
                    value={sheetStatusFilter}
                    onChange={(e) => setSheetStatusFilter(e.target.value)}
                    className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-500 font-normal"
                  >
                    <option value="">All Product Statuses</option>
                    <option value="in_stock">In Stock</option>
                    <option value="partially_sold">Partially Sold</option>
                    <option value="sold_out">Sold Out</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedProductIds.length > 0 && (
                    <div className="flex items-center gap-1.5 mr-2">
                      <button
                        type="button"
                        onClick={() => setSelectedProductIds([])}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={bulkDeletingProducts}
                        onClick={handleBulkDeleteProducts}
                        className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <i className={`fas ${bulkDeletingProducts ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
                        Delete Selected ({selectedProductIds.length})
                      </button>
                    </div>
                  )}
                  <div className="text-xs font-semibold text-slate-500">
                    Showing {filteredProds.length} of {suppProds.length} Products
                  </div>
                </div>
              </div>

              {/* Printable Table Area — Product tab shows all products + summary directly; Supplier tab keeps Date-wise Entries */}
              <div className="flex-1 overflow-x-auto overflow-y-auto bg-white">
                {!sheetDirectProducts && !sheetEntryFilter && !searchLow && !sheetStatusFilter && supplierEntries.length > 0 ? (
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <i className="fas fa-clock text-indigo-500"></i>
                        Date & Time Wise Bill Entries ({supplierEntries.length})
                      </h4>
                      <span className="text-[11px] text-slate-400">
                        Click a date & time entry to view its products
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs text-slate-600">
                        <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-semibold border-b border-slate-200 tracking-wide">
                          <tr>
                            <th className="py-2.5 px-3">Date & Time / Entry ID</th>
                            <th className="py-2.5 px-3 text-center">Products</th>
                            <th className="py-2.5 px-3 text-center">Sold / In Stock</th>
                            <th className="py-2.5 px-3 text-right">Stock Value</th>
                            <th className="py-2.5 px-3 text-right">Investment</th>
                            <th className="py-2.5 px-3 text-right">Open</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {supplierEntries.map((ent) => {
                            const entProds = suppProds.filter((p) => getEntryKey(p) === ent.key);
                            const entSold = entProds.reduce((sum, p) => sum + (parseInt(p.total_sold_qty) || 0), 0);
                            const entStock = entProds.reduce((sum, p) => sum + (parseInt(p.current_stock) || 0), 0);
                            const entStockVal = entProds.reduce((sum, p) => sum + ((parseInt(p.current_stock) || 0) * (parseFloat(p.selling_price) || 0)), 0);
                            const entInvest = entProds.reduce((sum, p) => {
                              const s = parseInt(p.total_sold_qty) || 0;
                              const st = parseInt(p.current_stock) || 0;
                              const bought = parseInt(p.total_purchased_qty || st + s) || st;
                              return sum + (bought * (parseFloat(p.piece_rate || p.purchase_price) || 0));
                            }, 0);
                            const formattedDate = ent.latestTime
                              ? ent.latestTime.toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : (ent.date
                                  ? new Date(`${ent.date}T00:00:00`).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : 'Earlier');
                            const formattedTime = ent.latestTime
                              ? ent.latestTime.toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: true,
                                })
                              : '';
                            return (
                              <tr
                                key={ent.key}
                                onClick={() => setSheetEntryFilter(ent.key)}
                                className="hover:bg-indigo-50/60 transition-colors cursor-pointer"
                              >
                                <td className="py-3 px-3">
                                  <div className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                                    <i className="fas fa-calendar-day text-indigo-500 text-xs"></i>
                                    <span>{formattedDate}</span>
                                    {formattedTime && (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px] font-semibold">
                                        {formattedTime}
                                      </span>
                                    )}
                                    {ent.label && (
                                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-semibold">
                                        {ent.label}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[10px]">
                                    {ent.count} {ent.count === 1 ? 'Product' : 'Products'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-center font-mono">
                                  <span className="text-emerald-700 font-semibold">{entSold}</span>
                                  <span className="text-slate-300 mx-1">/</span>
                                  <span className="text-amber-800 font-semibold">{entStock}</span>
                                </td>
                                <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                                  ₹{entStockVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td className="py-3 px-3 text-right font-mono font-semibold text-amber-900 whitespace-nowrap">
                                  ₹{entInvest.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSheetEntryFilter(ent.key);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 hover:border-indigo-600 font-semibold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <span>View</span>
                                    <i className="fas fa-arrow-right text-[9px]"></i>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                <>
                  {sheetEntryFilter && (
                    <div className="px-4 py-2 bg-indigo-50/70 border-b border-indigo-100 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setSheetEntryFilter('')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                      >
                        <i className="fas fa-arrow-left text-[10px]"></i>
                        <span>Back to All Dates</span>
                      </button>
                      <span className="text-[11px] font-mono font-semibold text-indigo-800">
                        {supplierEntries.find((e) => e.key === sheetEntryFilter)?.label || sheetEntryFilter}
                      </span>
                    </div>
                  )}
                <table className="w-full text-left text-[11px] text-slate-600 border-collapse">
                  <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-semibold border-b border-slate-200 tracking-wide sticky top-0 z-20">
                    <tr>
                      <th className="py-2.5 px-2 text-center w-9">
                        {(() => {
                          const visIds = filteredProds.map((x) => String(x._id || x.id)).filter(Boolean);
                          const allChecked = visIds.length > 0 && visIds.every((id) => selectedProductIds.includes(id));
                          return (
                            <input
                              type="checkbox"
                              checked={allChecked}
                              onChange={() => toggleSelectAllProducts(visIds)}
                              className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                              title="Select All Products"
                            />
                          );
                        })()}
                      </th>
                      <th className="py-2.5 px-2 text-center w-8">#</th>
                      <th className="py-2.5 px-2.5">Product & SKU</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">
                        <i className="fas fa-barcode mr-1"></i>Barcode
                      </th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Category</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Piece Rate</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Margin</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Sell Price</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Sold</th>
                      <th className="py-2.5 px-2 text-center whitespace-nowrap">Stock</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Stock Value</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Investment</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Sold Value</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredProds.length === 0 ? (
                      <tr>
                        <td colSpan="14" className="py-12 text-center text-slate-400">
                          <i className="fas fa-boxes text-3xl mb-3 block text-slate-300"></i>
                          <p className="font-medium text-slate-600 text-sm">No products found</p>
                          <p className="text-xs mt-1 text-slate-400">No products match your filter criteria or none added yet.</p>
                        </td>
                      </tr>
                    ) : (
                      filteredProds.map((p, index) => {
                        const pId = p._id || p.id;
                        const isChecked = selectedProductIds.includes(String(pId));
                        const sold = parseInt(p.total_sold_qty) || 0;
                        const stock = parseInt(p.current_stock) || 0;
                        const bought = parseInt(p.total_purchased_qty || stock + sold) || stock;
                        const pieceRate = parseFloat(p.piece_rate || p.purchase_price) || 0;
                        const margin = parseFloat(p.margin_percentage) || 60;
                        const sellingPrice = parseFloat(p.selling_price) || 0;
                        const invert = bought * pieceRate;
                        const productSalesVal = sold * sellingPrice;

                        return (
                          <tr key={pId} className={`transition-colors text-[11px] border-b border-slate-100 ${isChecked ? 'bg-rose-50/50' : 'hover:bg-indigo-50/40'}`}>
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectProduct(pId)}
                                className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-slate-400 font-mono text-center font-semibold">{index + 1}</td>
                            <td className="py-2.5 px-2.5 font-semibold text-slate-800 whitespace-nowrap">
                              <div className="font-semibold text-slate-900 leading-snug">{p.name}</div>
                              <div className="text-[10px] text-slate-500 font-mono flex items-center gap-1.5 flex-wrap">
                                <span><span className="text-slate-400">SKU:</span> {p.sku || p.code || 'N/A'}</span>
                                {!sheetDirectProducts && p.entry_id && (
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                                    {p.entry_id}
                                  </span>
                                )}
                              </div>
                              {!sheetDirectProducts && (p.supply_date || p.createdAt) && (
                                <div className="text-[9px] text-slate-400 font-mono mt-0.5">
                                  {p.supply_date || new Date(p.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                  {p.createdAt ? ` · ${new Date(p.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}` : ''}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 text-[10px]">
                                <i className="fas fa-barcode text-slate-400"></i> {p.barcode || '—'}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                {p.category_name || 'General'}
                              </span>
                              {p.subcategory_name && (
                                <div className="text-[10px] text-slate-400 font-medium mt-0.5">{p.subcategory_name}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 font-mono font-semibold text-slate-800 text-right whitespace-nowrap">
                              ₹{pieceRate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-2 font-mono text-center font-semibold text-indigo-700 bg-indigo-50/50 whitespace-nowrap">
                              {margin}%
                            </td>
                            <td className="py-2.5 px-2 font-mono font-semibold text-emerald-700 text-right whitespace-nowrap">
                              ₹{sellingPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              <span className={`inline-block font-mono font-semibold px-2 py-0.5 rounded text-[11px] ${sold > 0 ? 'bg-emerald-100 text-emerald-800' : 'text-slate-400'}`}>
                                {sold}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              <span className={`inline-block font-mono font-semibold px-2 py-0.5 rounded text-[11px] ${stock > 0 ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-800'}`}>
                                {stock}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 font-mono font-semibold text-emerald-700 text-right whitespace-nowrap">
                              ₹{(sellingPrice * stock).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-2 font-mono font-semibold text-amber-900 text-right whitespace-nowrap">
                              ₹{invert.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-2 font-mono font-semibold text-slate-900 text-right whitespace-nowrap">
                              ₹{productSalesVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditSingleProduct(p)}
                                  title="Edit Product"
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-500 text-amber-700 hover:text-white border border-amber-200 hover:border-amber-500 text-[10px] transition-colors cursor-pointer"
                                >
                                  <i className="fas fa-edit"></i>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => printSingleBarcode(p)}
                                  title="Print Barcode"
                                  className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-600 text-[10px] transition-colors cursor-pointer"
                                >
                                  <i className="fas fa-barcode"></i>
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingProductId === pId}
                                  onClick={() => handleDeleteProduct(pId, p.name)}
                                  title="Delete Product"
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 hover:border-rose-600 text-[10px] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <i className={`fas ${deletingProductId === pId ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-semibold">
                    <tr>
                      <td colSpan="8" className="py-2.5 px-2.5 font-semibold text-slate-700 uppercase tracking-wider text-right text-[10px]">
                        Sheet Summary:
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-semibold text-emerald-800 text-[11px] bg-emerald-50 whitespace-nowrap">
                        {filteredSoldUnits}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono font-semibold text-amber-900 text-[11px] bg-amber-50 whitespace-nowrap">
                        {filteredStockUnits}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold text-emerald-800 text-[11px] bg-emerald-50 whitespace-nowrap">
                        ₹{filteredStockTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold text-amber-900 text-[11px] bg-amber-50 whitespace-nowrap">
                        ₹{filteredInvert.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold text-indigo-900 text-[11px] bg-indigo-50 whitespace-nowrap">
                        ₹{filteredRevenue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-2.5"></td>
                    </tr>
                  </tfoot>
                </table>
                </>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0 z-20">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                  <i className="fas fa-hand-paper text-indigo-500"></i>
                  <span>Supplier summary & stock investment tracking. Full sheet matches billingsoftwaregod.</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowSupplierSheetModal(false)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-all shadow-2xs cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSupplierSheetModal(false);
                      openProductModal(selectedSupplierForSheet._id || selectedSupplierForSheet.legacyId);
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <i className="fas fa-plus"></i> Add Product For This Supplier
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {/* ========================================================================= */}
      {/* QUICK ADD CATEGORY MODAL (Matches C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {showQuickCatModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden p-6 relative">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <i className="fas fa-folder-plus text-amber-600"></i>
                Add Product Category
              </h3>
              <button
                type="button"
                onClick={() => setShowQuickCatModal(false)}
                className="text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
              >
                <i className="fas fa-times text-lg"></i>
              </button>
            </div>
            <form onSubmit={submitQuickCategory} className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Category Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickCatName}
                  onChange={(e) => setQuickCatName(e.target.value)}
                  placeholder="e.g. Hindu God Statues"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={quickCatStatus}
                  onChange={(e) => setQuickCatStatus(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-500"
                >
                  <option value="active">Available</option>
                  <option value="inactive">Not Available</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 mt-5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowQuickCatModal(false)}
                  disabled={quickCatSubmitting}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickCatSubmitting}
                  className="gold-btn px-5 py-2 rounded-xl text-xs font-semibold shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  {quickCatSubmitting && <i className="fas fa-spinner fa-spin text-xs"></i>}
                  <span>{quickCatSubmitting ? 'Saving...' : 'Save Category'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* QUICK ADD SUBCATEGORY MODAL (Matches C:\xampp\htdocs\billing\billingsoftwaregod) */}
      {/* ========================================================================= */}
      {showQuickSubcatModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden p-6 relative">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <i className="fas fa-folder-plus text-amber-600"></i>
                Add Subcategory
              </h3>
              <button
                type="button"
                onClick={() => setShowQuickSubcatModal(false)}
                className="text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
              >
                <i className="fas fa-times text-lg"></i>
              </button>
            </div>
            <form onSubmit={submitQuickSubcategory} className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parent Category <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={quickSubcatParentCatId}
                  onChange={(e) => setQuickSubcatParentCatId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-500"
                >
                  <option value="">Select Parent Category</option>
                  {categories.map((c) => (
                    <option key={c._id || c.id} value={c._id || c.id || c.legacyId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subcategory Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickSubcatName}
                  onChange={(e) => setQuickSubcatName(e.target.value)}
                  placeholder="e.g. Lord Ganesha (Vinayagar)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={quickSubcatStatus}
                  onChange={(e) => setQuickSubcatStatus(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-500"
                >
                  <option value="active">Available</option>
                  <option value="inactive">Not Available</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 mt-5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowQuickSubcatModal(false)}
                  disabled={quickSubcatSubmitting}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickSubcatSubmitting}
                  className="gold-btn px-5 py-2 rounded-xl text-xs font-semibold shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  {quickSubcatSubmitting && <i className="fas fa-spinner fa-spin text-xs"></i>}
                  <span>{quickSubcatSubmitting ? 'Saving...' : 'Save Subcategory'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

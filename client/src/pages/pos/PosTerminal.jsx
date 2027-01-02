import React, { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue, memo } from 'react';
import api from '../../api/client';
import { readSwrCache, writeSwrCache, removeSwrCache } from '../../utils/swrCache';
import { printHtml } from '../../utils/printHtml';

const PosProductCard = memo(function PosProductCard({ product, inCartQty, onAdd }) {
  const totalStock = parseInt(product.current_stock) || 0;
  const remainingStock = Math.max(0, totalStock - inCartQty);
  const isOutOfStock = remainingStock <= 0;
  const isYellowWarning = !isOutOfStock && remainingStock <= 2;
  const codeDisplay = product.barcode || product.code || product.sku;

  return (
    <div
      onClick={() => onAdd(product)}
      className={`cv-card pos-product-card min-h-[82px] overflow-hidden ${
        isOutOfStock
          ? inCartQty > 0
            ? 'bg-amber-50/50 border border-amber-300 hover:border-amber-400 hover:shadow-sm cursor-pointer'
            : 'pos-card-out-of-stock cursor-not-allowed shadow-xs'
          : isYellowWarning
          ? 'yellow-blink-warning cursor-pointer shadow-xs'
          : 'bg-white border border-slate-200 hover:border-amber-300 hover:shadow-sm cursor-pointer'
      } shadow-xs rounded-xl p-2 flex flex-col justify-between gap-1 group transition-all`}
    >
      <div>
        <div className="flex items-center justify-between gap-1">
          <span
            className={`pos-code-badge text-[10px] font-semibold ${
              isOutOfStock && inCartQty === 0
                ? 'text-red-800 bg-red-100 border-red-300'
                : inCartQty > 0
                ? 'text-amber-900 bg-amber-100 border-amber-300'
                : isYellowWarning
                ? 'text-amber-900 bg-amber-100 border-amber-300'
                : 'text-amber-700 bg-[#fff8ef] border-amber-200'
            } px-2.5 py-1 rounded-md border whitespace-nowrap truncate inline-flex items-center gap-1.5`}
            title={product.sku ? `SKU: ${product.sku}` : ''}
          >
            <i className="fas fa-barcode text-[10px] text-amber-600"></i>
            <span>{codeDisplay}</span>
          </span>

          {inCartQty > 0 ? (
            <span className="pos-stock-badge bg-amber-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full border border-amber-700 shadow-xs whitespace-nowrap shrink-0 flex items-center gap-1">
              <i className="fas fa-shopping-cart text-[10px]"></i> {inCartQty} in Bill {remainingStock === 0 ? '(Max)' : `• ${remainingStock} left`}
            </span>
          ) : isOutOfStock ? (
            <span className="pos-stock-badge bg-red-600 text-white text-[10px] font-semibold px-2.5 py-1 rounded-full border border-red-700 shadow-xs whitespace-nowrap shrink-0 flex items-center gap-1">
              <i className="fas fa-ban text-[10px]"></i> Out of Stock
            </span>
          ) : isYellowWarning ? (
            <span className="pos-stock-badge yellow-blink-badge text-[10px] font-semibold px-2.5 py-1 rounded-full border border-amber-600 shadow-xs whitespace-nowrap shrink-0 flex items-center gap-1">
              <i className="fas fa-exclamation-triangle text-[10px]"></i> Only {remainingStock} left!
            </span>
          ) : (
            <span className="pos-stock-badge bg-[#f0fdf4] text-emerald-600 text-[10px] font-semibold px-2.5 py-1 rounded-full border border-[#bbf7d0] whitespace-nowrap shrink-0">
              {remainingStock} in stock
            </span>
          )}
        </div>

        <h4
          className={`pos-prod-title text-[11.5px] font-semibold ${
            isOutOfStock && inCartQty === 0
              ? 'text-red-950'
              : isYellowWarning
              ? 'text-amber-950 font-semibold'
              : 'text-slate-900 group-hover:text-amber-700'
          } transition-colors truncate leading-tight mt-1`}
        >
          {product.name}
        </h4>
      </div>

      <div className="pt-1 flex items-center justify-between gap-1">
        <div className="flex items-baseline">
          <span
            className={`pos-price-val text-[12px] font-semibold ${
              isOutOfStock && inCartQty === 0
                ? 'text-red-900'
                : isYellowWarning
                ? 'text-amber-900 font-semibold'
                : 'text-slate-900'
            } font-mono`}
          >
            ₹{parseFloat(product.selling_price || 0).toFixed(2)}
          </span>
        </div>

        <button
          type="button"
          className={`pos-add-btn w-6 h-6 rounded-md ${
            isOutOfStock
              ? inCartQty > 0
                ? 'bg-amber-600 text-white hover:bg-amber-700 font-semibold cursor-pointer'
                : 'bg-red-600 text-white hover:bg-red-700 cursor-not-allowed shadow-sm'
              : isYellowWarning
              ? 'bg-amber-500 text-slate-950 hover:bg-amber-600 font-semibold cursor-pointer'
              : 'bg-[#fef3c7] text-amber-700 group-hover:bg-amber-500 group-hover:text-white cursor-pointer'
          } flex items-center justify-center transition-all shadow-sm`}
        >
          {inCartQty > 0 && remainingStock === 0 ? (
            <i className="fas fa-check text-xs"></i>
          ) : (
            <i className="fas fa-plus text-xs"></i>
          )}
        </button>
      </div>
    </div>
  );
});

export default function PosTerminal() {
  // State: Catalog & Categories (Instant SWR hydration from localStorage for 0ms load)
  const [products, setProducts] = useState(() => readSwrCache('sastha_pos_catalog') || []);
  const [categories, setCategories] = useState(() => readSwrCache('sastha_pos_categories') || readSwrCache('categories') || []);
  const [selectedCategory, setSelectedCategory] = useState({ id: 'all', name: 'All Idols & Items Catalog' });
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [catHighlightIdx, setCatHighlightIdx] = useState(-1);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [loading, setLoading] = useState(() => readSwrCache('sastha_pos_catalog') === null);
  const [isSearching, setIsSearching] = useState(false);
  const [showCatalog, setShowCatalog] = useState(true);
  const searchDebounceRef = useRef(null);
  const searchReqIdRef = useRef(0);

  // State: Cart & Held Bills
  const [cart, setCart] = useState([]);
  const [heldBills, setHeldBills] = useState(() => {
    try {
      const saved = localStorage.getItem('sastha_held_bills') || localStorage.getItem('divya_held_bills');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [storeSettings, setStoreSettings] = useState(() => {
    const cached = readSwrCache('store_settings');
    return cached || {
      company_name: 'Sastha Sasti Enterprises',
      company_gstin: '',
      company_phone: '',
      company_address: '',
    };
  });

  // State: Customer
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerType, setCustomerType] = useState('retail');

  // State: Discounts & Tax
  const [overallDiscount, setOverallDiscount] = useState('');
  const [taxPreset, setTaxPreset] = useState('0');
  const [customTaxRate, setCustomTaxRate] = useState('');

  // State: Modals
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isHeldModalOpen, setIsHeldModalOpen] = useState(false);
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
  const [showMobilePromptModal, setShowMobilePromptModal] = useState(false);
  const [promptMobileNumber, setPromptMobileNumber] = useState('');
  const [successToast, setSuccessToast] = useState(null);

  // State: Customer Search & Quick Add
  const [customerList, setCustomerList] = useState([]);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustMobile, setQuickCustMobile] = useState('');

  // State: Payment Checkout Form
  const [salesMode, setSalesMode] = useState('offline'); // 'offline' or 'online'
  const [payMethodCash, setPayMethodCash] = useState(true);
  const [payAmountCash, setPayAmountCash] = useState('');
  const [payMethodCard, setPayMethodCard] = useState(false);
  const [payAmountCard, setPayAmountCard] = useState('');
  const [payMethodUpi, setPayMethodUpi] = useState(false);
  const [payAmountUpi, setPayAmountUpi] = useState('');
  const [receiptMode, setReceiptMode] = useState('thermal'); // 'thermal', 'whatsapp', 'both'
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [completedInvoice, setCompletedInvoice] = useState(null);
  const [whatsappShareUrl, setWhatsappShareUrl] = useState('');
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // Store settings UPI / name from cached settings
  const [upiId, setUpiId] = useState(() => readSwrCache('store_settings')?.company_upi_id || 'sasthasasti@sbi');
  const [companyName, setCompanyName] = useState(() => readSwrCache('store_settings')?.company_name || 'Sastha Sasti');

  const searchInputRef = useRef(null);
  const categoryContainerRef = useRef(null);
  const productGridRef = useRef(null);
  const cartListRef = useRef(null);
  const printBtnRef = useRef(null);
  const completeBtnRef = useRef(null);
  const modalStateRef = useRef({});
  modalStateRef.current = {
    isPaymentModalOpen,
    showMobilePromptModal,
    isCustomerModalOpen,
    isHeldModalOpen,
    isCompleteModalOpen,
  };

  // Reset product catalog scroll position when switching categories or searching
  useEffect(() => {
    if (productGridRef.current) {
      productGridRef.current.scrollTop = 0;
    }
  }, [selectedCategory, searchQuery]);

  // Load initial catalog & categories
  useEffect(() => {
    fetchInitialData();
    fetchSettings();

    // Close category dropdown on outside click
    const handleOutsideClick = (e) => {
      if (categoryContainerRef.current && !categoryContainerRef.current.contains(e.target)) {
        setIsCategoryDropdownOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);

    // Global POS Keyboard Shortcuts [F2], [F4], [F8], [F9], [Alt+Enter]
    const handleKeyDown = (e) => {
      if (e.altKey && (e.key === 'Enter' || e.code === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        const ms = modalStateRef.current;
        if (ms.isPaymentModalOpen) {
          completeBtnRef.current?.click();
        } else if (!ms.showMobilePromptModal && !ms.isCustomerModalOpen && !ms.isHeldModalOpen && !ms.isCompleteModalOpen) {
          printBtnRef.current?.click();
        }
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        openCustomerModal();
      } else if (e.key === 'F8') {
        e.preventDefault();
        openPaymentModal();
      } else if (e.key === 'F9') {
        e.preventDefault();
        holdCurrentBill();
      } else if (e.key === 'Escape') {
        setIsCustomerModalOpen(false);
        setIsPaymentModalOpen(false);
        setIsHeldModalOpen(false);
        setIsCompleteModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('click', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Save held bills to local storage
  useEffect(() => {
    try {
      localStorage.setItem('sastha_held_bills', JSON.stringify(heldBills));
    } catch (e) {
      console.error(e);
    }
  }, [heldBills]);

  const fetchInitialData = async () => {
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get('/products/search/pos'),
        api.get('/categories'),
      ]);
      if (prodRes && prodRes.data) {
        setProducts(prodRes.data);
        writeSwrCache('sastha_pos_catalog', prodRes.data);
      }
      if (catRes && catRes.data) {
        setCategories(catRes.data);
        writeSwrCache('categories', catRes.data);
        writeSwrCache('sastha_pos_categories', catRes.data);
      }
    } catch (err) {
      console.error('Error loading POS catalog:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await api.get('/settings');
      const s = res?.settings || (res?.data && res?.data?.settings) || {};
      const cName = s.company_name && !s.company_name.toLowerCase().includes('divya') ? s.company_name : 'Sastha Sasti Enterprises';
      if (s.company_upi_id) setUpiId(s.company_upi_id);
      if (cName) setCompanyName(cName);
      const nextSettings = {
        company_name: cName,
        company_gstin: s.company_gstin || '',
        company_phone: s.company_phone || '',
        company_address: s.company_address || '',
        company_upi_id: s.company_upi_id || 'sasthasasti@sbi',
      };
      setStoreSettings(nextSettings);
      writeSwrCache('store_settings', nextSettings);
    } catch {}
  };

  const handleSearch = (query, catId) => {
    setSearchQuery(query);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    // Debounce remote query so rapid typing never hammers the server;
    // visibleProducts useMemo handles instant 0ms client-side filtering immediately.
    const reqId = ++searchReqIdRef.current;
    setIsSearching(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const resolvedCatId = catId === 'all' || !catId ? '' : catId;
        const url = `/products/search/pos?q=${encodeURIComponent(query)}&category_id=${encodeURIComponent(resolvedCatId)}`;
        const res = await api.get(url);
        if (reqId === searchReqIdRef.current && res && res.data) {
          setProducts(res.data);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (reqId === searchReqIdRef.current) {
          setIsSearching(false);
        }
      }
    }, query ? 250 : 0);
  };

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const handleBarcodeOrSearchSubmit = async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const code = searchQuery.trim();
      if (!code) return;
      try {
        const res = await api.post('/products/scan', { code });
        if (res && res.product) {
          addToCart(res.product);
          setSearchQuery('');
          handleSearch('', selectedCategory.id);
        } else {
          // If scan didn't find single match, filter the search query
          handleSearch(code, selectedCategory.id);
        }
      } catch (err) {
        // Fallback filter
        handleSearch(code, selectedCategory.id);
      }
    }
  };

  // Cart Management (memoized callback so memoized product cards never churn)
  const addToCart = useCallback((product) => {
    const prodId = product.legacyId || product._id;
    const totalStock = parseInt(product.current_stock) || 0;

    if (totalStock <= 0) {
      alert(`"${product.name}" is out of stock!`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product_id === prodId || item.code === product.code || item.sku === product.sku);
      if (existing) {
        if (existing.quantity >= totalStock) {
          alert(`Cannot add more. Only ${totalStock} available in stock for "${product.name}".`);
          return prev;
        }
        return prev.map((item) =>
          item === existing ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          _id: product._id,
          id: product._id,
          product_id: prodId,
          code: product.barcode || product.code || product.sku,
          sku: product.sku || product.code,
          barcode: product.barcode || '',
          name: product.name,
          unit_price: parseFloat(product.selling_price) || 0,
          quantity: 1,
          discount_percent: parseFloat(product.discount_percent) || 0,
          tax_percent: parseFloat(product.gst_percent) || 0,
          current_stock: totalStock,
        },
      ];
    });
  }, []);

  const updateCartQty = (idx, delta) => {
    setCart((prev) =>
      prev
        .map((item, i) => {
          if (i === idx) {
            const newQty = item.quantity + delta;
            if (delta > 0 && newQty > item.current_stock) {
              alert(`Cannot exceed available stock (${item.current_stock}) for "${item.name}".`);
              return item;
            }
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeCartItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const clearCart = () => {
    setCart([]);
    setOverallDiscount('');
  };

  // Totals Calculations
  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
  const discountVal = parseFloat(overallDiscount) || 0;
  const taxableBase = Math.max(0, subtotal - discountVal);

  let activeTaxRate = 0;
  let taxAmount = 0;
  if (taxPreset === 'custom') {
    activeTaxRate = parseFloat(customTaxRate) || 0;
    taxAmount = Math.round(((taxableBase * activeTaxRate) / 100) * 100) / 100;
  } else if (taxPreset === 'item') {
    taxAmount = cart.reduce((sum, item) => {
      const itemGross = item.quantity * item.unit_price;
      const itemTaxPct = parseFloat(item.tax_percent) || 0;
      return sum + (itemGross * itemTaxPct) / 100;
    }, 0);
    taxAmount = Math.round(taxAmount * 100) / 100;
    activeTaxRate = taxableBase > 0 ? Math.round((taxAmount / taxableBase) * 1000) / 10 : 0;
  } else {
    activeTaxRate = parseFloat(taxPreset) || 0;
    taxAmount = Math.round(((taxableBase * activeTaxRate) / 100) * 100) / 100;
  }

  const rawGrandTotal = taxableBase + taxAmount;
  const grandTotal = Math.round(rawGrandTotal);
  const roundOff = Math.round((grandTotal - rawGrandTotal) * 100) / 100;

  // Payments in Modal
  const numCash = payMethodCash ? parseFloat(payAmountCash) || 0 : 0;
  const numCard = payMethodCard ? parseFloat(payAmountCard) || 0 : 0;
  const numUpi = payMethodUpi ? parseFloat(payAmountUpi) || 0 : 0;
  const totalAmountPaid = Math.round((numCash + numCard + numUpi) * 100) / 100;
  const balanceToPay = Math.max(0, Math.round((grandTotal - totalAmountPaid) * 100) / 100);
  const changeToReturn = Math.max(0, Math.round((totalAmountPaid - grandTotal) * 100) / 100);

  // Sync default pay amount when opening modal
  const openPaymentModal = () => {
    if (!cart.length) {
      alert('Billing Cart is empty! Please add statues or items first.');
      return;
    }

    // Default Customer Name to Anonymous User if empty
    if (!customerName.trim()) {
      setCustomerName('Anonymous User');
    }

    // Default cash amount to grand total
    setPayMethodCash(true);
    setPayAmountCash(grandTotal.toFixed(2));
    setPayMethodCard(false);
    setPayAmountCard('');
    setPayMethodUpi(false);
    setPayAmountUpi('');
    setIsPaymentModalOpen(true);
  };

  const togglePosMethod = (method) => {
    if (method === 'cash') {
      const willBeChecked = !payMethodCash;
      setPayMethodCash(willBeChecked);
      if (willBeChecked) {
        const otherPaid = (payMethodCard ? parseFloat(payAmountCard) || 0 : 0) + (payMethodUpi ? parseFloat(payAmountUpi) || 0 : 0);
        const remain = Math.max(0, grandTotal - otherPaid);
        setPayAmountCash(remain > 0 ? remain.toFixed(2) : (otherPaid === 0 ? grandTotal.toFixed(2) : '0.00'));
      } else {
        setPayAmountCash('');
        if (payMethodCard && !payMethodUpi) setPayAmountCard(grandTotal.toFixed(2));
        else if (payMethodUpi && !payMethodCard) setPayAmountUpi(grandTotal.toFixed(2));
      }
    } else if (method === 'card') {
      const willBeChecked = !payMethodCard;
      setPayMethodCard(willBeChecked);
      if (willBeChecked) {
        const otherPaid = (payMethodCash ? parseFloat(payAmountCash) || 0 : 0) + (payMethodUpi ? parseFloat(payAmountUpi) || 0 : 0);
        const remain = Math.max(0, grandTotal - otherPaid);
        setPayAmountCard(remain > 0 ? remain.toFixed(2) : (otherPaid === 0 ? grandTotal.toFixed(2) : '0.00'));
      } else {
        setPayAmountCard('');
        if (payMethodCash && !payMethodUpi) setPayAmountCash(grandTotal.toFixed(2));
        else if (payMethodUpi && !payMethodCash) setPayAmountUpi(grandTotal.toFixed(2));
      }
    } else if (method === 'upi') {
      const willBeChecked = !payMethodUpi;
      setPayMethodUpi(willBeChecked);
      if (willBeChecked) {
        const otherPaid = (payMethodCash ? parseFloat(payAmountCash) || 0 : 0) + (payMethodCard ? parseFloat(payAmountCard) || 0 : 0);
        const remain = Math.max(0, grandTotal - otherPaid);
        setPayAmountUpi(remain > 0 ? remain.toFixed(2) : (otherPaid === 0 ? grandTotal.toFixed(2) : '0.00'));
      } else {
        setPayAmountUpi('');
        if (payMethodCash && !payMethodCard) setPayAmountCash(grandTotal.toFixed(2));
        else if (payMethodCard && !payMethodCash) setPayAmountCard(grandTotal.toFixed(2));
      }
    }
  };

  // Suspended Held Bills
  const holdCurrentBill = () => {
    if (!cart.length) {
      alert('No items in cart to hold.');
      return;
    }
    const newHold = {
      id: Date.now(),
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      customerName: customerName.trim() || 'Anonymous User',
      customerMobile: customerMobile || '—',
      cart,
      overallDiscount,
      taxPreset,
      subtotal,
      grandTotal,
    };
    setHeldBills([...heldBills, newHold]);
    clearCart();
    setCustomerMobile('');
    setCustomerName('');
    setPayAmountCash('');
    setPayAmountCard('');
    setPayAmountUpi('');
  };

  const resumeHeldBill = (bill) => {
    setCart(bill.cart);
    setCustomerName(bill.customerName === 'Anonymous User' ? '' : bill.customerName);
    setCustomerMobile(bill.customerMobile === '—' ? '' : bill.customerMobile);
    setOverallDiscount(bill.overallDiscount || '');
    setTaxPreset(bill.taxPreset || '0');
    setHeldBills(heldBills.filter((b) => b.id !== bill.id));
    setIsHeldModalOpen(false);
  };

  const deleteHeldBill = (id) => {
    setHeldBills(heldBills.filter((b) => b.id !== id));
  };

  // Customer Search & Quick Add
  const openCustomerModal = async () => {
    setIsCustomerModalOpen(true);
    try {
      const res = await api.get('/customers');
      if (res && res.data) setCustomerList(res.data);
    } catch {}
  };

  const selectCustomer = (c) => {
    setCustomerName(c.name);
    setCustomerMobile(c.mobile || '');
    setCustomerType(c.customer_type || 'retail');
    setIsCustomerModalOpen(false);
  };

  const handleQuickCustomerSubmit = async (e) => {
    e.preventDefault();
    const finalQuickName = quickCustName.trim() || 'Anonymous User';
    try {
      const res = await api.post('/customers', {
        name: finalQuickName,
        mobile: quickCustMobile.trim(),
        customer_type: 'retail',
      });
      if (res && res.data) {
        selectCustomer(res.data);
        setQuickCustName('');
        setQuickCustMobile('');
      }
    } catch (err) {
      // If error or already exists, set directly
      setCustomerName(finalQuickName);
      setCustomerMobile(quickCustMobile.trim());
      setIsCustomerModalOpen(false);
    }
  };

  // Direct 1-Click Print & WhatsApp Bill Execution
  const handleDirectPrintAndWhatsapp = () => {
    if (!cart.length) {
      alert('Billing Cart is empty! Please add statues or items first.');
      return;
    }
    const cleanPhone = (customerMobile || '').replace(/\D/g, '');
    if (cleanPhone.length >= 10) {
      // Mobile number is available: proceed immediately!
      processFastCheckout({ receiptMode: 'both', mobile: cleanPhone });
    } else {
      // Mobile number is not entered: ask for mobile number with clean prompt modal!
      setPromptMobileNumber('');
      setShowMobilePromptModal(true);
    }
  };

  const handleMobilePromptSubmit = (e) => {
    if (e) e.preventDefault();
    const cleanPhone = promptMobileNumber.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      alert('Please enter a valid 10-digit customer mobile number.');
      return;
    }
    setCustomerMobile(cleanPhone);
    setShowMobilePromptModal(false);
    processFastCheckout({ receiptMode: 'both', mobile: cleanPhone });
  };

  const handleMobilePromptSkip = () => {
    setShowMobilePromptModal(false);
    processFastCheckout({ receiptMode: 'thermal', mobile: '' });
  };

  const processFastCheckout = async ({ receiptMode = 'both', mobile = '' }) => {
    if (!cart.length || isCheckingOut) return;

    try {
      setIsCheckingOut(true);

      const finalPhone = mobile || customerMobile.trim();
      const numReceived = parseFloat(payAmountCash) || grandTotal;
      const tendered = Math.max(grandTotal, numReceived);
      const change = Math.max(0, Math.round((tendered - grandTotal) * 100) / 100);

      const payload = {
        customer_name: customerName.trim() || 'Walk-in Retail Customer',
        customer_mobile: finalPhone,
        customer_type: customerType || 'retail',
        items: cart,
        overall_discount_amount: discountVal,
        bill_gst_percent: activeTaxRate,
        sales_mode: salesMode,
        payment_method: 'cash',
        paid_amount: grandTotal,
        tendered_amount: tendered,
        change_amount: change,
        receipt_mode: receiptMode,
        notes: invoiceNotes,
      };

      const res = await api.post('/billing/checkout', payload);
      if (res && res.success && res.invoice) {
        const inv = res.invoice;

        // Directly trigger thermal print immediately!
        setTimeout(() => {
          printThermalReceipt(inv);
        }, 150);

        // Directly open WhatsApp bill if mobile number was provided
        if ((receiptMode === 'both' || receiptMode === 'whatsapp') && res.whatsappUrl) {
          window.open(res.whatsappUrl, '_blank');
        }

        // Show non-blocking success toast
        setSuccessToast(`Invoice #${inv.invoice_no} generated! Receipt printed & sent.`);
        setTimeout(() => setSuccessToast(null), 4000);

        // Reset cart immediately for next customer
        setCart([]);
        setCustomerMobile('');
        setCustomerName('');
        setOverallDiscount('');
        setInvoiceNotes('');
        setPayAmountCash('');
        setPayAmountCard('');
        setPayAmountUpi('');

        // Refresh stock catalog in background & clear stale Product List cache
        removeSwrCache('products_list');
        fetchInitialData();
      }
    } catch (err) {
      alert(err.message || 'Checkout failed. Please check inputs or server connection.');
    } finally {
      setIsCheckingOut(false);
    }
  };

  // Checkout Execution
  const processCheckout = async (directMode = null) => {
    if (!cart.length) {
      alert('Billing Cart is empty! Please add statues or items first.');
      return;
    }
    if (isCheckingOut) return;

    try {
      setIsCheckingOut(true);

      const chosenReceiptMode = directMode === 'whatsapp' ? 'whatsapp' : (directMode === 'thermal' ? 'thermal' : receiptMode);
      const isDirect = directMode === 'thermal' || directMode === 'whatsapp';

      const checkedCount = (payMethodCash ? 1 : 0) + (payMethodCard ? 1 : 0) + (payMethodUpi ? 1 : 0);
      const primaryMethod = isDirect
        ? 'cash'
        : checkedCount > 1
        ? 'split'
        : payMethodUpi
        ? 'upi'
        : payMethodCard
        ? 'card'
        : 'cash';

      const paidAmount = isDirect ? grandTotal : Math.min(grandTotal, totalAmountPaid);
      const tenderedAmount = isDirect ? grandTotal : totalAmountPaid;
      const changeAmount = isDirect ? 0 : changeToReturn;

      const payload = {
        customer_name: customerName.trim() || 'Anonymous User',
        customer_mobile: customerMobile.trim(),
        customer_type: customerType || 'retail',
        items: cart,
        overall_discount_amount: discountVal,
        bill_gst_percent: activeTaxRate,
        sales_mode: salesMode,
        payment_method: primaryMethod,
        paid_amount: paidAmount,
        tendered_amount: tenderedAmount,
        change_amount: changeAmount,
        receipt_mode: chosenReceiptMode,
        notes: invoiceNotes,
      };

      const res = await api.post('/billing/checkout', payload);
      if (res && res.success && res.invoice) {
        setCompletedInvoice(res.invoice);
        setWhatsappShareUrl(res.whatsappUrl || '');
        setIsPaymentModalOpen(false);
        setIsCompleteModalOpen(true);

        // Clear cart & inputs for new bill
        setCart([]);
        setCustomerMobile('');
        setCustomerName('');
        setOverallDiscount('');
        setInvoiceNotes('');
        setPayAmountCash('');
        setPayAmountCard('');
        setPayAmountUpi('');

        // Refresh stock catalog & clear stale Product List cache
        removeSwrCache('products_list');
        fetchInitialData();

        if (directMode === 'thermal' || chosenReceiptMode === 'thermal' || chosenReceiptMode === 'both') {
          setTimeout(() => {
            printThermalReceipt(res.invoice);
          }, 400);
        }
        if (directMode === 'whatsapp' && res.whatsappUrl) {
          window.open(res.whatsappUrl, '_blank');
        }
      }
    } catch (err) {
      alert(err.message || 'Checkout failed. Please check inputs or server connection.');
    } finally {
      setIsCheckingOut(false);
    }
  };

  // Print Thermal 80mm via hidden iframe (never blocked by browser popup blocker)
  const printThermalReceipt = (inv = null) => {
    const isEvent = inv && (inv.nativeEvent || typeof inv.preventDefault === 'function');
    const targetInvoice = !isEvent && inv ? inv : completedInvoice;
    if (!targetInvoice) return;

    const rawDate = targetInvoice.createdAt || targetInvoice.created_at || null;
    const dObj = rawDate ? new Date(rawDate) : new Date();
    const validDateObj = isNaN(dObj.getTime()) ? new Date() : dObj;
    const dateOnlyStr = targetInvoice.invoice_date
      ? new Date(`${targetInvoice.invoice_date}T00:00:00`).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : validDateObj.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
    const timeOnlyStr = validDateObj.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const itemsTableRows = (targetInvoice.items || []).map((it) => `
      <tr>
        <td style="padding: 3px 0;">${it.name || it.product_name}</td>
        <td style="padding: 3px 0; text-align: center;">${it.quantity}</td>
        <td style="padding: 3px 0; text-align: right;">${parseFloat(it.unit_price).toFixed(0)}</td>
        <td style="padding: 3px 0; text-align: right; font-weight: bold;">${parseFloat(it.total || (it.quantity * it.unit_price)).toFixed(2)}</td>
      </tr>
    `).join('');

    const subtotal = parseFloat(targetInvoice.subtotal || 0).toFixed(2);
    const discount = parseFloat(targetInvoice.overall_discount_amount || targetInvoice.item_discount_total || 0).toFixed(2);
    const tax = parseFloat(targetInvoice.tax_total || targetInvoice.taxable_amount || 0).toFixed(2);
    const grandTotal = parseFloat(targetInvoice.grand_total || 0).toFixed(2);
    const paidAmount = parseFloat(targetInvoice.paid_amount || targetInvoice.grand_total || 0).toFixed(2);
    const payMethod = (targetInvoice.payment_method || 'CASH').toUpperCase();
    const sMode = (targetInvoice.sales_mode || salesMode || 'OFFLINE').toUpperCase();
    const roundOff = (parseFloat(grandTotal) - (parseFloat(subtotal) - parseFloat(discount) + parseFloat(tax))).toFixed(2);

    const receiptHtml = `
      <html>
        <head>
          <title>Thermal Receipt ${targetInvoice.invoice_no}</title>
          <style>
            @page { size: 80mm auto; margin: 0; }
            body { font-family: monospace, Courier, monospace; font-size: 11px; line-height: 1.25; width: 72mm; margin: 0 auto; padding: 8px; color: #000; background: #fff; }
            .text-center { text-align: center; }
            .divider-dashed { border-top: 1px dashed #000; margin: 6px 0; }
            .divider-solid { border-top: 2px solid #000; margin: 6px 0; }
            .flex-between { display: flex; justify-content: space-between; }
            .bold { font-weight: bold; }
            table { width: 100%; border-collapse: collapse; margin: 6px 0; font-size: 10px; }
            th { border-bottom: 1px solid #000; padding: 2px 0; }
            @media print { body { width: 100%; margin: 0; padding: 4px; } }
          </style>
        </head>
        <body>
          <div class="text-center" style="padding-bottom: 6px; border-bottom: 1px dashed #000;">
            <h2 style="margin: 0; font-size: 15px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px;">
              ${(storeSettings.company_name || 'SASTHA SASTI ENTERPRISES').toUpperCase()}
            </h2>
            ${storeSettings.company_address ? `<p style="margin: 2px 0; font-size: 10px;">${storeSettings.company_address}</p>` : ''}
            ${storeSettings.company_phone ? `<p style="margin: 2px 0; font-size: 10px;">Ph: ${storeSettings.company_phone}</p>` : ''}
            ${storeSettings.company_gstin ? `<p style="margin: 2px 0; font-size: 10px;">GSTIN: ${storeSettings.company_gstin}</p>` : ''}
          </div>

          <div style="padding: 6px 0; border-bottom: 1px dashed #000; font-size: 10px; line-height: 1.4;">
            <div class="flex-between"><span>Bill No:</span><strong>${targetInvoice.invoice_no}</strong></div>
            <div class="flex-between"><span>Date:</span><span>${dateOnlyStr}</span></div>
            <div class="flex-between"><span>Time:</span><span>${timeOnlyStr}</span></div>
            <div class="flex-between"><span>Customer:</span><span class="bold">${targetInvoice.customer_name || 'Walk-in Retail Customer'}</span></div>
            <div class="flex-between"><span>Customer Mobile:</span><strong style="letter-spacing: 0.5px;">${targetInvoice.customer_mobile || 'N/A'}</strong></div>
          </div>

          <!-- Items Table -->
          <table>
            <thead>
              <tr>
                <th style="text-align: left;">Item</th>
                <th style="text-align: center; width: 28px;">Qty</th>
                <th style="text-align: right; width: 44px;">Rate</th>
                <th style="text-align: right; width: 50px;">Total</th>
              </tr>
            </thead>
            <tbody style="border-bottom: 1px dashed #000;">
              ${itemsTableRows}
            </tbody>
          </table>

          <div style="padding: 4px 0; font-size: 10px; line-height: 1.4;">
            <div class="flex-between"><span>Subtotal:</span><span>₹${subtotal}</span></div>
            ${parseFloat(discount) > 0 ? `<div class="flex-between"><span>Discount:</span><span>-₹${discount}</span></div>` : ''}
            <div class="flex-between"><span>GST Tax (0%):</span><span>₹${tax}</span></div>
            ${parseFloat(roundOff) !== 0 ? `<div class="flex-between"><span>Round-off:</span><span>${parseFloat(roundOff) >= 0 ? '+' : ''}₹${roundOff}</span></div>` : ''}
            <div class="flex-between bold" style="font-size: 13px; padding-top: 4px; margin-top: 3px; border-top: 1px dashed #000;">
              <span>NET TOTAL:</span>
              <span>₹${grandTotal}</span>
            </div>
            <div class="flex-between" style="padding-top: 3px;">
              <span>Paid (${payMethod} • ${sMode}):</span>
              <span class="bold">₹${paidAmount}</span>
            </div>
            ${(targetInvoice.change_amount > 0 || (targetInvoice.tendered_amount > targetInvoice.grand_total)) ? `
            <div class="flex-between" style="padding-top: 2px;">
              <span>Tendered / Received:</span>
              <span class="bold">₹${parseFloat(targetInvoice.tendered_amount || targetInvoice.paid_amount).toFixed(2)}</span>
            </div>
            <div class="flex-between bold" style="padding-top: 2px; color: #000;">
              <span>Change Returned:</span>
              <span>₹${parseFloat(targetInvoice.change_amount || 0).toFixed(2)}</span>
            </div>
            ` : ''}
          </div>

          <div class="text-center" style="margin-top: 8px; padding-top: 6px; border-top: 1px dashed #000; font-size: 9px;">
            <p style="margin: 0; font-weight: bold; letter-spacing: 0.5px;">THANK YOU • VISIT AGAIN</p>
            <p style="margin: 2px 0 0 0; color: #555;">Sacred Idols & Pooja Articles</p>
          </div>
        </body>
      </html>
    `;
    printHtml(receiptHtml, { title: `Thermal Receipt ${targetInvoice.invoice_no}` });
  };

  const filteredCustomerList = useMemo(() => {
    const q = customerSearchQuery.toLowerCase();
    if (!q) return customerList;
    return customerList.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.mobile && c.mobile.includes(customerSearchQuery))
    );
  }, [customerList, customerSearchQuery]);

  // O(1) cart quantity lookup map for product grid cards
  const cartQtyMap = useMemo(() => {
    const map = new Map();
    for (const it of cart) {
      if (it.product_id !== undefined) map.set(`id:${it.product_id}`, it.quantity);
      if (it.sku) map.set(`sku:${it.sku}`, it.quantity);
      if (it.code) map.set(`code:${it.code}`, it.quantity);
    }
    return map;
  }, [cart]);

  // Instant 0ms client-side filter synced with deferred search query
  const visibleProducts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const catId = selectedCategory?.id;
    const catName = selectedCategory?.name?.toLowerCase();
    const hasCat = catId && catId !== 'all';

    if (!q && !hasCat) return products;

    return products.filter((p) => {
      if (hasCat) {
        const matchCat =
          String(p.category_id) === String(catId) ||
          (p.category_name && p.category_name.toLowerCase() === catName);
        if (!matchCat) return false;
      }
      if (!q) return true;
      return (
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.god_name && p.god_name.toLowerCase().includes(q)) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.barcode && String(p.barcode).toLowerCase().includes(q)) ||
        (p.code && String(p.code).toLowerCase().includes(q)) ||
        (p.material && p.material.toLowerCase().includes(q))
      );
    });
  }, [products, deferredSearchQuery, selectedCategory]);

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-hidden">
      {/* ======================================================== */}
      {/* TOP BAR: Compact Barcode/Search + Show Products + Held Bills */}
      {/* ======================================================== */}
      <div className="bg-white border border-slate-200 rounded-xl px-2.5 py-2 shadow-xs shrink-0">
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[180px]">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-amber-600 text-xs">
              <i className="fas fa-search"></i>
            </div>
            <input
              ref={searchInputRef}
              type="text"
              id="pos-search-input"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value, selectedCategory.id)}
              onKeyDown={handleBarcodeOrSearchSubmit}
              placeholder="Scan Barcode or Search Name, SKU [F2]..."
              className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-amber-500 focus:ring-1 focus:ring-amber-500/20 rounded-lg pl-8 pr-3 py-1.5 text-[11px] font-normal text-slate-900 placeholder-slate-400 transition-all outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCatalog((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer border ${
              showCatalog
                ? 'bg-amber-600 hover:bg-amber-700 text-white border-amber-600'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
            }`}
          >
            <i className={`fas ${showCatalog ? 'fa-eye-slash' : 'fa-boxes-stacked'} text-[11px]`}></i>
            <span>{showCatalog ? 'Hide Products' : 'Show Products'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsHeldModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
          >
            <i className="fas fa-pause-circle text-amber-600 text-xs"></i>
            <span>Held</span>
            <span
              id="held-bills-badge"
              className="w-4 h-4 rounded-full bg-amber-600 text-white text-[9px] font-semibold flex items-center justify-center"
            >
              {heldBills.length}
            </span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MAIN BODY: 100% Billing OR 50% Left Products / 50% Right Billing */}
      {/* ======================================================== */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2.5 overflow-hidden">
        {showCatalog && (
          <div className="w-full lg:w-[44%] min-h-[240px] lg:min-h-0 flex flex-col bg-white border border-slate-200 rounded-xl p-2 shadow-xs overflow-hidden">
            {/* Compact Category Dropdown */}
            <div className="pb-2 flex items-center gap-2 shrink-0 border-b border-slate-100 relative z-30">
              <div className="relative flex-1" ref={categoryContainerRef}>
                {(() => {
                  const catQ = categorySearchQuery.trim().toLowerCase();
                  const filteredPosCats = catQ
                    ? categories.filter((c) => c.name && c.name.toLowerCase().includes(catQ))
                    : categories;
                  const catOptions = [
                    { id: 'all', name: 'All Idols & Items Catalog', isAll: true },
                    ...filteredPosCats.map((cat) => ({
                      id: cat.legacyId || cat.id || cat._id,
                      name: cat.name,
                      isAll: false,
                    })),
                  ];
                  const selectCatOption = (opt) => {
                    setSelectedCategory({ id: opt.id, name: opt.name });
                    setIsCategoryDropdownOpen(false);
                    setCategorySearchQuery('');
                    setCatHighlightIdx(-1);
                    handleSearch(searchQuery, opt.id);
                  };

                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isCategoryDropdownOpen;
                          setIsCategoryDropdownOpen(next);
                          if (next) {
                            setCategorySearchQuery('');
                            setCatHighlightIdx(0);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!isCategoryDropdownOpen) {
                              setIsCategoryDropdownOpen(true);
                              setCatHighlightIdx(0);
                            } else {
                              setCatHighlightIdx((prev) => (prev + 1) % catOptions.length);
                            }
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            e.stopPropagation();
                            if (isCategoryDropdownOpen) {
                              setCatHighlightIdx((prev) => (prev <= 0 ? catOptions.length - 1 : prev - 1));
                            }
                          } else if (e.key === 'Enter' && isCategoryDropdownOpen && catOptions[catHighlightIdx]) {
                            e.preventDefault();
                            e.stopPropagation();
                            selectCatOption(catOptions[catHighlightIdx]);
                          } else if (e.key === 'Escape' && isCategoryDropdownOpen) {
                            e.preventDefault();
                            setIsCategoryDropdownOpen(false);
                          }
                        }}
                        className="relative w-full flex items-center bg-white border border-amber-400 hover:border-amber-500 rounded-lg pl-8 pr-8 py-1.5 text-[11px] font-semibold text-slate-800 cursor-pointer outline-none transition-all"
                      >
                        <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-amber-600">
                          <i className="fas fa-layer-group text-[11px]"></i>
                        </span>
                        <span className="block truncate">{selectedCategory.name}</span>
                        <span
                          className={`absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-amber-600 transition-transform duration-200 ${
                            isCategoryDropdownOpen ? 'rotate-180' : ''
                          }`}
                        >
                          <i className="fas fa-chevron-down text-[10px]"></i>
                        </span>
                      </button>

                      {isCategoryDropdownOpen && (
                        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
                          <div className="p-1.5 border-b border-slate-100 bg-slate-50">
                            <div className="relative">
                              <i className="fas fa-search absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]"></i>
                              <input
                                type="text"
                                autoFocus
                                value={categorySearchQuery}
                                onChange={(e) => {
                                  setCategorySearchQuery(e.target.value);
                                  setCatHighlightIdx(0);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setCatHighlightIdx((prev) => (prev + 1) % catOptions.length);
                                  } else if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setCatHighlightIdx((prev) => (prev <= 0 ? catOptions.length - 1 : prev - 1));
                                  } else if (e.key === 'Enter' && catOptions[catHighlightIdx]) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    selectCatOption(catOptions[catHighlightIdx]);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setIsCategoryDropdownOpen(false);
                                  }
                                }}
                                placeholder="Search category..."
                                className="w-full bg-white border border-slate-200 focus:border-amber-500 rounded-md pl-7 pr-2 py-1 text-[11px] outline-none"
                              />
                            </div>
                          </div>
                          <div className="max-h-56 overflow-y-auto py-1">
                            {catOptions.map((opt, optIdx) => (
                              <div
                                key={opt.isAll ? 'all' : opt.id}
                                ref={(el) => {
                                  if (el && optIdx === catHighlightIdx && el.parentElement) {
                                    const p = el.parentElement;
                                    if (el.offsetTop < p.scrollTop) {
                                      p.scrollTop = el.offsetTop;
                                    } else if (el.offsetTop + el.offsetHeight > p.scrollTop + p.clientHeight) {
                                      p.scrollTop = el.offsetTop + el.offsetHeight - p.clientHeight;
                                    }
                                  }
                                }}
                                onMouseEnter={() => setCatHighlightIdx(optIdx)}
                                onClick={() => selectCatOption(opt)}
                                className={`flex items-center px-3 py-2 text-[11px] cursor-pointer border-b border-slate-50 last:border-0 ${
                                  optIdx === catHighlightIdx
                                    ? 'bg-amber-100 text-amber-900 font-semibold'
                                    : opt.isAll
                                    ? 'font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700'
                                    : 'font-semibold text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                                }`}
                              >
                                <i className={`fas ${opt.isAll ? 'fa-box-open text-amber-500' : 'fa-tag text-slate-400'} w-5 text-center`}></i>
                                <span>{opt.name}</span>
                              </div>
                            ))}
                            {filteredPosCats.length === 0 && catQ && (
                              <div className="px-3 py-2 text-[11px] text-slate-400 italic">
                                No category matches "{categorySearchQuery}"
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
              <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">
                {visibleProducts.length} items
              </span>
            </div>

            {/* Compact Product Grid */}
            <div
              ref={productGridRef}
              id="pos-product-grid"
              className="flex-1 overflow-y-auto pt-2 grid grid-cols-2 xl:grid-cols-3 gap-1.5 pr-1 content-start pb-2"
            >
              {loading || isSearching ? (
                Array.from({ length: 9 }).map((_, i) => (
                  <div
                    key={i}
                    className="min-h-[82px] rounded-xl p-2 bg-white border border-slate-200/80 shadow-xs flex flex-col justify-between animate-pulse"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="h-4 w-14 bg-slate-200 rounded"></div>
                        <div className="h-4 w-16 bg-slate-100 rounded-full"></div>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        <div className="h-3 bg-slate-200 rounded w-4/5"></div>
                        <div className="h-2.5 bg-slate-100 rounded w-3/5"></div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="h-4 w-16 bg-slate-200 rounded"></div>
                      <div className="h-6 w-6 bg-amber-100 rounded-md"></div>
                    </div>
                  </div>
                ))
              ) : visibleProducts.length === 0 ? (
                <div className="col-span-full py-10 text-center text-slate-400">
                  <i className="fas fa-box-open text-2xl mb-1.5 text-slate-300"></i>
                  <p className="font-medium text-slate-600 text-xs">No products found</p>
                </div>
              ) : (
                visibleProducts.map((p) => {
                  const inCartQty =
                    cartQtyMap.get(`id:${p.legacyId || p._id}`) ??
                    (p.sku ? cartQtyMap.get(`sku:${p.sku}`) : undefined) ??
                    (p.code ? cartQtyMap.get(`code:${p.code}`) : undefined) ??
                    0;
                  return (
                    <PosProductCard
                      key={p._id || p.id}
                      product={p}
                      inCartQty={inCartQty}
                      onAdd={addToCart}
                    />
                  );
                })
              )}
            </div>
          </div>
        )}

      {/* ======================================================== */}
      {/* BILLING PANEL: 100% Width (or 50% when catalog is open) */}
      {/* ======================================================== */}
      <div className={`${showCatalog ? 'w-full lg:w-[56%]' : 'w-full'} flex-1 min-h-0 flex flex-col bg-white border border-slate-200 rounded-xl p-3 shadow-xs overflow-hidden`}>
        {/* Customer Live Direct Filling Banner (Mandatory for Billing) */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl mb-3 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-semibold text-xs shrink-0 border border-amber-200">
                <i className="fas fa-user-check"></i>
              </div>
              <span className="font-semibold text-slate-800 text-xs tracking-tight flex items-center gap-1">
                <span>Customer Details</span>
                <span className="text-slate-400 text-[10px] font-semibold uppercase tracking-wider">
                  (Defaults to Anonymous User)
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={openCustomerModal}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <i className="fas fa-search text-[10px] text-amber-600"></i> Search [F4]
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-medium text-slate-700 uppercase tracking-wider mb-1">
                Mobile No (Optional)
              </label>
              <input
                type="tel"
                id="pos-customer-mobile"
                value={customerMobile}
                onChange={(e) => setCustomerMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit Mobile Number"
                maxLength={10}
                className="w-full bg-white border border-slate-300 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg px-2.5 py-1.5 text-xs font-mono font-normal text-slate-900 outline-none transition-all"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-700 uppercase tracking-wider mb-1">
                Customer Name (Optional)
              </label>
              <input
                type="text"
                id="pos-customer-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer Name (Defaults to Anonymous User)"
                className="w-full bg-white border border-slate-300 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg px-2.5 py-1.5 text-xs font-normal text-slate-900 outline-none transition-all"
              />
            </div>
          </div>
        </div>

        {/* Cart Header */}
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-xs font-semibold text-slate-500 uppercase tracking-wider shrink-0">
          <span>
            Billing Cart (<span id="cart-items-count" className="text-amber-700">{cart.length}</span>)
          </span>
          <button
            type="button"
            onClick={clearCart}
            className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold lowercase cursor-pointer"
          >
            <i className="fas fa-trash-alt mr-1"></i> clear cart
          </button>
        </div>

        {/* Cart Items Scrollable List */}
        <div
          ref={cartListRef}
          id="pos-cart-items"
          className="flex-1 overflow-y-auto py-2 pr-1 space-y-2"
        >
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 py-10">
              <i className="fas fa-shopping-bag text-3xl mb-2 text-slate-300"></i>
              <p className="text-xs font-medium">Your cart is empty</p>
              <p className="text-[10px] text-slate-400">Click statues or items on left to add to bill [F2]</p>
            </div>
          ) : (
            cart.map((item, idx) => (
              <div
                key={idx}
                className="p-2.5 bg-slate-50 border border-slate-200/90 rounded-xl flex items-center justify-between gap-2 shadow-2xs hover:bg-white transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono font-semibold text-amber-800 bg-amber-100/70 px-1.5 py-0.5 rounded">
                      {item.code}
                    </span>
                    <h5 className="text-xs font-semibold text-slate-900 truncate">{item.name}</h5>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    ₹{item.unit_price.toFixed(2)} × {item.quantity} ={' '}
                    <strong className="text-slate-900">₹{(item.unit_price * item.quantity).toFixed(2)}</strong>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(idx, -1)}
                      className="w-6 h-6 flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded text-xs cursor-pointer"
                    >
                      <i className="fas fa-minus text-[10px]"></i>
                    </button>
                    <span className="w-7 text-center font-mono font-semibold text-xs text-slate-800">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(idx, 1)}
                      className="w-6 h-6 flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded text-xs cursor-pointer"
                    >
                      <i className="fas fa-plus text-[10px]"></i>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeCartItem(idx)}
                    className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <i className="fas fa-trash-alt text-xs"></i>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Totals & Checkout Bottom Panel */}
        <div className="pt-3 border-t border-slate-200 bg-white shrink-0 space-y-2 text-xs">
          {/* Overall Discount Input */}
          <div className="flex items-center justify-between text-slate-600 font-medium">
            <span>Overall Discount (₹):</span>
            <input
              type="text"
              inputMode="decimal"
              id="pos-overall-discount"
              value={overallDiscount}
              onChange={(e) => setOverallDiscount(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder="0.00"
              className="w-24 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-900 font-mono text-right focus:border-amber-500 outline-none"
            />
          </div>

          {/* Dynamic Bill GST Tax Input */}
          <div className="flex items-center justify-between text-slate-600 font-medium">
            <span className="flex items-center gap-1.5">
              <span>GST Tax Rate:</span>
              <span className="text-[10px] uppercase tracking-wider font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                Dynamic
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              <select
                id="pos-tax-preset"
                value={taxPreset}
                onChange={(e) => setTaxPreset(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-800 font-normal outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="0">0% (Nil)</option>
                <option value="item">As per Item</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
                <option value="20">20%</option>
                <option value="28">28%</option>
                <option value="custom">Custom %</option>
              </select>

              {taxPreset === 'custom' && (
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  placeholder="%"
                  value={customTaxRate}
                  onChange={(e) => setCustomTaxRate(e.target.value)}
                  className="w-14 bg-slate-50 border border-amber-400 rounded-lg px-1.5 py-1 text-xs text-slate-900 font-mono font-normal text-right outline-none"
                />
              )}
            </div>
          </div>

          {/* Calculation Lines */}
          <div className="space-y-1 text-slate-600 text-xs font-mono">
            <div className="flex justify-between">
              <span className="text-slate-500 font-sans">Subtotal:</span>
              <span id="summary-subtotal" className="font-semibold text-slate-800">
                ₹{subtotal.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between text-rose-600 font-semibold">
              <span className="text-slate-500 font-sans">Discount:</span>
              <span id="summary-discount">-₹{discountVal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-blue-600 font-semibold">
              <span className="text-slate-500 font-sans">GST Tax ({activeTaxRate}%):</span>
              <span id="summary-tax">₹{taxAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-400 text-[11px]">
              <span className="font-sans">Round-off:</span>
              <span id="summary-roundoff">₹{roundOff.toFixed(2)}</span>
            </div>
          </div>

          {/* Grand Total */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-semibold tracking-wider text-slate-500 block">
                Total Amount
              </span>
              <span className="text-[10px] text-amber-800 font-semibold">Includes Taxes</span>
            </div>
            <span id="summary-grandtotal" className="text-2xl font-bold font-mono text-slate-900">
              ₹{grandTotal.toFixed(2)}
            </span>
          </div>

          {/* Quick Cash Tender & Change Display */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                <i className="fas fa-money-bill-wave text-emerald-600"></i> Cash Given (₹):
              </span>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-2 flex items-center pointer-events-none text-slate-400 font-semibold font-mono text-xs">
                  ₹
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={payAmountCash}
                  onChange={(e) => setPayAmountCash(e.target.value)}
                  placeholder={grandTotal.toFixed(2)}
                  className="w-28 bg-white border border-emerald-400 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 rounded-lg pl-5 pr-2 py-1 text-xs font-mono font-normal text-right text-slate-900 outline-none"
                />
              </div>
            </div>

            {/* Quick Tender Pills */}
            <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 border-t border-slate-200">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Quick:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPayAmountCash(grandTotal.toFixed(2))}
                  className="px-1.5 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-mono text-[10px] font-semibold border border-emerald-300 transition-colors cursor-pointer"
                >
                  Exact: ₹{grandTotal}
                </button>
                {[500, 1000, 2000].map((tender) => (
                  <button
                    key={tender}
                    type="button"
                    onClick={() => setPayAmountCash(tender.toString())}
                    className="px-1.5 py-0.5 rounded bg-white hover:bg-amber-100 hover:border-amber-300 text-slate-800 font-mono text-[10px] font-semibold border border-slate-200 transition-colors cursor-pointer"
                  >
                    ₹{tender}
                  </button>
                ))}
              </div>
            </div>

            {/* Change to Return Notice */}
            {changeToReturn > 0 && (
              <div className="p-2 rounded-lg bg-emerald-600 text-white flex items-center justify-between font-mono shadow-xs animate-in fade-in">
                <span className="text-[10px] uppercase font-semibold tracking-wide flex items-center gap-1">
                  <i className="fas fa-hand-holding-usd text-xs"></i> Change to Return:
                </span>
                <span className="text-base font-semibold">
                  ₹{changeToReturn.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          {/* Compact Action Buttons: 1. Print, 2. WhatsApp, 3. Hold, 4. Split */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
            <button
              ref={printBtnRef}
              type="button"
              id="btn-pos-print"
              disabled={isCheckingOut || !cart.length}
              onClick={() => processFastCheckout({ receiptMode: 'thermal', mobile: '' })}
              title="Directly Print Thermal Receipt [Alt+Enter]"
              className="bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 font-semibold py-1.5 px-2 rounded-lg text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer"
            >
              <i className="fas fa-print text-[11px]"></i>
              <span className="truncate">Print [Alt+↵]</span>
            </button>

            <button
              type="button"
              disabled={isCheckingOut || !cart.length}
              onClick={handleDirectPrintAndWhatsapp}
              title="Print & Send WhatsApp Bill"
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold py-1.5 px-2 rounded-lg text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer"
            >
              {isCheckingOut ? (
                <i className="fas fa-circle-notch fa-spin text-[11px]"></i>
              ) : (
                <i className="fab fa-whatsapp text-xs"></i>
              )}
              <span className="truncate">WhatsApp</span>
            </button>

            <button
              type="button"
              disabled={isCheckingOut || !cart.length}
              onClick={holdCurrentBill}
              className="bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 disabled:opacity-50 font-semibold py-1.5 px-2 rounded-lg text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer"
            >
              <i className="fas fa-pause text-amber-600 text-[10px]"></i>
              <span className="truncate">Hold [F9]</span>
            </button>

            <button
              type="button"
              id="btn-pos-pay"
              disabled={isCheckingOut || !cart.length}
              onClick={openPaymentModal}
              className="bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 disabled:opacity-50 font-semibold py-1.5 px-2 rounded-lg text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer"
            >
              <i className="fas fa-credit-card text-amber-700 text-[10px]"></i>
              <span className="truncate">Split [F8]</span>
            </button>
          </div>
        </div>
      </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: Customer Selection & Quick Add [F4] */}
      {/* ======================================================== */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-semibold text-xs border border-amber-200">
                  <i className="fas fa-user-friends"></i>
                </div>
                <h3 className="text-base font-semibold text-slate-900">Select or Add Customer</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100 transition-colors"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="space-y-4">
              {/* Search Customer */}
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
                  <i className="fas fa-search text-xs"></i>
                </span>
                <input
                  type="text"
                  value={customerSearchQuery}
                  onChange={(e) => setCustomerSearchQuery(e.target.value)}
                  placeholder="Type customer name or mobile..."
                  className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-amber-500 rounded-xl pl-8 pr-8 py-2 text-xs text-slate-900 outline-none transition-all"
                />
              </div>

              {/* Customer Results */}
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 px-0.5">
                  <span>Available Customers</span>
                  <span className="text-slate-400 font-normal">{filteredCustomerList.length} found</span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                  {filteredCustomerList.slice(0, 8).map((c) => (
                    <div
                      key={c._id || c.id}
                      onClick={() => selectCustomer(c)}
                      className="p-2 rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <div>
                        <h6 className="text-xs font-semibold text-slate-800">{c.name}</h6>
                        <span className="text-[11px] text-slate-500 font-mono">{c.mobile || 'No Mobile'}</span>
                      </div>
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-semibold capitalize">
                        {c.customer_type || 'Retail'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Register Customer Form */}
              <div className="pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <i className="fas fa-user-plus text-amber-600"></i> Quick Register Customer
                  </h5>
                  <span className="text-[10px] text-slate-400">Instant Link to Bill</span>
                </div>
                <form onSubmit={handleQuickCustomerSubmit} className="space-y-2 text-xs">
                  <input
                    type="text"
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                    placeholder="Customer Name (Defaults to Anonymous User)"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-amber-500 outline-none transition-all"
                  />
                  <input
                    type="tel"
                    maxLength={10}
                    value={quickCustMobile}
                    onChange={(e) => setQuickCustMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="Mobile Number (Optional)"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 font-mono focus:bg-white focus:border-amber-500 outline-none transition-all"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <i className="fas fa-check-circle"></i> Save & Select Customer
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: Multi-Payment Checkout [F8] */}
      {/* ======================================================== */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">Complete Sales Payment</h3>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Selected Customer Banner */}
              <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 overflow-hidden">
                  <div className="w-6 h-6 rounded-lg bg-amber-200/70 text-amber-800 flex items-center justify-center text-[10px] shrink-0 font-semibold">
                    <i className="fas fa-user"></i>
                  </div>
                  <div className="overflow-hidden">
                    <span className="text-slate-500 text-[10px] uppercase font-semibold tracking-wider block leading-tight">
                      Customer
                    </span>
                    <span className="font-semibold text-slate-900 truncate block">
                      {customerName || 'Walk-in Retail Customer'}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-slate-700 text-xs font-semibold bg-white px-2 py-0.5 rounded border border-amber-200/60 shrink-0">
                  {customerMobile || '—'}
                </span>
              </div>

              {/* Grand Total Display */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-center">
                <span className="text-slate-500 text-xs uppercase font-semibold tracking-wider">
                  Invoice Net Payable
                </span>
                <h2 className="text-3xl font-bold font-mono text-slate-900 mt-1">
                  ₹{grandTotal.toFixed(2)}
                </h2>
              </div>

              {/* Sales Channel: Offline vs Online */}
              <div>
                <label className="block font-medium text-slate-700 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <i className="fas fa-store-alt text-amber-600"></i> Sales Channel / Mode
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
                    Default: Offline
                  </span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label
                    className={`cursor-pointer border-2 rounded-xl p-2.5 flex items-center gap-2.5 transition-all ${
                      salesMode === 'offline'
                        ? 'border-amber-600 bg-amber-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-amber-500'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sales_mode"
                      value="offline"
                      checked={salesMode === 'offline'}
                      onChange={() => setSalesMode('offline')}
                      className="w-4 h-4 text-amber-600 focus:ring-amber-500"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                        <i className="fas fa-store text-amber-600"></i> Offline Sale
                      </span>
                      <span className="text-[10px] text-slate-500 block leading-tight">
                        Store / Showroom Counter
                      </span>
                    </div>
                  </label>

                  <label
                    className={`cursor-pointer border-2 rounded-xl p-2.5 flex items-center gap-2.5 transition-all ${
                      salesMode === 'online'
                        ? 'border-blue-600 bg-blue-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-blue-500'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sales_mode"
                      value="online"
                      checked={salesMode === 'online'}
                      onChange={() => setSalesMode('online')}
                      className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                        <i className="fas fa-globe text-blue-600"></i> Online Sale
                      </span>
                      <span className="text-[10px] text-slate-500 block leading-tight">
                        Remote / WhatsApp / Web
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Payment Methods: Cash, Card, and UPI */}
              <div>
                <label className="block font-medium text-slate-700 mb-2">Select Payment Method</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Cash */}
                  <div className="p-3 bg-white border border-slate-200 hover:border-emerald-500 rounded-xl flex items-center justify-between text-slate-700 shadow-sm transition-all">
                    <label className="cursor-pointer flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payMethodCash}
                        onChange={() => togglePosMethod('cash')}
                        className="w-4 h-4 text-emerald-600 border-slate-300 rounded focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-money-bill-wave text-emerald-600"></i> Cash Payment
                      </span>
                    </label>
                    {payMethodCash && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        Default Method
                      </span>
                    )}
                  </div>

                  {/* Card */}
                  <div className="p-3 bg-white border border-slate-200 hover:border-blue-500 rounded-xl flex flex-col gap-2 text-slate-700 shadow-sm transition-all">
                    <label className="cursor-pointer flex items-center gap-2 w-full">
                      <input
                        type="checkbox"
                        checked={payMethodCard}
                        onChange={() => togglePosMethod('card')}
                        className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-credit-card text-blue-600"></i> Card / POS
                      </span>
                    </label>
                    {payMethodCard && (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={payAmountCard}
                        onChange={(e) => setPayAmountCard(e.target.value)}
                        placeholder="Amount (₹)"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-blue-500 font-mono font-normal text-slate-800 animate-in fade-in"
                      />
                    )}
                  </div>

                  {/* UPI */}
                  <div className="p-3 bg-white border border-slate-200 hover:border-indigo-500 rounded-xl flex flex-col gap-2 text-slate-700 shadow-sm transition-all">
                    <label className="cursor-pointer flex items-center gap-2 w-full">
                      <input
                        type="checkbox"
                        checked={payMethodUpi}
                        onChange={() => togglePosMethod('upi')}
                        className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-mobile-alt text-indigo-600"></i> UPI
                      </span>
                    </label>
                    {payMethodUpi && (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={payAmountUpi}
                        onChange={(e) => setPayAmountUpi(e.target.value)}
                        placeholder="Amount (₹)"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 font-mono font-normal text-slate-800 animate-in fade-in"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Total Amount Received (Editable) & Balance to Pay / Return */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-medium text-slate-800 text-xs">
                      Total Amount Received (₹) <span className="text-emerald-600 font-semibold">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-medium">Type cash received</span>
                  </div>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-semibold font-mono text-sm">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={payAmountCash}
                      onChange={(e) => setPayAmountCash(e.target.value)}
                      placeholder="e.g. 1000"
                      className="w-full bg-white border-2 border-emerald-500 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 text-slate-900 font-mono font-semibold text-lg rounded-xl pl-7 pr-3 py-2 outline-none shadow-sm transition-all"
                    />
                  </div>
                  {/* Quick Tender Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-0.5">Quick:</span>
                    <button
                      type="button"
                      onClick={() => setPayAmountCash(grandTotal.toFixed(2))}
                      className="px-2 py-0.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-mono text-[11px] font-semibold border border-emerald-300 transition-colors cursor-pointer"
                    >
                      Exact: ₹{grandTotal}
                    </button>
                    {[500, 1000, 2000].map((tender) => (
                      <button
                        key={tender}
                        type="button"
                        onClick={() => setPayAmountCash(tender.toString())}
                        className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-amber-100 hover:border-amber-300 text-slate-800 font-mono text-[11px] font-semibold border border-slate-200 transition-colors cursor-pointer"
                      >
                        ₹{tender}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-800 text-xs mb-1">
                    {changeToReturn > 0
                      ? 'Balance to Return (Change)'
                      : balanceToPay > 0
                      ? 'Remaining Due to Pay'
                      : 'Payment Status'}
                  </label>
                  <div
                    className={`w-full font-semibold rounded-xl px-3 py-2 text-base font-mono flex items-center justify-between border-2 transition-all ${
                      changeToReturn > 0
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-sm'
                        : balanceToPay > 0
                        ? 'bg-rose-50 border-rose-300 text-rose-700'
                        : 'bg-emerald-50/60 border-emerald-300 text-emerald-700'
                    }`}
                  >
                    <span className="text-xl font-bold">
                      {changeToReturn > 0
                        ? `₹${changeToReturn.toFixed(2)}`
                        : balanceToPay > 0
                        ? `₹${balanceToPay.toFixed(2)}`
                        : '₹0.00 (Exact Paid)'}
                    </span>
                    <span
                      className={`text-[11px] uppercase font-semibold px-2.5 py-1 rounded-lg ${
                        changeToReturn > 0
                          ? 'bg-emerald-600 text-white animate-pulse'
                          : balanceToPay > 0
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-200 text-emerald-800'
                      }`}
                    >
                      {changeToReturn > 0 ? 'Return Change' : balanceToPay > 0 ? 'Due Pending' : 'Fully Paid'}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium mt-1">
                    {changeToReturn > 0 ? (
                      <span className="text-emerald-700 font-semibold flex items-center gap-1">
                        <i className="fas fa-hand-holding-usd text-emerald-600"></i> Customer gave ₹{totalAmountPaid.toFixed(2)}. Return ₹{changeToReturn.toFixed(2)} balance!
                      </span>
                    ) : balanceToPay > 0 ? (
                      <span className="text-rose-600 font-semibold">Customer still owes ₹{balanceToPay.toFixed(2)}</span>
                    ) : (
                      <span className="text-slate-400">Bill is exact and fully covered</span>
                    )}
                  </p>
                </div>
              </div>

              {/* CHANGE / BALANCE TO RETURN DISPLAY BANNER */}
              {changeToReturn > 0 && (
                <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-2xl p-4 flex items-center justify-between shadow-lg shadow-emerald-500/20 animate-in fade-in">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-xl font-bold shrink-0">
                      <i className="fas fa-hand-holding-usd"></i>
                    </div>
                    <div>
                      <span className="text-xs uppercase font-semibold tracking-wider text-emerald-100 block">
                        Change / Balance to Return Customer
                      </span>
                      <span className="text-xs font-semibold text-white">
                        Bill is <strong className="font-mono">₹{grandTotal.toFixed(2)}</strong>, received <strong className="font-mono">₹{totalAmountPaid.toFixed(2)}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-3xl font-bold font-mono tracking-tight text-white block">
                      ₹{changeToReturn.toFixed(2)}
                    </span>
                    <span className="text-[10px] bg-white text-emerald-800 font-semibold px-2.5 py-0.5 rounded-full uppercase tracking-wider inline-block shadow-sm">
                      Return ₹{changeToReturn.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              {/* Receipt Delivery Mode */}
              <div className="pt-1">
                <label className="block font-medium text-slate-700 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <i className="fas fa-paper-plane text-amber-600 text-xs"></i>
                    <span>Bill Delivery Method (Customer Preference)</span>
                  </span>
                  <span className="text-[10px] text-amber-700 font-semibold uppercase tracking-wider">
                    Select delivery
                  </span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label
                    className={`cursor-pointer border-2 rounded-xl p-2.5 flex flex-col items-center justify-center gap-1.5 bg-white transition-all ${
                      receiptMode === 'thermal' ? 'border-amber-600 bg-amber-50 shadow-xs' : 'border-slate-200 hover:border-amber-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="receipt_mode"
                      value="thermal"
                      checked={receiptMode === 'thermal'}
                      onChange={() => setReceiptMode('thermal')}
                      className="hidden"
                    />
                    <i className="fas fa-receipt text-lg text-amber-600"></i>
                    <span className="text-xs font-semibold text-slate-800">Thermal Print</span>
                  </label>

                  <label
                    className={`cursor-pointer border-2 rounded-xl p-2.5 flex flex-col items-center justify-center gap-1.5 bg-white transition-all ${
                      receiptMode === 'whatsapp' ? 'border-emerald-600 bg-emerald-50 shadow-xs' : 'border-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="receipt_mode"
                      value="whatsapp"
                      checked={receiptMode === 'whatsapp'}
                      onChange={() => setReceiptMode('whatsapp')}
                      className="hidden"
                    />
                    <i className="fab fa-whatsapp text-xl text-emerald-600"></i>
                    <span className="text-xs font-semibold text-slate-800">WhatsApp Bill</span>
                  </label>

                  <label
                    className={`cursor-pointer border-2 rounded-xl p-2.5 flex flex-col items-center justify-center gap-1.5 bg-white transition-all ${
                      receiptMode === 'both' ? 'border-indigo-600 bg-indigo-50 shadow-xs' : 'border-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="receipt_mode"
                      value="both"
                      checked={receiptMode === 'both'}
                      onChange={() => setReceiptMode('both')}
                      className="hidden"
                    />
                    <i className="fas fa-print text-lg text-indigo-600"></i>
                    <span className="text-xs font-semibold text-slate-800">Print + WA</span>
                  </label>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Invoice Notes</label>
                <input
                  type="text"
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                  placeholder="e.g. Consecrated with holy ash, velvet packaging included..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:border-amber-500 outline-none"
                />
              </div>

              {/* Modal Actions */}
              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  ref={completeBtnRef}
                  type="button"
                  disabled={isCheckingOut}
                  onClick={() => processCheckout()}
                  className="gold-btn px-6 py-2.5 rounded-xl text-xs font-semibold shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isCheckingOut ? (
                    <>
                      <i className="fas fa-circle-notch fa-spin"></i> Processing Bill...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-check-circle"></i> Complete Transaction
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: Suspended / Held Bills */}
      {/* ======================================================== */}
      {isHeldModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-md shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">Suspended / Held Bills</h3>
              <button
                type="button"
                onClick={() => setIsHeldModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {heldBills.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  <i className="fas fa-pause text-2xl text-slate-300 mb-1"></i>
                  <p>No suspended bills at present.</p>
                </div>
              ) : (
                heldBills.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 flex items-center gap-2">
                        <span>{b.customerName}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{b.timestamp}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {b.cart.length} items • Total: <strong className="text-slate-900">₹{b.grandTotal.toFixed(2)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => resumeHeldBill(b)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHeldBill(b.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        <i className="fas fa-trash-alt text-xs"></i>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: Transaction Completed & Print Prompt */}
      {/* ======================================================== */}
      {isCompleteModalOpen && completedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 w-full max-w-md shadow-2xl relative text-center">
            {/* Close Button Top-Right */}
            <button
              type="button"
              onClick={() => setIsCompleteModalOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
              title="Close [Esc]"
            >
              <i className="fas fa-times text-sm"></i>
            </button>

            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center text-3xl mx-auto mb-4 border border-emerald-200">
              <i className="fas fa-check"></i>
            </div>
            <h3 className="text-xl font-semibold text-slate-900">Invoice Generated!</h3>
            <p className="text-xs text-slate-500 mt-1">
              Invoice Number:{' '}
              <span className="text-amber-800 font-mono font-semibold text-sm">
                {completedInvoice.invoice_no}
              </span>
            </p>

            <div className="mt-2 py-1.5 px-3 bg-slate-50 border border-slate-200 rounded-xl inline-flex items-center gap-2 text-xs font-mono text-slate-700">
              <span>
                Customer:{' '}
                <strong className="text-slate-900 font-semibold">
                  {completedInvoice.customer_name || 'Anonymous User'}
                </strong>
              </span>
              <span className="text-slate-300">•</span>
              <span>
                Mobile:{' '}
                <strong className="text-amber-700 font-semibold">
                  {completedInvoice.customer_mobile || '—'}
                </strong>
              </span>
            </div>

            {/* Change to Return Customer Banner */}
            {completedInvoice.change_amount > 0 && (
              <div className="mt-3 p-3 bg-emerald-50 border-2 border-emerald-500 rounded-xl flex items-center justify-between text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-sm font-semibold">
                    <i className="fas fa-hand-holding-usd"></i>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-emerald-900 block">Change to Return:</span>
                    <span className="text-[10px] text-emerald-700">Hand change to customer</span>
                  </div>
                </div>
                <span className="text-xl font-bold text-emerald-700 font-mono">
                  ₹{parseFloat(completedInvoice.change_amount).toFixed(2)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 mt-6">
              {/* Thermal 80mm Print */}
              <button
                type="button"
                onClick={() => printThermalReceipt(completedInvoice)}
                className="py-3.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs flex flex-col items-center justify-center gap-1.5 transition-all border border-slate-200 shadow-sm cursor-pointer hover:border-amber-400"
              >
                <i className="fas fa-receipt text-xl text-amber-600"></i>
                <span>Thermal Print (80mm)</span>
              </button>

              {/* WhatsApp Share Bill */}
              <a
                href={whatsappShareUrl || `https://wa.me/91${completedInvoice.customer_mobile}?text=${encodeURIComponent(`Dear ${completedInvoice.customer_name}, your ${storeSettings.company_name || 'Sastha Sasti Enterprises'} invoice ${completedInvoice.invoice_no} for amount ₹${completedInvoice.grand_total} is generated.`)}`}
                target="_blank"
                rel="noreferrer"
                className="py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex flex-col items-center justify-center gap-1.5 transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                <i className="fab fa-whatsapp text-2xl text-white"></i>
                <span>Share on WhatsApp</span>
              </a>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsCompleteModalOpen(false);
                  searchInputRef.current?.focus();
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-sm transition-colors cursor-pointer"
              >
                New Bill [F2]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* QUICK MODAL: Prompt Customer Mobile for WhatsApp Bill */}
      {/* ======================================================== */}
      {showMobilePromptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-sm shadow-2xl relative text-center">
            <button
              type="button"
              onClick={() => setShowMobilePromptModal(false)}
              className="absolute top-4 right-4 w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <i className="fas fa-times text-xs"></i>
            </button>

            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-2xl mx-auto mb-3 border border-emerald-200 shadow-xs">
              <i className="fab fa-whatsapp"></i>
            </div>

            <h3 className="text-base font-semibold text-slate-900">
              WhatsApp Bill Delivery
            </h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Enter customer mobile number to send WhatsApp bill (Total: <strong className="text-slate-900 font-mono">₹{grandTotal.toFixed(2)}</strong>):
            </p>

            <form onSubmit={handleMobilePromptSubmit} className="space-y-3">
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 font-semibold text-xs font-mono">
                  +91
                </span>
                <input
                  type="tel"
                  autoFocus
                  maxLength={10}
                  value={promptMobileNumber}
                  onChange={(e) => setPromptMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit Mobile Number"
                  className="w-full bg-slate-50 border-2 border-emerald-500 focus:bg-white focus:border-emerald-600 rounded-xl pl-11 pr-3 py-2 text-sm font-mono font-normal text-slate-900 outline-none text-left"
                />
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={promptMobileNumber.length < 10}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  <i className="fab fa-whatsapp text-sm"></i> Send WhatsApp & Print Bill
                </button>

                <button
                  type="button"
                  onClick={handleMobilePromptSkip}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2 px-4 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i className="fas fa-print text-slate-500"></i> Skip WhatsApp, Just Print
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Success Toast */}
      {successToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-slate-700 animate-in slide-in-from-bottom">
          <div className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs shrink-0 font-semibold">
            <i className="fas fa-check"></i>
          </div>
          <span className="text-xs font-semibold">{successToast}</span>
        </div>
      )}
    </div>
  );
}

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const toNum = (val, fallback = 0) => {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const formatInr = (val, decimals = 2) =>
  toNum(val, 0).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const getLogoUrl = () => {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/images/logo_transparent.png`;
  }
  return '/images/logo_transparent.png';
};

const normalizeInvoiceData = (inv = {}, storeSettings = {}, fallbackSalesMode = 'offline') => {
  const companyName = (storeSettings.company_name || 'SASTHA SASTI').trim();
  const companyAddress = (storeSettings.company_address || '').trim();
  const companyPhone = (storeSettings.company_phone || '').trim();
  const companyGstin = (storeSettings.company_gstin || '').trim();

  const rawDate = inv.createdAt || inv.created_at || null;
  const dObj = rawDate ? new Date(rawDate) : new Date();
  const validDateObj = isNaN(dObj.getTime()) ? new Date() : dObj;

  const dateOnlyStr = inv.invoice_date
    ? new Date(`${String(inv.invoice_date).slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : validDateObj.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });

  const timeOnlyStr = inv.invoice_time
    ? (() => {
        const [h, m] = String(inv.invoice_time).split(':');
        const hh = parseInt(h, 10);
        if (isNaN(hh) || m === undefined) return String(inv.invoice_time);
        const period = hh >= 12 ? 'PM' : 'AM';
        const h12 = hh % 12 || 12;
        return `${String(h12).padStart(2, '0')}:${String(m).slice(0, 2)} ${period}`;
      })()
    : validDateObj.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).toUpperCase();

  const items = Array.isArray(inv.items) ? inv.items : [];
  const totalQty = items.reduce((sum, it) => sum + toNum(it.quantity, 0), 0);

  const subtotal = toNum(
    inv.subtotal,
    items.reduce((sum, it) => sum + toNum(it.quantity, 0) * toNum(it.unit_price, 0), 0)
  );

  // Use explicit nullish checks so a real 0 never falls back to taxable_amount!
  const overallDisc = toNum(inv.overall_discount_amount, null);
  const itemDisc = toNum(inv.item_discount_total, null);
  const legacyDisc = toNum(inv.discount_amount, 0);
  const discount = (overallDisc ?? 0) + (itemDisc ?? 0) > 0
    ? (overallDisc ?? 0) + (itemDisc ?? 0)
    : legacyDisc;

  const tax =
    inv.tax_total !== undefined && inv.tax_total !== null
      ? toNum(inv.tax_total, 0)
      : toNum(inv.tax_amount, 0);

  const taxableBase = Math.max(0, subtotal - discount);
  const gstPercent =
    tax > 0 && taxableBase > 0
      ? Math.round((tax / taxableBase) * 1000) / 10
      : 0;

  const rawGrandTotal = taxableBase + tax;
  const grandTotal =
    inv.grand_total !== undefined && inv.grand_total !== null
      ? toNum(inv.grand_total, Math.round(rawGrandTotal))
      : Math.round(rawGrandTotal);

  const roundOff =
    inv.round_off !== undefined && inv.round_off !== null
      ? toNum(inv.round_off, 0)
      : Math.round((grandTotal - rawGrandTotal) * 100) / 100;

  const paidAmount =
    inv.paid_amount !== undefined && inv.paid_amount !== null
      ? toNum(inv.paid_amount, grandTotal)
      : grandTotal;

  const tenderedAmount = toNum(inv.tendered_amount, paidAmount);
  const changeAmount = toNum(inv.change_amount, Math.max(0, tenderedAmount - grandTotal));
  const balanceAmount = Math.max(0, Math.round((grandTotal - paidAmount) * 100) / 100);

  const payMethod = String(inv.payment_method || 'CASH').toUpperCase();
  const salesMode = String(inv.sales_mode || fallbackSalesMode || 'OFFLINE').toUpperCase();

  return {
    logoUrl: getLogoUrl(),
    companyName,
    companyAddress,
    companyPhone,
    companyGstin,
    invoiceNo: inv.invoice_no || '—',
    dateOnlyStr,
    timeOnlyStr,
    customerName: (inv.customer_name || 'Walk-in Customer').trim(),
    customerMobile: (inv.customer_mobile || '').trim(),
    items,
    totalQty,
    subtotal,
    discount,
    tax,
    gstPercent,
    grandTotal,
    roundOff,
    paidAmount,
    tenderedAmount,
    changeAmount,
    balanceAmount,
    payMethod,
    salesMode,
    paymentStatus: String(inv.payment_status || (balanceAmount > 0 ? 'DUE' : 'PAID')).toUpperCase(),
    notes: (inv.notes || '').trim(),
  };
};

export function buildThermalReceiptHtml(inv, storeSettings = {}, fallbackSalesMode = 'offline') {
  const d = normalizeInvoiceData(inv, storeSettings, fallbackSalesMode);

  const itemsRows = d.items
    .map((it, idx) => {
      const name = escapeHtml(it.product_name || it.name || 'Item');
      const qty = toNum(it.quantity, 0);
      const rate = toNum(it.unit_price, 0);
      const lineTotal =
        it.total_amount !== undefined && it.total_amount !== null
          ? toNum(it.total_amount, qty * rate)
          : it.total !== undefined && it.total !== null
          ? toNum(it.total, qty * rate)
          : qty * rate;
      const metaParts = [];
      if (it.product_code || it.sku) metaParts.push(escapeHtml(it.product_code || it.sku));
      if (it.hsn_code) metaParts.push(`HSN:${escapeHtml(it.hsn_code)}`);
      const taxPct = toNum(it.tax_percent, 0);
      if (taxPct > 0) metaParts.push(`GST ${taxPct}%`);

      return `
        <tr>
          <td class="col-sno">${idx + 1}</td>
          <td class="col-item">
            <div class="item-name">${name}</div>
            ${metaParts.length ? `<div class="item-meta">${metaParts.join(' · ')}</div>` : ''}
          </td>
          <td class="col-qty">${qty}</td>
          <td class="col-rate">${formatInr(rate, rate % 1 === 0 ? 0 : 2)}</td>
          <td class="col-amt">${formatInr(lineTotal)}</td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Receipt ${escapeHtml(d.invoiceNo)}</title>
  <style>
    @page {
      size: 80mm auto;
      margin: 0;
    }
    *, *::before, *::after {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      font-size: 10px;
      line-height: 1.3;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .receipt {
      width: 72mm;
      max-width: 100%;
      margin: 0 auto;
      padding: 2.5mm 2mm 4mm;
    }
    .frame-outer {
      border: 1.5px solid #000;
      padding: 1.5px;
      border-radius: 2px;
    }
    .frame-inner {
      border: 0.6px solid #000;
      padding: 6px 6px 7px;
      border-radius: 1px;
    }

    /* Brand Header */
    .brand {
      text-align: center;
      padding-bottom: 5px;
    }
    .logo-wrap {
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 3px;
    }
    .brand-logo {
      width: 24mm;
      height: 24mm;
      object-fit: contain;
      display: block;
      filter: grayscale(100%) contrast(1.45) brightness(0.95);
    }
    .brand-name {
      margin: 0;
      font-family: Georgia, "Times New Roman", serif;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      line-height: 1.15;
    }
    .brand-tagline {
      margin: 1px 0 3px;
      font-size: 7.5px;
      letter-spacing: 1.1px;
      text-transform: uppercase;
      font-weight: 600;
    }
    .brand-addr {
      margin: 1px 0 0;
      font-size: 8px;
      line-height: 1.28;
    }
    .brand-contact {
      margin: 2px 0 0;
      font-size: 8px;
      font-weight: 600;
    }
    .gst-pill {
      display: inline-block;
      margin-top: 3px;
      padding: 1px 5px;
      border: 0.8px solid #000;
      border-radius: 2px;
      font-size: 7.5px;
      font-weight: 700;
      letter-spacing: 0.4px;
      font-family: "Courier New", monospace;
    }

    /* Ribbon Title */
    .ribbon {
      background: #000;
      color: #fff;
      text-align: center;
      padding: 2.5px 4px;
      margin: 4px 0 5px;
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 1.8px;
      text-transform: uppercase;
    }

    /* Ornament Divider */
    .ornament {
      display: flex;
      align-items: center;
      gap: 4px;
      margin: 5px 0;
      font-size: 7px;
      line-height: 1;
    }
    .ornament::before,
    .ornament::after {
      content: "";
      flex: 1;
      border-top: 0.8px dashed #000;
    }

    /* Bill Metadata */
    .meta-grid {
      width: 100%;
      border-collapse: collapse;
      border: 0.7px solid #000;
      margin-bottom: 4px;
      table-layout: fixed;
    }
    .meta-grid td {
      padding: 2.5px 4px;
      vertical-align: top;
      border: 0.5px solid #000;
      font-size: 8px;
      word-break: break-word;
    }
    .meta-label {
      display: block;
      font-size: 6.5px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-weight: 700;
    }
    .meta-val {
      display: block;
      font-size: 8.5px;
      font-weight: 700;
      font-family: "Courier New", monospace;
      margin-top: 0.5px;
    }
    .cust-box {
      padding: 2.5px 4px;
      border: 0.7px dashed #000;
      border-radius: 1.5px;
      font-size: 8px;
      margin-bottom: 5px;
      word-break: break-word;
    }
    .cust-row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }

    /* Items Table */
    table.items {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin: 0;
    }
    table.items thead th {
      border-top: 1.2px solid #000;
      border-bottom: 1.2px solid #000;
      padding: 3px 2px;
      font-size: 7.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    table.items tbody td {
      padding: 3.5px 2px;
      border-bottom: 0.6px dotted #000;
      vertical-align: top;
      font-size: 8.5px;
      word-break: break-word;
    }
    table.items tbody tr:last-child td {
      border-bottom: 1px solid #000;
    }
    .col-sno { width: 7%; text-align: center; font-family: "Courier New", monospace; }
    .col-item { width: 43%; text-align: left; }
    .col-qty { width: 11%; text-align: center; font-family: "Courier New", monospace; font-weight: 700; }
    .col-rate { width: 17%; text-align: right; font-family: "Courier New", monospace; }
    .col-amt { width: 22%; text-align: right; font-family: "Courier New", monospace; font-weight: 700; }
    .item-name { font-weight: 700; font-size: 8.5px; line-height: 1.2; }
    .item-meta { font-size: 6.8px; font-family: "Courier New", monospace; margin-top: 1px; }

    .qty-bar {
      display: flex;
      justify-content: space-between;
      font-size: 7.8px;
      font-weight: 700;
      padding: 2.5px 1px 4px;
      border-bottom: 0.7px dashed #000;
      font-family: "Courier New", monospace;
    }

    /* Totals Section */
    .totals {
      padding: 4px 0 2px;
      font-size: 8.5px;
    }
    .sum-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 1.3px 1px;
      gap: 6px;
    }
    .sum-row .amt {
      font-family: "Courier New", monospace;
      font-weight: 700;
      white-space: nowrap;
    }

    /* Net Total Hero Box */
    .net-box {
      margin: 4px 0 5px;
      padding: 5px 6px;
      background: #000;
      color: #fff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-radius: 2px;
      gap: 4px;
    }
    .net-label {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.8px;
      text-transform: uppercase;
    }
    .net-sub {
      display: block;
      font-size: 6.5px;
      font-weight: 400;
      letter-spacing: 0.3px;
    }
    .net-val {
      font-family: "Courier New", monospace;
      font-size: 14px;
      font-weight: 700;
      white-space: nowrap;
    }

    /* Payment Box */
    .pay-box {
      border: 0.7px dashed #000;
      padding: 3px 5px;
      font-size: 8px;
      margin-bottom: 4px;
    }
    .pay-row {
      display: flex;
      justify-content: space-between;
      padding: 1px 0;
      gap: 4px;
    }
    .pay-row .amt {
      font-family: "Courier New", monospace;
      font-weight: 700;
      white-space: nowrap;
    }
    .notes-box {
      font-size: 7.5px;
      font-style: italic;
      padding: 2px 3px 0;
      word-break: break-word;
    }

    /* Footer */
    .footer {
      text-align: center;
      padding-top: 3px;
    }
    .thank-you {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.8px;
      margin: 0;
    }
    .footer-sub {
      margin: 2px 0 0;
      font-size: 7.5px;
      letter-spacing: 0.3px;
    }
    .footer-note {
      margin: 4px 0 0;
      font-size: 6.5px;
      letter-spacing: 0.3px;
    }
    .cut-badge {
      margin-top: 5px;
      text-align: center;
      font-size: 6.8px;
      font-family: "Courier New", monospace;
      letter-spacing: 1px;
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="frame-outer">
      <div class="frame-inner">

        <!-- Brand & Logo Header -->
        <div class="brand">
          <div class="logo-wrap">
            <img src="${escapeHtml(d.logoUrl)}" alt="${escapeHtml(d.companyName)}" class="brand-logo" />
          </div>
          <h1 class="brand-name">${escapeHtml(d.companyName)}</h1>
          <div class="brand-tagline">✦ Sacred Idols &amp; Pooja Articles ✦</div>
          ${d.companyAddress ? `<p class="brand-addr">${escapeHtml(d.companyAddress)}</p>` : ''}
          ${d.companyPhone ? `<p class="brand-contact">Ph: ${escapeHtml(d.companyPhone)}</p>` : ''}
          ${d.companyGstin ? `<span class="gst-pill">GSTIN: ${escapeHtml(d.companyGstin)}</span>` : ''}
        </div>

        <div class="ribbon">✦ ${d.tax > 0 ? 'TAX INVOICE' : 'CASH BILL'} ✦</div>

        <!-- Bill Metadata Grid -->
        <table class="meta-grid">
          <tr>
            <td style="width: 55%;">
              <span class="meta-label">Bill No</span>
              <span class="meta-val">${escapeHtml(d.invoiceNo)}</span>
            </td>
            <td style="width: 45%; text-align: right;">
              <span class="meta-label">Date</span>
              <span class="meta-val">${escapeHtml(d.dateOnlyStr)}</span>
            </td>
          </tr>
          <tr>
            <td>
              <span class="meta-label">Time</span>
              <span class="meta-val">${escapeHtml(d.timeOnlyStr)}</span>
            </td>
            <td style="text-align: right;">
              <span class="meta-label">Mode</span>
              <span class="meta-val">${escapeHtml(d.payMethod)} · ${escapeHtml(d.salesMode)}</span>
            </td>
          </tr>
        </table>

        <div class="cust-box">
          <div class="cust-row">
            <span><strong>Customer:</strong> ${escapeHtml(d.customerName)}</span>
          </div>
          ${d.customerMobile ? `<div class="cust-row" style="margin-top: 1px;"><span><strong>Mobile:</strong> <span style="font-family: 'Courier New', monospace; font-weight: 700;">${escapeHtml(d.customerMobile)}</span></span></div>` : ''}
        </div>

        <!-- Items Table -->
        <table class="items">
          <thead>
            <tr>
              <th class="col-sno">#</th>
              <th class="col-item">Item</th>
              <th class="col-qty">Qty</th>
              <th class="col-rate">Rate</th>
              <th class="col-amt">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRows}
          </tbody>
        </table>

        <div class="qty-bar">
          <span>ITEMS: ${d.items.length}</span>
          <span>TOTAL QTY: ${d.totalQty}</span>
        </div>

        <!-- Totals -->
        <div class="totals">
          <div class="sum-row">
            <span>Subtotal</span>
            <span class="amt">₹${formatInr(d.subtotal)}</span>
          </div>
          ${d.discount > 0 ? `
          <div class="sum-row">
            <span>Discount</span>
            <span class="amt">-₹${formatInr(d.discount)}</span>
          </div>` : ''}
          <div class="sum-row">
            <span>GST (${d.gstPercent}%)</span>
            <span class="amt">₹${formatInr(d.tax)}</span>
          </div>
          ${Math.abs(d.roundOff) > 0.001 ? `
          <div class="sum-row">
            <span>Round-off</span>
            <span class="amt">${d.roundOff >= 0 ? '+' : ''}₹${formatInr(d.roundOff)}</span>
          </div>` : ''}
        </div>

        <!-- Hero Net Payable -->
        <div class="net-box">
          <div>
            <span class="net-label">Net Total</span>
            <span class="net-sub">${d.tax > 0 ? 'Inclusive of GST' : 'All inclusive'}</span>
          </div>
          <span class="net-val">₹${formatInr(d.grandTotal)}</span>
        </div>

        <!-- Payment Breakdown -->
        <div class="pay-box">
          <div class="pay-row">
            <span>Paid (${escapeHtml(d.payMethod)})</span>
            <span class="amt">₹${formatInr(d.paidAmount)}</span>
          </div>
          ${d.changeAmount > 0 ? `
          <div class="pay-row">
            <span>Cash Received</span>
            <span class="amt">₹${formatInr(d.tenderedAmount)}</span>
          </div>
          <div class="pay-row">
            <span><strong>Change Returned</strong></span>
            <span class="amt">₹${formatInr(d.changeAmount)}</span>
          </div>` : ''}
          ${d.balanceAmount > 0 ? `
          <div class="pay-row">
            <span><strong>Balance Due</strong></span>
            <span class="amt">₹${formatInr(d.balanceAmount)}</span>
          </div>` : ''}
        </div>

        ${d.notes ? `<div class="notes-box">Note: ${escapeHtml(d.notes)}</div>` : ''}

        <div class="ornament">✦</div>

        <!-- Footer -->
        <div class="footer">
          <p class="thank-you">THANK YOU • VISIT AGAIN</p>
          <p class="footer-sub">${escapeHtml(d.companyName)} — Blessed Creations</p>
          <p class="footer-note">Goods once sold can be exchanged within 7 days</p>
        </div>

      </div>
    </div>
    <div class="cut-badge">✂ ─ ─ ─ ${escapeHtml(d.invoiceNo)} ─ ─ ─ ✂</div>
  </div>
</body>
</html>`;
}

export function buildA4InvoiceHtml(inv, storeSettings = {}) {
  const d = normalizeInvoiceData(inv, storeSettings);

  const itemsRows = d.items
    .map((it, idx) => {
      const name = escapeHtml(it.product_name || it.name || 'Item');
      const qty = toNum(it.quantity, 0);
      const rate = toNum(it.unit_price, 0);
      const lineTotal =
        it.total_amount !== undefined && it.total_amount !== null
          ? toNum(it.total_amount, qty * rate)
          : it.total !== undefined && it.total !== null
          ? toNum(it.total, qty * rate)
          : qty * rate;

      return `
        <tr>
          <td style="text-align:center;color:#64748b;font-family:monospace;">${idx + 1}</td>
          <td>
            <div style="font-weight:700;color:#0f172a;">${name}</div>
            ${it.product_code ? `<div style="font-size:10px;color:#64748b;font-family:monospace;">SKU: ${escapeHtml(it.product_code)}${it.hsn_code ? ` · HSN: ${escapeHtml(it.hsn_code)}` : ''}</div>` : ''}
          </td>
          <td style="text-align:center;font-family:monospace;font-weight:600;">${qty}</td>
          <td style="text-align:right;font-family:monospace;">₹${formatInr(rate)}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;color:#0f172a;">₹${formatInr(lineTotal)}</td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Tax Invoice ${escapeHtml(d.invoiceNo)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      font-size: 12.5px;
      color: #1e293b;
      background: #fff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      border: 2px solid #92400e;
      padding: 4px;
      border-radius: 6px;
    }
    .inner {
      border: 1px solid #d97706;
      padding: 22px 24px;
      border-radius: 4px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #b45309;
      padding-bottom: 14px;
      gap: 16px;
    }
    .brand-left {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .logo {
      width: 78px;
      height: 78px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .title {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 24px;
      font-weight: 700;
      color: #92400e;
      letter-spacing: 1px;
      margin: 0;
    }
    .tagline {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 1.4px;
      color: #b45309;
      font-weight: 700;
      margin: 2px 0 4px;
    }
    .addr {
      font-size: 11px;
      color: #475569;
      margin: 2px 0;
    }
    .inv-badge {
      background: #92400e;
      color: #fff;
      padding: 4px 12px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.2px;
      display: inline-block;
      margin-bottom: 6px;
    }
    .inv-no {
      font-family: monospace;
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
    }
    .meta {
      display: flex;
      justify-content: space-between;
      background: #fffbeb;
      border: 1px solid #fde68a;
      padding: 12px 16px;
      border-radius: 6px;
      margin-top: 16px;
      gap: 16px;
    }
    table.items {
      width: 100%;
      border-collapse: collapse;
      margin-top: 18px;
    }
    table.items thead th {
      background: #fef3c7;
      color: #92400e;
      border-top: 1.5px solid #b45309;
      border-bottom: 1.5px solid #b45309;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      padding: 9px 10px;
    }
    table.items tbody td {
      padding: 9px 10px;
      border-bottom: 1px solid #e2e8f0;
    }
    .summary-wrap {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 20px;
      gap: 20px;
    }
    .summary {
      width: 280px;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      overflow: hidden;
    }
    .s-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 12px;
      border-bottom: 1px solid #f1f5f9;
      font-size: 12px;
    }
    .s-row.total {
      background: #92400e;
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      padding: 9px 12px;
      border: 0;
    }
    .footer {
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px dashed #d97706;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      font-size: 11px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="inner">
      <div class="header">
        <div class="brand-left">
          <img src="${escapeHtml(d.logoUrl)}" alt="${escapeHtml(d.companyName)}" class="logo" />
          <div>
            <h1 class="title">${escapeHtml(d.companyName)}</h1>
            <div class="tagline">✦ Sacred Idols &amp; Pooja Articles ✦</div>
            ${d.companyAddress ? `<p class="addr">${escapeHtml(d.companyAddress)}</p>` : ''}
            <p class="addr">
              ${d.companyPhone ? `Ph: <strong>${escapeHtml(d.companyPhone)}</strong>` : ''}
              ${d.companyPhone && d.companyGstin ? ' · ' : ''}
              ${d.companyGstin ? `GSTIN: <strong>${escapeHtml(d.companyGstin)}</strong>` : ''}
            </p>
          </div>
        </div>
        <div style="text-align:right;">
          <span class="inv-badge">${d.tax > 0 ? 'TAX INVOICE' : 'CASH INVOICE'}</span>
          <p class="inv-no">${escapeHtml(d.invoiceNo)}</p>
          <p class="addr" style="margin-top:3px;">Date: <strong>${escapeHtml(d.dateOnlyStr)}</strong> · ${escapeHtml(d.timeOnlyStr)}</p>
        </div>
      </div>

      <div class="meta">
        <div>
          <span style="font-size:10px;text-transform:uppercase;font-weight:700;color:#b45309;letter-spacing:0.6px;">Billed To</span>
          <p style="margin:3px 0 1px;font-weight:700;font-size:14px;color:#0f172a;">${escapeHtml(d.customerName)}</p>
          <p style="margin:0;font-size:11.5px;color:#475569;font-family:monospace;">${d.customerMobile ? `Ph: ${escapeHtml(d.customerMobile)}` : 'Walk-in Customer'}</p>
        </div>
        <div style="text-align:right;">
          <span style="font-size:10px;text-transform:uppercase;font-weight:700;color:#b45309;letter-spacing:0.6px;">Payment Status</span>
          <p style="margin:3px 0 1px;font-weight:700;font-size:13px;color:#047857;">${escapeHtml(d.paymentStatus)}</p>
          <p style="margin:0;font-size:11.5px;color:#475569;">${escapeHtml(d.payMethod)} · ${escapeHtml(d.salesMode)}</p>
        </div>
      </div>

      <table class="items">
        <thead>
          <tr>
            <th style="width:42px;text-align:center;">#</th>
            <th style="text-align:left;">Item Description</th>
            <th style="width:70px;text-align:center;">Qty</th>
            <th style="width:120px;text-align:right;">Unit Rate</th>
            <th style="width:130px;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>

      <div class="summary-wrap">
        <div style="font-size:11px;color:#64748b;max-width:340px;">
          <p style="margin:0 0 4px;"><strong>Total Items:</strong> ${d.items.length} &nbsp;|&nbsp; <strong>Total Qty:</strong> ${d.totalQty}</p>
          ${d.notes ? `<p style="margin:4px 0 0;font-style:italic;">Note: ${escapeHtml(d.notes)}</p>` : ''}
        </div>
        <div class="summary">
          <div class="s-row"><span>Subtotal</span><span style="font-family:monospace;font-weight:600;">₹${formatInr(d.subtotal)}</span></div>
          ${d.discount > 0 ? `<div class="s-row" style="color:#be123c;"><span>Discount</span><span style="font-family:monospace;font-weight:600;">-₹${formatInr(d.discount)}</span></div>` : ''}
          <div class="s-row" style="color:#1d4ed8;"><span>GST (${d.gstPercent}%)</span><span style="font-family:monospace;font-weight:600;">₹${formatInr(d.tax)}</span></div>
          ${Math.abs(d.roundOff) > 0.001 ? `<div class="s-row" style="color:#64748b;"><span>Round-off</span><span style="font-family:monospace;">${d.roundOff >= 0 ? '+' : ''}₹${formatInr(d.roundOff)}</span></div>` : ''}
          <div class="s-row total"><span>Grand Total</span><span style="font-family:monospace;">₹${formatInr(d.grandTotal)}</span></div>
          <div class="s-row" style="color:#047857;font-weight:700;background:#ecfdf5;"><span>Amount Paid</span><span style="font-family:monospace;">₹${formatInr(d.paidAmount)}</span></div>
          ${d.balanceAmount > 0 ? `<div class="s-row" style="color:#be123c;font-weight:700;"><span>Balance Due</span><span style="font-family:monospace;">₹${formatInr(d.balanceAmount)}</span></div>` : ''}
        </div>
      </div>

      <div class="footer">
        <div>
          <strong style="color:#92400e;">THANK YOU • VISIT AGAIN</strong><br />
          <span>Goods once sold can be exchanged within 7 days.</span>
        </div>
        <div style="text-align:right;">
          <div style="margin-bottom:22px;color:#0f172a;font-weight:600;">For ${escapeHtml(d.companyName)}</div>
          <div style="border-top:1px solid #94a3b8;padding-top:3px;min-width:150px;">Authorised Signatory</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

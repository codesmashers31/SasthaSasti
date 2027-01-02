import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Account from '../models/Account.js';
import AccountTransaction from '../models/AccountTransaction.js';
import Payment from '../models/Payment.js';
import InventoryTransaction from '../models/InventoryTransaction.js';
import ActivityLog from '../models/ActivityLog.js';
import Setting from '../models/Setting.js';

export const checkout = async (req, res) => {
  try {
    const {
      customer_id,
      customer_name,
      customer_mobile,
      items,
      overall_discount_percent = 0,
      overall_discount_amount = 0,
      bill_gst_percent = null,
      payment_method = 'cash',
      account_id = 1,
      paid_amount = 0,
      notes = '',
    } = req.body;

    if (!items || !items.length) {
      return res.status(400).json({ success: false, message: 'Billing cart is empty. Please add items.' });
    }

    // Customer handling - defaults to "Anonymous User" if not provided
    let finalCustomerName = (customer_name && customer_name.trim()) ? customer_name.trim() : 'Anonymous User';
    let finalCustomerMobile = customer_mobile ? customer_mobile.trim() : '';
    let customerDoc = null;

    const isMongoId = (id) => typeof id === 'string' && id.length === 24 && /^[0-9a-fA-F]{24}$/.test(id);

    // Parallelize customer lookup, invoice count, settings, and product lookups in 1 round-trip
    const customerQuery = customer_id
      ? (isMongoId(customer_id)
          ? Customer.findById(customer_id)
          : (!isNaN(customer_id) ? Customer.findOne({ legacyId: Number(customer_id) }) : Promise.resolve(null)))
      : (finalCustomerMobile ? Customer.findOne({ mobile: finalCustomerMobile }) : Promise.resolve(null));

    const productLookups = items.map((item) => {
      const mongoId = item._id || item.id;
      if (mongoId && isMongoId(String(mongoId))) {
        return Product.findById(mongoId).lean();
      }
      const itemId = item.product_id || item.id || item._id;
      if (itemId && isMongoId(String(itemId))) {
        return Product.findById(itemId).lean();
      }
      if (item.sku || item.code || item.barcode) {
        return Product.findOne({
          $or: [
            { sku: item.sku || item.code },
            { barcode: item.barcode || item.code || item.sku },
          ]
        }).lean();
      }
      if (itemId && !isNaN(itemId)) {
        return Product.findOne({ legacyId: Number(itemId) }).lean();
      }
      return Promise.resolve(null);
    });

    const [foundCustomer, count, settingDocs, foundProducts] = await Promise.all([
      customerQuery,
      Invoice.countDocuments(),
      Setting.find({
        key: { $in: ['invoice_prefix', 'company_name', 'whatsapp_meta_token', 'whatsapp_phone_number_id'] }
      }).lean(),
      Promise.all(productLookups),
    ]);

    const settingsMap = new Map(settingDocs.map((s) => [s.key, s.value]));

    customerDoc = foundCustomer;
    if (!customerDoc) {
      const custCount = await Customer.countDocuments();
      const custCode = `CUST-${String(custCount + 1).padStart(4, '0')}`;
      customerDoc = await Customer.create({
        customer_code: custCode,
        name: finalCustomerName,
        mobile: finalCustomerMobile || '',
        customer_type: 'retail',
        status: 'active',
      });
    }

    // Generate Invoice Number
    const rawPrefix = settingsMap.get('invoice_prefix')?.trim();
    const cleanedPrefix = rawPrefix ? rawPrefix.toUpperCase().replace(/[^A-Z0-9-]/g, '').replace(/-+$/, '') : '';
    const prefix = (cleanedPrefix && !cleanedPrefix.toLowerCase().includes('divya')) ? cleanedPrefix : 'SS';
    const invoiceNo = `${prefix}-${1000 + count + 1}`;
    const now = new Date();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
    const nowTime = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false });

    let subtotal = 0;
    let itemDiscountTotal = 0;
    let taxTotal = 0;
    const validatedItems = [];
    const productBulkOps = [];
    const inventoryLogs = [];

    const hasBillGst = (bill_gst_percent !== null && bill_gst_percent !== '' && !isNaN(bill_gst_percent));

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const prod = foundProducts[i];
      if (!prod) continue;

      const qty = parseInt(item.quantity) || 1;
      const unitPrice = parseFloat(item.unit_price) || prod.selling_price;
      const itemDiscPct = parseFloat(item.discount_percent) || 0;

      const gross = qty * unitPrice;
      const discAmt = (gross * itemDiscPct) / 100;
      const netItem = gross - discAmt;

      // Tax priority: Bill-level > Item-level > Product-level > Default 12%
      let taxPct = 12;
      if (hasBillGst) {
        taxPct = parseFloat(bill_gst_percent);
      } else if (item.tax_percent !== undefined && item.tax_percent !== '') {
        taxPct = parseFloat(item.tax_percent);
      } else {
        taxPct = prod.gst_percent || 12;
      }

      const taxAmt = Math.round(((netItem * taxPct) / 100) * 100) / 100;
      const itemTotal = netItem + taxAmt;

      subtotal += gross;
      itemDiscountTotal += discAmt;
      taxTotal += taxAmt;

      validatedItems.push({
        product_id: prod.legacyId || prod._id,
        product_name: prod.name,
        product_code: prod.sku,
        god_name: prod.god_name,
        material: prod.material,
        hsn_code: prod.hsn_code || '9701',
        quantity: qty,
        unit_price: unitPrice,
        discount_percent: itemDiscPct,
        discount_amount: discAmt,
        tax_percent: taxPct,
        tax_amount: taxAmt,
        total_amount: itemTotal,
      });

      const prevStock = Number(prod.current_stock) || 0;
      const newStock = Math.max(0, prevStock - qty);
      productBulkOps.push({
        updateOne: {
          filter: { _id: prod._id },
          update: {
            $set: {
              current_stock: newStock,
            },
            $inc: {
              total_sold_qty: qty,
              total_sales_revenue: Math.round(itemTotal * 100) / 100,
            },
          },
        },
      });
      inventoryLogs.push({
        product_id: prod.legacyId || prod._id,
        product_name: prod.name,
        transaction_type: 'sale',
        quantity: -qty,
        previous_stock: prevStock,
        new_stock: newStock,
        reference_type: 'invoice',
        reference_no: invoiceNo,
        notes: `POS Sale invoice #${invoiceNo}`,
        created_by: req.user ? req.user.legacyId || 1 : 1,
      });
    }

    if (!validatedItems.length) {
      return res.status(400).json({ success: false, message: 'No valid products found in cart to bill.' });
    }

    // Bill-level discount calculation
    const netSubtotalForDisc = Math.max(0, subtotal - itemDiscountTotal);
    let finalDiscountAmount = parseFloat(overall_discount_amount) || 0;
    let finalDiscountPercent = parseFloat(overall_discount_percent) || 0;

    if (finalDiscountAmount > 0) {
      finalDiscountPercent = netSubtotalForDisc > 0 ? (finalDiscountAmount / netSubtotalForDisc) * 100 : 0;
    } else if (finalDiscountPercent > 0) {
      finalDiscountAmount = (netSubtotalForDisc * finalDiscountPercent) / 100;
    }

    const rawTotal = (subtotal - itemDiscountTotal - finalDiscountAmount) + taxTotal;
    const grandTotal = Math.round(rawTotal);
    const roundOff = Math.round((grandTotal - rawTotal) * 100) / 100;

    const tenderedAmount = parseFloat(req.body.tendered_amount) || parseFloat(paid_amount) || grandTotal;
    const changeAmount = parseFloat(req.body.change_amount) || Math.max(0, Math.round((tenderedAmount - grandTotal) * 100) / 100);
    const actualPaid = Math.min(grandTotal, tenderedAmount);
    const balanceAmount = Math.max(0, Math.round((grandTotal - actualPaid) * 100) / 100);
    const paymentStatus = balanceAmount === 0 ? 'paid' : (actualPaid > 0 ? 'partial' : 'unpaid');

    // Save invoice, deduct all stock in 1 bulkWrite, and update customer balance in parallel
    const coreWrites = [
      Invoice.create({
        invoice_no: invoiceNo,
        invoice_date: today,
        invoice_time: nowTime,
        customer_id: customerDoc.legacyId || customerDoc._id,
        customer_name: customerDoc.name,
        customer_mobile: customerDoc.mobile,
        customer_type: customerDoc.customer_type,
        subtotal,
        item_discount_total: itemDiscountTotal,
        overall_discount_percent: finalDiscountPercent,
        overall_discount_amount: finalDiscountAmount,
        taxable_amount: netSubtotalForDisc - finalDiscountAmount,
        tax_total: taxTotal,
        round_off: roundOff,
        grand_total: grandTotal,
        paid_amount: actualPaid,
        tendered_amount: tenderedAmount,
        change_amount: changeAmount,
        balance_amount: balanceAmount,
        payment_status: paymentStatus,
        payment_method,
        account_id: account_id || 1,
        notes,
        status: 'completed',
        created_by: req.user ? req.user.legacyId || 1 : 1,
        created_by_name: (req.user && req.user.name) ? req.user.name : 'Anonymous User',
        items: validatedItems,
      }),
      productBulkOps.length ? Product.bulkWrite(productBulkOps) : Promise.resolve(),
    ];

    if (balanceAmount > 0) {
      customerDoc.current_balance = (customerDoc.current_balance || 0) + balanceAmount;
      coreWrites.push(customerDoc.save());
    }

    const [invoice] = await Promise.all(coreWrites);

    // Build WhatsApp URL synchronously using already-fetched settings
    const cleanPhone = (customerDoc.mobile || '').replace(/\D/g, '');
    let whatsappUrl = null;
    const rawCompany = settingsMap.get('company_name')?.trim();
    const companyName = (rawCompany && !rawCompany.toLowerCase().includes('divya'))
      ? rawCompany
      : 'Sastha Sasti Enterprises';
    let formattedPhone = null;
    let waMessage = null;

    if (cleanPhone && cleanPhone.length >= 10) {
      formattedPhone = cleanPhone.startsWith('91') ? cleanPhone : `91${cleanPhone.slice(-10)}`;
      waMessage = `🙏 *${companyName}*\nThank you for your purchase, *${customerDoc.name}*!\n\n🧾 *Invoice:* ${invoiceNo}\n📅 *Date:* ${today}\n💰 *Total Amount:* ₹${grandTotal.toLocaleString('en-IN')}\n💵 *Paid:* ₹${actualPaid.toLocaleString('en-IN')}\n${changeAmount > 0 ? `🔄 *Change Returned:* ₹${changeAmount.toLocaleString('en-IN')}\n` : ''}${balanceAmount > 0 ? `⚠️ *Due Balance:* ₹${balanceAmount.toLocaleString('en-IN')}\n` : ''}\nThank you for choosing ${companyName}! ✨`;
      whatsappUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(waMessage)}`;
    }

    // Respond immediately — run non-blocking ledger/audit/WhatsApp API calls in background
    const userId = req.user ? req.user.legacyId || 1 : 1;
    const userName = req.user ? req.user.name : 'Billing Staff';

    setImmediate(async () => {
      try {
        const bgTasks = [];

        if (inventoryLogs.length) {
          bgTasks.push(InventoryTransaction.insertMany(inventoryLogs, { ordered: false }));
        }

        if (actualPaid > 0) {
          const accountQuery = account_id && isMongoId(String(account_id))
            ? Account.findById(account_id)
            : (account_id && !isNaN(account_id)
                ? Account.findOne({ legacyId: Number(account_id) })
                : Promise.resolve(null));

          bgTasks.push(
            accountQuery
              .then((acc) => acc || Account.findOne({ type: payment_method === 'cash' ? 'cash' : 'bank' }))
              .then(async (account) => {
                if (account) {
                  account.current_balance = (Number(account.current_balance) || 0) + actualPaid;
                  await account.save();
                  await AccountTransaction.create({
                    account_id: account.legacyId || account._id,
                    account_name: account.name,
                    transaction_type: 'debit',
                    amount: actualPaid,
                    balance_after: account.current_balance,
                    reference_type: 'invoice',
                    reference_no: invoiceNo,
                    description: `Sales receipt ${invoiceNo} (${customerDoc.name})`,
                    transaction_date: today,
                    created_by: userId,
                  });
                }
                await Payment.create({
                  payment_no: `PAY-${Date.now().toString().slice(-6)}`,
                  payment_type: 'customer',
                  customer_id: customerDoc.legacyId || customerDoc._id,
                  invoice_id: invoice._id,
                  account_id: account ? account.legacyId || account._id : 1,
                  amount: actualPaid,
                  payment_method,
                  payment_date: today,
                  notes: `POS receipt for ${invoiceNo}`,
                  created_by: userId,
                });
              })
          );
        }

        bgTasks.push(
          ActivityLog.create({
            user_id: userId,
            user_name: userName,
            action: 'create',
            module: 'billing',
            reference_code: invoiceNo,
            description: `Generated POS bill ${invoiceNo} for ₹${grandTotal} (${customerDoc.name})`,
          })
        );

        if (formattedPhone && waMessage) {
          const metaToken = process.env.META_WHATSAPP_TOKEN || settingsMap.get('whatsapp_meta_token')?.trim();
          const metaPhoneId = process.env.META_WHATSAPP_PHONE_NUMBER_ID || settingsMap.get('whatsapp_phone_number_id')?.trim();
          if (metaToken && metaPhoneId) {
            bgTasks.push(
              fetch(`https://graph.facebook.com/v19.0/${metaPhoneId}/messages`, {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${metaToken}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  messaging_product: 'whatsapp',
                  to: formattedPhone,
                  type: 'text',
                  text: { preview_url: false, body: waMessage }
                })
              }).catch((e) => console.error('Meta WhatsApp Cloud API error:', e.message))
            );
          }
        }

        await Promise.allSettled(bgTasks);
      } catch (bgErr) {
        console.error('Background checkout tasks error:', bgErr.message);
      }
    });

    const metaSent = false;

    res.status(201).json({
      success: true,
      message: 'Invoice created successfully!',
      invoice,
      whatsappUrl,
      metaSent,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getInvoices = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.max(1, parseInt(req.query.limit) || 20);
    const search = req.query.search ? req.query.search.trim() : '';
    const status = req.query.status;
    const payment_status = req.query.payment_status;
    const sales_mode = req.query.sales_mode;
    const payment_method = req.query.payment_method;
    const start_date = req.query.start_date || req.query.date_from;
    const end_date = req.query.end_date || req.query.date_to;

    const filter = {};
    if (search) {
      filter.$or = [
        { invoice_no: { $regex: search, $options: 'i' } },
        { customer_name: { $regex: search, $options: 'i' } },
        { customer_mobile: { $regex: search, $options: 'i' } },
      ];
    }
    if (status) filter.status = status;
    if (payment_status) filter.payment_status = payment_status;
    if (sales_mode) filter.sales_mode = sales_mode;
    if (payment_method) filter.payment_method = payment_method;
    if (start_date && end_date) {
      filter.invoice_date = { $gte: start_date, $lte: end_date };
    } else if (start_date) {
      filter.invoice_date = { $gte: start_date };
    } else if (end_date) {
      filter.invoice_date = { $lte: end_date };
    }

    const summaryMatch = status ? filter : { ...filter, status: { $ne: 'cancelled' } };

    // Parallelize count, invoices fetch with lean(), and summary aggregation
    const [total, invoices, summaryAgg] = await Promise.all([
      Invoice.countDocuments(filter),
      Invoice.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Invoice.aggregate([
        { $match: summaryMatch },
        {
          $group: {
            _id: null,
            total_sales: { $sum: '$grand_total' },
            total_paid: { $sum: '$paid_amount' },
            total_count: { $sum: 1 },
            paid_count: {
              $sum: {
                $cond: [{ $gte: ['$paid_amount', '$grand_total'] }, 1, 0]
              }
            },
            due_count: {
              $sum: {
                $cond: [{ $lt: ['$paid_amount', '$grand_total'] }, 1, 0]
              }
            }
          }
        }
      ]),
    ]);

    const metrics = summaryAgg.length > 0 ? {
      total_sales: summaryAgg[0].total_sales || 0,
      total_paid: summaryAgg[0].total_paid || 0,
      total_due: Math.max(0, (summaryAgg[0].total_sales || 0) - (summaryAgg[0].total_paid || 0)),
      total_invoices: summaryAgg[0].total_count || 0,
      paid_count: summaryAgg[0].paid_count || 0,
      due_count: summaryAgg[0].due_count || 0
    } : {
      total_sales: 0,
      total_paid: 0,
      total_due: 0,
      total_invoices: 0,
      paid_count: 0,
      due_count: 0
    };

    res.json({
      success: true,
      data: invoices,
      metrics,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getInvoiceById = async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });
    res.json({ success: true, data: invoice });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const cancelInvoice = async (req, res) => {
  try {
    const { reason = 'Customer request' } = req.body;
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });

    if (invoice.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Invoice is already cancelled' });
    }

    // Revert inventory (match by exact _id / SKU / legacyId first to avoid wrong product match)
    const isMongoId = (id) => typeof id === 'string' && id.length === 24 && /^[0-9a-fA-F]{24}$/.test(id);
    for (const item of invoice.items) {
      let prod = null;
      const pid = item.product_id ? String(item.product_id) : '';
      if (isMongoId(pid)) {
        prod = await Product.findById(pid);
      }
      if (!prod && item.product_code) {
        prod = await Product.findOne({ sku: item.product_code });
      }
      if (!prod && pid && !isNaN(pid)) {
        prod = await Product.findOne({ legacyId: Number(pid) });
      }
      if (!prod && item.product_name) {
        prod = await Product.findOne({ name: item.product_name });
      }
      if (prod) {
        const prevStock = prod.current_stock;
        prod.current_stock += item.quantity;
        prod.total_sold_qty = Math.max(0, (Number(prod.total_sold_qty) || 0) - (Number(item.quantity) || 0));
        prod.total_sales_revenue = Math.max(
          0,
          Math.round(((Number(prod.total_sales_revenue) || 0) - (Number(item.total_amount) || 0)) * 100) / 100
        );
        await prod.save();

        await InventoryTransaction.create({
          product_id: prod.legacyId || prod._id,
          product_name: prod.name,
          transaction_type: 'adjustment',
          quantity: item.quantity,
          previous_stock: prevStock,
          new_stock: prod.current_stock,
          reference_type: 'invoice_cancellation',
          reference_no: invoice.invoice_no,
          notes: `Restored stock from cancelled invoice ${invoice.invoice_no}`,
          created_by: req.user ? req.user.legacyId || 1 : 1,
        });
      }
    }

    invoice.status = 'cancelled';
    invoice.notes = invoice.notes ? `${invoice.notes} | Cancelled: ${reason}` : `Cancelled: ${reason}`;
    await invoice.save();

    await ActivityLog.create({
      user_id: req.user ? req.user.legacyId || 1 : 1,
      user_name: req.user ? req.user.name : 'System',
      action: 'cancel',
      module: 'billing',
      reference_code: invoice.invoice_no,
      description: `Cancelled invoice ${invoice.invoice_no}: ${reason}`,
    });

    res.json({ success: true, message: 'Invoice cancelled successfully and stock restored' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const revertAndRemoveInvoice = async (invoice) => {
  const isMongoId = (id) => typeof id === 'string' && id.length === 24 && /^[0-9a-fA-F]{24}$/.test(id);

  // Restore inventory & decrement sold stats only if invoice wasn't already cancelled
  if (invoice.status !== 'cancelled') {
    for (const item of invoice.items || []) {
      let prod = null;
      const pid = item.product_id ? String(item.product_id) : '';
      if (isMongoId(pid)) {
        prod = await Product.findById(pid);
      }
      if (!prod && item.product_code) {
        prod = await Product.findOne({ sku: item.product_code });
      }
      if (!prod && pid && !isNaN(pid)) {
        prod = await Product.findOne({ legacyId: Number(pid) });
      }
      if (!prod && item.product_name) {
        prod = await Product.findOne({ name: item.product_name });
      }
      if (prod) {
        const qty = Number(item.quantity) || 0;
        prod.current_stock = (Number(prod.current_stock) || 0) + qty;
        prod.total_sold_qty = Math.max(0, (Number(prod.total_sold_qty) || 0) - qty);
        prod.total_sales_revenue = Math.max(
          0,
          Math.round(((Number(prod.total_sales_revenue) || 0) - (Number(item.total_amount) || 0)) * 100) / 100
        );
        await prod.save();
      }
    }

    // Reverse customer due balance if any
    if ((Number(invoice.balance_amount) || 0) > 0 && invoice.customer_id) {
      let cust = null;
      const cid = String(invoice.customer_id);
      if (isMongoId(cid)) cust = await Customer.findById(cid);
      else if (!isNaN(cid)) cust = await Customer.findOne({ legacyId: Number(cid) });
      if (cust) {
        cust.current_balance = Math.max(0, (Number(cust.current_balance) || 0) - (Number(invoice.balance_amount) || 0));
        await cust.save();
      }
    }

    // Reverse account balance if money was recorded for this invoice
    const paidAmt = Number(invoice.paid_amount) || 0;
    if (paidAmt > 0) {
      const accTx = await AccountTransaction.findOne({ reference_type: 'invoice', reference_no: invoice.invoice_no });
      if (accTx) {
        const aid = accTx.account_id ? String(accTx.account_id) : '';
        let account = null;
        if (isMongoId(aid)) account = await Account.findById(aid);
        else if (aid && !isNaN(aid)) account = await Account.findOne({ legacyId: Number(aid) });
        if (account) {
          account.current_balance = (Number(account.current_balance) || 0) - (Number(accTx.amount) || paidAmt);
          await account.save();
        }
      }
    }
  }

  // Clean up related records and delete the invoice
  await Promise.all([
    InventoryTransaction.deleteMany({ reference_no: invoice.invoice_no }),
    AccountTransaction.deleteMany({ reference_type: 'invoice', reference_no: invoice.invoice_no }),
    Payment.deleteMany({ invoice_id: invoice._id }),
    Invoice.findByIdAndDelete(invoice._id),
  ]);
};

export const deleteInvoice = async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });

    const invNo = invoice.invoice_no;
    await revertAndRemoveInvoice(invoice);

    await ActivityLog.create({
      user_id: req.user ? req.user.legacyId || 1 : 1,
      user_name: req.user ? req.user.name : 'System',
      action: 'delete',
      module: 'billing',
      reference_code: invNo,
      description: `Deleted invoice ${invNo} and reverted stock/sold counts`,
    });

    res.json({ success: true, message: `Invoice ${invNo} deleted successfully.` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete invoice: ' + err.message });
  }
};

export const bulkDeleteInvoices = async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = [...new Set(rawIds.filter(Boolean).map(String))];
    const validObjectIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (!validObjectIds.length) {
      return res.status(400).json({ success: false, message: 'No valid invoice IDs selected.' });
    }

    const invoices = await Invoice.find({ _id: { $in: validObjectIds } });
    if (!invoices.length) {
      return res.status(404).json({ success: false, message: 'Selected invoices not found.' });
    }

    for (const inv of invoices) {
      await revertAndRemoveInvoice(inv);
    }

    await ActivityLog.create({
      user_id: req.user ? req.user.legacyId || 1 : 1,
      user_name: req.user ? req.user.name : 'System',
      action: 'delete',
      module: 'billing',
      reference_code: `BULK-${invoices.length}`,
      description: `Bulk deleted ${invoices.length} invoice(s) and reverted stock/sold counts`,
    });

    res.json({
      success: true,
      deletedCount: invoices.length,
      message: `${invoices.length} invoice(s) deleted successfully.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete invoices: ' + err.message });
  }
};

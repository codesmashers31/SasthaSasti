import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Category from '../models/Category.js';
import SubCategory from '../models/SubCategory.js';
import Supplier from '../models/Supplier.js';
import InventoryTransaction from '../models/InventoryTransaction.js';
import ActivityLog from '../models/ActivityLog.js';
import Setting from '../models/Setting.js';

export const getProducts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const search = req.query.search ? req.query.search.trim() : '';
    const category_id = req.query.category_id;
    const material = req.query.material;
    const low_stock = req.query.low_stock === 'true';

    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { god_name: { $regex: search, $options: 'i' } },
        { sku: { $regex: search, $options: 'i' } },
        { barcode: { $regex: search, $options: 'i' } },
      ];
    }
    if (category_id && category_id !== 'all' && category_id !== 'undefined') {
      const catOr = [
        { category_id: category_id },
        { category_name: new RegExp(`^${category_id}$`, 'i') },
      ];
      if (mongoose.Types.ObjectId.isValid(category_id)) {
        catOr.push({ category_id: new mongoose.Types.ObjectId(category_id) });
        const cDoc = await Category.findById(category_id).lean();
        if (cDoc && cDoc.name) {
          catOr.push({ category_name: new RegExp(`^${cDoc.name}$`, 'i') });
        }
      }
      if (!isNaN(category_id)) {
        catOr.push({ category_id: Number(category_id) });
      }

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: catOr }];
        delete filter.$or;
      } else {
        filter.$or = catOr;
      }
    }
    if (material) filter.material = material;
    if (low_stock) {
      filter.$expr = { $lte: ['$current_stock', '$min_stock_alert'] };
    }

    const [total, products] = await Promise.all([
      Product.countDocuments(filter),
      Product.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    res.json({
      success: true,
      data: products,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const getProductById = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const searchForPos = async (req, res) => {
  try {
    const q = req.query.q ? req.query.q.trim() : '';
    const category_id = req.query.category_id;

    const filter = { status: 'active' };

    if (category_id && category_id !== 'all' && category_id !== 'undefined') {
      const catOr = [
        { category_id: category_id },
        { category_name: new RegExp(`^${category_id}$`, 'i') },
      ];
      if (mongoose.Types.ObjectId.isValid(category_id)) {
        catOr.push({ category_id: new mongoose.Types.ObjectId(category_id) });
        const cDoc = await Category.findById(category_id).lean();
        if (cDoc && cDoc.name) {
          catOr.push({ category_name: new RegExp(`^${cDoc.name}$`, 'i') });
        }
      }
      if (!isNaN(category_id)) {
        catOr.push({ category_id: Number(category_id) });
      }

      filter.$or = catOr;
    }

    if (q) {
      const searchOr = [
        { name: { $regex: q, $options: 'i' } },
        { god_name: { $regex: q, $options: 'i' } },
        { sku: { $regex: q, $options: 'i' } },
        { barcode: { $regex: q, $options: 'i' } },
        { code: { $regex: q, $options: 'i' } },
        { material: { $regex: q, $options: 'i' } },
      ];

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    const products = await Product.find(filter)
      .select(
        '_id legacyId sku code barcode name god_name category_id category_name subcategory_id subcategory_name material selling_price purchase_price piece_rate mrp gst_percent current_stock min_stock_alert status'
      )
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ success: true, data: products });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

let _barcodeSettingsCache = { data: null, expiresAt: 0 };

export const getNextSequentialBarcode = async () => {
  const now = Date.now();
  const settingsPromise =
    _barcodeSettingsCache.data && now < _barcodeSettingsCache.expiresAt
      ? Promise.resolve(_barcodeSettingsCache.data)
      : Setting.find({
          key: { $in: ['barcode_format', 'barcode_prefix', 'barcode_separator'] },
        })
          .lean()
          .then((docs) => {
            _barcodeSettingsCache = { data: docs, expiresAt: now + 60_000 };
            return docs;
          });

  const [products, settingsDocs] = await Promise.all([
    Product.find({ barcode: { $exists: true, $ne: '' } }, { barcode: 1, _id: 0 }).lean(),
    settingsPromise,
  ]);

  let maxNum = 0;
  for (const p of products) {
    if (!p || !p.barcode) continue;
    const bStr = String(p.barcode).trim();
    // Exclude old random 10+ digit barcodes (e.g. 8904056413276)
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

  const nextVal = maxNum > 0 ? maxNum + 1 : (products.length > 0 ? products.length + 1 : 1);

  const settingsMap = new Map(settingsDocs.map((s) => [s.key, s.value]));
  const format = settingsMap.get('barcode_format') || 'numeric';
  const prefix = settingsMap.get('barcode_prefix') || '';
  const sep = settingsMap.get('barcode_separator') ?? '';

  const numStr = format === 'padded' ? String(nextVal).padStart(3, '0') : String(nextVal);
  if (prefix) {
    return `${prefix}${sep}${numStr}`;
  }
  return numStr;
};

export const getNextBarcode = async (req, res) => {
  try {
    const nextBarcode = await getNextSequentialBarcode();
    res.json({ success: true, nextBarcode });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const scanBarcode = async (req, res) => {
  try {
    const code = req.body.code ? req.body.code.trim() : '';
    if (!code) return res.status(400).json({ success: false, message: 'Barcode is required' });

    const product = await Product.findOne({
      $or: [{ barcode: code }, { sku: code }]
    });

    if (!product) {
      return res.status(404).json({ success: false, message: `No statue found for Barcode/SKU: ${code}` });
    }

    res.json({ success: true, product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const createProduct = async (req, res) => {
  try {
    const body = req.body;
    if (!body.name || !body.name.trim()) {
      return res.status(400).json({ success: false, message: 'Product Name is mandatory.' });
    }
    
    // Auto-generate SKU if not provided
    if (!body.sku) {
      const count = await Product.countDocuments();
      body.sku = `SKU-${Date.now().toString().slice(-5)}${count + 1}`;
    }
    if (!body.barcode) {
      body.barcode = await getNextSequentialBarcode();
    }
    if (body.gst_percent === undefined) {
      body.gst_percent = 0;
    }

    // Resolve category/subcategory names
    if (body.category_id) {
      const cat = await Category.findOne({ legacyId: body.category_id });
      if (cat) body.category_name = cat.name;
    }
    if (body.subcategory_id) {
      const sub = await SubCategory.findOne({ legacyId: body.subcategory_id });
      if (sub) body.subcategory_name = sub.name;
    }
    if (body.supplier_id) {
      const sup = await Supplier.findOne({ legacyId: body.supplier_id });
      if (sup) body.supplier_name = sup.name;
    }

    const product = await Product.create(body);

    // Initial stock transaction if stock > 0
    if (product.current_stock > 0) {
      await InventoryTransaction.create({
        product_id: product.legacyId || product._id,
        product_name: product.name,
        transaction_type: 'stock_in',
        quantity: product.current_stock,
        unit_price: product.purchase_price,
        previous_stock: 0,
        new_stock: product.current_stock,
        reference_type: 'initial_stock',
        reference_no: product.sku,
        notes: 'Initial catalogue stock creation',
        created_by: req.user ? req.user.legacyId || 1 : 1,
      });
    }

    await ActivityLog.create({
      user_id: req.user ? req.user.legacyId || 1 : 1,
      user_name: req.user ? req.user.name : 'System',
      action: 'create',
      module: 'products',
      reference_code: product.sku,
      description: `Created new statue/product: ${product.name} (${product.sku})`,
    });

    res.status(201).json({ success: true, data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateProduct = async (req, res) => {
  try {
    const updateData = { ...req.body };
    if (updateData.units !== undefined && updateData.current_stock === undefined) {
      updateData.current_stock = Math.max(0, parseInt(updateData.units) || 0);
    }
    if (updateData.current_stock !== undefined && updateData.piece_rate !== undefined) {
      updateData.purchase_price = (parseInt(updateData.current_stock) || 0) * (parseFloat(updateData.piece_rate) || 0);
    }
    const product = await Product.findByIdAndUpdate(req.params.id, updateData, { new: true });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    await ActivityLog.create({
      user_id: req.user ? req.user.legacyId || 1 : 1,
      user_name: req.user ? req.user.name : 'System',
      action: 'update',
      module: 'products',
      reference_code: product.sku,
      description: `Updated product specs: ${product.name}`,
    });

    res.json({ success: true, data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const saveProductDetail = async (req, res) => {
  try {
    const {
      prod_supplier_id,
      supplier_id,
      prod_supply_date,
      supply_date,
      products: productsList,
      prod_payment_methods,
      prod_payment_amount_cash,
      prod_payment_amount_card,
      prod_payment_amount_upi,
      prod_payment_amount_bank,
      prod_payment_amount_credit,
      prod_total_amount_purchased,
      prod_total_amount_paid,
      prod_balance_amount,
      prod_status,
      prod_gst,
      prod_tax_inclusive,
      prod_offer_available,
      prod_offer_type,
      prod_offer_amount,
      prod_offer_start,
      prod_offer_end,
    } = req.body;

    const suppId = supplier_id || prod_supplier_id;
    let supplier = null;
    if (suppId) {
      supplier = await Supplier.findById(suppId).catch(() => null);
      if (!supplier) {
        supplier = await Supplier.findOne({ $or: [{ legacyId: Number(suppId) || 0 }, { name: suppId }] });
      }
    }

    if (!supplier) {
      supplier = await Supplier.findOne({ status: 'active' });
    }

    if (!supplier) {
      const count = await Supplier.countDocuments();
      supplier = await Supplier.create({
        legacyId: count + 1,
        supplier_code: `SUP-${String(count + 1).padStart(4, '0')}`,
        name: 'Direct Sourcing',
        mobile: '9999999999',
        city: 'Swamimalai',
        state: 'Tamil Nadu',
        status: 'active',
      });
    }

    const isEdit = Boolean(req.body.is_edit || req.body.editing_product_id);
    let itemsToProcess = [];
    if (Array.isArray(productsList)) {
      itemsToProcess = productsList;
    } else if (Array.isArray(req.body.ap_product_name)) {
      const names = req.body.ap_product_name;
      const cats = req.body.ap_product_category || [];
      const subcats = req.body.ap_product_subcategory || [];
      const units = req.body.ap_unit || [];
      const pieceRates = req.body.ap_piece_rate || [];
      const purchases = req.body.ap_purchase_price || [];
      const margins = req.body.ap_margin_percentage || [];
      const sellings = req.body.ap_selling_price || [];
      const gsts = req.body.ap_gst || [];
      const barcodes = req.body.ap_barcode || [];
      const ids = req.body.ap_product_id || [];

      for (let i = 0; i < names.length; i++) {
        itemsToProcess.push({
          product_id: ids[i],
          name: names[i],
          category: cats[i],
          subcategory: subcats[i],
          units: units[i],
          piece_rate: pieceRates[i],
          purchase_price: purchases[i],
          margin_percentage: margins[i],
          selling_price: sellings[i],
          gst: gsts[i],
          barcode: barcodes[i],
        });
      }
    }

    if (!itemsToProcess.length) {
      return res.status(400).json({ success: false, message: 'At least one product entry is required.' });
    }

    const savedProducts = [];
    let batchPurchaseTotal = 0;

    // Generate a unique Entry/Bill ID for this batch submission so every bill entry
    // stays separate by date & ID even when product names repeat across bills.
    const effectiveSupplyDate = (prod_supply_date || supply_date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const dateStamp = effectiveSupplyDate.replace(/-/g, '');
    const customEntryId = (req.body.entry_id || req.body.bill_no || '').trim();
    let entryId = customEntryId;
    if (!entryId && !isEdit) {
      const randSuffix = Date.now().toString().slice(-4);
      const countToday = await Product.countDocuments({ entry_id: new RegExp(`^ENT-${dateStamp}-`) });
      entryId = `ENT-${dateStamp}-${String(countToday + 1).padStart(2, '0')}${randSuffix.slice(-2)}`;
    }

    for (const item of itemsToProcess) {
      const pName = (item.name || '').trim();
      if (!pName) {
        return res.status(400).json({ success: false, message: 'Product Name is mandatory for all products.' });
      }

      // 1. Resolve or create Category
      const catName = (item.category || item.category_name || 'General').trim();
      let category = await Category.findOne({ name: { $regex: new RegExp(`^${catName}$`, 'i') } });
      if (!category) {
        const catCount = await Category.countDocuments();
        category = await Category.create({
          legacyId: catCount + 1,
          name: catName,
          code: `CAT-${catName.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
          status: 'active',
        });
      }

      // 2. Resolve or create Subcategory
      const subcatName = (item.subcategory || item.subcategory_name || '').trim();
      let subcategory = null;
      if (subcatName) {
        subcategory = await SubCategory.findOne({ 
          name: { $regex: new RegExp(`^${subcatName}$`, 'i') },
          $or: [
            { category_id: category._id },
            { category_id: category._id.toString() },
            { category_id: category.legacyId },
            { category_name: category.name }
          ]
        });
        if (!subcategory) {
          const subCount = await SubCategory.countDocuments();
          subcategory = await SubCategory.create({
            legacyId: subCount + 1,
            category_id: category._id || category.legacyId,
            category_name: category.name,
            name: subcatName,
            code: `SUB-${subcatName.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
            status: 'active',
          });
        }
      }

      const itemIsEdit = isEdit || Boolean(item.is_edit);
      const units = Math.max(0, parseInt(item.units !== undefined ? item.units : (item.current_stock !== undefined ? item.current_stock : 1)));
      const pieceRate = Math.max(0, parseFloat(item.piece_rate || 0));
      let purchasePrice = parseFloat(item.purchase_price || 0);
      if (purchasePrice <= 0 || itemIsEdit) {
        purchasePrice = units > 0 && pieceRate > 0 ? Math.round(units * pieceRate * 100) / 100 : (purchasePrice > 0 ? purchasePrice : pieceRate);
      }
      batchPurchaseTotal += purchasePrice;

      // Margin & Selling Price
      const margin = parseFloat(item.margin_percentage !== undefined && item.margin_percentage !== '' ? item.margin_percentage : 60);
      let sellingPrice = parseFloat(item.selling_price || 0);
      if (pieceRate > 0) {
        sellingPrice = Math.round((pieceRate + pieceRate * (margin / 100)) * 100) / 100;
      } else if (sellingPrice <= 0 && purchasePrice > 0) {
        sellingPrice = Math.round((purchasePrice + purchasePrice * (margin / 100)) * 100) / 100;
      }

      const gst = parseFloat(item.gst !== undefined && item.gst !== '' ? item.gst : (item.gst_percent !== undefined && item.gst_percent !== '' ? item.gst_percent : (prod_gst !== undefined && prod_gst !== '' ? prod_gst : 0)));
      let barcode = item.barcode && String(item.barcode).trim() ? String(item.barcode).trim() : '';
      if (!barcode) {
        barcode = await getNextSequentialBarcode();
      } else if (!itemIsEdit && /^\d+$/.test(barcode)) {
        // Ensure new products always inherit configured barcode prefix (e.g. SS-2 instead of 2)
        const now = Date.now();
        const settingsDocs =
          _barcodeSettingsCache.data && now < _barcodeSettingsCache.expiresAt
            ? _barcodeSettingsCache.data
            : await Setting.find({
                key: { $in: ['barcode_format', 'barcode_prefix', 'barcode_separator'] },
              }).lean();
        if (settingsDocs?.length) {
          _barcodeSettingsCache = { data: settingsDocs, expiresAt: now + 60_000 };
          const sMap = new Map(settingsDocs.map((s) => [s.key, s.value]));
          const prefix = (sMap.get('barcode_prefix') || '').trim();
          const sep = sMap.get('barcode_separator') ?? '';
          const format = sMap.get('barcode_format') || 'numeric';
          if (prefix) {
            const numPart = format === 'padded' ? String(barcode).padStart(3, '0') : barcode;
            barcode = `${prefix}${sep}${numPart}`;
          }
        }
      }

      // Only look up an existing product when explicitly editing it.
      // When adding a new product batch, always create separate product records
      // tied to this Entry/Bill ID & supply date (duplicate names allowed).
      let existingProd = null;
      if (req.body.editing_product_id) {
        existingProd = await Product.findById(req.body.editing_product_id);
      }
      if (!existingProd && item.product_id) {
        existingProd = await Product.findById(item.product_id);
      }

      if (existingProd) {
        const prevStock = existingProd.current_stock || 0;
        let newStock;
        if (itemIsEdit) {
          // Edit replaces current stock directly (e.g. piece count = 2)
          newStock = units;
          existingProd.current_stock = newStock;
          existingProd.total_purchased_qty = (existingProd.total_sold_qty || 0) + units;
        } else {
          // Restock adds to existing stock
          newStock = prevStock + units;
          existingProd.current_stock = newStock;
          existingProd.total_purchased_qty = (existingProd.total_purchased_qty || 0) + units;
        }

        existingProd.name = pName;
        if (category) {
          existingProd.category_id = category.legacyId || 1;
          existingProd.category_name = category.name;
        }
        if (subcategory) {
          existingProd.subcategory_id = subcategory.legacyId || 1;
          existingProd.subcategory_name = subcategory.name;
        }
        if (supplier) {
          existingProd.supplier_id = supplier.legacyId || supplier._id;
          existingProd.supplier_name = supplier.name;
        }
        existingProd.piece_rate = pieceRate;
        existingProd.purchase_price = purchasePrice;
        existingProd.margin_percentage = margin;
        existingProd.selling_price = sellingPrice;
        existingProd.gst_percent = gst;
        if (barcode && (itemIsEdit || !existingProd.barcode)) {
          existingProd.barcode = barcode;
        }
        existingProd.status = newStock > 0 ? 'active' : 'out_of_stock';
        await existingProd.save();

        if (itemIsEdit) {
          await InventoryTransaction.create({
            product_id: existingProd.legacyId || existingProd._id,
            product_name: existingProd.name,
            transaction_type: 'adjustment',
            quantity: newStock - prevStock,
            unit_price: pieceRate,
            previous_stock: prevStock,
            new_stock: newStock,
            reference_type: 'edit',
            reference_no: `EDIT-${existingProd.sku || existingProd._id}`,
            notes: `Product stock updated directly to ${units} units (Total purchase: ₹${purchasePrice})`,
            created_by: req.user ? req.user.legacyId || 1 : 1,
          });
        } else if (units > 0) {
          await InventoryTransaction.create({
            product_id: existingProd.legacyId || existingProd._id,
            product_name: existingProd.name,
            transaction_type: 'stock_in',
            quantity: units,
            unit_price: pieceRate,
            previous_stock: prevStock,
            new_stock: newStock,
            reference_type: 'restock',
            reference_no: `RESTOCK-${existingProd.sku || existingProd._id}`,
            notes: `Restocked ${units} units from supplier ${supplier.name}`,
            created_by: req.user ? req.user.legacyId || 1 : 1,
          });
        }
        savedProducts.push(existingProd);
      } else {
        const prodCount = await Product.countDocuments();
        const sku = `SKU-${Date.now().toString().slice(-4)}${prodCount + 1}`;
        const newProd = await Product.create({
          legacyId: prodCount + 1,
          code: sku,
          sku,
          barcode,
          name: pName,
          category_id: category.legacyId || 1,
          category_name: category.name,
          subcategory_id: subcategory ? subcategory.legacyId || 1 : null,
          subcategory_name: subcategory ? subcategory.name : '',
          supplier_id: supplier.legacyId || supplier._id,
          supplier_name: supplier.name,
          entry_id: entryId || '',
          supply_date: effectiveSupplyDate,
          brand: 'Divine Heritage',
          material: 'Brass',
          piece_rate: pieceRate,
          purchase_price: purchasePrice,
          margin_percentage: margin,
          selling_price: sellingPrice,
          gst_percent: gst,
          current_stock: units,
          total_purchased_qty: units,
          status: units > 0 ? (prod_status ? prod_status.toLowerCase() : 'active') : 'out_of_stock',
        });

        if (units > 0) {
          await InventoryTransaction.create({
            product_id: newProd.legacyId || newProd._id,
            product_name: newProd.name,
            transaction_type: 'stock_in',
            quantity: units,
            unit_price: pieceRate,
            previous_stock: 0,
            new_stock: units,
            reference_type: 'opening_stock',
            reference_no: `INIT-${sku}`,
            notes: `Product Details entry opening stock from supplier ${supplier.name}`,
            created_by: req.user ? req.user.legacyId || 1 : 1,
          });
        }
        savedProducts.push(newProd);
      }
    }

    // 3. Update Supplier Ledger & Payments
    const totalPurchased = parseFloat(prod_total_amount_purchased) || batchPurchaseTotal;
    const cashAmt = parseFloat(prod_payment_amount_cash) || 0;
    const cardAmt = parseFloat(prod_payment_amount_card) || 0;
    const upiAmt = parseFloat(prod_payment_amount_upi) || 0;
    const bankAmt = parseFloat(prod_payment_amount_bank) || 0;
    const creditAmt = parseFloat(prod_payment_amount_credit) || 0;
    const totalPaidNow = parseFloat(prod_total_amount_paid) || (cashAmt + cardAmt + upiAmt + bankAmt + creditAmt);

    supplier.total_purchased = (supplier.total_purchased || 0) + totalPurchased;
    supplier.total_paid = (supplier.total_paid || 0) + totalPaidNow;
    supplier.balance_due = Math.max(0, supplier.total_purchased - supplier.total_paid);
    supplier.outstanding_balance = supplier.balance_due;
    supplier.payment_status = supplier.balance_due <= 0 ? 'Paid' : supplier.total_paid > 0 ? 'Partially Paid' : 'Unpaid';
    await supplier.save();

    await ActivityLog.create({
      user_id: req.user ? req.user.legacyId || 1 : 1,
      user_name: req.user ? req.user.name : 'System',
      action: 'create',
      module: 'products',
      reference_code: supplier.supplier_code || 'SUP',
      description: `Added ${savedProducts.length} product(s) under supplier ${supplier.name}`,
    });

    res.status(201).json({
      success: true,
      message: entryId ? `Product(s) added under Entry #${entryId}!` : 'Product(s) added successfully!',
      entry_id: entryId,
      data: savedProducts,
      supplier,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to save products: ' + err.message });
  }
};

export const deleteProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id).lean();
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    const userId = req.user ? req.user.legacyId || 1 : 1;
    const userName = req.user ? req.user.name : 'System';

    // Respond immediately — run ledger cleanup, supplier recalc & audit log in background
    res.json({ success: true, message: 'Product deleted successfully' });

    setImmediate(async () => {
      try {
        const txOr = [
          { product_id: product._id },
          { product_id: String(product._id) },
        ];
        if (product.legacyId !== undefined && product.legacyId !== null) {
          txOr.push({ product_id: product.legacyId });
        }
        if (product.sku) {
          txOr.push(
            { reference_no: `INIT-${product.sku}` },
            { reference_no: `EDIT-${product.sku}` },
            { reference_no: `RESTOCK-${product.sku}` },
            { reference_no: product.sku }
          );
        }

        const bgTasks = [
          InventoryTransaction.deleteMany({ $or: txOr }),
          ActivityLog.create({
            user_id: userId,
            user_name: userName,
            action: 'delete',
            module: 'products',
            reference_code: product.sku,
            description: `Deleted product: ${product.name}`,
          }),
        ];

        if (product.supplier_id || product.supplier_name) {
          bgTasks.push((async () => {
            let supplier = null;
            if (product.supplier_id && mongoose.Types.ObjectId.isValid(String(product.supplier_id))) {
              supplier = await Supplier.findById(product.supplier_id);
            }
            if (!supplier && product.supplier_id !== undefined && !isNaN(product.supplier_id)) {
              supplier = await Supplier.findOne({ legacyId: Number(product.supplier_id) });
            }
            if (!supplier && product.supplier_name) {
              supplier = await Supplier.findOne({ name: product.supplier_name });
            }
            if (supplier) {
              const supOr = [{ supplier_id: supplier._id }, { supplier_id: String(supplier._id) }];
              if (supplier.legacyId !== undefined && supplier.legacyId !== null) {
                supOr.push({ supplier_id: supplier.legacyId });
              }
              if (supplier.name) supOr.push({ supplier_name: supplier.name });
              const remainingProds = await Product.find({ $or: supOr }).lean();
              const recalcPurchased = remainingProds.reduce((sum, p) => {
                const sold = parseInt(p.total_sold_qty) || 0;
                const stock = parseInt(p.current_stock) || 0;
                const bought = parseInt(p.total_purchased_qty || stock + sold) || stock;
                const pr = parseFloat(p.piece_rate) || 0;
                return sum + (pr > 0 ? bought * pr : (parseFloat(p.purchase_price) || 0));
              }, 0);
              supplier.total_purchased = Math.round(recalcPurchased * 100) / 100;
              supplier.balance_due = Math.max(0, Math.round((supplier.total_purchased - (supplier.total_paid || 0)) * 100) / 100);
              supplier.outstanding_balance = supplier.balance_due;
              supplier.payment_status = supplier.balance_due <= 0 ? 'Paid' : (supplier.total_paid || 0) > 0 ? 'Partially Paid' : 'Unpaid';
              await supplier.save();
            }
          })());
        }

        await Promise.allSettled(bgTasks);
      } catch (bgErr) {
        console.error('Background deleteProduct cleanup error:', bgErr.message);
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const bulkDeleteProducts = async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = [...new Set(rawIds.filter(Boolean).map(String))];
    const validObjectIds = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (!validObjectIds.length) {
      return res.status(400).json({ success: false, message: 'No valid product IDs provided.' });
    }

    const toDelete = await Product.find({ _id: { $in: validObjectIds } })
      .select('_id legacyId sku supplier_id supplier_name')
      .lean();
    if (!toDelete.length) {
      return res.status(404).json({ success: false, message: 'Selected products not found.' });
    }

    await Product.deleteMany({ _id: { $in: toDelete.map((p) => p._id) } });

    const userId = req.user ? req.user.legacyId || 1 : 1;
    const userName = req.user ? req.user.name : 'System';

    // Respond immediately — run inventory cleanup, supplier recalc & audit log in background
    res.json({
      success: true,
      deletedCount: toDelete.length,
      message: `${toDelete.length} product(s) deleted successfully.`,
    });

    setImmediate(async () => {
      try {
        const txProductIds = [];
        const txRefs = [];
        const affectedSupplierKeys = new Set();

        for (const p of toDelete) {
          txProductIds.push(p._id, String(p._id));
          if (p.legacyId !== undefined && p.legacyId !== null) txProductIds.push(p.legacyId);
          if (p.sku) txRefs.push(`INIT-${p.sku}`, `EDIT-${p.sku}`, `RESTOCK-${p.sku}`, p.sku);
          if (p.supplier_id) affectedSupplierKeys.add(`id:${String(p.supplier_id)}`);
          if (p.supplier_name) affectedSupplierKeys.add(`name:${p.supplier_name}`);
        }

        const bgTasks = [
          ActivityLog.create({
            user_id: userId,
            user_name: userName,
            action: 'delete',
            module: 'products',
            reference_code: `BULK-${toDelete.length}`,
            description: `Bulk deleted ${toDelete.length} product(s)`,
          }),
        ];

        const txOr = [];
        if (txProductIds.length) txOr.push({ product_id: { $in: txProductIds } });
        if (txRefs.length) txOr.push({ reference_no: { $in: txRefs } });
        if (txOr.length) {
          bgTasks.push(InventoryTransaction.deleteMany({ $or: txOr }));
        }

        if (affectedSupplierKeys.size) {
          bgTasks.push((async () => {
            const supplierQueries = Array.from(affectedSupplierKeys).map((key) => {
              if (key.startsWith('id:')) {
                const sid = key.slice(3);
                if (mongoose.Types.ObjectId.isValid(sid)) return Supplier.findById(sid);
                if (!isNaN(sid)) return Supplier.findOne({ legacyId: Number(sid) });
                return Promise.resolve(null);
              }
              return Supplier.findOne({ name: key.slice(5) });
            });
            const suppliersFound = await Promise.all(supplierQueries);
            const seen = new Set();
            await Promise.all(
              suppliersFound
                .filter((s) => {
                  if (!s || seen.has(String(s._id))) return false;
                  seen.add(String(s._id));
                  return true;
                })
                .map(async (supplier) => {
                  const supOr = [{ supplier_id: supplier._id }, { supplier_id: String(supplier._id) }];
                  if (supplier.legacyId !== undefined && supplier.legacyId !== null) {
                    supOr.push({ supplier_id: supplier.legacyId });
                  }
                  if (supplier.name) supOr.push({ supplier_name: supplier.name });
                  const remainingProds = await Product.find({ $or: supOr })
                    .select('total_sold_qty current_stock total_purchased_qty piece_rate purchase_price')
                    .lean();
                  const recalcPurchased = remainingProds.reduce((sum, p) => {
                    const sold = parseInt(p.total_sold_qty) || 0;
                    const stock = parseInt(p.current_stock) || 0;
                    const bought = parseInt(p.total_purchased_qty || stock + sold) || stock;
                    const pr = parseFloat(p.piece_rate) || 0;
                    return sum + (pr > 0 ? bought * pr : (parseFloat(p.purchase_price) || 0));
                  }, 0);
                  supplier.total_purchased = Math.round(recalcPurchased * 100) / 100;
                  supplier.balance_due = Math.max(0, Math.round((supplier.total_purchased - (supplier.total_paid || 0)) * 100) / 100);
                  supplier.outstanding_balance = supplier.balance_due;
                  supplier.payment_status = supplier.balance_due <= 0 ? 'Paid' : (supplier.total_paid || 0) > 0 ? 'Partially Paid' : 'Unpaid';
                  await supplier.save();
                })
            );
          })());
        }

        await Promise.allSettled(bgTasks);
      } catch (bgErr) {
        console.error('Background bulkDeleteProducts cleanup error:', bgErr.message);
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to delete products: ' + err.message });
  }
};

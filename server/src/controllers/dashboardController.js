import Invoice from '../models/Invoice.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Supplier from '../models/Supplier.js';
import Account from '../models/Account.js';
import ActivityLog from '../models/ActivityLog.js';

const toISTDateStr = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
};

export const getDashboardStats = async (req, res) => {
  try {
    const now = new Date();
    const todayStr = toISTDateStr(now);
    const firstDayOfMonth = `${todayStr.slice(0, 7)}-01`;
    const monthName = now.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

    // Dates from query if provided (e.g. date filter)
    const startDate = req.query.start_date || todayStr;
    const endDate = req.query.end_date || todayStr;

    // Fetch all dashboard data concurrently using Promise.all & lean queries
    const [
      allInvoices,
      products,
      accounts,
      customers,
      suppliers,
      recentInvoices,
      recentActivities,
    ] = await Promise.all([
      Invoice.find({ status: { $ne: 'cancelled' } })
        .select('grand_total tax_total invoice_date createdAt sales_mode payment_method items.product_name items.quantity items.total_amount items.unit_price')
        .lean(),
      Product.find({ status: 'active' })
        .select('_id sku name current_stock selling_price purchase_price piece_rate min_stock_alert material')
        .lean(),
      Account.find({ status: 'active' })
        .select('type current_balance')
        .lean(),
      Customer.find({ status: 'active' })
        .select('current_balance')
        .lean(),
      Supplier.find({ status: 'active' })
        .select('balance_due')
        .lean(),
      Invoice.find({ status: { $ne: 'cancelled' } })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      ActivityLog.find()
        .sort({ created_at: -1 })
        .limit(8)
        .lean(),
    ]);

    let totalSales = 0;
    let totalInvoices = allInvoices.length;
    let todaySales = 0;
    let todayInvoicesCount = 0;
    let monthSales = 0;
    let monthInvoicesCount = 0;
    let periodSales = 0;
    let periodInvoicesCount = 0;
    let onlineSales = 0;
    let onlineOrdersCount = 0;
    let onlineMonthSales = 0;
    let onlineMonthOrdersCount = 0;
    let totalTax = 0;

    allInvoices.forEach(inv => {
      const gTotal = Number(inv.grand_total) || 0;
      totalSales += gTotal;
      totalTax += Number(inv.tax_total) || 0;

      const invDate = inv.invoice_date || (inv.createdAt ? toISTDateStr(inv.createdAt) : '');

      if (invDate === todayStr) {
        todaySales += gTotal;
        todayInvoicesCount++;
      }
      if (invDate >= firstDayOfMonth) {
        monthSales += gTotal;
        monthInvoicesCount++;
        if (inv.sales_mode === 'online') {
          onlineMonthSales += gTotal;
          onlineMonthOrdersCount++;
        }
      }
      if (invDate >= startDate && invDate <= endDate) {
        periodSales += gTotal;
        periodInvoicesCount++;
      }
      if (inv.sales_mode === 'online') {
        onlineSales += gTotal;
        onlineOrdersCount++;
      }
    });

    // Product calculations
    let stockValuationRetail = 0;
    let productSourcingInvestment = 0;
    let totalStockUnits = 0;
    let lowStockProducts = [];

    products.forEach(p => {
      const stock = Number(p.current_stock) || 0;
      const sPrice = Number(p.selling_price) || 0;
      const pieceRate = Number(p.piece_rate) || 0;
      const pPrice = Number(p.purchase_price) || 0;

      totalStockUnits += stock;
      stockValuationRetail += (stock * sPrice);
      // piece_rate is per-unit cost; purchase_price is already the total batch cost
      productSourcingInvestment += pieceRate > 0
        ? (stock * pieceRate)
        : (pPrice > 0 ? pPrice : (stock * sPrice * 0.7));

      if (stock <= (p.min_stock_alert || 5)) {
        lowStockProducts.push({
          id: p._id,
          sku: p.sku,
          name: p.name,
          current_stock: stock,
          min_stock_alert: p.min_stock_alert,
          selling_price: sPrice,
        });
      }
    });

    // Real dynamic values from database
    const effectiveSourcingInvestment = productSourcingInvestment;
    const effectiveStockValuation = stockValuationRetail;
    const effectiveStockUnits = totalStockUnits;
    const effectiveActiveProducts = products.length;

    // Dynamic Target Goal & Custom Date Range calculation
    const targetStartDate = req.query.target_start_date || firstDayOfMonth;
    const targetEndDate = req.query.target_end_date || todayStr;
    const targetGoal = Number(req.query.target_goal) > 0 ? Number(req.query.target_goal) : 50000;

    let targetBilledSales = 0;
    let targetBilledBills = 0;

    allInvoices.forEach(inv => {
      const invDate = inv.invoice_date || (inv.createdAt ? toISTDateStr(inv.createdAt) : '');
      if (invDate >= targetStartDate && invDate <= targetEndDate) {
        targetBilledSales += (Number(inv.grand_total) || 0);
        targetBilledBills++;
      }
    });

    const billedSalesMonth = targetBilledSales;
    const billedBillsMonth = targetBilledBills;
    const expectedProfit = targetBilledSales;
    const achievedPercent = targetGoal > 0 ? Math.min(100, Math.round((expectedProfit / targetGoal) * 1000) / 10) : 0;
    const remainingToGoal = Math.max(0, targetGoal - expectedProfit);

    const sD = new Date(targetStartDate);
    const eD = new Date(targetEndDate);
    const targetDateRange = `${sD.getDate()} ${sD.toLocaleDateString('en-IN', { month: 'short' })} - ${eD.getDate()} ${eD.toLocaleDateString('en-IN', { month: 'short' })} ${eD.getFullYear()}`;

    // Accounts balance
    let cashBalance = 0;
    let bankBalance = 0;
    accounts.forEach(a => {
      if (a.type === 'cash') cashBalance += (Number(a.current_balance) || 0);
      if (a.type === 'bank') bankBalance += (Number(a.current_balance) || 0);
    });

    // Receivables & Payables
    let totalReceivables = customers.reduce((sum, c) => sum + (Number(c.current_balance) || 0), 0);
    let totalPayables = suppliers.reduce((sum, s) => sum + (Number(s.balance_due) || 0), 0);

    // Chart 1: Monthly Sales Trend (Last 6 Months)
    const monthlyTrendMap = {};
    const monthsBack = 6;
    for (let i = monthsBack - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
      monthlyTrendMap[key] = { month: key, sales: 0, invoices: 0 };
    }

    // Chart 2: Payment Method Breakdown
    const paymentBreakdown = {
      'Cash': 0,
      'UPI / QR': 0,
      'Card': 0,
      'Net Banking': 0,
    };

    // Chart 3: Sales Channels
    const channelBreakdown = {
      'In-Store POS': 0,
      'Online Store': 0,
    };

    // Chart 4: Top Selling Products
    const productSalesMap = {};

    allInvoices.forEach(inv => {
      const gTotal = Number(inv.grand_total) || 0;
      const invDate = inv.invoice_date ? new Date(inv.invoice_date) : (inv.createdAt ? new Date(inv.createdAt) : null);
      if (invDate && !isNaN(invDate.getTime())) {
        const mKey = invDate.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
        if (monthlyTrendMap[mKey]) {
          monthlyTrendMap[mKey].sales += gTotal;
          monthlyTrendMap[mKey].invoices++;
        }
      }

      const pm = (inv.payment_method || 'cash').toLowerCase();
      if (pm.includes('upi') || pm.includes('gpay') || pm.includes('qr') || pm.includes('phonepe')) {
        paymentBreakdown['UPI / QR'] += gTotal;
      } else if (pm.includes('card') || pm.includes('debit') || pm.includes('credit')) {
        paymentBreakdown['Card'] += gTotal;
      } else if (pm.includes('bank') || pm.includes('neft') || pm.includes('rtgs') || pm.includes('transfer')) {
        paymentBreakdown['Net Banking'] += gTotal;
      } else {
        paymentBreakdown['Cash'] += gTotal;
      }

      if (inv.sales_mode === 'online') {
        channelBreakdown['Online Store'] += gTotal;
      } else {
        channelBreakdown['In-Store POS'] += gTotal;
      }

      (inv.items || []).forEach(it => {
        const pName = it.product_name || 'Item';
        if (!productSalesMap[pName]) {
          productSalesMap[pName] = { name: pName, quantity: 0, revenue: 0 };
        }
        productSalesMap[pName].quantity += (Number(it.quantity) || 1);
        productSalesMap[pName].revenue += (Number(it.total_amount) || Number(it.unit_price) || 0);
      });
    });

    const monthlySalesTrend = Object.values(monthlyTrendMap);
    const topSellingProducts = Object.values(productSalesMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // Chart 5: Stock Composition by Sacred Material
    const materialStock = {};
    products.forEach(p => {
      const mat = p.material || 'Brass';
      const stock = Number(p.current_stock) || 0;
      const val = stock * (Number(p.selling_price) || 0);
      if (!materialStock[mat]) {
        materialStock[mat] = { units: 0, value: 0 };
      }
      materialStock[mat].units += stock;
      materialStock[mat].value += val;
    });

    res.json({
      success: true,
      stats: {
        todaySales,
        todayInvoicesCount,
        monthSales,
        monthInvoicesCount,
        monthName,
        totalSales,
        totalInvoices,
        periodSales,
        periodInvoicesCount,
        stockValuationRetail: effectiveStockValuation,
        totalStockUnits: effectiveStockUnits,
        totalProducts: effectiveActiveProducts,
        productSourcingInvestment: effectiveSourcingInvestment,
        targetGoal,
        targetStartDate,
        targetEndDate,
        targetDateRange,
        expectedProfit,
        achievedPercent,
        remainingToGoal,
        billedSalesMonth,
        billedBillsMonth,
        onlineSales,
        onlineOrdersCount,
        onlinePercent: totalSales > 0 ? Math.round((onlineSales / totalSales) * 100) : 0,
        onlineMonthSales,
        onlineMonthOrdersCount,
        onlineMonthPercent: monthSales > 0 ? Math.round((onlineMonthSales / monthSales) * 100) : 0,
        totalTax,
        lowStockCount: lowStockProducts.length,
        lowStockProducts: lowStockProducts.slice(0, 5),
        totalInventoryValue: effectiveStockValuation,
        cashBalance,
        bankBalance,
        totalLiquidFunds: cashBalance + bankBalance,
        totalReceivables,
        totalPayables,
      },
      charts: {
        monthlySalesTrend,
        paymentBreakdown,
        channelBreakdown,
        topSellingProducts,
        materialStock,
      },
      recentInvoices,
      recentActivities,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

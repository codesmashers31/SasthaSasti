import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import AnalyticsCharts from '../components/dashboard/AnalyticsCharts';
import { readSwrCache, writeSwrCache } from '../utils/swrCache';

export default function Dashboard() {
  const { user } = useAuth();
  const initialCache = readSwrCache('dashboard_stats_cache');
  const [loading, setLoading] = useState(!initialCache);
  const [chartsData, setChartsData] = useState(() => initialCache?.charts || null);
  const [period, setPeriod] = useState('today');

  // Local YYYY-MM-DD formatter (prevents UTC offset mismatch with IST invoice dates)
  const formatLocalISO = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const getTodayISO = () => formatLocalISO(new Date());
  const [startDate, setStartDate] = useState(getTodayISO());
  const [endDate, setEndDate] = useState(getTodayISO());

  // Target Goal & Period Configuration State (stored in localStorage)
  const getInitialTargetConfig = () => {
    try {
      const saved = localStorage.getItem('sastha_sasti_target_config') || localStorage.getItem('divya_murti_target_config');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    const now = new Date();
    const firstDay = formatLocalISO(new Date(now.getFullYear(), now.getMonth(), 1));
    const today = formatLocalISO(now);
    return {
      targetGoal: 50000,
      targetStart: firstDay,
      targetEnd: today,
      targetPreset: 'month',
    };
  };

  const [targetConfig, setTargetConfig] = useState(getInitialTargetConfig);

  // Target Modal State
  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [modalGoal, setModalGoal] = useState(targetConfig.targetGoal);
  const [modalStart, setModalStart] = useState(targetConfig.targetStart);
  const [modalEnd, setModalEnd] = useState(targetConfig.targetEnd);
  const [modalPreset, setModalPreset] = useState(targetConfig.targetPreset);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewStats, setPreviewStats] = useState({
    billedSales: 0,
    billsCount: 0,
    achievedPercent: 0,
    remaining: 0,
  });

  const [stats, setStats] = useState(() => ({
    todaySales: 0,
    todayInvoicesCount: 0,
    monthSales: 0,
    monthInvoicesCount: 0,
    monthName: '',
    totalSales: 0,
    totalInvoices: 0,
    stockValuationRetail: 0,
    totalProducts: 0,
    totalStockUnits: 0,
    productSourcingInvestment: 0,
    expectedProfit: 0,
    achievedPercent: 0,
    targetGoal: 50000.0,
    targetStartDate: targetConfig.targetStart,
    targetEndDate: targetConfig.targetEnd,
    targetDateRange: '',
    remainingToGoal: 50000.0,
    billedSalesMonth: 0,
    billedBillsMonth: 0,
    onlineSales: 0.0,
    onlineOrdersCount: 0,
    onlinePercent: 0,
    onlineMonthSales: 0.0,
    onlineMonthOrdersCount: 0,
    onlineMonthPercent: 0,
    periodSales: 0,
    periodInvoicesCount: 0,
    ...(initialCache?.stats || {}),
  }));

  const [recentInvoices, setRecentInvoices] = useState(() => initialCache?.recentInvoices || []);

  useEffect(() => {
    fetchDashboardStats();
  }, [period, startDate, endDate, targetConfig]);

  const fetchDashboardStats = async (
    overrideStart = targetConfig.targetStart,
    overrideEnd = targetConfig.targetEnd,
    overrideGoal = targetConfig.targetGoal
  ) => {
    try {
      if (!readSwrCache('dashboard_stats_cache')) {
        setLoading(true);
      }
      const res = await api.get(
        `/dashboard/stats?period=${period}&start_date=${startDate}&end_date=${endDate}&target_start_date=${overrideStart}&target_end_date=${overrideEnd}&target_goal=${overrideGoal}`,
        { skipCache: true }
      );
      if (res && res.stats) {
        const nextStats = {
          ...res.stats,
          targetStartDate: overrideStart,
          targetEndDate: overrideEnd,
        };
        setStats((prev) => ({
          ...prev,
          ...nextStats,
        }));
        if (res.recentInvoices) setRecentInvoices(res.recentInvoices);
        if (res.charts) setChartsData(res.charts);
        writeSwrCache('dashboard_stats_cache', {
          stats: nextStats,
          charts: res.charts || null,
          recentInvoices: res.recentInvoices || [],
        });
      }
    } catch (err) {
      console.error('Error loading dashboard stats:', err);
    } finally {
      setLoading(false);
    }
  };

  // Open Target Modal & calculate live preview
  const openTargetModal = () => {
    setModalGoal(targetConfig.targetGoal);
    setModalStart(targetConfig.targetStart);
    setModalEnd(targetConfig.targetEnd);
    setModalPreset(targetConfig.targetPreset);
    setIsTargetModalOpen(true);
    updateModalPreview(targetConfig.targetStart, targetConfig.targetEnd, targetConfig.targetGoal);
  };

  // Handle Preset changes inside modal
  const handleModalPresetChange = (preset) => {
    setModalPreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    let start = todayStr;
    let end = todayStr;

    if (preset === 'today') {
      start = todayStr;
      end = todayStr;
    } else if (preset === 'month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      start = firstDay.toISOString().split('T')[0];
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      end = lastDay.toISOString().split('T')[0];
    } else if (preset === 'year') {
      const firstDayOfYear = new Date(now.getFullYear(), 0, 1);
      start = firstDayOfYear.toISOString().split('T')[0];
      const lastDayOfYear = new Date(now.getFullYear(), 11, 31);
      end = lastDayOfYear.toISOString().split('T')[0];
    }

    setModalStart(start);
    setModalEnd(end);
    updateModalPreview(start, end, modalGoal);
  };

  // Query live preview calculation
  const updateModalPreview = async (start, end, goal) => {
    try {
      setPreviewLoading(true);
      const res = await api.get(
        `/dashboard/stats?target_start_date=${start}&target_end_date=${end}&target_goal=${goal}`
      );
      if (res && res.stats) {
        const sales = res.stats.billedSalesMonth || 0;
        const bills = res.stats.billedBillsMonth || 0;
        const g = parseFloat(goal) || 1;
        const achieved = Math.round((sales / g) * 1000) / 10;
        const remaining = Math.max(0, g - sales);
        setPreviewStats({
          billedSales: sales,
          billsCount: bills,
          achievedPercent: achieved,
          remaining: remaining,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setPreviewLoading(false);
    }
  };

  // Save Target Config from modal
  const handleSaveTarget = () => {
    const config = {
      targetGoal: parseFloat(modalGoal) || 50000,
      targetStart: modalStart,
      targetEnd: modalEnd,
      targetPreset: modalPreset,
    };
    setTargetConfig(config);
    try {
      localStorage.setItem('sastha_sasti_target_config', JSON.stringify(config));
    } catch (e) {}
    setIsTargetModalOpen(false);
    fetchDashboardStats(modalStart, modalEnd, config.targetGoal);
  };

  const handlePeriodChange = (p) => {
    setPeriod(p);
    const today = new Date();
    if (p === 'today') {
      const dStr = formatLocalISO(today);
      setStartDate(dStr);
      setEndDate(dStr);
    } else if (p === 'week') {
      const prevWeek = new Date();
      prevWeek.setDate(today.getDate() - 7);
      setStartDate(formatLocalISO(prevWeek));
      setEndDate(formatLocalISO(today));
    } else if (p === 'month') {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(formatLocalISO(firstDay));
      setEndDate(formatLocalISO(today));
    }
  };

  const applyCustomFilter = (e) => {
    e.preventDefault();
    setPeriod('custom');
    fetchDashboardStats();
  };

  // Human-readable date string for Active View
  const getActiveViewTitle = () => {
    if (period === 'today') return "Today's Sales";
    if (period === 'week') return 'Weekly Sales (Last 7 Days)';
    if (period === 'month') return 'Monthly Sales';
    return 'Custom Filter Sales';
  };

  const getActiveViewDateStr = () => {
    const fmt = (iso) => {
      if (!iso) return '';
      const d = new Date(`${iso}T00:00:00`);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    };
    if (startDate && endDate && startDate !== endDate) {
      return `${fmt(startDate)} - ${fmt(endDate)}`;
    }
    return fmt(startDate || endDate || getTodayISO());
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* 1. Top Welcome Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Welcome, {user?.name || 'System Administrator'}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fef3c7] text-[#92400e] border border-amber-200/80 shadow-2xs">
              {user?.role_name || user?.role_slug || 'Admin'}
            </span>
          </div>
          <p className="text-[13px] text-slate-500 mt-1 font-normal">
            Live business performance, inventory investment, margins, and sales metrics
          </p>
        </div>

        <div className="shrink-0">
          <Link
            to="/pos"
            className="bg-[#c26700] hover:bg-[#b05d00] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition-all transform hover:-translate-y-0.5 cursor-pointer"
          >
            <i className="fas fa-cash-register"></i>
            <span>Open POS Terminal (F2)</span>
          </Link>
        </div>
      </div>

      {/* 2. Date Filter Bar Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Left Filter Presets */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mr-1">
            <i className="fas fa-calendar-alt text-amber-600"></i> DATE FILTER:
          </span>
          <button
            type="button"
            onClick={() => handlePeriodChange('today')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              period === 'today'
                ? 'bg-[#d97706] text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <i className="fas fa-cog text-[11px]"></i> Today
          </button>
          <button
            type="button"
            onClick={() => handlePeriodChange('week')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              period === 'week'
                ? 'bg-[#d97706] text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <i className="fas fa-calendar-week text-[11px]"></i> Weekly (7 Days)
          </button>
          <button
            type="button"
            onClick={() => handlePeriodChange('month')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              period === 'month'
                ? 'bg-[#d97706] text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <i className="fas fa-calendar text-[11px]"></i> Monthly
          </button>
        </div>

        {/* Right Date Range Inputs & Filter Button */}
        <form onSubmit={applyCustomFilter} className="flex items-center gap-2 flex-wrap justify-end">
          <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs">
            <span className="text-[10px] font-semibold text-slate-500 uppercase">FROM:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-xs text-slate-800 font-mono font-normal outline-none cursor-pointer"
            />
          </div>
          <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs">
            <span className="text-[10px] font-semibold text-slate-500 uppercase">TO:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-xs text-slate-800 font-mono font-normal outline-none cursor-pointer"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0f172a] hover:bg-slate-900 text-white text-xs font-semibold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fas fa-filter text-[10px]"></i> Filter
          </button>
        </form>
      </div>

      {/* 3. Active View Status Line */}
      <div className="flex items-center gap-2 text-xs text-slate-600 px-1 font-medium">
        <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
        <span>
          Active View: <strong className="text-slate-900 font-semibold">{getActiveViewTitle()}</strong>{' '}
          <span className="text-[#92400e] font-semibold font-mono">({getActiveViewDateStr()})</span>
        </span>
      </div>

      {/* 4. Row 1: 4 Primary KPI Metric Cards */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="w-8 h-8 rounded-xl bg-slate-100" />
              </div>
              <div className="h-7 w-32 bg-slate-200 rounded mb-3" />
              <div className="flex items-center justify-between">
                <div className="h-3 w-16 bg-slate-100 rounded" />
                <div className="h-3 w-20 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Filtered Period Sales (Today / Weekly / Monthly / Custom) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-amber-400 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {getActiveViewTitle()}
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/60 flex items-center justify-center text-xs">
              <i className="fas fa-coins"></i>
            </div>
          </div>
          <h3 className="text-2xl font-semibold text-slate-900 font-mono tracking-tight">
            ₹{(period === 'today' ? stats.todaySales : stats.periodSales).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="flex items-center justify-between mt-3 text-xs text-slate-500 font-medium">
            <span>{period === 'today' ? stats.todayInvoicesCount : stats.periodInvoicesCount} invoices</span>
          </div>
        </div>

        {/* Card 2: This Month Sales */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-blue-400 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              THIS MONTH SALES
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-200/60 flex items-center justify-center text-xs">
              <i className="fas fa-chart-line"></i>
            </div>
          </div>
          <h3 className="text-2xl font-semibold text-slate-900 font-mono tracking-tight">
            ₹{stats.monthSales.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="flex items-center justify-between mt-3 text-xs text-slate-500 font-medium">
            <span>{stats.monthInvoicesCount} orders this month</span>
            <span className="text-blue-600 font-semibold">{stats.monthName || 'October 2026'}</span>
          </div>
        </div>

        {/* Card 3: Overall Sales */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-indigo-400 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              OVERALL SALES
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/60 flex items-center justify-center text-xs">
              <i className="fas fa-award"></i>
            </div>
          </div>
          <h3 className="text-2xl font-semibold text-slate-900 font-mono tracking-tight">
            ₹{stats.totalSales.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="flex items-center justify-between mt-3 text-xs text-slate-500 font-medium">
            <span>{stats.totalInvoices} total sales bills</span>
            <span className="text-indigo-600 font-semibold">Lifetime Turnover</span>
          </div>
        </div>

        {/* Card 4: Stock Valuation (Retail) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-emerald-400 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              STOCK VALUATION (RETAIL)
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/60 flex items-center justify-center text-xs">
              <i className="fas fa-gem"></i>
            </div>
          </div>
          <h3 className="text-2xl font-semibold text-slate-900 font-mono tracking-tight">
            ₹{stats.stockValuationRetail.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h3>
          <div className="flex items-center justify-between mt-3 text-xs text-slate-500 font-medium">
            <span>{stats.totalProducts} active items</span>
            <span className="text-emerald-600 font-semibold">{stats.totalStockUnits} in stock</span>
          </div>
        </div>
      </div>
      )}

      {/* 5. Row 2: 3 Wide Cards (Product Sourcing, Expected Profit & Online Sales) */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="h-3 w-40 bg-slate-200 rounded" />
            <div className="h-7 w-36 bg-slate-200 rounded" />
            <div className="h-3 w-full bg-slate-100 rounded" />
          </div>
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="h-3 w-44 bg-slate-200 rounded" />
            <div className="h-7 w-40 bg-slate-200 rounded" />
            <div className="h-2 w-full bg-slate-100 rounded-full" />
            <div className="h-3 w-2/3 bg-slate-100 rounded" />
          </div>
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="h-3 w-32 bg-slate-200 rounded" />
            <div className="h-7 w-28 bg-slate-200 rounded" />
            <div className="h-3 w-24 bg-slate-100 rounded" />
          </div>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card 1: Product Sourcing Investment */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <i className="fas fa-seedling text-emerald-600"></i>
                <span>PRODUCT SOURCING INVESTMENT</span>
              </div>
              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">
                Original Buy Cost
              </span>
            </div>
            <h3 className="text-2xl font-semibold text-emerald-700 font-mono tracking-tight my-2">
              ₹{stats.productSourcingInvestment.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Total purchase cost invested to buy and source all stocked products from artisans and suppliers.
            </p>
          </div>
        </div>

        {/* Card 2: Expected Inventory Profit (Interactive Modal Trigger) */}
        <div
          onClick={openTargetModal}
          className="lg:col-span-5 bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-5 shadow-sm hover:shadow-md flex flex-col justify-between cursor-pointer transition-all group"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 group-hover:text-blue-700 transition-colors">
                <i className="fas fa-bullseye text-blue-600"></i>
                <span>EXPECTED INVENTORY PROFIT</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openTargetModal();
                }}
                className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
              >
                <i className="fas fa-edit text-[10px]"></i> Edit Target
              </button>
            </div>

            <div className="flex items-baseline gap-2 mb-2">
              <h3 className="text-2xl font-semibold text-blue-600 font-mono tracking-tight">
                ₹{stats.expectedProfit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <span className="bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">
                {stats.achievedPercent}% Achieved
              </span>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 font-semibold mb-1.5">
              <span>Target Goal: ₹{stats.targetGoal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              <span className="bg-slate-100 text-slate-500 text-[10px] font-mono px-2 py-0.5 rounded-md">
                {stats.targetDateRange || '30 Sep - 30 Oct 2026'}
              </span>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden mb-2">
              <div
                className="bg-blue-600 h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, stats.achievedPercent)}%` }}
              ></div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 font-medium mb-3">
              <span>Remaining to Goal:</span>
              <span className="text-amber-600 font-semibold font-mono">
                ₹{stats.remainingToGoal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-600 flex items-center gap-1.5">
              <i className="fas fa-shopping-cart text-slate-400"></i>
              <span>
                Billed Sales: <strong>₹{stats.billedSalesMonth.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> ({stats.billedBillsMonth} bills)
              </span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openTargetModal();
              }}
              className="text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <i className="fas fa-cog text-[10px]"></i> Adjust
            </button>
          </div>
        </div>

        {/* Card 3: Online Monthly Sales */}
        <div className="lg:col-span-3 bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-sm flex flex-col justify-between transition-all">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <i className="fas fa-globe text-blue-500"></i>
                <span>ONLINE MONTHLY SALES</span>
              </div>
              <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold px-2 py-0.5 rounded-md">
                {stats.onlineMonthPercent || stats.onlinePercent || 0}% Online
              </span>
            </div>

            <h3 className="text-2xl font-semibold text-blue-600 font-mono tracking-tight my-1.5">
              ₹{(stats.onlineMonthSales !== undefined ? stats.onlineMonthSales : stats.onlineSales).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </h3>

            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
              <span>{stats.onlineMonthOrdersCount !== undefined ? stats.onlineMonthOrdersCount : stats.onlineOrdersCount} online orders</span>
              <span className="text-slate-300">•</span>
              <span className="text-blue-600 font-semibold">{stats.monthName || 'This Month'}</span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 mt-2">
            <span className="flex items-center gap-1 text-[11px]">
              <i className="fas fa-history text-slate-400"></i>
              <span>Total Lifetime:</span>
            </span>
            <span className="font-semibold text-slate-700 font-mono text-[11px]">
              ₹{stats.onlineSales.toLocaleString('en-IN', { minimumFractionDigits: 2 })} ({stats.onlineOrdersCount})
            </span>
          </div>
        </div>
      </div>
      )}

      {/* Visual Intelligence & Sacred Analytics Charts */}
      <AnalyticsCharts chartsData={chartsData} loading={loading} />

      {/* 6. Recent Customer Invoices Live Register */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm text-slate-900">Recent Customer Invoices</h3>
            <p className="text-xs text-slate-400">Live POS checkout stream</p>
          </div>
          <Link
            to="/customer-invoices"
            className="text-xs font-semibold text-amber-700 hover:text-amber-800 flex items-center gap-1 cursor-pointer"
          >
            <span>View All</span>
            <i className="fas fa-arrow-right text-[10px]"></i>
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold text-slate-700">Invoice No</th>
                <th className="py-3 px-4 font-semibold text-slate-700">Customer</th>
                <th className="py-3 px-4 font-semibold text-slate-700">Sales Channel</th>
                <th className="py-3 px-4 font-semibold text-slate-700">Grand Total</th>
                <th className="py-3 px-4 font-semibold text-slate-700">Payment</th>
                <th className="py-3 px-4 font-semibold text-slate-700 text-right">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3 px-4"><div className="h-4 w-24 bg-slate-200 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-32 bg-slate-200 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-16 bg-slate-100 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
                    <td className="py-3 px-4"><div className="h-5 w-14 bg-slate-100 rounded-full" /></td>
                    <td className="py-3 px-4 text-right"><div className="h-6 w-7 bg-slate-100 rounded-lg ml-auto" /></td>
                  </tr>
                ))
              ) : recentInvoices.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-slate-400">
                    No recent invoices yet.
                  </td>
                </tr>
              ) : (
                recentInvoices.slice(0, 6).map((inv) => (
                  <tr key={inv._id || inv.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-amber-800">
                      {inv.invoice_no}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {inv.customer_name || 'Anonymous User'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                        inv.sales_mode === 'online'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}>
                        {inv.sales_mode || 'offline'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      ₹{parseFloat(inv.grand_total || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {inv.payment_method || 'Cash'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to="/customer-invoices"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs inline-block cursor-pointer"
                      >
                        <i className="fas fa-eye"></i>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 7. Interactive Target Goal & Profit Calculation Modal */}
      {/* ======================================================== */}
      {isTargetModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center font-semibold text-sm">
                  <i className="fas fa-bullseye"></i>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Set Target Goal & Profit Timeline
                  </h3>
                  <p className="text-xs text-slate-400">
                    Track sales, count, and achievement between dates
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTargetModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4">
              {/* Quick Period Presets */}
              <div>
                <label className="block text-xs font-medium uppercase text-slate-500 mb-1.5">
                  Choose Period Preset:
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleModalPresetChange('today')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      modalPreset === 'today'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <i className="fas fa-sun text-[10px]"></i> Today
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModalPresetChange('month')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      modalPreset === 'month'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <i className="fas fa-calendar-alt text-[10px]"></i> This Month
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModalPresetChange('year')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      modalPreset === 'year'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <i className="fas fa-calendar text-[10px]"></i> This Year
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalPreset('custom')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      modalPreset === 'custom'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <i className="fas fa-sliders-h text-[10px]"></i> Custom
                  </button>
                </div>
              </div>

              {/* Target Goal Input */}
              <div>
                <label className="block text-xs font-medium uppercase text-slate-500 mb-1">
                  Target Goal Amount (₹) <span className="text-rose-500">*</span>:
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 font-semibold font-mono">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1000"
                    value={modalGoal}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalGoal(val);
                      updateModalPreview(modalStart, modalEnd, val);
                    }}
                    placeholder="e.g. 50000"
                    className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-xl pl-8 pr-3 py-2 text-sm font-mono font-normal text-slate-900 outline-none"
                  />
                </div>
              </div>

              {/* Start Date & End Date Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase text-slate-500 mb-1">
                    Start Date:
                  </label>
                  <input
                    type="date"
                    value={modalStart}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalStart(val);
                      setModalPreset('custom');
                      updateModalPreview(val, modalEnd, modalGoal);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-mono font-normal text-slate-800 outline-none cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium uppercase text-slate-500 mb-1">
                    End Date:
                  </label>
                  <input
                    type="date"
                    value={modalEnd}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalEnd(val);
                      setModalPreset('custom');
                      updateModalPreview(modalStart, val, modalGoal);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-mono font-normal text-slate-800 outline-none cursor-pointer"
                  />
                </div>
              </div>

              {/* Real-Time Live Calculation Preview Box */}
              <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-950">
                  <span className="flex items-center gap-1.5">
                    <i className="fas fa-chart-pie text-blue-600"></i>
                    <span>Live Period Calculation:</span>
                  </span>
                  {previewLoading && (
                    <span className="text-[11px] text-blue-600 flex items-center gap-1 font-normal">
                      <i className="fas fa-spinner fa-spin text-xs"></i> Calculating...
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-xl border border-blue-100 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-semibold uppercase block">
                      Billed Sales in Range
                    </span>
                    <strong className="text-slate-900 font-mono text-sm block mt-0.5">
                      ₹{previewStats.billedSales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </strong>
                    <span className="text-[10px] text-slate-500">
                      from {previewStats.billsCount} invoices
                    </span>
                  </div>

                  <div className="bg-white p-2.5 rounded-xl border border-blue-100 shadow-2xs">
                    <span className="text-[10px] text-slate-400 font-semibold uppercase block">
                      Achievement Progress
                    </span>
                    <strong className="text-blue-600 font-mono text-sm block mt-0.5">
                      {previewStats.achievedPercent}%
                    </strong>
                    <span className="text-[10px] text-amber-600 font-semibold font-mono">
                      Rem: ₹{previewStats.remaining.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Live Progress Bar */}
                <div className="w-full bg-blue-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-blue-600 h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, previewStats.achievedPercent)}%` }}
                  ></div>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTargetModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveTarget}
                  className="px-5 py-2 rounded-xl bg-[#c26700] hover:bg-[#b05d00] text-white font-semibold text-xs transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fas fa-check"></i>
                  <span>Apply & Update Target</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

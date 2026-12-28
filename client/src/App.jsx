import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import Layout from './components/layout/Layout';

// Eagerly load Login and POS so first paint is instant with no generic fallback loader
import Login from './pages/Login';
import PosTerminal from './pages/pos/PosTerminal';

// Route module importers (reused for both React.lazy and hover prefetching)
const pageImporters = {
  dashboard: () => import('./pages/Dashboard'),
  pos: () => import('./pages/pos/PosTerminal'),
  customerInvoices: () => import('./pages/invoices/CustomerInvoices'),
  supplierInvoices: () => import('./pages/invoices/SupplierInvoices'),
  products: () => import('./pages/products/ProductList'),
  inventory: () => import('./pages/inventory/InventoryList'),
  customers: () => import('./pages/customers/CustomerList'),
  suppliers: () => import('./pages/suppliers/SupplierList'),
  accounts: () => import('./pages/accounts/AccountsList'),
  payments: () => import('./pages/accounts/PaymentsList'),
  expenses: () => import('./pages/expenses/ExpenseList'),
  reports: () => import('./pages/reports/ReportsPage'),
  categories: () => import('./pages/categories/CategoryList'),
  subcategories: () => import('./pages/categories/SubCategoryList'),
  purchases: () => import('./pages/purchases/PurchaseList'),
  purchaseCreate: () => import('./pages/purchases/PurchaseCreate'),
  salesReturns: () => import('./pages/sales-returns/SalesReturnList'),
  salesReturnCreate: () => import('./pages/sales-returns/SalesReturnCreate'),
  barcodeSettings: () => import('./pages/settings/BarcodeSettings'),
  users: () => import('./pages/users/UserList'),
  roles: () => import('./pages/roles/RolesList'),
  departments: () => import('./pages/departments/DepartmentList'),
  settings: () => import('./pages/settings/SettingsPage'),
  audit: () => import('./pages/audit/AuditList'),
};

const prefetchedRoutes = new Set();
const routePathMap = {
  '/': 'dashboard',
  '/dashboard': 'dashboard',
  '/pos': 'pos',
  '/billing': 'pos',
  '/customer-invoices': 'customerInvoices',
  '/invoices': 'customerInvoices',
  '/billing/invoices': 'supplierInvoices',
  '/products': 'products',
  '/barcode-settings': 'barcodeSettings',
  '/categories': 'categories',
  '/subcategories': 'subcategories',
  '/inventory': 'inventory',
  '/purchases': 'purchases',
  '/purchases/create': 'purchaseCreate',
  '/sales-returns': 'salesReturns',
  '/sales-returns/create': 'salesReturnCreate',
  '/suppliers': 'suppliers',
  '/customers': 'customers',
  '/accounts': 'accounts',
  '/accounts/payments': 'payments',
  '/expenses': 'expenses',
  '/reports': 'reports',
  '/reports/sales': 'reports',
  '/reports/inventory': 'reports',
  '/reports/financial': 'reports',
  '/users': 'users',
  '/roles': 'roles',
  '/departments': 'departments',
  '/settings': 'settings',
  '/audit': 'audit',
};

export function prefetchRoute(path) {
  const key = routePathMap[path];
  if (!key || prefetchedRoutes.has(key)) return;
  const loader = pageImporters[key];
  if (loader) {
    prefetchedRoutes.add(key);
    loader().catch(() => prefetchedRoutes.delete(key));
  }
}

// Lazy-loaded pages (each compiles into its own small JS chunk)
const Dashboard = lazy(pageImporters.dashboard);
const CustomerInvoices = lazy(pageImporters.customerInvoices);
const SupplierInvoices = lazy(pageImporters.supplierInvoices);
const ProductList = lazy(pageImporters.products);
const InventoryList = lazy(pageImporters.inventory);
const CustomerList = lazy(pageImporters.customers);
const SupplierList = lazy(pageImporters.suppliers);
const AccountsList = lazy(pageImporters.accounts);
const PaymentsList = lazy(pageImporters.payments);
const ExpenseList = lazy(pageImporters.expenses);
const ReportsPage = lazy(pageImporters.reports);
const CategoryList = lazy(pageImporters.categories);
const SubCategoryList = lazy(pageImporters.subcategories);
const PurchaseList = lazy(pageImporters.purchases);
const PurchaseCreate = lazy(pageImporters.purchaseCreate);
const SalesReturnList = lazy(pageImporters.salesReturns);
const SalesReturnCreate = lazy(pageImporters.salesReturnCreate);
const BarcodeSettings = lazy(pageImporters.barcodeSettings);
const UserList = lazy(pageImporters.users);
const RolesList = lazy(pageImporters.roles);
const DepartmentList = lazy(pageImporters.departments);
const SettingsPage = lazy(pageImporters.settings);
const AuditList = lazy(pageImporters.audit);

function PageLoader() {
  return (
    <div className="space-y-4 max-w-7xl mx-auto animate-pulse p-1">
      <div className="h-14 bg-white border border-slate-200 rounded-xl" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="h-16 bg-white border border-slate-200 rounded-xl" />
        <div className="h-16 bg-white border border-slate-200 rounded-xl" />
        <div className="h-16 bg-white border border-slate-200 rounded-xl" />
        <div className="h-16 bg-white border border-slate-200 rounded-xl" />
      </div>
      <div className="h-72 bg-white border border-slate-200 rounded-2xl" />
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function ScrollToTop() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

    const mainEl = document.getElementById('main-content-scroll');
    if (mainEl) {
      mainEl.scrollTop = 0;
      if (typeof mainEl.scrollTo === 'function') {
        mainEl.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    }
  }, [pathname, search]);

  return null;
}

function IdlePrefetcher() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const isBilling = user.role_slug === 'billing-staff' || user.username === 'billing';
    const routesToWarm = isBilling
      ? ['/pos', '/customer-invoices', '/customers']
      : ['/pos', '/products', '/categories', '/subcategories'];

    const run = () => {
      routesToWarm.forEach((p) => prefetchRoute(p));
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(run, 1200);
    return () => clearTimeout(timer);
  }, [user]);

  return null;
}

function EnterAsTab() {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) {
        return;
      }
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      const tag = target.tagName;
      if (tag !== 'INPUT' && tag !== 'SELECT') return;

      const inputType = (target.getAttribute('type') || 'text').toLowerCase();
      if (['submit', 'button', 'reset', 'checkbox', 'radio', 'file'].includes(inputType)) return;
      if (target.dataset.noEnterTab !== undefined) return;

      const form = target.closest('form');
      if (!form) return;

      const focusables = Array.from(
        form.querySelectorAll(
          'input:not([type="hidden"]):not([disabled]):not([readonly]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), button[type="submit"]:not([disabled]):not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

      const currentIdx = focusables.indexOf(target);
      if (currentIdx === -1) return;

      const nextEl = focusables[currentIdx + 1];
      if (nextEl) {
        e.preventDefault();
        nextEl.focus();
        if (nextEl.tagName === 'INPUT' && typeof nextEl.select === 'function') {
          try { nextEl.select(); } catch {}
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return null;
}

const wrap = (element) => <Suspense fallback={<PageLoader />}>{element}</Suspense>;

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <ScrollToTop />
          <IdlePrefetcher />
          <EnterAsTab />
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              {/* Dashboard */}
              <Route index element={wrap(<Dashboard />)} />
              <Route path="dashboard" element={wrap(<Dashboard />)} />

              {/* Sacred POS Billing Terminal */}
              <Route path="pos" element={<PosTerminal />} />
              <Route path="billing" element={<PosTerminal />} />

              {/* Sales Invoices Register */}
              <Route path="customer-invoices" element={wrap(<CustomerInvoices />)} />
              <Route path="invoices" element={wrap(<CustomerInvoices />)} />

              {/* Supplier Invoices Register */}
              <Route path="billing/invoices" element={wrap(<SupplierInvoices />)} />

              {/* Products & Deities Catalog */}
              <Route path="products" element={wrap(<ProductList />)} />
              <Route path="barcode-settings" element={wrap(<BarcodeSettings />)} />
              <Route path="categories" element={wrap(<CategoryList />)} />
              <Route path="subcategories" element={wrap(<SubCategoryList />)} />

              {/* Physical Inventory & Stock */}
              <Route path="inventory" element={wrap(<InventoryList />)} />

              {/* Sourcing Purchases & Procurement */}
              <Route path="purchases" element={wrap(<PurchaseList />)} />
              <Route path="purchases/create" element={wrap(<PurchaseCreate />)} />

              {/* Sales Returns & Exchanges */}
              <Route path="sales-returns" element={wrap(<SalesReturnList />)} />
              <Route path="sales-returns/create" element={wrap(<SalesReturnCreate />)} />

              {/* Parties & CRM */}
              <Route path="suppliers" element={wrap(<SupplierList />)} />
              <Route path="customers" element={wrap(<CustomerList />)} />

              {/* Accounts & Cash Book */}
              <Route path="accounts" element={wrap(<AccountsList />)} />
              <Route path="accounts/payments" element={wrap(<PaymentsList />)} />
              <Route path="expenses" element={wrap(<ExpenseList />)} />

              {/* Business Analytics & Reports */}
              <Route path="reports" element={wrap(<ReportsPage />)} />
              <Route path="reports/sales" element={wrap(<ReportsPage />)} />
              <Route path="reports/inventory" element={wrap(<ReportsPage />)} />
              <Route path="reports/financial" element={wrap(<ReportsPage />)} />

              {/* Administration & Roles */}
              <Route path="users" element={wrap(<UserList />)} />
              <Route path="roles" element={wrap(<RolesList />)} />
              <Route path="departments" element={wrap(<DepartmentList />)} />
              <Route path="settings" element={wrap(<SettingsPage />)} />
              <Route path="audit" element={wrap(<AuditList />)} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/client';

export default function Navbar({ sidebarOpen, onToggleMobileMenu }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [companyName, setCompanyName] = useState('Sastha Sasti Enterprises');
  const isBillingUser = user?.role_slug === 'billing-staff' || user?.username === 'billing';

  const loadSettings = () => {
    api.get('/settings')
      .then(res => {
        const s = res?.settings || (res?.data && res?.data?.settings) || {};
        const cName = s.company_name || (Array.isArray(res?.raw) ? res.raw.find(r => r.key === 'company_name')?.value : null);
        if (cName && !cName.toLowerCase().includes('divya')) {
          setCompanyName(cName);
        } else if (cName) {
          setCompanyName('Sastha Sasti Enterprises');
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSettings();
    window.addEventListener('company_settings_updated', loadSettings);

    // Global shortcut [F2] to navigate to POS
    const handleKeyDown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        navigate('/pos');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('company_settings_updated', loadSettings);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [navigate]);

  return (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 sm:px-6 shrink-0 z-40 shadow-sm sticky top-0">
      {/* Left: Mobile Toggle & Store Name */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors border ${
            sidebarOpen
              ? 'bg-amber-100 hover:bg-amber-200 text-amber-800 border-amber-300'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
          }`}
          title={sidebarOpen ? 'Hide Side Navigation' : 'Show Side Navigation'}
          aria-label={sidebarOpen ? 'Hide Side Navigation' : 'Show Side Navigation'}
          aria-expanded={sidebarOpen}
        >
          <i className={`fas ${sidebarOpen ? 'fa-times' : 'fa-bars'} text-sm`}></i>
        </button>
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <i className="fas fa-store text-amber-600 text-sm"></i>
          <span className="font-display text-slate-900 font-semibold truncate max-w-[280px] sm:max-w-none text-[15px] tracking-tight">{companyName}</span>
        </div>
      </div>

      {/* Right: Fast Actions & Shortcuts */}
      <div className="flex items-center gap-3">
        {/* Quick POS Trigger */}
        <Link
          to="/pos"
          className="gold-btn text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm hover:shadow-md transition-all"
        >
          <i className="fas fa-bolt"></i>
          <span className="hidden sm:inline">POS Terminal</span>
          <kbd className="hidden md:inline-block bg-amber-800/30 text-white px-1.5 py-0.5 rounded text-[10px] font-mono">
            F2
          </kbd>
        </Link>

        {/* Quick Stock Adjustment */}
        {!isBillingUser && (
          <Link
            to="/inventory"
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <i className="fas fa-sliders-h text-amber-600"></i>
            <span className="hidden sm:inline">Stock Entry</span>
          </Link>
        )}

        {/* User Role Tag */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="font-semibold text-slate-800 truncate max-w-[150px]">
            {user?.name || 'Administrator'}
          </span>
          <span className="text-[10px] text-amber-800 font-semibold bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200">
            {user?.role_name || user?.role_slug || 'Super Admin'}
          </span>
        </div>

        {/* Sign Out Button */}
        <button
          onClick={logout}
          title="Sign Out"
          className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 border border-slate-200 flex items-center justify-center transition-colors text-xs"
        >
          <i className="fas fa-sign-out-alt"></i>
        </button>
      </div>
    </header>
  );
}

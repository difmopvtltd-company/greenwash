import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  Users,
  Receipt,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Settings,
  Image,
  Tag,
  ShieldCheck,
  Store,
  BarChart2,
  ClipboardList,
  Building2,
  Crown,
  FileText,
  ShieldAlert,
  Plus,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { UserRole } from '../types/hierarchy';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface NavItem {
  path: string;
  label: string;
  icon: React.ElementType;
}

const VENDOR_NAV: NavItem[] = [
  { path: '/dashboard', label: 'dashboard', icon: LayoutDashboard },
  { path: '/customers', label: 'customers', icon: Users },
  { path: '/services', label: 'categories', icon: LayoutGrid },
  { path: '/orders', label: 'orders', icon: Receipt },
  { path: '/pickups', label: 'scheduled_pickups', icon: CalendarClock },
  { path: '/offers', label: 'promotional_offers', icon: Image },
  { path: '/settings', label: 'settings', icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { path: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/admin/vendors', label: 'My Vendors', icon: Store },
  { path: '/customers', label: 'Customers', icon: Users },
  { path: '/admin/orders', label: 'History', icon: Receipt },
  { path: '/pickups', label: 'Scheduled Pickups', icon: CalendarClock },
  { path: '/admin/reports', label: 'Reports', icon: BarChart2 },
  { path: '/admin/deletion-requests', label: 'Deletion Requests', icon: ShieldAlert },
  { path: '/admin/hero-settings', label: 'Hero Section', icon: Sparkles },
];

const SUPER_ADMIN_NAV: NavItem[] = [
  { path: '/super-admin/dashboard', label: 'Dashboard', icon: Crown },
  { path: '/super-admin/admins', label: 'Admins', icon: ShieldCheck },
  { path: '/super-admin/vendors', label: 'All Vendors', icon: Building2 },
  { path: '/customers', label: 'Customers', icon: Users },
  { path: '/super-admin/orders', label: 'All Orders', icon: ClipboardList },
  { path: '/pickups', label: 'Scheduled Pickups', icon: CalendarClock },
  { path: '/super-admin/analytics', label: 'Analytics', icon: BarChart2 },
  { path: '/super-admin/audit-logs', label: 'Audit Logs', icon: FileText },
  { path: '/admin/hero-settings', label: 'Hero Section', icon: Sparkles },
  { path: '/super-admin/settings', label: 'Settings', icon: Settings },
  { path: '/admin/deletion-requests', label: 'Deletion Requests', icon: ShieldAlert },
];

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  super_admin: SUPER_ADMIN_NAV,
  admin: ADMIN_NAV,
  vendor: VENDOR_NAV,
  customer: [],
};

const ROLE_BADGE: Record<UserRole, { label: string; cls: string }> = {
  super_admin: { label: 'Super Admin', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  admin: { label: 'Admin', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  vendor: { label: 'Vendor', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  customer: { label: 'Customer', cls: 'bg-slate-50 text-slate-700 border-slate-200' },
};

export const DashboardLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { signOut, user, role, userProfile, isImpersonating, stopImpersonating } = useAuth();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const baseNavItems = role ? ROLE_NAV[role] : VENDOR_NAV;
  const navItems = [...baseNavItems];

  // Show branch dashboard and other vendor features for admins/super_admins
  if (role === 'admin' || role === 'super_admin') {
    navItems.push({
      path: '/dashboard',
      label: 'My Branch',
      icon: Store,
    });
    if (!baseNavItems.some(item => item.path === '/customers')) {
      navItems.push({
        path: '/customers',
        label: 'Branch Customers',
        icon: Users,
      });
    }
    navItems.push({
      path: '/services',
      label: 'Services',
      icon: LayoutGrid,
    });
    navItems.push({
      path: '/offers',
      label: 'Promotional Offers',
      icon: Image,
    });
    navItems.push({
      path: '/pricing-manager',
      label: 'Rate List Manager',
      icon: Tag,
    });
  }

  const badge = role ? ROLE_BADGE[role] : null;

  const getLabel = (item: NavItem) => {
    // For vendor nav use translation keys; for admin/super-admin use direct labels
    if (role === 'vendor') return t(item.label);
    return item.label;
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const homePath = role === 'super_admin'
    ? '/super-admin/dashboard'
    : role === 'admin'
      ? '/admin/dashboard'
      : '/dashboard';

  return (
    <div className="flex h-screen bg-slate-50">
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 transition-transform lg:static lg:block",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="p-4">
            <div
              className="cursor-pointer transition-transform active:scale-95"
              onClick={() => navigate(homePath)}
            >
              <img
                src="/assets/logo.jpeg"
                alt="Green Wash Co Logo"
                className="w-full h-auto max-h-24 object-contain"
              />
            </div>
          </div>

          {/* New Entry Button */}
          {(role === 'vendor' || isImpersonating) && (
            <div className="px-6 py-2">
              <button
                onClick={() => {
                  setIsSidebarOpen(false);
                  navigate('/orders?openEntry=true');
                }}
                className="w-full h-11 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-black flex items-center justify-center gap-2 active:scale-[0.98] transition-all text-xs uppercase tracking-widest shadow-lg shadow-primary-600/20"
              >
                <Plus size={16} className="stroke-[3]" />
                <span>{t('new_entry')}</span>
              </button>
            </div>
          )}

          {/* Nav */}
          <nav className="flex-1 px-4 space-y-1 overflow-y-auto pt-2">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setIsSidebarOpen(false)}
                className={({ isActive }) => cn(
                  "flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200",
                  "hover:bg-slate-50 hover:text-primary-600",
                  isActive
                    ? "bg-primary-50 text-primary-600 shadow-sm border-l-4 border-primary-600 rounded-l-none"
                    : "text-slate-600"
                )}
              >
                <item.icon size={18} />
                <span>{getLabel(item)}</span>
              </NavLink>
            ))}
          </nav>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100">
            <div className="mb-4 px-4 py-2 bg-slate-50 rounded-lg">
              <p className="text-xs text-slate-400 font-medium truncate uppercase tracking-wider">Signed in as</p>
              <p className="text-sm font-semibold text-slate-900 truncate">{user?.email}</p>
            </div>
            <button
              onClick={handleSignOut}
              className="flex w-full items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut size={18} />
              <span>{language === 'hi' ? 'लॉग आउट' : 'Log out'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shrink-0 z-10">
          <div className="flex items-center gap-4">
            <button
              className="lg:hidden p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
              onClick={() => setIsSidebarOpen(true)}
            >
              <Menu size={24} />
            </button>
            <div className="flex items-center gap-2">
              <h1 className="text-sm md:text-base font-extrabold text-slate-800 tracking-tight">
                Operational Overview
              </h1>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse hidden sm:inline-block" />
              <span className="text-[9px] font-black uppercase tracking-widest text-emerald-600 bg-emerald-50/50 px-2 py-0.5 rounded border border-emerald-100 hidden sm:inline-block">
                Live Ledger
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {badge && (
              <div className={cn(
                "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border shadow-sm",
                badge.cls
              )}>
                {badge.label}
                {userProfile?.name && <span className="ml-1 font-medium normal-case">· {userProfile.name}</span>}
              </div>
            )}
          </div>
        </header>

        {isImpersonating && (
          <div className="bg-amber-500 text-white px-6 py-2.5 text-sm font-bold flex justify-between items-center shrink-0 shadow-md z-20">
            <span className="flex items-center gap-2"><Store size={16} /> Impersonating Branch: {userProfile?.name}</span>
            <button
              onClick={() => {
                stopImpersonating();
                navigate('/admin/vendors');
              }}
              className="bg-amber-700 text-white px-4 py-1.5 rounded-lg text-xs hover:bg-amber-800 transition-colors flex items-center gap-2"
            >
              Exit to Admin
            </button>
          </div>
        )}

        <main className="flex-1 p-6 overflow-y-auto scroll-smooth">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CloudOff,
  FileCheck2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  PackageCheck,
  RefreshCw,
  Search,
  ShoppingCart,
  Sun,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getDefaultRouteForRole, type UserRole } from '@/lib/types';
import { useDukaSyncShell } from './DukaSyncShellProvider';
import { useTheme, type ThemeMode } from './ThemeProvider';

interface NavTab {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles?: UserRole[];
}

const NAV_ITEMS: NavTab[] = [
  {
    href: '/pos',
    label: 'POS REGISTER',
    icon: ShoppingCart,
    allowedRoles: ['OWNER', 'STORE_MANAGER', 'CASHIER', 'VAN_SALES'],
  },
  {
    href: '/inventory',
    label: 'STOCK & GRN',
    icon: PackageCheck,
    allowedRoles: ['OWNER', 'STORE_MANAGER', 'ACCOUNTANT'],
  },
  {
    href: '/conflicts',
    label: 'CONFLICTS',
    icon: AlertTriangle,
    allowedRoles: ['OWNER', 'STORE_MANAGER'],
  },
  {
    href: '/etims',
    label: 'KRA eTIMS',
    icon: FileCheck2,
    allowedRoles: ['OWNER', 'STORE_MANAGER', 'ACCOUNTANT'],
  },
  {
    href: '/team',
    label: 'TEAM & CATALOG',
    icon: Users,
    allowedRoles: ['OWNER', 'STORE_MANAGER'],
  },
];

export function CommandHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { themeMode, setThemeMode } = useTheme();
  const { user, organization, branches, logout } = useAuth();
  const {
    branchCode,
    setBranchCode,
    terminalCode,
    effectiveOffline,
    toggleOfflineSwitch,
    outboxCount,
    outboxBytes,
    isSyncing,
    triggerOutboxFlush,
    searchQuery,
    setSearchQuery,
    setOutboxDrawerOpen,
  } = useDukaSyncShell();

  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!item.allowedRoles || !user) return true;
    return item.allowedRoles.includes(user.role);
  });

  const handleLogoutClick = () => {
    if (outboxCount > 0) {
      setConfirmLogoutOpen(true);
      return;
    }
    logout();
    router.push('/login');
  };

  const handleConfirmLogout = (forceWithoutSync: boolean) => {
    if (!forceWithoutSync) {
      return;
    }
    setConfirmLogoutOpen(false);
    logout();
    router.push('/login');
  };

  const themeOptions: { mode: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { mode: 'system', label: 'SYS', icon: <Monitor className="h-3.5 w-3.5" /> },
    { mode: 'light', label: 'LGT', icon: <Sun className="h-3.5 w-3.5" /> },
    { mode: 'dark', label: 'DRK', icon: <Moon className="h-3.5 w-3.5" /> },
  ];

  return (
    <header className="sticky top-0 z-40 border-b-2 border-border-strong bg-surface-chassis text-[#F4F4F0]">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 lg:px-5">
        {/* Left: Brand Emblem + Org + Branch Selector + Role-Filtered Nav Tabs */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={getDefaultRouteForRole(user?.role)} className="flex items-center gap-2 rounded-[4px] px-1 py-0.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border-[1.5px] border-[#09090B] bg-brand-primary font-display text-sm font-bold tracking-wider text-[#09090B] shadow-[2px_2px_0px_#000000]">
              DS
            </span>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-[0.06em] text-[#F4F4F0]">
                <span className="max-w-[150px] truncate">{organization?.name ?? 'DUKASYNC'}</span>
                {organization?.is_demo && (
                  <span className="rounded-[2px] border border-brand-primary bg-brand-primary/20 px-1 py-0.5 font-mono-tabular text-[9px] text-brand-primary">
                    DEMO
                  </span>
                )}
              </div>
              <div className="font-mono-tabular text-[10px] tracking-wider text-[#A1A1AA]">
                {terminalCode} • {user?.full_name?.split(' ')[0] ?? 'Operator'} ({user?.role ?? 'USER'})
              </div>
            </div>
          </Link>

          {branches.length === 1 && (user?.assigned_branch_codes?.length ?? 0) === 1 ? (
            <div
              title="Branch locked to your staff assignment"
              className="flex h-8 items-center gap-1.5 rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B] px-2.5 font-mono-tabular text-xs font-semibold text-[#F4F4F0]"
            >
              <Lock className="h-3 w-3 text-brand-primary" />
              <span>
                {branches[0].code} ({branches[0].name})
              </span>
            </div>
          ) : (
            <select
              aria-label="Active Branch or Van"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              className="h-8 rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B] px-2 font-mono-tabular text-xs font-semibold text-[#F4F4F0]"
            >
              {branches.length === 0 ? (
                <option value="">LOADING BRANCHES...</option>
              ) : (
                branches.map((b) => (
                  <option key={b.id} value={b.code}>
                    {b.code} ({b.name})
                  </option>
                ))
              )}
            </select>
          )}

          <nav aria-label="Primary sections" className="flex flex-wrap items-center gap-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex h-8 items-center gap-1.5 rounded-[4px] border-[1.5px] px-2.5 font-display text-[11px] font-bold tracking-[0.06em] transition-colors ${
                    active
                      ? 'border-[#09090B] bg-brand-primary text-[#09090B] shadow-[2px_2px_0px_#000000]'
                      : 'border-[#3F3F46] bg-[#18181B] text-[#D4D4D8] hover:border-[#71717A] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Center/Right: Search + Network Kill-Switch + Outbox + Theme Rocker + Logout */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#A1A1AA]" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Scan barcode or SKU..."
              aria-label="Scan barcode or search SKU"
              className="h-8 w-40 rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B] pl-8 pr-12 font-mono-tabular text-xs text-[#F4F4F0] placeholder:text-[#71717A] sm:w-48"
            />
            <span className="pointer-events-none absolute right-1.5 rounded-[2px] border border-[#52525B] bg-[#27272A] px-1 py-0.5 font-mono-tabular text-[10px] text-[#A1A1AA]">
              Alt+K
            </span>
          </div>

          <button
            type="button"
            onClick={() => toggleOfflineSwitch()}
            aria-pressed={effectiveOffline}
            title="Toggle simulated internet blackout (Offline IndexedDB mode)"
            className={`flex h-8 items-center gap-1.5 rounded-[4px] border-[1.5px] px-2.5 font-mono-tabular text-xs font-semibold shadow-[2px_2px_0px_#000000] active:translate-x-[1px] active:translate-y-[1px] ${
              effectiveOffline
                ? 'border-[#FB923C] bg-[#431407] text-[#FB923C]'
                : 'border-[#4ADE80] bg-[#052E16] text-[#4ADE80]'
            }`}
          >
            {effectiveOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{effectiveOffline ? 'OFFLINE BLACKOUT' : 'ONLINE'}</span>
          </button>

          <div className="flex h-8 items-center overflow-hidden rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B]">
            <button
              type="button"
              onClick={() => setOutboxDrawerOpen(true)}
              className="flex h-full items-center gap-1.5 px-2.5 font-mono-tabular text-xs font-semibold text-[#F4F4F0] hover:bg-[#27272A]"
              title="Inspect local IndexedDB outbox queue"
            >
              <CloudOff className={`h-3.5 w-3.5 ${outboxCount > 0 ? 'text-[#FB923C]' : 'text-[#A1A1AA]'}`} />
              <span>OUTBOX: {outboxCount}</span>
              <span className="hidden text-[10px] text-[#A1A1AA] xl:inline">
                ({(outboxBytes / 1024).toFixed(1)}KB)
              </span>
            </button>
            <button
              type="button"
              onClick={() => void triggerOutboxFlush()}
              disabled={isSyncing || effectiveOffline || outboxCount === 0}
              className="flex h-full items-center gap-1 border-l border-[#52525B] bg-[#1D4ED8] px-2 font-display text-[10px] font-bold tracking-wider text-white hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:bg-[#27272A] disabled:text-[#71717A]"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>SYNC</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Appearance mode"
            className="flex h-8 items-center overflow-hidden rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B]"
          >
            {themeOptions.map((opt) => {
              const selected = themeMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => setThemeMode(opt.mode)}
                  aria-pressed={selected}
                  className={`flex h-full items-center gap-1 px-2 font-mono-tabular text-[11px] font-semibold transition-colors ${
                    selected
                      ? 'bg-brand-primary text-[#09090B]'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {opt.icon}
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleLogoutClick}
            title="Sign out of workspace"
            className="flex h-8 items-center gap-1 rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B] px-2.5 font-display text-[10px] font-bold tracking-wider text-[#F4F4F0] uppercase hover:border-[#F87171] hover:text-[#F87171]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden md:inline">EXIT</span>
          </button>
        </div>
      </div>

      {confirmLogoutOpen && (
        <div className="border-t border-[#FB923C]/50 bg-[#431407] px-4 py-2 text-xs text-[#FFEDD5]">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
            <span className="font-mono-tabular font-semibold">
              WARNING: {outboxCount} unsynced offline receipt(s) remain in this tenant&apos;s IndexedDB outbox. They will stay saved here when you return.
            </span>
            <div className="flex items-center gap-2">
              {!effectiveOffline && (
                <button
                  type="button"
                  onClick={async () => {
                    await triggerOutboxFlush();
                    setConfirmLogoutOpen(false);
                  }}
                  className="rounded-[3px] border border-[#09090B] bg-brand-primary px-2.5 py-1 font-display text-[10px] font-bold text-[#09090B]"
                >
                  SYNC OUTBOX NOW
                </button>
              )}
              <button
                type="button"
                onClick={() => handleConfirmLogout(true)}
                className="rounded-[3px] border border-[#F87171] bg-[#450A0A] px-2.5 py-1 font-display text-[10px] font-bold text-[#FCA5A5]"
              >
                SIGN OUT ANYWAY
              </button>
              <button
                type="button"
                onClick={() => setConfirmLogoutOpen(false)}
                className="rounded-[3px] border border-[#52525B] bg-[#18181B] px-2.5 py-1 font-display text-[10px] font-bold text-white"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {effectiveOffline && (
        <div className="border-t border-[#FB923C]/40 bg-[#431407] px-4 py-1 text-center font-mono-tabular text-[11px] font-semibold text-[#FFEDD5]">
          OFFLINE MODE ACTIVE — TENANT-ISOLATED INDEXEDDB STORE &amp; UUIDv7 OUTBOX ENABLED • ISSUING PROVISIONAL RECEIPTS UNTIL CONNECTIVITY RETURNS
        </div>
      )}
    </header>
  );
}

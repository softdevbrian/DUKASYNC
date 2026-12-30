'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Monitor, Moon, Sun } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { useTheme, type ThemeMode } from '@/components/layout/ThemeProvider';

export function AuthHeader({ showLandingLinks = true }: { showLandingLinks?: boolean }) {
  const { themeMode, setThemeMode } = useTheme();
  const { isAuthenticated, organization } = useAuth();

  const themeOptions: { mode: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { mode: 'system', label: 'SYS', icon: <Monitor className="h-3.5 w-3.5" /> },
    { mode: 'light', label: 'LGT', icon: <Sun className="h-3.5 w-3.5" /> },
    { mode: 'dark', label: 'DRK', icon: <Moon className="h-3.5 w-3.5" /> },
  ];

  return (
    <header className="sticky top-0 z-40 border-b-2 border-border-strong bg-surface-chassis text-[#F4F4F0]">
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-[4px] py-0.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[4px] border-[1.5px] border-[#09090B] bg-brand-primary font-display text-sm font-bold tracking-wider text-[#09090B] shadow-[2px_2px_0px_#000000]">
            DS
          </span>
          <div className="leading-tight">
            <div className="font-display text-sm font-bold tracking-[0.08em] text-[#F4F4F0]">
              DUKASYNC
            </div>
            <div className="font-mono-tabular text-[10px] tracking-wider text-[#A1A1AA]">
              OFFLINE POS • VAN-SALES • KRA eTIMS
            </div>
          </div>
        </Link>

        {showLandingLinks && (
          <nav className="hidden items-center gap-5 font-display text-xs font-bold tracking-[0.06em] text-[#D4D4D8] uppercase md:flex">
            <a href="#capabilities" className="hover:text-brand-primary">
              Capabilities
            </a>
            <a href="#resilience" className="hover:text-brand-primary">
              Offline Engine
            </a>
            <a href="#compliance" className="hover:text-brand-primary">
              KRA eTIMS
            </a>
          </nav>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 3-Way Appearance Toggle */}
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

          {isAuthenticated ? (
            <Link
              href="/pos"
              className="keycap-btn flex h-8 items-center gap-1.5 border-[#09090B] bg-brand-primary px-3.5 font-display text-xs font-bold tracking-[0.06em] text-[#09090B] uppercase"
            >
              <span>OPEN {organization?.name?.split(' ')[0] ?? 'POS'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <>
              <Link
                href="/signup"
                className="hidden h-8 items-center rounded-[4px] border border-[#52525B] bg-[#18181B] px-3 font-display text-[11px] font-bold tracking-[0.06em] text-[#F4F4F0] uppercase hover:border-brand-primary sm:flex"
              >
                REGISTER DUKA
              </Link>
              <Link
                href="/login"
                className="keycap-btn flex h-8 items-center gap-1.5 border-[#09090B] bg-brand-primary px-3.5 font-display text-xs font-bold tracking-[0.06em] text-[#09090B] uppercase"
              >
                <span>GET STARTED</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

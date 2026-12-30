'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  MailCheck,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { AuthHeader } from '@/components/layout/AuthHeader';
import { ApiError, loginWithDemo, loginWithEmail, resendVerificationApi } from '@/lib/api';
import { getDefaultRouteForRole, type DemoPersona, type DemoPersonaKey } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const { user, isAuthenticated, demoLoginEnabled, demoPersonas, setSession } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(getDefaultRouteForRole(user?.role));
    }
  }, [isAuthenticated, user?.role, router]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    setErrorMsg(null);
    setUnverifiedEmail(null);
    setStatusNote(null);
    setBusyAction('login');

    try {
      const session = await loginWithEmail(email.trim(), password);
      setSession(session);
      router.push(getDefaultRouteForRole(session.user.role));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(err.email || email.trim());
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResendAndVerify = async () => {
    if (!unverifiedEmail) return;
    setBusyAction('resend');
    try {
      const res = await resendVerificationApi(unverifiedEmail);
      setStatusNote(res.message);
      router.push(`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to resend verification email.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDemoLogin = async (persona: DemoPersonaKey) => {
    if (busyAction || !demoLoginEnabled) return;
    setErrorMsg(null);
    setBusyAction(`demo-${persona}`);
    try {
      const session = await loginWithDemo(persona);
      setSession(session);
      router.push(getDefaultRouteForRole(session.user.role));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo login unavailable.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks={false} />

      <main className="mx-auto max-w-[1120px] px-4 py-10 lg:px-6">
        <div
          className={
            demoLoginEnabled
              ? 'grid items-start gap-6 lg:grid-cols-12'
              : 'mx-auto max-w-md'
          }
        >
          {/* Left Column: Standard Email & Password Login */}
          <section
            className={`keycap-card bg-surface p-6 ${
              demoLoginEnabled ? 'lg:col-span-7' : ''
            }`}
          >
            <div className="flex items-center gap-2 border-b border-border-subtle pb-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border-strong bg-brand-primary text-on-brand">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <h1 className="font-display text-lg font-bold tracking-[0.04em] uppercase">
                  SIGN IN TO YOUR WORKSPACE
                </h1>
                <p className="text-xs text-text-secondary">
                  Access your isolated store branches, offline POS counter, and KRA eTIMS ledger.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-4 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
                <div className="font-semibold">{errorMsg}</div>
                {unverifiedEmail && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResendAndVerify()}
                      disabled={busyAction !== null}
                      className="rounded-[3px] border border-border-strong bg-brand-primary px-2.5 py-1 font-display text-[10px] font-bold text-on-brand uppercase"
                    >
                      RESEND OTP &amp; VERIFY EMAIL
                    </button>
                    <Link
                      href={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`}
                      className="font-mono-tabular underline"
                    >
                      Already have your 6-digit code?
                    </Link>
                  </div>
                )}
              </div>
            )}

            {statusNote && (
              <div className="mt-4 rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-3 text-xs font-medium text-etims-signed-fg">
                {statusNote}
              </div>
            )}

            <form onSubmit={(e) => void handleEmailLogin(e)} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block font-display text-[11px] font-bold tracking-[0.06em] text-text-secondary uppercase"
                >
                  Work Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourduka.co.ke"
                  className="mt-1.5 h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block font-display text-[11px] font-bold tracking-[0.06em] text-text-secondary uppercase"
                  >
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="font-mono-tabular text-[11px] font-semibold text-brand-secondary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-primary"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busyAction !== null}
                className="keycap-btn flex w-full items-center justify-center gap-2 bg-brand-primary px-4 py-3 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase disabled:opacity-50"
              >
                <span>{busyAction === 'login' ? 'SIGNING IN...' : 'SIGN IN TO POS'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4 text-xs">
              <span className="text-text-secondary">New business or multi-branch depot?</span>
              <Link
                href="/signup"
                className="font-display font-bold tracking-wider text-brand-secondary uppercase hover:underline"
              >
                CREATE BUSINESS ACCOUNT →
              </Link>
            </div>
          </section>

          {/* Right Column: Conditional Demo Login (Controlled by Django settings.ENABLE_DEMO_LOGIN) */}
          {demoLoginEnabled && (
            <aside
              aria-label="Live Demo Workspace Login"
              className="keycap-card bg-surface-chassis p-6 text-[#F4F4F0] lg:col-span-5"
            >
              <div className="flex items-center gap-2.5 border-b border-[#3F3F46] pb-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-[#09090B] bg-brand-primary text-[#09090B]">
                  <FlaskConical className="h-4 w-4" />
                </span>
                <div>
                  <div className="font-mono-tabular text-[10px] tracking-wider text-brand-primary uppercase">
                    SANDBOX ENABLED IN SETTINGS
                  </div>
                  <h2 className="font-display text-base font-bold tracking-[0.04em] uppercase">
                    KIAMBU BUILDERS HARDWARE DEMO
                  </h2>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#D4D4D8]">
                Jump directly into our <strong>Kiambu Builders Hardware &amp; Field Van KBZ 419T</strong> workspace across all 5 RBAC roles—complete with 7 SKUs (incl. Rate Z Solar Battery), branch-to-van transfers, M-Pesa STK, KRA eTIMS CU tickets, and offline conflict testing.
              </p>

              <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-0.5">
                {(demoPersonas.length > 0
                  ? demoPersonas
                  : ([
                      {
                        persona: 'owner',
                        label: 'Demo Business Owner',
                        full_name: 'Samuel Kariuki',
                        role: 'OWNER',
                        email: 'owner@dukasync.example',
                        description:
                          'All branches: full control of POS, GRN, Transfers, Conflicts, eTIMS & Team.',
                      },
                      {
                        persona: 'manager',
                        label: 'Demo Store Manager',
                        full_name: 'Grace Mwangi',
                        role: 'STORE_MANAGER',
                        email: 'manager@dukasync.example',
                        description:
                          'All branches: POS Register, GRN Receiving, Van Transfers, Conflicts, eTIMS & Team.',
                      },
                      {
                        persona: 'cashier',
                        label: 'Demo POS Cashier',
                        full_name: 'Mercy Wanjiku',
                        role: 'CASHIER',
                        email: 'cashier@dukasync.example',
                        description:
                          'Counter POS & Receipts locked to MAIN-01 (no backoffice or van access).',
                      },
                      {
                        persona: 'van_sales',
                        label: 'Demo Van-Sales Rep',
                        full_name: 'Peter Njoroge',
                        role: 'VAN_SALES',
                        email: 'van@dukasync.example',
                        description:
                          'Field van POS & Route Manifest locked to VAN-KBZ419T.',
                      },
                      {
                        persona: 'accountant',
                        label: 'Demo Accountant',
                        full_name: 'David Ochieng',
                        role: 'ACCOUNTANT',
                        email: 'accountant@dukasync.example',
                        description:
                          'Web-only read-only KRA eTIMS VAT console, stock & audit ledger (all branches).',
                      },
                    ] as DemoPersona[])
                ).map((item) => {
                  const isPrimary = item.persona === 'owner' || item.persona === 'manager';
                  const buttonLabel = item.persona.replaceAll('_', ' ').toUpperCase();
                  return (
                    <div
                      key={item.persona}
                      className="rounded-[4px] border border-[#3F3F46] bg-[#18181B] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold tracking-wider text-white uppercase">
                          {item.label}
                        </span>
                        <span className="rounded-[2px] border border-brand-primary/50 bg-brand-primary/15 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-brand-primary">
                          {item.role}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[11px] text-[#A1A1AA]">
                        {item.full_name} • {item.email}
                      </div>
                      <p className="mt-1 text-[11px] text-[#D4D4D8]">{item.description}</p>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleDemoLogin(item.persona)}
                        className={`keycap-btn mt-2.5 flex w-full items-center justify-center gap-1.5 px-3 py-1.5 font-display text-[11px] font-bold tracking-[0.06em] uppercase disabled:opacity-50 ${
                          isPrimary
                            ? 'border-[#09090B] bg-brand-primary text-[#09090B]'
                            : 'border-[#52525B] bg-[#27272A] text-white hover:border-brand-primary'
                        }`}
                      >
                        {isPrimary ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {busyAction === `demo-${item.persona}`
                            ? 'LAUNCHING DEMO...'
                            : `ENTER AS ${buttonLabel}`}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-[4px] border border-[#3F3F46] bg-[#141417] px-3 py-2 font-mono-tabular text-[10px] text-[#A1A1AA]">
                <MailCheck className="h-3.5 w-3.5 shrink-0 text-etims-signed-fg" />
                <span>
                  Demo data is strictly isolated from real registered business organizations.
                </span>
              </div>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}

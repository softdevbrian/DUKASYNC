'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { AuthHeader } from '@/components/layout/AuthHeader';
import { acceptInviteApi } from '@/lib/api';
import { getDefaultRouteForRole } from '@/lib/types';

function AcceptInviteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession } = useAuth();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [offlinePin, setOfflinePin] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const session = await acceptInviteApi({
        token,
        password,
        phone: phone.trim(),
        offline_pin: offlinePin.trim() || undefined,
      });
      setSession(session);
      router.replace(getDefaultRouteForRole(session.user.role));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to accept invitation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <section className="keycap-card bg-surface p-6">
        <div className="flex items-center gap-2.5 border-b border-border-subtle pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border-strong bg-brand-primary text-on-brand">
            <UserPlus className="h-4 w-4" />
          </span>
          <div>
            <h1 className="font-display text-base font-bold uppercase">ACCEPT TEAM INVITATION</h1>
            <p className="text-xs text-text-secondary">
              Set your staff password and optional 4-digit offline cashier PIN to enter your store workspace.
            </p>
          </div>
        </div>

        {!token ? (
          <div className="mt-4 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
            Invalid or missing invitation token in URL.
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            {errorMsg && (
              <div className="rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
                {errorMsg}
              </div>
            )}

            <div>
              <label
                htmlFor="invite-password"
                className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase"
              >
                Password (min 8 chars)
              </label>
              <div className="relative mt-1">
                <input
                  id="invite-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 pr-10 text-xs"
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Phone (Optional)
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+2547..."
                  className="mt-1 h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 font-mono-tabular text-xs"
                />
              </div>
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  4-Digit Offline PIN
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={offlinePin}
                  onChange={(e) => setOfflinePin(e.target.value.replace(/\D/g, ''))}
                  placeholder="1234"
                  className="mt-1 h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 font-mono-tabular text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="keycap-btn w-full bg-brand-primary px-4 py-3 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase disabled:opacity-50"
            >
              {busy ? 'ACTIVATING ACCOUNT...' : 'ACTIVATE & ENTER POS'}
            </button>
          </form>
        )}

        <div className="mt-5 border-t border-border-subtle pt-4 text-right text-xs">
          <Link href="/login" className="font-mono-tabular font-semibold text-brand-secondary hover:underline">
            Back to Sign In →
          </Link>
        </div>
      </section>
    </main>
  );
}

export default function AcceptInvitePage() {
  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks={false} />
      <Suspense fallback={<div className="p-8 text-center font-mono-tabular text-xs">Loading invitation...</div>}>
        <AcceptInviteInner />
      </Suspense>
    </div>
  );
}

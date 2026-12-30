'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { AuthHeader } from '@/components/layout/AuthHeader';
import { requestPasswordResetApi } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await requestPasswordResetApi(email.trim());
      setDoneMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks={false} />

      <main className="mx-auto max-w-md px-4 py-12">
        <section className="keycap-card bg-surface p-6">
          <div className="flex items-center gap-2.5 border-b border-border-subtle pb-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border-strong bg-brand-primary text-on-brand">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h1 className="font-display text-base font-bold uppercase">PASSWORD RECOVERY</h1>
              <p className="text-xs text-text-secondary">
                We will email a reset link via Brevo SMTP if your account exists.
              </p>
            </div>
          </div>

          {doneMsg && (
            <div className="mt-4 rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-3 text-xs text-etims-signed-fg">
              {doneMsg}
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
              {errorMsg}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                Registered Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@yourduka.co.ke"
                className="mt-1 h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="keycap-btn w-full bg-brand-primary px-4 py-3 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase disabled:opacity-50"
            >
              {busy ? 'SENDING RESET EMAIL...' : 'SEND RESET LINK'}
            </button>
          </form>

          <div className="mt-5 border-t border-border-subtle pt-4 text-right text-xs">
            <Link href="/login" className="font-mono-tabular font-semibold text-brand-secondary hover:underline">
              Back to Sign In →
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

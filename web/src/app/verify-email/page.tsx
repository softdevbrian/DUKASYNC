'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { AuthHeader } from '@/components/layout/AuthHeader';
import { resendVerificationApi, verifyEmailApi } from '@/lib/api';
import { getDefaultRouteForRole } from '@/lib/types';

function VerifyEmailInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession } = useAuth();

  const tokenParam = searchParams.get('token') || '';
  const initialEmail = searchParams.get('email') || '';
  const initialMsg = searchParams.get('msg') || '';

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(initialMsg || null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const verifyByToken = useCallback(
    async (tok: string) => {
      setBusy(true);
      setErrorMsg(null);
      try {
        const session = await verifyEmailApi({ token: tok });
        setSession(session);
        setStatusMsg('Email verified! Entering workspace...');
        router.replace(getDefaultRouteForRole(session.user.role));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Verification link invalid or expired.');
      } finally {
        setBusy(false);
      }
    },
    [router, setSession]
  );

  useEffect(() => {
    if (tokenParam) {
      void verifyByToken(tokenParam);
    }
  }, [tokenParam, verifyByToken]);

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const session = await verifyEmailApi({ email: email.trim(), code: code.trim() });
      setSession(session);
      router.replace(getDefaultRouteForRole(session.user.role));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await resendVerificationApi(email.trim());
      setStatusMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to resend verification code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <section className="keycap-card bg-surface p-6">
        <div className="flex items-center gap-2.5 border-b border-border-subtle pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border-strong bg-brand-primary text-on-brand">
            <MailCheck className="h-4 w-4" />
          </span>
          <div>
            <h1 className="font-display text-base font-bold tracking-[0.04em] uppercase">
              VERIFY YOUR EMAIL ADDRESS
            </h1>
            <p className="text-xs text-text-secondary">
              Enter the 6-digit code sent via Brevo SMTP to activate your organization.
            </p>
          </div>
        </div>

        {statusMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-3 text-xs text-etims-signed-fg">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs font-semibold text-status-void-fg">
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleOtpSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
              Account Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@yourduka.co.ke"
              className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
            />
          </div>

          <div>
            <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
              6-Digit Verification Code
            </label>
            <input
              type="text"
              required
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="mt-1 h-11 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-center font-mono-tabular text-lg font-bold tracking-[0.35em]"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="keycap-btn w-full bg-brand-primary px-4 py-3 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase disabled:opacity-50"
          >
            {busy ? 'VERIFYING...' : 'VERIFY CODE & OPEN POS'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4 text-xs">
          <button
            type="button"
            disabled={busy || !email.trim()}
            onClick={() => void handleResend()}
            className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-brand-secondary hover:underline disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Resend Verification Code</span>
          </button>
          <Link href="/login" className="font-mono-tabular text-text-secondary hover:underline">
            Back to Login
          </Link>
        </div>
      </section>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks={false} />
      <Suspense fallback={<div className="p-8 text-center font-mono-tabular text-xs">Loading verification view...</div>}>
        <VerifyEmailInner />
      </Suspense>
    </div>
  );
}

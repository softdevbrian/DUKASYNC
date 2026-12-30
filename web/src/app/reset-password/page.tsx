'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { AuthHeader } from '@/components/layout/AuthHeader';
import { confirmPasswordResetApi } from '@/lib/api';

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const uid = searchParams.get('uid') || '';
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await confirmPasswordResetApi({
        uid,
        token,
        new_password: newPassword,
      });
      setDoneMsg(res.message);
      setTimeout(() => router.push('/login'), 1500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <section className="keycap-card bg-surface p-6">
        <div className="flex items-center gap-2.5 border-b border-border-subtle pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border-strong bg-brand-primary text-on-brand">
            <KeyRound className="h-4 w-4" />
          </span>
          <div>
            <h1 className="font-display text-base font-bold uppercase">SET NEW PASSWORD</h1>
            <p className="text-xs text-text-secondary">
              Choose a new password for your DukaSync account.
            </p>
          </div>
        </div>

        {!uid || !token ? (
          <div className="mt-4 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
            Missing reset link parameters. Please request a fresh reset link.
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            {doneMsg && (
              <div className="rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-3 text-xs text-etims-signed-fg">
                {doneMsg}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs text-status-void-fg">
                {errorMsg}
              </div>
            )}

            <div>
              <label
                htmlFor="reset-new-password"
                className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase"
              >
                New Password (min 8 chars)
              </label>
              <div className="relative mt-1">
                <input
                  id="reset-new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 pr-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-primary"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase"
              >
                Confirm New Password
              </label>
              <div className="relative mt-1">
                <input
                  id="reset-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-10 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 pr-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-primary"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="keycap-btn w-full bg-brand-primary px-4 py-3 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase disabled:opacity-50"
            >
              {busy ? 'UPDATING PASSWORD...' : 'UPDATE PASSWORD'}
            </button>
          </form>
        )}

        <div className="mt-5 border-t border-border-subtle pt-4 text-right text-xs">
          <Link href="/login" className="font-mono-tabular font-semibold text-brand-secondary hover:underline">
            Return to Login →
          </Link>
        </div>
      </section>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks={false} />
      <Suspense fallback={<div className="p-8 text-center font-mono-tabular text-xs">Loading password reset...</div>}>
        <ResetPasswordInner />
      </Suspense>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2 } from 'lucide-react';
import { AuthHeader } from '@/components/layout/AuthHeader';
import { registerBusiness } from '@/lib/api';

export default function SignupPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [kraPin, setKraPin] = useState('');
  const [branchName, setBranchName] = useState('Main Store');
  const [mpesaTill, setMpesaTill] = useState('800100');
  const [seedStarterCatalog, setSeedStarterCatalog] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setBusy(true);

    try {
      const res = await registerBusiness({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        business_name: businessName.trim(),
        kra_pin: kraPin.trim(),
        branch_name: branchName.trim() || 'Main Store',
        mpesa_till_number: mpesaTill.trim() || '800100',
        seed_starter_catalog: seedStarterCatalog,
      });
      router.push(
        `/verify-email?email=${encodeURIComponent(res.email)}&msg=${encodeURIComponent(res.message)}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks={false} />

      <main className="mx-auto max-w-2xl px-4 py-8 lg:px-6">
        <section className="keycap-card bg-surface p-6">
          <div className="flex items-center gap-2.5 border-b border-border-subtle pb-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-border-strong bg-brand-primary text-on-brand">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <h1 className="font-display text-lg font-bold tracking-[0.04em] uppercase">
                REGISTER YOUR BUSINESS WORKSPACE
              </h1>
              <p className="text-xs text-text-secondary">
                Provisions an isolated multi-tenant store, branch register, and sends a Brevo OTP code to verify your email.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-[4px] border border-status-void-fg bg-status-void-bg p-3 text-xs font-semibold text-status-void-fg">
              {errorMsg}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Owner Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Wanjiku"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
                />
              </div>
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Work Email (OTP sent here)
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane@thikatimber.co.ke"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create strong password"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
                />
              </div>
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Phone Number (Optional)
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254712345678"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 font-mono-tabular text-xs"
                />
              </div>
            </div>

            <div className="border-t border-border-subtle pt-4">
              <div className="font-mono-tabular text-[11px] font-semibold text-brand-primary uppercase">
                STORE &amp; FISCAL DETAILS
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Business / Duka Name
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Thika Timber & Builders Ltd"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
                />
              </div>
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  Main Branch Name
                </label>
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="Thika Town Depot"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  KRA PIN (Optional)
                </label>
                <input
                  type="text"
                  value={kraPin}
                  onChange={(e) => setKraPin(e.target.value)}
                  placeholder="P051..."
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 font-mono-tabular text-xs uppercase"
                />
              </div>
              <div>
                <label className="block font-display text-[11px] font-bold tracking-wider text-text-secondary uppercase">
                  M-Pesa Till / Paybill
                </label>
                <input
                  type="text"
                  value={mpesaTill}
                  onChange={(e) => setMpesaTill(e.target.value)}
                  placeholder="800100"
                  className="mt-1 h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-3 font-mono-tabular text-xs"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-[4px] border border-border-subtle bg-surface-elevated p-3 text-xs">
              <input
                type="checkbox"
                checked={seedStarterCatalog}
                onChange={(e) => setSeedStarterCatalog(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Optional: Include 5 sample hardware SKUs</strong> (Cement, Paint, Electrical Cable, PPR Pipe, Steel Bar) to test POS checkout right away. Leave unchecked to start with an empty inventory.
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="keycap-btn flex w-full items-center justify-center gap-2 bg-brand-primary px-4 py-3 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase disabled:opacity-50"
            >
              <span>{busy ? 'CREATING TENANT WORKSPACE...' : 'CREATE ACCOUNT & SEND VERIFICATION CODE'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-border-subtle pt-4 text-xs">
            <span className="text-text-secondary">Already registered?</span>
            <Link
              href="/login"
              className="font-display font-bold tracking-wider text-brand-secondary uppercase hover:underline"
            >
              SIGN IN INSTEAD →
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

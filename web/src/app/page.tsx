'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  Lock,
  Smartphone,
  Truck,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthProvider';
import { AuthHeader } from '@/components/layout/AuthHeader';

export default function LandingPage() {
  const { isAuthenticated, demoLoginEnabled } = useAuth();
  const apkDownloadUrl =
    process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL ?? '/downloads/DukaSync-POS.apk';

  const capabilities = [
    {
      icon: WifiOff,
      accent: 'bg-brand-primary text-on-brand',
      tag: 'INDEXEDDB + SQLITE WAL',
      title: 'Zero Downtime During Fiber Blackouts',
      description:
        'Cashiers ring up hardware, paint, and bulk materials in milliseconds using local IndexedDB & Flutter SQLite storage—issuing provisional thermal tickets even with zero Safaricom 4G.',
    },
    {
      icon: AlertTriangle,
      accent: 'bg-brand-secondary text-white',
      tag: 'UUIDv7 + ROW LOCKING',
      title: 'Multi-Device Oversell Conflict Workbench',
      description:
        'When two offline tablets oversell the same roll of 2.5mm cable, DukaSync never discards cash revenue. Both sales commit atomically and flag a traceable StockConflictIncident.',
    },
    {
      icon: FileCheck2,
      accent: 'bg-etims-signed-bg text-etims-signed-fg',
      tag: 'KRA eTIMS OSCU + VAT 16%',
      title: '4-Tier VAT Breakdown & Signed QR Tape',
      description:
        'Supports standard Rate A (16%), Fuel Rate E (8%), Solar Zero-Rated (Z), and Exempt (X) items—Upgrading provisional tickets cleanly with CU invoice numbers & QR verification.',
    },
    {
      icon: Truck,
      accent: 'bg-offline-queued-bg text-offline-queued-fg',
      tag: 'MULTI-TENANT + VAN SALES',
      title: 'Branches, Rural Delivery Vans & Staff RBAC',
      description:
        'Each registered hardware business gets isolated branches, mobile van units, team invitations via Brevo SMTP, append-only StockMovements, and inbound supplier GRNs.',
    },
  ];

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <AuthHeader showLandingLinks />

      <main className="mx-auto max-w-[1320px] px-4 py-8 lg:px-6 lg:py-12">
        {/* HERO SECTION */}
        <section className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-[2px] border border-border-strong bg-surface px-3 py-1 font-mono-tabular text-[11px] font-semibold tracking-wider text-text-secondary uppercase">
              <span className="h-2 w-2 rounded-full bg-etims-signed-fg" />
              <span>MULTI-TENANT OFFLINE RETAIL POS &amp; INVENTORY LEDGER</span>
            </div>

            <h1 className="font-display text-3xl leading-[1.08] font-bold tracking-tight uppercase sm:text-5xl">
              POS THAT NEVER STOPS WHEN THE <span className="text-brand-primary">FIBER DROPS</span>.
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-text-secondary sm:text-base">
              Built for busy hardware depots, building-material yards, wholesale distributors, and rural delivery vans. DukaSync unifies <strong>Next.js 15 counter terminals</strong>, <strong>Flutter field tablets</strong>, <strong>M-Pesa Daraja 3.0</strong>, and <strong>KRA eTIMS OSCU receipts</strong> inside an auditable append-only stock ledger.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={isAuthenticated ? '/pos' : '/login'}
                className="keycap-btn inline-flex items-center gap-2 bg-brand-primary px-6 py-3.5 font-display text-xs font-bold tracking-[0.08em] text-on-brand uppercase"
              >
                <span>{isAuthenticated ? 'OPEN POS WORKSPACE' : 'GET STARTED'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              {!isAuthenticated && (
                <Link
                  href="/signup"
                  className="keycap-btn inline-flex items-center gap-2 bg-surface px-5 py-3.5 font-display text-xs font-bold tracking-[0.08em] text-text-primary uppercase hover:bg-surface-elevated"
                >
                  <span>CREATE BUSINESS ACCOUNT</span>
                </Link>
              )}

              <a
                href={apkDownloadUrl}
                download="DukaSync-POS.apk"
                className="keycap-btn inline-flex items-center gap-2 bg-surface-elevated px-5 py-3.5 font-display text-xs font-bold tracking-[0.08em] text-text-primary uppercase hover:border-brand-primary"
              >
                <Download className="h-4 w-4 text-brand-primary" />
                <span>DOWNLOAD APK (ANDROID)</span>
              </a>

              {demoLoginEnabled && !isAuthenticated && (
                <Link
                  href="/login"
                  className="font-mono-tabular text-xs font-semibold text-brand-secondary underline-offset-4 hover:underline"
                >
                  Interactive Demo Sandbox available on Login →
                </Link>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
              <div className="rounded-[4px] border border-border-subtle bg-surface p-3">
                <div className="font-mono-tabular text-lg font-bold text-text-primary">UUIDv7</div>
                <div className="text-[11px] text-text-secondary">
                  Idempotent batch replay without double deductions
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface p-3">
                <div className="font-mono-tabular text-lg font-bold text-text-primary">4-Tier VAT</div>
                <div className="text-[11px] text-text-secondary">
                  Point-in-time Kenyan tax snapshots per line
                </div>
              </div>
              <div className="col-span-2 rounded-[4px] border border-border-subtle bg-surface p-3 sm:col-span-1">
                <div className="font-mono-tabular text-lg font-bold text-text-primary">Multi-Tenant</div>
                <div className="text-[11px] text-text-secondary">
                  Isolated orgs, RBAC &amp; Brevo verified invites
                </div>
              </div>
            </div>
          </div>

          {/* Right Hero Visual: Industrial Thermal Receipt + Telemetry Chassis Mockup */}
          <div className="lg:col-span-5">
            <div className="keycap-card overflow-hidden bg-surface-chassis p-4 text-[#F4F4F0]">
              <div className="flex items-center justify-between border-b border-[#3F3F46] pb-3 font-mono-tabular text-[11px]">
                <span className="flex items-center gap-1.5 text-brand-primary">
                  <Database className="h-3.5 w-3.5" />
                  <span>WRITE-AHEAD OUTBOX PIPELINE</span>
                </span>
                <span className="rounded-[2px] border border-[#4ADE80]/40 bg-[#052E16] px-2 py-0.5 text-[10px] text-[#4ADE80]">
                  OSCU VERIFIED
                </span>
              </div>

              <div className="mx-auto mt-4 max-w-[360px] text-[#09090B] dark:text-[#F4F4F0]">
                <div className="receipt-zigzag-top" />
                <div className="border-x-[1.5px] border-border-strong bg-surface-receipt p-4 font-mono-tabular text-xs text-text-primary">
                  <div className="flex items-center justify-between border-b border-dashed border-border-subtle pb-2">
                    <span className="font-display font-bold uppercase">DUKASYNC HARDWARE</span>
                    <span className="rounded-[2px] border border-etims-signed-fg bg-etims-signed-bg px-1.5 py-0.5 text-[10px] font-bold text-etims-signed-fg">
                      eTIMS SIGNED
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-[11px] text-text-secondary">
                    <div>CU INV: CU-INV-2026-008481</div>
                    <div>M-PESA: SJK8910A2B • TILL 849210</div>
                  </div>
                  <div className="mt-3 space-y-1 border-y border-dashed border-border-subtle py-2 text-[11px]">
                    <div className="flex justify-between">
                      <span>4x Simba Cement 32.5R</span>
                      <span className="font-semibold">KSh 3,000.00</span>
                    </div>
                    <div className="flex justify-between">
                      <span>1x Crown Vinyl Matt 4L</span>
                      <span className="font-semibold">KSh 1,500.00</span>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs font-bold">
                    <span>GRAND TOTAL (INCL. VAT 16%)</span>
                    <span className="text-sm text-brand-primary">KSh 4,500.00</span>
                  </div>
                </div>
                <div className="receipt-zigzag-bottom" />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 font-mono-tabular text-[10px] text-[#D4D4D8]">
                <div className="rounded-[3px] border border-[#3F3F46] bg-[#18181B] px-2.5 py-2">
                  <div className="text-[#A1A1AA]">WEB REGISTER</div>
                  <div className="mt-0.5 font-semibold text-white">Next.js 15 + IndexedDB</div>
                </div>
                <div className="rounded-[3px] border border-[#3F3F46] bg-[#18181B] px-2.5 py-2">
                  <div className="text-[#A1A1AA]">VAN COMPANION</div>
                  <div className="mt-0.5 font-semibold text-white">Flutter 3 + SQLite WAL</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CAPABILITIES GRID */}
        <section id="capabilities" className="mt-14 scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-border-strong pb-3">
            <div>
              <div className="font-mono-tabular text-[11px] font-semibold tracking-wider text-brand-primary uppercase">
                OPERATIONAL ARCHITECTURE
              </div>
              <h2 className="font-display text-2xl font-bold uppercase">
                BUILT FOR HIGH-THROUGHPUT COUNTERS &amp; FIELD ROUTES
              </h2>
            </div>
            <Link
              href="/login"
              className="font-display text-xs font-bold tracking-wider text-brand-secondary uppercase hover:underline"
            >
              Launch Workspace →
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <article key={cap.tag} className="keycap-card bg-surface p-5">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-[4px] border-[1.5px] border-border-strong ${cap.accent}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="font-mono-tabular text-[11px] font-semibold tracking-wider text-text-muted">
                      {cap.tag}
                    </span>
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold uppercase">
                    {cap.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-text-secondary sm:text-sm">
                    {cap.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* OFFLINE RESILIENCE PIPELINE */}
        <section id="resilience" className="mt-14 scroll-mt-24 keycap-card bg-surface p-6">
          <div className="font-mono-tabular text-[11px] font-semibold tracking-wider text-brand-primary uppercase">
            3-STAGE SYNC GUARANTEE
          </div>
          <h2 className="mt-1 font-display text-xl font-bold uppercase">
            HOW EVERY SHILLING &amp; BAG OF CEMENT STAYS ACCOUNTED FOR
          </h2>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-4">
              <div className="font-mono-tabular text-xs font-bold text-brand-primary">
                STEP 01 • LOCAL COMMIT
              </div>
              <div className="mt-1 font-display text-sm font-bold uppercase">
                Write-Ahead Outbox
              </div>
              <p className="mt-1.5 text-xs text-text-secondary">
                Cashier checkout saves an RFC 9562 UUIDv7 receipt to IndexedDB / SQLite immediately and decrements local branch stock without waiting on mobile data.
              </p>
            </div>
            <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-4">
              <div className="font-mono-tabular text-xs font-bold text-brand-secondary">
                STEP 02 • DETERMINISTIC REPLAY
              </div>
              <div className="mt-1 font-display text-sm font-bold uppercase">
                Idempotent Sync + Conflict Check
              </div>
              <p className="mt-1.5 text-xs text-text-secondary">
                When signal returns, Django acquires sorted row locks on inventory, prevents duplicate retries, and raises conflicts cleanly if negative stock occurs.
              </p>
            </div>
            <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-4">
              <div className="font-mono-tabular text-xs font-bold text-etims-signed-fg">
                STEP 03 • FISCAL UPGRADE
              </div>
              <div className="mt-1 font-display text-sm font-bold uppercase">
                eTIMS Signature &amp; Audit Trail
              </div>
              <p className="mt-1.5 text-xs text-text-secondary">
                Each synced sale upgrades cleanly to ETIMS_SIGNED with CU Serial, CU Invoice Number, and immutable StockMovement ledger attribution per staff user.
              </p>
            </div>
          </div>
        </section>

        {/* KRA eTIMS OSCU & 4-TIER VAT COMPLIANCE */}
        <section id="compliance" className="mt-14 scroll-mt-24 keycap-card bg-surface p-6">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border-subtle pb-3">
            <div>
              <div className="font-mono-tabular text-[11px] font-semibold tracking-wider text-etims-signed-fg uppercase">
                KENYAN FISCAL &amp; TAX COMPLIANCE
              </div>
              <h2 className="mt-1 font-display text-xl font-bold uppercase">
                KRA eTIMS OSCU SIGNING &amp; 4-TIER VAT LEDGER
              </h2>
            </div>
            <span className="rounded-[2px] border border-etims-signed-fg bg-etims-signed-bg px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-etims-signed-fg">
              HMAC-SHA256 CU RECEIPTS
            </span>
          </div>

          <p className="mt-3 max-w-3xl text-xs leading-relaxed text-text-secondary sm:text-sm">
            Every sale line stores point-in-time net, VAT, and price snapshots so historical tax returns never shift if retail prices change later. Offline provisional receipts upgrade automatically to <span className="font-mono-tabular font-semibold text-text-primary">ETIMS_SIGNED</span> on sync.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                rate: 'RATE A • 16%',
                title: 'Standard Hardware VAT',
                example: 'Simba Cement, Crown Paint, PPR Pipes, Deformed Steel',
              },
              {
                rate: 'RATE E • 8%',
                title: 'Special / Fuel VAT',
                example: 'Petroleum & specialized industrial consumables',
              },
              {
                rate: 'RATE Z • 0%',
                title: 'Zero-Rated Clean Energy',
                example: 'Chloride Exide 100Ah Deep Cycle Solar Batteries',
              },
              {
                rate: 'RATE X • EXEMPT',
                title: 'VAT Exempt Goods',
                example: 'Exempt agricultural & qualifying inputs',
              },
            ].map((tier) => (
              <div
                key={tier.rate}
                className="rounded-[4px] border border-border-subtle bg-surface-elevated p-4"
              >
                <div className="font-mono-tabular text-xs font-bold text-brand-primary">
                  {tier.rate}
                </div>
                <div className="mt-1 font-display text-sm font-bold uppercase">
                  {tier.title}
                </div>
                <p className="mt-1.5 text-xs text-text-secondary">{tier.example}</p>
              </div>
            ))}
          </div>
        </section>

        {/* BOTTOM CTA CHASSIS */}
        <section className="mt-14 keycap-card bg-surface-chassis p-6 text-[#F4F4F0] sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-1.5 font-mono-tabular text-xs text-brand-primary">
                <Lock className="h-3.5 w-3.5" />
                <span>ISOLATED MULTI-TENANT WORKSPACES • BREVO EMAIL VERIFICATION</span>
              </div>
              <h2 className="font-display text-2xl font-bold uppercase">
                READY TO LAUNCH YOUR STORE OR EXPLORE THE DEMO?
              </h2>
              <p className="text-xs text-[#D4D4D8] sm:text-sm">
                Sign in with your business account, register a new multi-branch organization with starter hardware SKUs, or test the Kiambu Builders Hardware sandbox.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={isAuthenticated ? '/pos' : '/login'}
                className="keycap-btn inline-flex items-center gap-2 border-[#09090B] bg-brand-primary px-6 py-3.5 font-display text-xs font-bold tracking-[0.08em] text-[#09090B] uppercase"
              >
                <span>{isAuthenticated ? 'GO TO POS REGISTER' : 'GET STARTED'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-1.5 rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B] px-5 py-3.5 font-display text-xs font-bold tracking-[0.08em] text-white uppercase hover:border-brand-primary"
              >
                <CheckCircle2 className="h-4 w-4 text-etims-signed-fg" />
                <span>SIGN UP FREE</span>
              </Link>
              <a
                href={apkDownloadUrl}
                download="DukaSync-POS.apk"
                className="inline-flex items-center gap-1.5 rounded-[4px] border-[1.5px] border-[#52525B] bg-[#18181B] px-5 py-3.5 font-display text-xs font-bold tracking-[0.08em] text-white uppercase hover:border-brand-primary"
              >
                <Download className="h-4 w-4 text-brand-primary" />
                <span>GET DUKASYNC POS APK</span>
              </a>
            </div>
          </div>
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-5 font-mono-tabular text-[11px] text-text-muted">
          <div className="flex items-center gap-2">
            <Smartphone className="h-3.5 w-3.5" />
            <span>DUKASYNC — DJANGO 5 • NEXT.JS 15 • FLUTTER 3</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-text-primary">
              LOGIN
            </Link>
            <Link href="/signup" className="hover:text-text-primary">
              SIGN UP
            </Link>
            <Link href="/forgot-password" className="hover:text-text-primary">
              RESET PASSWORD
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}

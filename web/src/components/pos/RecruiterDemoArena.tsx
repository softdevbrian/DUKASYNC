'use client';

import React from 'react';
import {
  AlertTriangle,
  CloudUpload,
  FlaskConical,
  Repeat,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';

interface RecruiterDemoArenaProps {
  syncedSalesCount: number;
  openConflictsCount: number;
  hasLastSyncedBatch: boolean;
  busyAction: string | null;
  statusBanner: string | null;
  onRingOffline4500Sale: () => Promise<void>;
  onSimulateDualConflict: () => Promise<void>;
  onRestoreAndDrain: () => Promise<void>;
  onReplayLastBatch: () => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function RecruiterDemoArena({
  syncedSalesCount,
  openConflictsCount,
  hasLastSyncedBatch,
  busyAction,
  statusBanner,
  onRingOffline4500Sale,
  onSimulateDualConflict,
  onRestoreAndDrain,
  onReplayLastBatch,
  onResetDemo,
}: RecruiterDemoArenaProps) {
  const { effectiveOffline, outboxCount, outboxBytes, lastSyncSummary } = useDukaSyncShell();

  return (
    <section
      aria-label="1-Click Recruiter Blackout Lab"
      className="keycap-card bg-surface p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-border-strong bg-brand-primary text-on-brand">
            <FlaskConical className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
              KIAMBU BUILDERS BLACKOUT LAB • 1-CLICK RECRUITER DEMO ARENA
            </h2>
            <p className="text-xs text-text-secondary">
              Test offline IndexedDB checkout, dual-cashier conflict capture, eTIMS OSCU signing, and UUIDv7 idempotency in 30 seconds.
            </p>
          </div>
        </div>

        {/* Live Telemetry Counters */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`rounded-[2px] border px-2 py-1 font-mono-tabular text-[11px] font-semibold ${
              effectiveOffline
                ? 'border-offline-queued-fg bg-offline-queued-bg text-offline-queued-fg'
                : 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
            }`}
          >
            NET: {effectiveOffline ? 'OFFLINE' : 'ONLINE'}
          </div>
          <div className="rounded-[2px] border border-border-strong bg-surface-subtle px-2 py-1 font-mono-tabular text-[11px] font-semibold">
            PENDING SYNC: {outboxCount} ({(outboxBytes / 1024).toFixed(1)}KB)
          </div>
          <div className="rounded-[2px] border border-etims-signed-fg bg-etims-signed-bg px-2 py-1 font-mono-tabular text-[11px] font-semibold text-etims-signed-fg">
            eTIMS SIGNED: {syncedSalesCount}
          </div>
          <div
            className={`rounded-[2px] border px-2 py-1 font-mono-tabular text-[11px] font-semibold ${
              openConflictsCount > 0
                ? 'border-status-void-fg bg-status-void-bg text-status-void-fg'
                : 'border-border-subtle bg-surface-subtle text-text-secondary'
            }`}
          >
            CONFLICTS: {openConflictsCount}
          </div>
          <button
            type="button"
            onClick={() => void onResetDemo()}
            disabled={busyAction !== null}
            className="keycap-btn flex h-7 items-center gap-1 bg-surface-elevated px-2 font-display text-[10px] font-bold tracking-wider text-text-primary uppercase disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            <span>RESET LAB</span>
          </button>
        </div>
      </div>

      {/* 4 Scenario Action Keycaps */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => void onRingOffline4500Sale()}
          disabled={busyAction !== null}
          className="keycap-btn flex items-center justify-between gap-2 bg-brand-primary px-3 py-2 text-left text-on-brand disabled:opacity-50"
        >
          <div className="min-w-0">
            <div className="font-display text-[11px] font-bold tracking-[0.05em] uppercase">
              [1] KSh 4,500 OFFLINE SALE
            </div>
            <div className="truncate font-mono-tabular text-[10px] font-semibold opacity-90">
              Blackout + 4x Cement + 1x Paint
            </div>
          </div>
          <ShoppingBag className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => void onSimulateDualConflict()}
          disabled={busyAction !== null}
          className="keycap-btn flex items-center justify-between gap-2 bg-status-void-bg px-3 py-2 text-left text-status-void-fg disabled:opacity-50"
        >
          <div className="min-w-0">
            <div className="font-display text-[11px] font-bold tracking-[0.05em] uppercase">
              [2] DUAL-CASHIER CONFLICT
            </div>
            <div className="truncate font-mono-tabular text-[10px] font-semibold">
              POS-01 vs POS-MOB-01 on 2.5mm Cable
            </div>
          </div>
          <AlertTriangle className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => void onRestoreAndDrain()}
          disabled={busyAction !== null}
          className="keycap-btn flex items-center justify-between gap-2 bg-brand-secondary px-3 py-2 text-left text-white disabled:opacity-50"
        >
          <div className="min-w-0">
            <div className="font-display text-[11px] font-bold tracking-[0.05em] uppercase">
              [3] RESTORE ONLINE &amp; DRAIN
            </div>
            <div className="truncate font-mono-tabular text-[10px] opacity-90">
              Flush Outbox -&gt; KRA eTIMS Sign
            </div>
          </div>
          <CloudUpload className="h-4 w-4 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => void onReplayLastBatch()}
          disabled={busyAction !== null || !hasLastSyncedBatch}
          className="keycap-btn flex items-center justify-between gap-2 bg-surface-elevated px-3 py-2 text-left text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="min-w-0">
            <div className="font-display text-[11px] font-bold tracking-[0.05em] uppercase">
              [4] RE-SEND LAST BATCH
            </div>
            <div className="truncate font-mono-tabular text-[10px] text-text-secondary">
              Prove client_tx_id Idempotency
            </div>
          </div>
          <Repeat className="h-4 w-4 shrink-0" />
        </button>
      </div>

      {(statusBanner || lastSyncSummary) && (
        <div className="mt-2.5 rounded-[4px] border border-border-subtle bg-surface-subtle px-3 py-1.5 font-mono-tabular text-xs text-text-primary">
          <span className="font-semibold text-brand-secondary">TELEMETRY LOG: </span>
          {statusBanner || lastSyncSummary}
        </div>
      )}
    </section>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { CloudOff, RefreshCw, X } from 'lucide-react';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';
import { getPendingOutboxQueue } from '@/lib/offline-db';
import type { QueuedSaleTransaction, SyncBatchLog } from '@/lib/types';
import { formatKsh } from '@/lib/vat';

interface OutboxSyncDrawerProps {
  recentBatches: SyncBatchLog[];
}

export function OutboxSyncDrawer({ recentBatches }: OutboxSyncDrawerProps) {
  const {
    branchCode,
    outboxDrawerOpen,
    setOutboxDrawerOpen,
    effectiveOffline,
    isSyncing,
    triggerOutboxFlush,
    syncRevision,
  } = useDukaSyncShell();

  const [queuedItems, setQueuedItems] = useState<QueuedSaleTransaction[]>([]);

  useEffect(() => {
    if (!outboxDrawerOpen) return;
    void getPendingOutboxQueue(branchCode).then(setQueuedItems);
  }, [outboxDrawerOpen, branchCode, syncRevision]);

  if (!outboxDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
      <aside
        aria-label="Local IndexedDB Outbox Inspector"
        className="flex h-full w-full max-w-lg flex-col border-l-2 border-border-strong bg-surface-elevated p-4 text-text-primary shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border-subtle pb-3">
          <div className="flex items-center gap-2">
            <CloudOff className="h-4 w-4 text-offline-queued-fg" />
            <h2 className="font-display text-sm font-bold tracking-[0.06em] uppercase">
              INDEXEDDB OUTBOX &amp; SYNC TELEMETRY
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOutboxDrawerOpen(false)}
            aria-label="Close outbox drawer"
            className="keycap-btn flex h-7 w-7 items-center justify-center bg-surface text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-[4px] border border-border-strong bg-surface p-2.5">
          <div className="font-mono-tabular text-xs">
            <div>
              QUEUE DEPTH: <span className="font-semibold">{queuedItems.length} RECEIPT(S)</span>
            </div>
            <div className="text-[11px] text-text-secondary">
              BRANCH: {branchCode} • {effectiveOffline ? 'OFFLINE' : 'READY TO DRAIN'}
            </div>
          </div>
          <button
            type="button"
            disabled={isSyncing || effectiveOffline || queuedItems.length === 0}
            onClick={() => void triggerOutboxFlush()}
            className="keycap-btn flex items-center gap-1.5 bg-brand-secondary px-3 py-1.5 font-display text-[11px] font-bold tracking-wider text-white uppercase disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>DRAIN OUTBOX</span>
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {/* Pending Queue Items */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-wider text-text-secondary uppercase">
              QUEUED LOCAL PAYLOADS (INDEXEDDB)
            </h3>
            {queuedItems.length === 0 ? (
              <div className="mt-2 rounded-[4px] border border-dashed border-border-strong bg-surface p-4 text-center font-mono-tabular text-xs text-text-secondary">
                OUTBOX QUEUE EMPTY — ALL SALES SYNCED TO POSTGRESQL.
              </div>
            ) : (
              <div className="mt-2 space-y-2">
                {queuedItems.map((tx) => (
                  <div
                    key={tx.client_tx_id}
                    className="rounded-[4px] border-[1.5px] border-offline-queued-fg bg-surface p-3 font-mono-tabular text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{tx.provisional_receipt_no}</span>
                      <span className="text-offline-queued-fg">{formatKsh(tx.grand_total_ksh)}</span>
                    </div>
                    <div className="mt-1 truncate text-[10px] text-text-secondary">
                      UUIDv7: {tx.client_tx_id}
                    </div>
                    <div className="mt-1 text-[10px] text-text-secondary">
                      {tx.payment_method} • {tx.items.length} line(s) • {tx.client_created_at}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Server Sync Batch Logs */}
          <div>
            <h3 className="font-display text-xs font-bold tracking-wider text-text-secondary uppercase">
              RECENT DJANGO SYNC BATCH LOGS
            </h3>
            <div className="mt-2 space-y-2">
              {recentBatches.map((batch) => (
                <div
                  key={batch.id}
                  className="rounded-[4px] border border-border-strong bg-surface p-2.5 font-mono-tabular text-[11px]"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{batch.batch_reference}</span>
                    <span className="text-etims-signed-fg">{batch.processing_ms}ms</span>
                  </div>
                  <div className="mt-1 text-text-secondary">
                    Submitted: {batch.submitted_count} | Committed: {batch.newly_committed_count} | Skipped
                    (Idempotent): {batch.idempotent_skipped_count} | Conflicts:{' '}
                    {batch.conflicts_flagged_count}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

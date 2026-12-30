'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { useAuth } from '@/components/auth/AuthProvider';
import { ConflictResolutionCard } from '@/components/inventory/ConflictResolutionCard';
import { CommandHeader } from '@/components/layout/CommandHeader';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';
import { OutboxSyncDrawer } from '@/components/pos/OutboxSyncDrawer';
import {
  fetchStockConflicts,
  fetchSystemOverview,
  resolveStockConflictApi,
  triggerDemoConflictApi,
} from '@/lib/api';
import type { ConflictStatus, StockConflictIncident, SyncBatchLog } from '@/lib/types';

function ConflictsWorkbenchInner() {
  const { user, organization, demoLoginEnabled } = useAuth();
  const { branchCode, effectiveOffline, syncRevision, bumpSyncRevision } = useDukaSyncShell();
  const [incidents, setIncidents] = useState<StockConflictIncident[]>([]);
  const [recentBatches, setRecentBatches] = useState<SyncBatchLog[]>([]);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadConflicts = useCallback(async () => {
    if (effectiveOffline || !branchCode) return;
    try {
      const [list, overview] = await Promise.all([
        fetchStockConflicts(branchCode),
        fetchSystemOverview(branchCode),
      ]);
      setIncidents(list);
      setRecentBatches(overview.recent_sync_batches);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Unable to fetch conflict incidents.');
    }
  }, [branchCode, effectiveOffline]);

  useEffect(() => {
    void loadConflicts();
  }, [loadConflicts, syncRevision]);

  const handleResolve = async (
    incidentId: string,
    action: Exclude<ConflictStatus, 'OPEN_CONFLICT'>,
    notes: string
  ) => {
    const updated = await resolveStockConflictApi(
      incidentId,
      action,
      notes,
      user?.full_name || 'Store Manager'
    );
    setBanner(`Resolved ${updated.incident_code} as ${updated.status}.`);
    bumpSyncRevision();
  };

  const handleTriggerConflict = async () => {
    setBusy(true);
    try {
      const res = await triggerDemoConflictApi();
      setBanner(res.message);
      bumpSyncRevision();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to simulate conflict.');
    } finally {
      setBusy(false);
    }
  };

  const openCount = incidents.filter((i) => i.status === 'OPEN_CONFLICT').length;

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <CommandHeader />

      <main className="mx-auto max-w-[1600px] space-y-4 p-3 lg:p-5">
        <section className="keycap-card flex flex-wrap items-center justify-between gap-3 bg-surface p-4">
          <div>
            <h1 className="font-display text-base font-bold tracking-[0.06em] uppercase">
              MULTI-DEVICE OFFLINE STOCK CONFLICT WORKBENCH — {branchCode}
            </h1>
            <p className="mt-0.5 text-xs text-text-secondary">
              DukaSync never drops paid offline receipts. Competing terminal oversells are isolated here for yard recount, backorder allocation, or credit note resolution.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-[2px] border px-2.5 py-1 font-mono-tabular text-xs font-bold ${
                openCount > 0
                  ? 'border-status-void-fg bg-status-void-bg text-status-void-fg'
                  : 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
              }`}
            >
              {openCount} OPEN CONFLICT(S)
            </span>
            {organization?.is_demo && demoLoginEnabled && (
              <button
                type="button"
                disabled={busy || effectiveOffline}
                onClick={() => void handleTriggerConflict()}
                className="keycap-btn flex items-center gap-1.5 bg-status-void-bg px-3 py-2 font-display text-[11px] font-bold tracking-wider text-status-void-fg uppercase disabled:opacity-50"
              >
                {busy ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                <span>TRIGGER SIMULATED MULTI-TERMINAL CONFLICT</span>
              </button>
            )}
          </div>
        </section>

        {banner && (
          <div className="rounded-[4px] border border-border-strong bg-surface-elevated px-3 py-2 font-mono-tabular text-xs">
            <span className="font-bold text-brand-secondary">WORKBENCH LOG: </span>
            {banner}
          </div>
        )}

        <div className="space-y-4">
          {incidents.map((incident) => (
            <ConflictResolutionCard
              key={incident.id}
              incident={incident}
              onResolve={handleResolve}
            />
          ))}

          {incidents.length === 0 && (
            <div className="keycap-card bg-surface p-8 text-center font-mono-tabular text-xs text-text-secondary">
              NO STOCK CONFLICT INCIDENTS RECORDED FOR {branchCode}.
            </div>
          )}
        </div>
      </main>

      <OutboxSyncDrawer recentBatches={recentBatches} />
    </div>
  );
}

export default function ConflictsWorkbenchPage() {
  return (
    <AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER']}>
      <ConflictsWorkbenchInner />
    </AuthGuard>
  );
}

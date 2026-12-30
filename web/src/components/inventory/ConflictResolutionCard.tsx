'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileWarning, Wrench } from 'lucide-react';
import type { ConflictStatus, StockConflictIncident } from '@/lib/types';

interface ConflictResolutionCardProps {
  incident: StockConflictIncident;
  onResolve: (
    incidentId: string,
    action: Exclude<ConflictStatus, 'OPEN_CONFLICT'>,
    notes: string
  ) => Promise<void>;
}

export function ConflictResolutionCard({ incident, onResolve }: ConflictResolutionCardProps) {
  const [notes, setNotes] = useState<string>(incident.resolution_notes || '');
  const [busy, setBusy] = useState<boolean>(false);
  const isOpen = incident.status === 'OPEN_CONFLICT';

  const handleAction = async (action: Exclude<ConflictStatus, 'OPEN_CONFLICT'>) => {
    setBusy(true);
    try {
      await onResolve(incident.id, action, notes);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`keycap-card p-4 ${
        isOpen ? 'bg-surface' : 'bg-surface-elevated opacity-90'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-3">
        <div className="flex items-start gap-2.5">
          <span
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border ${
              isOpen
                ? 'border-status-void-fg bg-status-void-bg text-status-void-fg'
                : 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
            }`}
          >
            {isOpen ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular text-sm font-bold">{incident.incident_code}</span>
              <span className="rounded-[2px] border border-border-strong bg-surface-subtle px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold">
                {incident.sku}
              </span>
              <span
                className={`rounded-[2px] border px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                  isOpen
                    ? 'border-status-void-fg bg-status-void-bg text-status-void-fg'
                    : 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                }`}
              >
                {incident.status}
              </span>
            </div>
            <h3 className="mt-1 text-sm font-semibold">{incident.product_name}</h3>
          </div>
        </div>

        <div className="text-right font-mono-tabular text-[11px] text-text-secondary">
          <div>RCPT: {incident.triggering_receipt_no}</div>
          <div>{new Date(incident.created_at).toLocaleString('en-KE')}</div>
        </div>
      </div>

      {/* Side-by-Side Dual-Terminal Diff Grid */}
      <div className="mt-3 grid gap-2.5 font-mono-tabular text-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-[4px] border border-border-strong bg-surface-elevated p-2.5">
          <div className="text-[10px] text-text-secondary uppercase">TRIGGERING TERMINAL</div>
          <div className="mt-0.5 font-bold">{incident.triggering_terminal_code}</div>
          <div className="text-[10px] text-text-muted">
            Expected ≥ {incident.expected_stock_on_client} {incident.unit_of_measure}
          </div>
        </div>

        <div className="rounded-[4px] border border-border-strong bg-surface-elevated p-2.5">
          <div className="text-[10px] text-text-secondary uppercase">COMPETING TERMINAL</div>
          <div className="mt-0.5 font-bold">{incident.competing_terminal_code}</div>
          <div className="text-[10px] text-text-muted">Committed earlier offline</div>
        </div>

        <div className="rounded-[4px] border border-border-strong bg-surface-elevated p-2.5">
          <div className="text-[10px] text-text-secondary uppercase">SERVER STOCK BEFORE</div>
          <div className="mt-0.5 text-base font-bold">
            {incident.actual_server_stock_before} {incident.unit_of_measure}
          </div>
        </div>

        <div className="rounded-[4px] border border-status-void-fg bg-status-void-bg p-2.5 text-status-void-fg">
          <div className="text-[10px] uppercase">RESULTING STOCK</div>
          <div className="mt-0.5 text-base font-bold">
            {incident.resulting_negative_stock} {incident.unit_of_measure}
          </div>
        </div>

        <div className="rounded-[4px] border border-offline-queued-fg bg-offline-queued-bg p-2.5 text-offline-queued-fg">
          <div className="text-[10px] uppercase">OVERSOLD DELTA</div>
          <div className="mt-0.5 text-base font-bold">
            -{incident.oversold_units} {incident.unit_of_measure}
          </div>
        </div>
      </div>

      {isOpen ? (
        <div className="mt-3 space-y-2.5 border-t border-border-subtle pt-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Manager audit notes (e.g. Verified 1 unlogged roll on Rack B / Backorder scheduled)..."
            className="h-8 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
          />

          <div className="grid gap-2 md:grid-cols-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction('RESOLVED_YARD_ADJUST')}
              className="keycap-btn flex items-center justify-center gap-1.5 bg-brand-primary px-3 py-2 font-display text-[10px] font-bold tracking-wider text-on-brand uppercase disabled:opacity-50"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>[A] YARD COUNT (+COMPENSATING STOCK)</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction('RESOLVED_BACKORDER')}
              className="keycap-btn flex items-center justify-center gap-1.5 bg-brand-secondary px-3 py-2 font-display text-[10px] font-bold tracking-wider text-white uppercase disabled:opacity-50"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>[B] ALLOCATE SUPPLIER BACKORDER</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction('RESOLVED_CREDIT_NOTE')}
              className="keycap-btn flex items-center justify-center gap-1.5 bg-surface-elevated px-3 py-2 font-display text-[10px] font-bold tracking-wider text-text-primary uppercase disabled:opacity-50"
            >
              <FileWarning className="h-3.5 w-3.5" />
              <span>[C] ISSUE CREDIT NOTE / REFUND</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg px-3 py-2 font-mono-tabular text-xs text-etims-signed-fg">
          RESOLVED BY {incident.resolved_by || 'Store Manager'} • {incident.resolution_notes}
        </div>
      )}
    </article>
  );
}

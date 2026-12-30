'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Plus, Trash2, Truck } from 'lucide-react';
import { createStockTransfer } from '@/lib/api';
import type { Branch, ProductWithStock, StockTransferRecord } from '@/lib/types';

interface BranchTransferBuilderProps {
  activeBranchCode: string;
  branches: Branch[];
  products: ProductWithStock[];
  recentTransfers: StockTransferRecord[];
  onTransferCommitted: (transfer: StockTransferRecord) => void;
}

interface TransferDraftLine {
  sku: string;
  quantity: number;
}

export function BranchTransferBuilder({
  activeBranchCode,
  branches,
  products,
  recentTransfers,
  onTransferCommitted,
}: BranchTransferBuilderProps) {
  const [sourceBranchCode, setSourceBranchCode] = useState<string>(activeBranchCode);
  const [destBranchCode, setDestBranchCode] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [lines, setLines] = useState<TransferDraftLine[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Sync source branch whenever activeBranchCode changes on mount or dropdown change.
  useEffect(() => {
    if (activeBranchCode) {
      setSourceBranchCode(activeBranchCode);
    }
  }, [activeBranchCode]);

  // Keep destination branch pointing at a valid different branch (prefer MOBILE_VAN).
  useEffect(() => {
    if (branches.length < 2) {
      setDestBranchCode('');
      return;
    }
    setDestBranchCode((current) => {
      if (current && current !== sourceBranchCode && branches.some((b) => b.code === current)) {
        return current;
      }
      const van = branches.find(
        (b) => b.code !== sourceBranchCode && b.branch_type === 'MOBILE_VAN'
      );
      const fallback = branches.find((b) => b.code !== sourceBranchCode);
      return van?.code ?? fallback?.code ?? '';
    });
  }, [branches, sourceBranchCode]);

  useEffect(() => {
    if (lines.length === 0 && products.length > 0) {
      const firstInStock = products.find((p) => p.quantity_on_hand > 0) ?? products[0];
      setLines([{ sku: firstInStock.sku, quantity: 1 }]);
    }
  }, [products, lines.length]);

  const productsBySku = useMemo(() => {
    const map = new Map<string, ProductWithStock>();
    for (const p of products) map.set(p.sku, p);
    return map;
  }, [products]);

  const isSourceActive = sourceBranchCode === activeBranchCode;

  const addLine = () => {
    const fallback =
      products.find((p) => !lines.some((l) => l.sku === p.sku) && p.quantity_on_hand > 0) ??
      products[0];
    if (!fallback) return;
    setLines((prev) => [...prev, { sku: fallback.sku, quantity: 1 }]);
  };

  const updateLine = (idx: number, patch: Partial<TransferDraftLine>) => {
    setLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalUnits = lines.reduce((sum, l) => sum + Math.max(0, Number(l.quantity || 0)), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceBranchCode || !destBranchCode || lines.length === 0 || submitting) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const created = await createStockTransfer({
        source_branch_code: sourceBranchCode,
        destination_branch_code: destBranchCode,
        notes,
        items: lines.map((l) => ({
          sku: l.sku,
          quantity: Math.max(1, Number(l.quantity)),
        })),
      });
      setFeedback({
        kind: 'success',
        text: `Transferred ${created.total_units} unit(s) via ${created.reference_code}: ${created.source_branch_code} -> ${created.destination_branch_code}. Double-entry VAN_TRANSFER_OUT / VAN_TRANSFER_IN logged.`,
      });
      setNotes('');
      setLines(products[0] ? [{ sku: products[0].sku, quantity: 1 }] : []);
      onTransferCommitted(created);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Stock transfer failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="keycap-card bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-brand-secondary" />
          <div>
            <h2 className="font-display text-sm font-bold tracking-[0.06em] uppercase">
              BRANCH-TO-VAN &amp; INTER-BRANCH STOCK TRANSFER
            </h2>
            <p className="font-mono-tabular text-[11px] text-text-secondary">
              ATOMIC DOUBLE-ENTRY DISPATCH • WRITES PAIRED VAN_TRANSFER_OUT &amp; VAN_TRANSFER_IN AUDIT RECORDS
            </p>
          </div>
        </div>
      </div>

      {branches.length < 2 ? (
        <p className="mt-3 font-mono-tabular text-xs text-text-secondary">
          Create a second branch or Mobile Van unit on <strong>TEAM &amp; CATALOG</strong> to enable inter-branch stock transfers.
        </p>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 grid gap-4 lg:grid-cols-12">
          {/* Left Pane: Route & Line Items */}
          <div className="space-y-3 lg:col-span-7">
            <div className="grid items-end gap-3 sm:grid-cols-11">
              <div className="sm:col-span-5">
                <label
                  htmlFor="transfer-source-branch"
                  className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase"
                >
                  FROM (SOURCE BRANCH)
                </label>
                <select
                  id="transfer-source-branch"
                  value={sourceBranchCode}
                  onChange={(e) => setSourceBranchCode(e.target.value)}
                  className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 text-xs font-semibold"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.code}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="hidden items-center justify-center pb-2 sm:col-span-1 sm:flex">
                <ArrowRight className="h-4 w-4 text-brand-primary" />
              </div>
              <div className="sm:col-span-5">
                <label
                  htmlFor="transfer-dest-branch"
                  className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase"
                >
                  TO (DESTINATION BRANCH / VAN)
                </label>
                <select
                  id="transfer-dest-branch"
                  value={destBranchCode}
                  onChange={(e) => setDestBranchCode(e.target.value)}
                  className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 text-xs font-semibold"
                >
                  {branches
                    .filter((b) => b.code !== sourceBranchCode)
                    .map((b) => (
                      <option key={b.id} value={b.code}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {!isSourceActive && (
              <div className="rounded-[4px] border border-offline-queued-fg bg-offline-queued-bg px-2.5 py-1.5 font-mono-tabular text-[11px] text-offline-queued-fg">
                Note: Live available quantities shown in the SKU dropdown reflect active header branch ({activeBranchCode}). Backend always validates actual stock at {sourceBranchCode}.
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                  DISPATCH SKU LINES
                </span>
                <button
                  type="button"
                  onClick={addLine}
                  className="keycap-btn flex h-7 items-center gap-1 bg-surface-elevated px-2 font-display text-[10px] font-bold uppercase"
                >
                  <Plus className="h-3 w-3" />
                  <span>ADD SKU LINE</span>
                </button>
              </div>

              {lines.map((line, idx) => {
                const prod = productsBySku.get(line.sku);
                const overStock =
                  isSourceActive && prod !== undefined && line.quantity > prod.quantity_on_hand;
                return (
                  <div
                    key={`${line.sku}-${idx}`}
                    className={`grid items-center gap-2 rounded-[4px] border p-2 sm:grid-cols-12 ${
                      overStock
                        ? 'border-status-void-fg bg-status-void-bg'
                        : 'border-border-strong bg-surface-elevated'
                    }`}
                  >
                    <div className="sm:col-span-8">
                      <select
                        aria-label="Select SKU to transfer"
                        value={line.sku}
                        onChange={(e) => updateLine(idx, { sku: e.target.value })}
                        className="h-8 w-full rounded-[4px] border border-border-strong bg-surface px-2 text-xs font-semibold"
                      >
                        {products.map((p) => (
                          <option key={p.sku} value={p.sku}>
                            {p.sku} — {p.name}
                            {isSourceActive ? ` (${p.quantity_on_hand} ${p.unit_of_measure} avail)` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        min={1}
                        aria-label="Transfer quantity"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(idx, { quantity: Math.max(1, Number(e.target.value)) })
                        }
                        className="h-8 w-full rounded-[4px] border border-border-strong bg-surface px-2 font-mono-tabular text-xs"
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        aria-label="Remove transfer line"
                        className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-status-void-fg bg-status-void-bg text-status-void-fg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="transfer-audit-notes"
                className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase"
              >
                TRANSFER / DISPATCH NOTES
              </label>
              <input
                id="transfer-audit-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={`e.g. Morning load-out from ${sourceBranchCode} to ${destBranchCode || 'van'} — driver name...`}
                className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
              />
            </div>
          </div>

          {/* Right Pane: Dispatch Summary & Recent Transfers */}
          <div className="flex flex-col justify-between rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated p-3.5 lg:col-span-5">
            <div>
              <div className="font-display text-xs font-bold tracking-wider uppercase">
                LIVE DISPATCH MANIFEST
              </div>
              <div className="mt-1 font-mono-tabular text-[11px] font-semibold text-brand-secondary">
                {sourceBranchCode} -&gt; {destBranchCode}
              </div>
              <div className="mt-2 space-y-1.5 border-y border-dashed border-border-strong py-2.5 font-mono-tabular text-xs">
                {lines.map((l, idx) => {
                  const prod = productsBySku.get(l.sku);
                  return (
                    <div key={`${l.sku}-trf-${idx}`} className="flex justify-between gap-2">
                      <span className="truncate">{l.sku}</span>
                      <span className="font-semibold">
                        {l.quantity} {prod?.unit_of_measure ?? 'UNIT'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2.5 flex items-center justify-between font-mono-tabular text-sm font-bold">
                <span>TOTAL UNITS DISPATCHED:</span>
                <span className="text-brand-secondary">{totalUnits}</span>
              </div>

              {feedback && (
                <div
                  className={`mt-3 break-words rounded-[4px] border p-2 font-mono-tabular text-[11px] font-semibold ${
                    feedback.kind === 'success'
                      ? 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                      : 'border-status-void-fg bg-status-void-bg text-status-void-fg'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <div className="mt-4">
                <div className="font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                  RECENT TRANSFERS ({recentTransfers.length})
                </div>
                <div className="mt-1.5 max-h-28 space-y-1.5 overflow-y-auto">
                  {recentTransfers.length === 0 ? (
                    <div className="font-mono-tabular text-[10px] text-text-muted">
                      No transfers recorded for {activeBranchCode} yet.
                    </div>
                  ) : (
                    recentTransfers.slice(0, 5).map((t) => (
                      <div
                        key={t.reference_code}
                        className="flex items-center justify-between gap-2 rounded-[2px] border border-border-subtle bg-surface px-2 py-1 font-mono-tabular text-[11px]"
                      >
                        <span className="truncate font-semibold">{t.reference_code}</span>
                        <span className="truncate text-[10px] text-text-secondary">
                          {t.source_branch_code} -&gt; {t.destination_branch_code}
                        </span>
                        <span className="shrink-0 font-bold text-brand-secondary">
                          {t.total_units}u
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || lines.length === 0 || !destBranchCode}
              className="keycap-btn mt-4 w-full bg-brand-secondary px-4 py-2.5 font-display text-xs font-bold tracking-[0.06em] text-on-brand uppercase disabled:opacity-50"
            >
              {submitting ? 'EXECUTING DOUBLE-ENTRY TRANSFER...' : 'EXECUTE STOCK TRANSFER'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

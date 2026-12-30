'use client';

import React, { useEffect, useState } from 'react';
import { PackagePlus, Plus, Trash2 } from 'lucide-react';
import { createGrn } from '@/lib/api';
import type { GoodsReceivedNote, ProductWithStock, Supplier } from '@/lib/types';
import { formatKsh } from '@/lib/vat';

interface GrnSplitBuilderProps {
  branchCode: string;
  defaultReceivedBy?: string;
  suppliers: Supplier[];
  products: ProductWithStock[];
  recentGrns: GoodsReceivedNote[];
  onGrnCommitted: (grn: GoodsReceivedNote) => void;
}

interface GrnDraftLine {
  sku: string;
  quantity_received: number;
  unit_cost_ksh: number;
}

export function GrnSplitBuilder({
  branchCode,
  defaultReceivedBy = '',
  suppliers,
  products,
  recentGrns,
  onGrnCommitted,
}: GrnSplitBuilderProps) {
  const [supplierCode, setSupplierCode] = useState<string>('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState<string>('');
  const [receivedBy, setReceivedBy] = useState<string>(defaultReceivedBy);
  const [notes, setNotes] = useState<string>('');
  const [lines, setLines] = useState<GrnDraftLine[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!receivedBy && defaultReceivedBy) {
      setReceivedBy(defaultReceivedBy);
    }
  }, [defaultReceivedBy, receivedBy]);

  useEffect(() => {
    if (!supplierCode && suppliers.length > 0) {
      setSupplierCode(suppliers[0].code);
    }
  }, [suppliers, supplierCode]);

  useEffect(() => {
    if (lines.length === 0 && products.length > 0) {
      const simba = products.find((p) => p.sku === 'SKU-CEM-001') ?? products[0];
      setLines([
        {
          sku: simba.sku,
          quantity_received: 50,
          unit_cost_ksh: Number(simba.cost_price_ksh),
        },
      ]);
    }
  }, [products, lines.length]);

  const addLine = () => {
    const fallback = products[0];
    if (!fallback) return;
    setLines((prev) => [
      ...prev,
      {
        sku: fallback.sku,
        quantity_received: 10,
        unit_cost_ksh: Number(fallback.cost_price_ksh),
      },
    ]);
  };

  const updateLine = (idx: number, patch: Partial<GrnDraftLine>) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        if (patch.sku) {
          const prod = products.find((p) => p.sku === patch.sku);
          return {
            ...line,
            ...patch,
            unit_cost_ksh: prod ? Number(prod.cost_price_ksh) : line.unit_cost_ksh,
          };
        }
        return { ...line, ...patch };
      })
    );
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalCost = lines.reduce(
    (sum, l) => sum + Number(l.quantity_received || 0) * Number(l.unit_cost_ksh || 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierCode || lines.length === 0 || submitting) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const created = await createGrn({
        branch_code: branchCode,
        supplier_code: supplierCode,
        supplier_invoice_no: supplierInvoiceNo,
        received_by: receivedBy,
        notes,
        items: lines.map((l) => ({
          sku: l.sku,
          quantity_received: Math.max(1, Number(l.quantity_received)),
          unit_cost_ksh: Number(l.unit_cost_ksh),
        })),
      });
      setFeedback(`Committed ${created.grn_number} (+${created.items.reduce((s, i) => s + i.quantity_received, 0)} units) to StockMovement.`);
      setSupplierInvoiceNo('');
      setNotes('');
      onGrnCommitted(created);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to commit GRN.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="keycap-card bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
        <div className="flex items-center gap-2">
          <PackagePlus className="h-4 w-4 text-brand-primary" />
          <div>
            <h2 className="font-display text-sm font-bold tracking-[0.06em] uppercase">
              SPLIT-PANE GOODS RECEIVED NOTE (GRN) BUILDER
            </h2>
            <p className="font-mono-tabular text-[11px] text-text-secondary">
              RECEIVE SUPPLIER DELIVERIES DIRECTLY INTO {branchCode} INVENTORY &amp; +INBOUND_GRN LEDGER
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 grid gap-4 lg:grid-cols-12">
        {/* Left Pane: Supplier & Line Inputs */}
        <div className="space-y-3 lg:col-span-7">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                SUPPLIER
              </label>
              <select
                value={supplierCode}
                onChange={(e) => setSupplierCode(e.target.value)}
                className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 text-xs font-semibold"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                SUPPLIER INVOICE NO
              </label>
              <input
                type="text"
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                placeholder="e.g. PWD-INV-2026-409"
                className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                RECEIVED BY
              </label>
              <input
                type="text"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                INBOUND SKU LINES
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

            {lines.map((line, idx) => (
              <div
                key={`${line.sku}-${idx}`}
                className="grid items-center gap-2 rounded-[4px] border border-border-strong bg-surface-elevated p-2 sm:grid-cols-12"
              >
                <div className="sm:col-span-6">
                  <select
                    aria-label="Select SKU"
                    value={line.sku}
                    onChange={(e) => updateLine(idx, { sku: e.target.value })}
                    className="h-8 w-full rounded-[4px] border border-border-strong bg-surface px-2 text-xs font-semibold"
                  >
                    {products.map((p) => (
                      <option key={p.sku} value={p.sku}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min={1}
                    aria-label="Quantity received"
                    value={line.quantity_received}
                    onChange={(e) =>
                      updateLine(idx, { quantity_received: Math.max(1, Number(e.target.value)) })
                    }
                    className="h-8 w-full rounded-[4px] border border-border-strong bg-surface px-2 font-mono-tabular text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    aria-label="Unit cost KSh"
                    value={line.unit_cost_ksh}
                    onChange={(e) => updateLine(idx, { unit_cost_ksh: Number(e.target.value) })}
                    className="h-8 w-full rounded-[4px] border border-border-strong bg-surface px-2 font-mono-tabular text-xs"
                  />
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <button
                    type="button"
                    onClick={() => removeLine(idx)}
                    aria-label="Remove line"
                    className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-status-void-fg bg-status-void-bg text-status-void-fg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div>
            <label
              htmlFor="grn-audit-notes"
              className="mb-1 block font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase"
            >
              DELIVERY / AUDIT NOTES
            </label>
            <input
              id="grn-audit-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={`e.g. Delivery verified at ${branchCode} loading bay...`}
              className="h-9 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
            />
          </div>
        </div>

        {/* Right Pane: Live Cost Preview & Commit Trigger */}
        <div className="flex flex-col justify-between rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated p-3.5 lg:col-span-5">
          <div>
            <div className="font-display text-xs font-bold tracking-wider uppercase">
              LIVE GRN COST &amp; LEDGER SUMMARY
            </div>
            <div className="mt-2 space-y-1.5 border-y border-dashed border-border-strong py-2.5 font-mono-tabular text-xs">
              {lines.map((l, idx) => (
                <div key={`${l.sku}-summary-${idx}`} className="flex justify-between gap-2">
                  <span className="truncate">
                    {l.sku} × {l.quantity_received}
                  </span>
                  <span className="font-semibold">
                    {formatKsh(l.quantity_received * l.unit_cost_ksh)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono-tabular text-sm font-bold">
              <span>TOTAL INBOUND VALUE:</span>
              <span className="text-brand-secondary">{formatKsh(totalCost)}</span>
            </div>

            {feedback && (
              <div className="mt-3 rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-2 font-mono-tabular text-[11px] font-semibold text-etims-signed-fg">
                {feedback}
              </div>
            )}

            {/* Recent GRNs */}
            <div className="mt-4">
              <div className="font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                RECENT COMMITTED GRNs ({recentGrns.length})
              </div>
              <div className="mt-1.5 max-h-28 space-y-1.5 overflow-y-auto">
                {recentGrns.slice(0, 4).map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between rounded-[2px] border border-border-subtle bg-surface px-2 py-1 font-mono-tabular text-[11px]"
                  >
                    <span className="font-semibold">{g.grn_number}</span>
                    <span>{formatKsh(g.total_cost_ksh)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || lines.length === 0}
            className="keycap-btn mt-4 w-full bg-brand-primary px-4 py-2.5 font-display text-xs font-bold tracking-[0.06em] text-on-brand uppercase disabled:opacity-50"
          >
            {submitting ? 'COMMITTING TO STOCK LEDGER...' : 'COMMIT INBOUND GRN TO STOCK LEDGER'}
          </button>
        </div>
      </form>
    </section>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  History,
  X,
} from 'lucide-react';
import type {
  StockMovement,
  StockMovementPageSize,
  StockMovementSortOrder,
} from '@/lib/types';

interface StockMovementTableProps {
  movements: StockMovement[];
  totalCount: number;
  page: number;
  pageSize: StockMovementPageSize;
  totalPages: number;
  sortOrder: StockMovementSortOrder;
  selectedType: string;
  loading?: boolean;
  onTypeChange: (type: string) => void;
  onSortToggle: () => void;
  onPageSizeChange: (size: StockMovementPageSize) => void;
  onPageChange: (page: number) => void;
}

const MOVEMENT_TYPES = [
  'ALL',
  'SALE_OUT',
  'INBOUND_GRN',
  'VAN_TRANSFER_OUT',
  'VAN_TRANSFER_IN',
  'CONFLICT_RECONCILE',
  'RETURN_IN',
  'DAMAGE_ADJUST',
];

const PAGE_SIZE_OPTIONS: StockMovementPageSize[] = [25, 20, 15, 10];

export function StockMovementTable({
  movements,
  totalCount,
  page,
  pageSize,
  totalPages,
  sortOrder,
  selectedType,
  loading = false,
  onTypeChange,
  onSortToggle,
  onPageSizeChange,
  onPageChange,
}: StockMovementTableProps) {
  const [selectedMovement, setSelectedMovement] = useState<StockMovement | null>(null);

  const closeModal = useCallback(() => setSelectedMovement(null), []);

  useEffect(() => {
    if (!selectedMovement) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMovement, closeModal]);

  const startIndex = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = totalCount === 0 ? 0 : Math.min(totalCount, (page - 1) * pageSize + movements.length);

  return (
    <section className="keycap-card bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-brand-secondary" />
          <div>
            <h2 className="font-display text-sm font-bold tracking-[0.06em] uppercase">
              APPEND-ONLY STOCK MOVEMENT AUDIT LEDGER
            </h2>
            <p className="font-mono-tabular text-[11px] text-text-secondary">
              IMMUTABLE LEDGER •{' '}
              {totalCount === 0
                ? '0 RECORDS'
                : `SHOWING ${startIndex}–${endIndex} OF ${totalCount} RECORD(S)`}{' '}
              • CLICK ANY ROW FOR FULL AUDIT &amp; NOTES
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSortToggle}
          disabled={loading}
          title="Toggle chronological sort order"
          className="keycap-btn inline-flex h-8 items-center gap-1.5 bg-surface-elevated px-2.5 font-display text-[10px] font-bold tracking-wider text-text-primary uppercase disabled:opacity-50"
        >
          {sortOrder === 'newest' ? (
            <ArrowDownWideNarrow className="h-3.5 w-3.5 text-brand-primary" />
          ) : (
            <ArrowUpNarrowWide className="h-3.5 w-3.5 text-brand-secondary" />
          )}
          <span>{sortOrder === 'newest' ? 'TIME: NEWEST FIRST' : 'TIME: EARLIEST FIRST'}</span>
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {MOVEMENT_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => onTypeChange(type)}
            className={`keycap-btn px-2 py-1 font-display text-[10px] font-bold tracking-wider uppercase ${
              selectedType === type
                ? 'bg-brand-primary text-on-brand'
                : 'bg-surface-elevated text-text-primary'
            }`}
          >
            {type.replaceAll('_', ' ')}
          </button>
        ))}
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className={`w-full border-collapse text-left font-mono-tabular text-xs transition-opacity ${loading ? 'opacity-60' : 'opacity-100'}`}>
          <thead>
            <tr className="border-b-[1.5px] border-border-strong bg-surface-subtle text-[10px] tracking-wider text-text-secondary uppercase">
              <th className="px-2.5 py-2">
                <button
                  type="button"
                  onClick={onSortToggle}
                  className="inline-flex items-center gap-1 uppercase hover:text-text-primary"
                >
                  <span>TIMESTAMP</span>
                  <span className="text-[9px] text-brand-primary">
                    {sortOrder === 'newest' ? '▼' : '▲'}
                  </span>
                </button>
              </th>
              <th className="px-2.5 py-2">MOVEMENT TYPE</th>
              <th className="px-2.5 py-2">SKU / PRODUCT</th>
              <th className="px-2.5 py-2">TERMINAL</th>
              <th className="px-2.5 py-2 text-right">BEFORE</th>
              <th className="px-2.5 py-2 text-right">DELTA</th>
              <th className="px-2.5 py-2 text-right">AFTER</th>
              <th className="px-2.5 py-2">REFERENCE / CLIENT TX</th>
              <th className="w-8 px-2 py-2" aria-label="Inspect" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {movements.map((m) => {
              const isPositive = m.quantity_delta > 0;
              return (
                <tr
                  key={m.id}
                  onClick={() => setSelectedMovement(m)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMovement(m);
                    }
                  }}
                  className="cursor-pointer transition-colors hover:bg-surface-elevated"
                >
                  <td className="whitespace-nowrap px-2.5 py-2 text-[11px] text-text-secondary">
                    {new Date(m.created_at).toLocaleString('en-KE', {
                      month: 'short',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold ${
                        m.movement_type === 'INBOUND_GRN' ||
                        m.movement_type === 'CONFLICT_RECONCILE' ||
                        m.movement_type === 'VAN_TRANSFER_IN'
                          ? 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                          : m.movement_type === 'VAN_TRANSFER_OUT'
                          ? 'border-offline-queued-fg bg-offline-queued-bg text-offline-queued-fg'
                          : 'border-border-strong bg-surface-elevated text-text-primary'
                      }`}
                    >
                      {isPositive ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
                      )}
                      {m.movement_type}
                    </span>
                  </td>
                  <td className="px-2.5 py-2">
                    <div className="font-semibold text-text-primary">{m.sku}</div>
                    <div className="max-w-[240px] truncate text-[10px] text-text-secondary">
                      {m.product_name}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-[11px]">
                    {m.terminal_code || 'BACKOFFICE'}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right text-text-secondary">
                    {m.balance_before}
                  </td>
                  <td
                    className={`whitespace-nowrap px-2.5 py-2 text-right font-bold ${
                      isPositive ? 'text-etims-signed-fg' : 'text-offline-queued-fg'
                    }`}
                  >
                    {isPositive ? `+${m.quantity_delta}` : m.quantity_delta}
                  </td>
                  <td
                    className={`whitespace-nowrap px-2.5 py-2 text-right font-bold ${
                      m.balance_after < 0 ? 'text-status-void-fg' : 'text-text-primary'
                    }`}
                  >
                    {m.balance_after}
                  </td>
                  <td className="px-2.5 py-2">
                    <div className="font-semibold">{m.reference_code}</div>
                    {m.client_tx_id && (
                      <div className="max-w-[180px] truncate text-[10px] text-text-muted">
                        {m.client_tx_id}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right text-text-muted">
                    <ChevronRight className="ml-auto h-4 w-4" />
                  </td>
                </tr>
              );
            })}
            {movements.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  className="px-4 py-8 text-center text-xs text-text-secondary"
                >
                  {loading
                    ? 'LOADING AUDIT LEDGER...'
                    : 'NO STOCK MOVEMENTS MATCH THE CURRENT FILTER.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination & Rows-Per-Page Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3 font-mono-tabular text-[11px]">
        <div className="flex items-center gap-2">
          <label
            htmlFor="ledger-page-size"
            className="font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase"
          >
            ROWS PER PAGE:
          </label>
          <select
            id="ledger-page-size"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value) as StockMovementPageSize)}
            className="h-8 rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2 font-mono-tabular text-[11px] font-bold text-text-primary"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size} {size === 25 ? '(Max / Default)' : 'rows'}
              </option>
            ))}
          </select>
        </div>

        <div className="text-[11px] text-text-secondary">
          {totalCount === 0
            ? 'PAGE 0 OF 0'
            : `SHOWING ${startIndex}–${endIndex} OF ${totalCount} • PAGE ${page} OF ${totalPages}`}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(1)}
            disabled={loading || page <= 1}
            aria-label="First page"
            className="keycap-btn flex h-8 w-8 items-center justify-center bg-surface-elevated disabled:opacity-40"
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={loading || page <= 1}
            aria-label="Previous page"
            className="keycap-btn flex h-8 items-center gap-1 bg-surface-elevated px-2.5 font-display text-[10px] font-bold uppercase disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>PREV</span>
          </button>
          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            disabled={loading || page >= totalPages}
            aria-label="Next page"
            className="keycap-btn flex h-8 items-center gap-1 bg-surface-elevated px-2.5 font-display text-[10px] font-bold uppercase disabled:opacity-40"
          >
            <span>NEXT</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onPageChange(totalPages)}
            disabled={loading || page >= totalPages}
            aria-label="Last page"
            className="keycap-btn flex h-8 w-8 items-center justify-center bg-surface-elevated disabled:opacity-40"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {selectedMovement && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Stock movement details for ${selectedMovement.sku}`}
          onClick={closeModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="keycap-card w-full max-w-lg bg-surface p-5 text-text-primary"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                      selectedMovement.movement_type === 'INBOUND_GRN' ||
                      selectedMovement.movement_type === 'CONFLICT_RECONCILE' ||
                      selectedMovement.movement_type === 'VAN_TRANSFER_IN'
                        ? 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                        : selectedMovement.movement_type === 'VAN_TRANSFER_OUT'
                        ? 'border-offline-queued-fg bg-offline-queued-bg text-offline-queued-fg'
                        : 'border-border-strong bg-surface-elevated text-text-primary'
                    }`}
                  >
                    {selectedMovement.quantity_delta > 0 ? (
                      <ArrowUpRight className="h-3 w-3" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" />
                    )}
                    {selectedMovement.movement_type}
                  </span>
                  <span className="rounded-[2px] border border-border-strong bg-brand-primary px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-on-brand">
                    {selectedMovement.sku}
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-sm font-bold uppercase">
                  {selectedMovement.product_name}
                </h3>
                <div className="mt-0.5 font-mono-tabular text-[11px] text-text-muted">
                  {new Date(selectedMovement.created_at).toLocaleString('en-KE')}
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close audit detail modal"
                className="keycap-btn flex h-8 w-8 shrink-0 items-center justify-center bg-surface-elevated"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Balance Delta Strip */}
            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center font-mono-tabular">
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">BEFORE</div>
                <div className="mt-0.5 text-base font-bold text-text-secondary">
                  {selectedMovement.balance_before}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-strong bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">DELTA</div>
                <div
                  className={`mt-0.5 text-base font-bold ${
                    selectedMovement.quantity_delta > 0
                      ? 'text-etims-signed-fg'
                      : 'text-offline-queued-fg'
                  }`}
                >
                  {selectedMovement.quantity_delta > 0
                    ? `+${selectedMovement.quantity_delta}`
                    : selectedMovement.quantity_delta}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">AFTER</div>
                <div
                  className={`mt-0.5 text-base font-bold ${
                    selectedMovement.balance_after < 0
                      ? 'text-status-void-fg'
                      : 'text-text-primary'
                  }`}
                >
                  {selectedMovement.balance_after}
                </div>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="mt-3 grid gap-2.5 font-mono-tabular text-[11px] sm:grid-cols-2">
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">RECORDED BY</div>
                <div className="mt-0.5 font-semibold text-text-primary">
                  {selectedMovement.recorded_by || 'System'}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">BRANCH / TERMINAL</div>
                <div className="mt-0.5 font-semibold text-text-primary">
                  {selectedMovement.branch_code} • {selectedMovement.terminal_code || 'BACKOFFICE'}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">REFERENCE CODE</div>
                <div className="mt-0.5 break-all font-semibold text-text-primary">
                  {selectedMovement.reference_code}
                </div>
              </div>
              <div className="rounded-[4px] border border-border-subtle bg-surface-elevated p-2.5">
                <div className="text-[10px] text-text-muted uppercase">CLIENT TX (UUIDv7)</div>
                <div className="mt-0.5 break-all text-[10px] font-semibold text-text-primary">
                  {selectedMovement.client_tx_id || 'N/A (Backoffice Entry)'}
                </div>
              </div>
            </div>

            {/* Audit Comment / Notes */}
            <div className="mt-3 rounded-[4px] border-[1.5px] border-brand-primary/60 bg-brand-soft/40 p-3">
              <div className="font-mono-tabular text-[10px] font-bold text-text-muted uppercase">
                AUDIT NOTES / REASON
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs font-medium text-text-primary">
                {selectedMovement.notes || 'No notes recorded for this entry.'}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3">
              <span className="font-mono-tabular text-[10px] text-text-muted">
                IMMUTABLE RECORD • ID: {selectedMovement.id.slice(0, 8)}...
              </span>
              <button
                type="button"
                onClick={closeModal}
                className="keycap-btn h-8 bg-brand-primary px-4 font-display text-[11px] font-bold text-on-brand uppercase"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

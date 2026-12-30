'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { useAuth } from '@/components/auth/AuthProvider';
import { CommandHeader } from '@/components/layout/CommandHeader';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';
import { BranchTransferBuilder } from '@/components/inventory/BranchTransferBuilder';
import { GrnSplitBuilder } from '@/components/inventory/GrnSplitBuilder';
import { StockMovementTable } from '@/components/inventory/StockMovementTable';
import { OutboxSyncDrawer } from '@/components/pos/OutboxSyncDrawer';
import {
  fetchCatalogBootstrap,
  fetchGrns,
  fetchStockMovementsPage,
  fetchStockTransfers,
  fetchSuppliers,
  fetchSystemOverview,
} from '@/lib/api';
import type {
  GoodsReceivedNote,
  ProductWithStock,
  StockMovement,
  StockMovementPageSize,
  StockMovementSortOrder,
  StockTransferRecord,
  Supplier,
  SyncBatchLog,
} from '@/lib/types';
import { formatKsh } from '@/lib/vat';

function InventoryAndGrnInner() {
  const { user, branches } = useAuth();
  const { branchCode, effectiveOffline, searchQuery, syncRevision, bumpSyncRevision } =
    useDukaSyncShell();
  const canCreateGrn = user?.role === 'OWNER' || user?.role === 'STORE_MANAGER';

  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [ledgerType, setLedgerType] = useState<string>('ALL');
  const [ledgerSort, setLedgerSort] = useState<StockMovementSortOrder>('newest');
  const [ledgerPage, setLedgerPage] = useState<number>(1);
  const [ledgerPageSize, setLedgerPageSize] = useState<StockMovementPageSize>(25);
  const [ledgerTotal, setLedgerTotal] = useState<number>(0);
  const [ledgerTotalPages, setLedgerTotalPages] = useState<number>(1);
  const [ledgerLoading, setLedgerLoading] = useState<boolean>(false);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(searchQuery);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [grns, setGrns] = useState<GoodsReceivedNote[]>([]);
  const [transfers, setTransfers] = useState<StockTransferRecord[]>([]);
  const [recentBatches, setRecentBatches] = useState<SyncBatchLog[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery), 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Reset pagination to page 1 when branch or search filter changes.
  useEffect(() => {
    setLedgerPage(1);
  }, [branchCode, debouncedQuery]);

  const loadData = useCallback(async () => {
    if (!branchCode) return;
    const bootstrap = await fetchCatalogBootstrap(branchCode, effectiveOffline);
    setProducts(bootstrap.data.products);

    if (!effectiveOffline) {
      const [sups, grnList, transferList, overview] = await Promise.all([
        fetchSuppliers(),
        fetchGrns(branchCode),
        fetchStockTransfers(branchCode),
        fetchSystemOverview(branchCode),
      ]);
      setSuppliers(sups);
      setGrns(grnList);
      setTransfers(transferList);
      setRecentBatches(overview.recent_sync_batches);
    }
  }, [branchCode, effectiveOffline]);

  const loadMovements = useCallback(async () => {
    if (!branchCode || effectiveOffline) return;
    setLedgerLoading(true);
    try {
      const res = await fetchStockMovementsPage({
        branchCode,
        movementType: ledgerType,
        searchQuery: debouncedQuery,
        sort: ledgerSort,
        page: ledgerPage,
        pageSize: ledgerPageSize,
      });
      setMovements(res.results);
      setLedgerTotal(res.count);
      setLedgerTotalPages(res.total_pages);
      if (res.page !== ledgerPage) {
        setLedgerPage(res.page);
      }
    } finally {
      setLedgerLoading(false);
    }
  }, [branchCode, effectiveOffline, ledgerType, debouncedQuery, ledgerSort, ledgerPage, ledgerPageSize]);

  useEffect(() => {
    void loadData();
  }, [loadData, syncRevision]);

  useEffect(() => {
    void loadMovements();
  }, [loadMovements, syncRevision]);

  const handleTypeChange = (nextType: string) => {
    setLedgerType(nextType);
    setLedgerPage(1);
  };

  const handleSortToggle = () => {
    setLedgerSort((prev) => (prev === 'newest' ? 'oldest' : 'newest'));
    setLedgerPage(1);
  };

  const handlePageSizeChange = (nextSize: StockMovementPageSize) => {
    setLedgerPageSize(nextSize);
    setLedgerPage(1);
  };

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <CommandHeader />

      <main className="mx-auto max-w-[1600px] space-y-4 p-3 lg:p-5">
        {/* Live Branch SKU Snapshot Strip */}
        <section className="keycap-card bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
            <div>
              <h1 className="font-display text-base font-bold tracking-[0.06em] uppercase">
                INVENTORY CONTROL &amp; PROCUREMENT LEDGER — {branchCode}
              </h1>
              <p className="font-mono-tabular text-[11px] text-text-secondary">
                LIVE OPTIMISTIC VERSION COUNTERS &amp; LOW-STOCK REORDER ALERTS
              </p>
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {products.map((p) => {
              const isNegative = p.quantity_on_hand < 0;
              const isLow = p.quantity_on_hand >= 0 && p.quantity_on_hand <= p.reorder_threshold;
              return (
                <div
                  key={p.id}
                  className={`rounded-[4px] border-[1.5px] p-2.5 ${
                    isNegative
                      ? 'border-status-void-fg bg-status-void-bg'
                      : isLow
                      ? 'border-offline-queued-fg bg-offline-queued-bg'
                      : 'border-border-strong bg-surface-elevated'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-tabular text-[10px] font-semibold">
                    <span>{p.sku}</span>
                    <span className="text-text-secondary">v{p.inventory_version}</span>
                  </div>
                  <div className="mt-1 line-clamp-1 text-xs font-semibold">{p.name}</div>
                  <div className="mt-2 flex items-baseline justify-between font-mono-tabular">
                    <span
                      className={`text-lg font-bold ${
                        isNegative
                          ? 'text-status-void-fg'
                          : isLow
                          ? 'text-offline-queued-fg'
                          : 'text-etims-signed-fg'
                      }`}
                    >
                      {p.quantity_on_hand} {p.unit_of_measure}
                    </span>
                    <span className="text-[10px] text-text-secondary">
                      COST {formatKsh(p.cost_price_ksh)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {canCreateGrn ? (
          <>
            <GrnSplitBuilder
              branchCode={branchCode}
              defaultReceivedBy={user?.full_name ?? ''}
              suppliers={suppliers}
              products={products}
              recentGrns={grns}
              onGrnCommitted={() => bumpSyncRevision()}
            />
            <BranchTransferBuilder
              activeBranchCode={branchCode}
              branches={branches}
              products={products}
              recentTransfers={transfers}
              onTransferCommitted={() => bumpSyncRevision()}
            />
          </>
        ) : (
          <section className="keycap-card bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-brand-secondary" />
                <div>
                  <h2 className="font-display text-sm font-bold tracking-[0.06em] uppercase">
                    GOODS RECEIVED NOTES (GRNs) — READ-ONLY AUDIT MODE
                  </h2>
                  <p className="font-mono-tabular text-[11px] text-text-secondary">
                    ROLE {user?.role} CAN AUDIT STOCK &amp; GRN HISTORY ONLY • OWNER / STORE_MANAGER REQUIRED TO POST NEW GRNs
                  </p>
                </div>
              </div>
              <span className="rounded-[2px] border border-brand-secondary bg-brand-secondary-soft px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-brand-secondary">
                {grns.length} RECORD(S)
              </span>
            </div>

            {grns.length === 0 ? (
              <p className="mt-3 font-mono-tabular text-xs text-text-muted">
                No Goods Received Notes recorded yet for {branchCode}.
              </p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {grns.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-[4px] border border-border-strong bg-surface-elevated p-3 font-mono-tabular text-xs"
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{g.grn_number}</span>
                      <span className="text-brand-secondary">{formatKsh(g.total_cost_ksh)}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-text-secondary">{g.supplier_name}</div>
                    <div className="mt-0.5 text-[10px] text-text-muted">
                      {g.items.length} line(s) • {g.received_by}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <StockMovementTable
          movements={movements}
          totalCount={ledgerTotal}
          page={ledgerPage}
          pageSize={ledgerPageSize}
          totalPages={ledgerTotalPages}
          sortOrder={ledgerSort}
          selectedType={ledgerType}
          loading={ledgerLoading}
          onTypeChange={handleTypeChange}
          onSortToggle={handleSortToggle}
          onPageSizeChange={handlePageSizeChange}
          onPageChange={setLedgerPage}
        />
      </main>

      <OutboxSyncDrawer recentBatches={recentBatches} />
    </div>
  );
}

export default function InventoryAndGrnPage() {
  return (
    <AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER', 'ACCOUNTANT']}>
      <InventoryAndGrnInner />
    </AuthGuard>
  );
}

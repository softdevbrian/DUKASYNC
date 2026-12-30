'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, FileCheck2 } from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { CommandHeader } from '@/components/layout/CommandHeader';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';
import { OutboxSyncDrawer } from '@/components/pos/OutboxSyncDrawer';
import { ThermalReceiptPreview } from '@/components/pos/ThermalReceiptPreview';
import { fetchSales, fetchSystemOverview } from '@/lib/api';
import { getLocalReceipts } from '@/lib/offline-db';
import type { SaleTransactionRecord, SyncBatchLog } from '@/lib/types';
import { computeCartVatBreakdown, formatKsh } from '@/lib/vat';

function EtimsTaxConsoleInner() {
  const { branchCode, effectiveOffline, syncRevision } = useDukaSyncShell();
  const [sales, setSales] = useState<SaleTransactionRecord[]>([]);
  const [selectedSale, setSelectedSale] = useState<SaleTransactionRecord | null>(null);
  const [recentBatches, setRecentBatches] = useState<SyncBatchLog[]>([]);
  const shouldAutoSelectRef = useRef<boolean>(true);
  const activeBranchRef = useRef<string>(branchCode);

  useEffect(() => {
    if (activeBranchRef.current !== branchCode) {
      activeBranchRef.current = branchCode;
      shouldAutoSelectRef.current = true;
      setSelectedSale(null);
      setSales([]);
    }
  }, [branchCode]);

  const loadReceipts = useCallback(async () => {
    if (!branchCode) return;
    const requestedBranch = branchCode;
    const local = await getLocalReceipts(requestedBranch);
    if (activeBranchRef.current !== requestedBranch) return;

    if (!effectiveOffline) {
      try {
        const [serverSales, overview] = await Promise.all([
          fetchSales(requestedBranch),
          fetchSystemOverview(requestedBranch),
        ]);
        if (activeBranchRef.current !== requestedBranch) return;
        const serverIds = new Set(serverSales.map((s) => s.client_tx_id));
        const merged = [...local.filter((r) => !serverIds.has(r.client_tx_id)), ...serverSales];
        setSales(merged);
        setRecentBatches(overview.recent_sync_batches);
        setSelectedSale((current) => {
          if (current && merged.some((s) => s.client_tx_id === current.client_tx_id)) {
            return merged.find((s) => s.client_tx_id === current.client_tx_id) ?? current;
          }
          if (shouldAutoSelectRef.current) {
            shouldAutoSelectRef.current = false;
            return merged[0] ?? null;
          }
          return null;
        });
        return;
      } catch {
        if (activeBranchRef.current !== requestedBranch) return;
      }
    }

    setSales(local);
    setSelectedSale((current) => {
      if (current && local.some((s) => s.client_tx_id === current.client_tx_id)) {
        return local.find((s) => s.client_tx_id === current.client_tx_id) ?? current;
      }
      if (shouldAutoSelectRef.current) {
        shouldAutoSelectRef.current = false;
        return local[0] ?? null;
      }
      return null;
    });
  }, [branchCode, effectiveOffline]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts, syncRevision]);

  const handleSelectSale = (sale: SaleTransactionRecord) => {
    shouldAutoSelectRef.current = false;
    setSelectedSale(sale);
  };

  const handleClearPreview = () => {
    shouldAutoSelectRef.current = false;
    setSelectedSale(null);
  };

  const taxSummary = useMemo(() => {
    let totalGross = 0;
    let totalNet = 0;
    let totalVat16 = 0;
    let totalZeroRated = 0;
    let signedCount = 0;
    let queuedCount = 0;

    for (const s of sales) {
      totalGross += Number(s.grand_total_ksh);
      totalNet += Number(s.subtotal_net_ksh);
      totalVat16 += Number(s.total_vat_ksh);
      if (s.etims_status === 'ETIMS_SIGNED') signedCount += 1;
      else queuedCount += 1;

      for (const item of s.items) {
        if (item.tax_category_snapshot === 'Z' || item.tax_category_snapshot === 'X') {
          totalZeroRated += Number(item.line_total_ksh);
        }
      }
    }

    return { totalGross, totalNet, totalVat16, totalZeroRated, signedCount, queuedCount };
  }, [sales]);

  const emptyTotals = useMemo(() => computeCartVatBreakdown([]), []);

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <CommandHeader />

      <main className="mx-auto max-w-[1600px] space-y-4 p-3 lg:p-5">
        <section className="keycap-card bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-brand-secondary" />
              <div>
                <h1 className="font-display text-base font-bold tracking-[0.06em] uppercase">
                  KRA eTIMS OSCU FISCAL CONSOLE &amp; VAT 16% SCHEDULE (DEMO) — {branchCode}
                </h1>
                <p className="text-xs text-text-secondary">
                  Portfolio demonstration of Kenyan OSCU invoice signing, 4-tier VAT categorization (A 16% / Z 0%), and offline provisional receipt upgrading.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated p-3">
              <div className="font-display text-[10px] font-bold tracking-wider text-text-secondary uppercase">
                TOTAL GROSS SALES
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold">
                {formatKsh(taxSummary.totalGross)}
              </div>
              <div className="font-mono-tabular text-[11px] text-text-secondary">
                NET: {formatKsh(taxSummary.totalNet)}
              </div>
            </div>

            <div className="rounded-[4px] border-[1.5px] border-brand-secondary bg-brand-secondary-soft p-3">
              <div className="font-display text-[10px] font-bold tracking-wider text-brand-secondary uppercase">
                OUTPUT VAT 16% (RATE A)
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold text-brand-secondary">
                {formatKsh(taxSummary.totalVat16)}
              </div>
              <div className="font-mono-tabular text-[11px] text-text-secondary">
                ZERO-RATED (Z/X): {formatKsh(taxSummary.totalZeroRated)}
              </div>
            </div>

            <div className="rounded-[4px] border-[1.5px] border-etims-signed-fg bg-etims-signed-bg p-3 text-etims-signed-fg">
              <div className="font-display text-[10px] font-bold tracking-wider uppercase">
                eTIMS OSCU SIGNED INVOICES
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold">
                {taxSummary.signedCount} VERIFIED
              </div>
            </div>

            <div className="rounded-[4px] border-[1.5px] border-offline-queued-fg bg-offline-queued-bg p-3 text-offline-queued-fg">
              <div className="font-display text-[10px] font-bold tracking-wider uppercase">
                OFFLINE PROVISIONAL QUEUED
              </div>
              <div className="mt-1 font-mono-tabular text-lg font-bold">
                {taxSummary.queuedCount} PENDING
              </div>
            </div>
          </div>
        </section>

        {/* Split Table + Live Receipt Inspector */}
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="keycap-card overflow-x-auto bg-surface p-4 lg:col-span-7 xl:col-span-8">
            <h2 className="mb-3 font-display text-xs font-bold tracking-[0.06em] uppercase">
              FISCAL INVOICE REGISTER (CLICK ANY ROW TO INSPECT QR &amp; CU HASH)
            </h2>
            <table className="w-full border-collapse text-left font-mono-tabular text-xs">
              <thead>
                <tr className="border-b-[1.5px] border-border-strong bg-surface-subtle text-[10px] tracking-wider text-text-secondary uppercase">
                  <th className="px-2.5 py-2">RECEIPT / CU INV</th>
                  <th className="px-2.5 py-2">TERMINAL</th>
                  <th className="px-2.5 py-2">STATUS</th>
                  <th className="px-2.5 py-2 text-right">NET (KSh)</th>
                  <th className="px-2.5 py-2 text-right">VAT 16%</th>
                  <th className="px-2.5 py-2 text-right">TOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {sales.map((sale) => {
                  const selected = selectedSale?.client_tx_id === sale.client_tx_id;
                  const signed = sale.etims_status === 'ETIMS_SIGNED';
                  return (
                    <tr
                      key={sale.client_tx_id}
                      onClick={() => handleSelectSale(sale)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-brand-soft' : 'hover:bg-surface-elevated'
                      }`}
                    >
                      <td className="px-2.5 py-2">
                        <div className="font-bold">{sale.provisional_receipt_no}</div>
                        <div className="text-[10px] text-text-secondary">
                          {sale.etims_cu_invoice_no || 'Awaiting OSCU Serial'}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-[11px]">
                        {sale.terminal_code}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold ${
                            signed
                              ? 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                              : 'border-offline-queued-fg bg-offline-queued-bg text-offline-queued-fg'
                          }`}
                        >
                          {signed ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                          {sale.etims_status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-right">
                        {Number(sale.subtotal_net_ksh).toFixed(2)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-right">
                        {Number(sale.total_vat_ksh).toFixed(2)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold">
                        {Number(sale.grand_total_ksh).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <div className="lg:col-span-5 xl:col-span-4">
            {selectedSale ? (
              <ThermalReceiptPreview
                cart={[]}
                cartTotals={emptyTotals}
                activeReceipt={selectedSale}
                clearLabel="CLEAR PREVIEW"
                onClearActiveReceipt={handleClearPreview}
              />
            ) : (
              <div className="keycap-card bg-surface p-6 text-center font-mono-tabular text-xs text-text-secondary">
                {sales.length === 0
                  ? `NO FISCAL RECEIPTS RECORDED FOR ${branchCode}.`
                  : 'PREVIEW CLEARED — CLICK ANY INVOICE ROW TO INSPECT ITS KRA eTIMS RECEIPT.'}
              </div>
            )}
          </div>
        </div>
      </main>

      <OutboxSyncDrawer recentBatches={recentBatches} />
    </div>
  );
}

export default function EtimsTaxConsolePage() {
  return (
    <AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER', 'ACCOUNTANT']}>
      <EtimsTaxConsoleInner />
    </AuthGuard>
  );
}

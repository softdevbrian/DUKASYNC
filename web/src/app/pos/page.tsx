'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Banknote, Check, Minus, Phone, Plus, Smartphone, Trash2 } from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { useAuth } from '@/components/auth/AuthProvider';
import { CommandHeader } from '@/components/layout/CommandHeader';
import { useDukaSyncShell } from '@/components/layout/DukaSyncShellProvider';
import { OutboxSyncDrawer } from '@/components/pos/OutboxSyncDrawer';
import { RecruiterDemoArena } from '@/components/pos/RecruiterDemoArena';
import { SkuRegisterGrid } from '@/components/pos/SkuRegisterGrid';
import { ThermalReceiptPreview } from '@/components/pos/ThermalReceiptPreview';
import {
  fetchCatalogBootstrap,
  fetchSales,
  fetchSystemOverview,
  resetDemoStateApi,
  syncOutboxBatch,
  triggerDemoConflictApi,
  triggerMpesaStkPush,
} from '@/lib/api';
import {
  clearLocalReceipts,
  decrementLocalSkuStock,
  enqueueOfflineSale,
  generateUuidV7,
  getLocalReceipts,
  getPendingOutboxQueue,
  saveLocalReceipt,
} from '@/lib/offline-db';
import type {
  Branch,
  Category,
  PaymentMethod,
  ProductWithStock,
  QueuedSaleTransaction,
  SaleTransactionRecord,
  SyncBatchLog,
} from '@/lib/types';
import { computeCartVatBreakdown, formatKsh, type CartEntry } from '@/lib/vat';

function PosRegisterInner() {
  const { user, organization, demoLoginEnabled } = useAuth();
  const {
    branchCode,
    terminalCode,
    effectiveOffline,
    toggleOfflineSwitch,
    refreshOutboxTelemetry,
    searchQuery,
    syncRevision,
    bumpSyncRevision,
  } = useDukaSyncShell();

  const [branch, setBranch] = useState<Branch | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [customerPhone, setCustomerPhone] = useState<string>('0712345678');
  const [offlineMpesaCode, setOfflineMpesaCode] = useState<string>('SJK8912M4P');
  const [customerName, setCustomerName] = useState<string>('Walk-In Customer');

  const [activeReceipt, setActiveReceipt] = useState<SaleTransactionRecord | null>(null);
  const [recentReceipts, setRecentReceipts] = useState<SaleTransactionRecord[]>([]);
  const [recentBatches, setRecentBatches] = useState<SyncBatchLog[]>([]);
  const [openConflictsCount, setOpenConflictsCount] = useState<number>(0);
  const [lastSyncedPayload, setLastSyncedPayload] = useState<QueuedSaleTransaction[] | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const cashierDisplayName = user?.full_name || 'Counter Cashier';
  const isDemoWorkspace = Boolean(organization?.is_demo && demoLoginEnabled);

  const loadWorkspaceData = useCallback(async () => {
    if (!branchCode) return;

    try {
      const bootstrap = await fetchCatalogBootstrap(branchCode, effectiveOffline);
      setBranch(bootstrap.data.branch);
      setCategories(bootstrap.data.categories);
      setProducts(bootstrap.data.products);
      setFromCache(bootstrap.fromCache);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Failed to load catalog.');
    }

    const localRecs = await getLocalReceipts(branchCode);

    if (!effectiveOffline) {
      try {
        const [overview, serverSales] = await Promise.all([
          fetchSystemOverview(branchCode),
          fetchSales(branchCode),
        ]);
        setOpenConflictsCount(overview.kpis.open_conflicts_count);
        setRecentBatches(overview.recent_sync_batches);

        const serverTxIds = new Set(serverSales.map((s) => s.client_tx_id));
        const pendingLocal = localRecs.filter((r) => !serverTxIds.has(r.client_tx_id));
        setRecentReceipts([...pendingLocal, ...serverSales]);
        return;
      } catch {
        // Fallback smoothly to cached IndexedDB receipts
      }
    }

    setRecentReceipts(localRecs);
  }, [branchCode, effectiveOffline]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData, syncRevision]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch = selectedCategory === 'ALL' || p.category_code === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, searchQuery]);

  const cartQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of cart) {
      map[entry.product.sku] = entry.quantity;
    }
    return map;
  }, [cart]);

  const cartTotals = useMemo(() => computeCartVatBreakdown(cart), [cart]);

  const handleAddToCart = (product: ProductWithStock) => {
    setActiveReceipt(null);
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.product.sku === product.sku);
      if (idx === -1) return [...prev, { product, quantity: 1 }];
      const next = [...prev];
      next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
      return next;
    });
  };

  const handleUpdateQty = (sku: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.sku === sku ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const commitSaleEntries = useCallback(
    async (
      entriesToCommit: CartEntry[],
      method: PaymentMethod,
      forceOfflineQueue: boolean,
      customCustomer = customerName,
      customMpesaCode = offlineMpesaCode
    ) => {
      if (entriesToCommit.length === 0 || !branchCode) return;

      const totals = computeCartVatBreakdown(entriesToCommit);
      const clientTxId = generateUuidV7();
      const provisionalNo = `PROV-${branchCode.split('-')[0]}-${clientTxId.slice(-5).toUpperCase()}`;
      const nowIso = new Date().toISOString();

      let finalMpesaCode =
        method === 'MPESA_OFFLINE_TILL' ? customMpesaCode.trim().toUpperCase() : '';

      if (!forceOfflineQueue && method === 'MPESA_STK') {
        const stk = await triggerMpesaStkPush(customerPhone, totals.grandTotalKsh, branchCode);
        finalMpesaCode = stk.simulated_mpesa_receipt_code;
      }

      const queuedPayload: QueuedSaleTransaction = {
        client_tx_id: clientTxId,
        provisional_receipt_no: provisionalNo,
        branch_code: branchCode,
        terminal_code: terminalCode,
        cashier_name: cashierDisplayName,
        customer_name: customCustomer,
        customer_phone: customerPhone,
        customer_kra_pin: '',
        payment_method: method,
        mpesa_receipt_code: finalMpesaCode,
        amount_tendered_ksh: totals.grandTotalKsh,
        sync_origin: forceOfflineQueue ? 'OFFLINE_OUTBOX_SYNC' : 'ONLINE_DIRECT',
        client_created_at: nowIso,
        subtotal_net_ksh: totals.subtotalNetKsh,
        total_vat_ksh: totals.totalVatKsh,
        grand_total_ksh: totals.grandTotalKsh,
        items: totals.lineItems,
      };

      const updatedProducts = await decrementLocalSkuStock(
        branchCode,
        entriesToCommit.map((e) => ({ sku: e.product.sku, quantity: e.quantity }))
      );
      if (updatedProducts.length > 0) {
        setProducts(updatedProducts);
      }

      if (forceOfflineQueue) {
        await enqueueOfflineSale(queuedPayload);
        const provisionalReceipt: SaleTransactionRecord = {
          id: clientTxId,
          client_tx_id: clientTxId,
          provisional_receipt_no: provisionalNo,
          branch_code: branchCode,
          branch_name: branch?.name || organization?.name || 'DukaSync Store',
          branch_kra_pin: branch?.kra_pin || organization?.kra_pin || 'P051000000Z',
          branch_till_number: branch?.mpesa_till_number || '800100',
          terminal_code: terminalCode,
          cashier_name: cashierDisplayName,
          customer_name: customCustomer,
          customer_phone: customerPhone,
          customer_kra_pin: '',
          payment_method: method,
          mpesa_receipt_code: finalMpesaCode,
          subtotal_net_ksh: totals.subtotalNetKsh,
          total_vat_ksh: totals.totalVatKsh,
          grand_total_ksh: totals.grandTotalKsh,
          amount_tendered_ksh: totals.grandTotalKsh,
          change_due_ksh: 0,
          sync_origin: 'OFFLINE_OUTBOX_SYNC',
          etims_status: 'OFFLINE_QUEUED',
          etims_cu_serial: '',
          etims_cu_invoice_no: '',
          etims_signature_hash: '',
          etims_qr_payload: '',
          etims_signed_at: null,
          has_stock_conflict: false,
          client_created_at: nowIso,
          synced_at: nowIso,
          items: totals.lineItems.map((line, i) => ({
            id: `${clientTxId}-${i}`,
            sku_snapshot: line.sku,
            product_name_snapshot: line.product_name_snapshot || line.sku,
            tax_category_snapshot: line.tax_category_snapshot || 'A',
            quantity: line.quantity,
            unit_price_ksh: line.unit_price_ksh || 0,
            line_net_ksh: line.line_net_ksh || 0,
            line_vat_ksh: line.line_vat_ksh || 0,
            line_total_ksh: line.line_total_ksh || 0,
          })),
        };

        await saveLocalReceipt(provisionalReceipt);
        setActiveReceipt(provisionalReceipt);
        setCart([]);
        await refreshOutboxTelemetry();
        bumpSyncRevision();
        setStatusBanner(
          `Saved OFFLINE provisional receipt ${provisionalNo} (${formatKsh(totals.grandTotalKsh)}) to IndexedDB outbox.`
        );
        return;
      }

      const res = await syncOutboxBatch(branchCode, terminalCode, [queuedPayload], true);
      setLastSyncedPayload([queuedPayload]);
      const signedSale = res.sales[0];
      if (signedSale) {
        setActiveReceipt(signedSale);
      }
      setCart([]);
      await refreshOutboxTelemetry();
      bumpSyncRevision();
      setStatusBanner(
        `Committed ${signedSale?.provisional_receipt_no} -> KRA eTIMS OSCU ${signedSale?.etims_cu_invoice_no} (${res.batch.processing_ms}ms).`
      );
    },
    [
      branch,
      branchCode,
      terminalCode,
      organization,
      cashierDisplayName,
      customerName,
      customerPhone,
      offlineMpesaCode,
      refreshOutboxTelemetry,
      bumpSyncRevision,
    ]
  );

  const handleCheckout = useCallback(async () => {
    if (cart.length === 0 || busyAction) return;
    setBusyAction('checkout');
    try {
      await commitSaleEntries(cart, paymentMethod, effectiveOffline);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setBusyAction(null);
    }
  }, [cart, busyAction, commitSaleEntries, paymentMethod, effectiveOffline]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        void handleCheckout();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCheckout]);

  const handleRingOffline4500Sale = async () => {
    setBusyAction('demo-4500');
    try {
      toggleOfflineSwitch(true);
      const cement =
        products.find((p) => p.sku === 'SKU-001') ??
        products.find((p) => p.sku === 'SKU-CEM-001');
      const paint =
        products.find((p) => p.sku === 'SKU-002') ??
        products.find((p) => p.sku === 'SKU-PNT-001');
      if (!cement || !paint) {
        setStatusBanner('Demo SKUs not loaded yet — ensure Django backend is running.');
        return;
      }
      await commitSaleEntries(
        [
          { product: cement, quantity: 4 },
          { product: paint, quantity: 1 },
        ],
        'CASH',
        true,
        'Kiambu Site Contractor (Offline Demo)'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateDualConflict = async () => {
    setBusyAction('demo-conflict');
    try {
      if (effectiveOffline) {
        toggleOfflineSwitch(false);
      }
      const res = await triggerDemoConflictApi();
      bumpSyncRevision();
      setStatusBanner(res.message);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Failed to simulate conflict.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreAndDrain = async () => {
    setBusyAction('demo-drain');
    try {
      toggleOfflineSwitch(false);
      const pending = await getPendingOutboxQueue(branchCode);
      if (pending.length === 0) {
        setStatusBanner('Network restored ONLINE. Outbox queue is already empty.');
        return;
      }
      const res = await syncOutboxBatch(branchCode, terminalCode, pending, true);
      setLastSyncedPayload(pending);
      if (res.sales.length > 0) {
        setActiveReceipt(res.sales[res.sales.length - 1]);
      }
      await refreshOutboxTelemetry();
      bumpSyncRevision();
      setStatusBanner(
        `Drained ${res.batch.newly_committed_count} offline receipt(s) -> KRA eTIMS SIGNED (${res.batch.idempotent_skipped_count} idempotent skipped, ${res.batch.conflicts_flagged_count} conflict(s)).`
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Drain failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReplayLastBatch = async () => {
    if (!lastSyncedPayload || lastSyncedPayload.length === 0) return;
    setBusyAction('demo-replay');
    try {
      toggleOfflineSwitch(false);
      const res = await syncOutboxBatch(branchCode, terminalCode, lastSyncedPayload, false);
      bumpSyncRevision();
      setStatusBanner(
        `Idempotency Proof: Re-sent ${res.batch.submitted_count} transaction(s) -> newly_committed=${res.batch.newly_committed_count}, idempotent_skipped=${res.batch.idempotent_skipped_count}. Zero duplicate stock deductions!`
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Idempotency replay failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetDemo = async () => {
    setBusyAction('demo-reset');
    try {
      toggleOfflineSwitch(false);
      await clearLocalReceipts();
      await resetDemoStateApi();
      setCart([]);
      setActiveReceipt(null);
      setLastSyncedPayload(null);
      await refreshOutboxTelemetry();
      bumpSyncRevision();
      setStatusBanner('Kiambu Builders Hardware & Field Van KBZ 419T demo database reset to clean baseline.');
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const syncedSalesCount = recentReceipts.filter((r) => r.etims_status === 'ETIMS_SIGNED').length;

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <CommandHeader />

      <main className="mx-auto max-w-[1600px] space-y-4 p-3 lg:p-5">
        {isDemoWorkspace && (
          <RecruiterDemoArena
            syncedSalesCount={syncedSalesCount}
            openConflictsCount={openConflictsCount}
            hasLastSyncedBatch={Boolean(lastSyncedPayload && lastSyncedPayload.length > 0)}
            busyAction={busyAction}
            statusBanner={statusBanner}
            onRingOffline4500Sale={handleRingOffline4500Sale}
            onSimulateDualConflict={handleSimulateDualConflict}
            onRestoreAndDrain={handleRestoreAndDrain}
            onReplayLastBatch={handleReplayLastBatch}
            onResetDemo={handleResetDemo}
          />
        )}

        {!isDemoWorkspace && statusBanner && (
          <div className="rounded-[4px] border-[1.5px] border-border-strong bg-surface px-3.5 py-2 font-mono-tabular text-xs font-semibold text-text-primary">
            {statusBanner}
          </div>
        )}

        {products.length === 0 && !fromCache && (
          <div className="keycap-card flex flex-wrap items-center justify-between gap-3 bg-surface p-4">
            <div>
              <div className="font-display text-xs font-bold uppercase">
                NO PRODUCTS IN CATALOG YET FOR {organization?.name}
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                Add your first hardware/retail SKUs in Team &amp; Catalog Management to start ringing up sales.
              </p>
            </div>
            {(user?.role === 'OWNER' || user?.role === 'STORE_MANAGER') && (
              <Link
                href="/team"
                className="keycap-btn bg-brand-primary px-3.5 py-2 font-display text-xs font-bold text-on-brand uppercase"
              >
                ADD FIRST SKUs
              </Link>
            )}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            <SkuRegisterGrid
              categories={categories}
              products={filteredProducts}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              cartQuantities={cartQuantities}
              onAddToCart={handleAddToCart}
              fromCache={fromCache}
            />

            <section className="keycap-card bg-surface p-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-2">
                <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                  RECENT COUNTER RECEIPTS (TAP TO INSPECT THERMAL TAPE)
                </h2>
                <span className="font-mono-tabular text-[11px] text-text-secondary">
                  SHOWING LATEST {Math.min(recentReceipts.length, 6)}
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {recentReceipts.slice(0, 6).map((sale) => (
                  <button
                    key={sale.client_tx_id}
                    type="button"
                    onClick={() => setActiveReceipt(sale)}
                    className={`keycap-btn p-2.5 text-left ${
                      activeReceipt?.client_tx_id === sale.client_tx_id
                        ? 'bg-brand-soft'
                        : 'bg-surface-elevated'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono-tabular text-xs font-semibold">
                      <span>{sale.provisional_receipt_no}</span>
                      <span
                        className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
                          sale.etims_status === 'ETIMS_SIGNED'
                            ? 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg'
                            : 'border-offline-queued-fg bg-offline-queued-bg text-offline-queued-fg'
                        }`}
                      >
                        {sale.etims_status === 'ETIMS_SIGNED' ? 'eTIMS' : 'QUEUED'}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono-tabular text-xs">
                      <span className="truncate text-text-secondary">{sale.payment_method}</span>
                      <span className="font-semibold">{formatKsh(sale.grand_total_ksh)}</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <div className="space-y-4 lg:col-span-5 xl:col-span-4">
            {cart.length > 0 && !activeReceipt && (
              <section className="keycap-card bg-surface p-3.5">
                <div className="flex items-center justify-between border-b border-border-subtle pb-2">
                  <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                    ACTIVE CART ({cart.reduce((s, c) => s + c.quantity, 0)} UNITS)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="flex items-center gap-1 font-mono-tabular text-[11px] font-semibold text-status-void-fg hover:underline"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>CLEAR</span>
                  </button>
                </div>
                <div className="mt-2.5 max-h-48 space-y-2 overflow-y-auto pr-1">
                  {cart.map(({ product, quantity }) => (
                    <div
                      key={product.sku}
                      className="flex items-center justify-between gap-2 rounded-[4px] border border-border-subtle bg-surface-elevated px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{product.name}</div>
                        <div className="font-mono-tabular text-[10px] text-text-secondary">
                          {formatKsh(product.retail_price_ksh)} / {product.unit_of_measure}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 font-mono-tabular">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(product.sku, -1)}
                          aria-label={`Decrease ${product.name}`}
                          className="keycap-btn flex h-6 w-6 items-center justify-center bg-surface"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-semibold">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(product.sku, 1)}
                          aria-label={`Increase ${product.name}`}
                          className="keycap-btn flex h-6 w-6 items-center justify-center bg-surface"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <ThermalReceiptPreview
              branch={branch}
              cart={cart}
              cartTotals={cartTotals}
              activeReceipt={activeReceipt}
              onClearActiveReceipt={() => setActiveReceipt(null)}
            />

            <section className="keycap-card bg-surface p-3.5">
              <h2 className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                TENDER &amp; CHECKOUT KEYPAD
              </h2>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'CASH', label: 'CASH (KSh)', icon: <Banknote className="h-3.5 w-3.5" /> },
                    { id: 'MPESA_STK', label: 'M-PESA STK', icon: <Smartphone className="h-3.5 w-3.5" /> },
                    {
                      id: 'MPESA_OFFLINE_TILL',
                      label: 'OFFLINE TILL CODE',
                      icon: <Phone className="h-3.5 w-3.5" />,
                    },
                    {
                      id: 'DUKA_CREDIT_TAB',
                      label: 'DUKA CREDIT TAB',
                      icon: <Check className="h-3.5 w-3.5" />,
                    },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`keycap-btn flex items-center gap-1.5 px-2.5 py-2 font-display text-[10px] font-bold tracking-wider uppercase ${
                      paymentMethod === m.id
                        ? 'bg-brand-secondary text-white'
                        : 'bg-surface-elevated text-text-primary'
                    }`}
                  >
                    {m.icon}
                    <span className="truncate">{m.label}</span>
                  </button>
                ))}
              </div>

              <div className="mt-3 space-y-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer Name"
                  aria-label="Customer Name"
                  className="h-8 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 text-xs"
                />

                {paymentMethod === 'MPESA_STK' && (
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Safaricom Phone (e.g. 0712345678)"
                    aria-label="Safaricom Phone Number"
                    className="h-8 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs"
                  />
                )}

                {paymentMethod === 'MPESA_OFFLINE_TILL' && (
                  <input
                    type="text"
                    value={offlineMpesaCode}
                    onChange={(e) => setOfflineMpesaCode(e.target.value)}
                    placeholder="10-char M-Pesa SMS Ref (e.g. SJK8912M4P)"
                    aria-label="Offline M-Pesa Confirmation Code"
                    className="h-8 w-full rounded-[4px] border-[1.5px] border-border-strong bg-surface-elevated px-2.5 font-mono-tabular text-xs uppercase"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || busyAction !== null}
                onClick={() => void handleCheckout()}
                className="keycap-btn mt-3 flex w-full items-center justify-between bg-brand-primary px-4 py-3 text-on-brand disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="font-display text-xs font-bold tracking-[0.06em] uppercase">
                  {effectiveOffline ? 'ISSUE OFFLINE RECEIPT (F9)' : 'COMPLETE SALE & eTIMS SIGN (F9)'}
                </span>
                <span className="font-mono-tabular text-sm font-bold">
                  {formatKsh(cartTotals.grandTotalKsh)}
                </span>
              </button>
            </section>
          </div>
        </div>
      </main>

      <OutboxSyncDrawer recentBatches={recentBatches} />
    </div>
  );
}

export default function PosRegisterPage() {
  return (
    <AuthGuard allowedRoles={['OWNER', 'STORE_MANAGER', 'CASHIER', 'VAN_SALES']}>
      <PosRegisterInner />
    </AuthGuard>
  );
}

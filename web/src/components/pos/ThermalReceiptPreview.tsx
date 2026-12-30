'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Eye, Printer } from 'lucide-react';
import type { Branch, SaleTransactionRecord } from '@/lib/types';
import { formatKsh, type CartEntry, type ComputedVatBreakdown } from '@/lib/vat';

interface ThermalReceiptPreviewProps {
  branch?: Branch | null;
  cart: CartEntry[];
  cartTotals: ComputedVatBreakdown;
  activeReceipt: SaleTransactionRecord | null;
  onClearActiveReceipt: () => void;
  clearLabel?: string;
}

function formatReceiptTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const datePart = dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = dt
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .toUpperCase();
  return `${datePart} • ${timePart}`;
}

/**
 * Generates a deterministic 21x21 pseudo-QR matrix SVG from any KRA eTIMS payload URL
 * so the thermal receipt renders offline with zero external runtime dependencies.
 */
function DeterministicQrSvg({ payload }: { payload: string }) {
  const matrix = useMemo(() => {
    const size = 21;
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isInner;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < payload.length; i += 1) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBottomLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        grid[r][c] = (hash & 1) === 1;
      }
    }
    return grid;
  }, [payload]);

  return (
    <svg
      viewBox="0 0 21 21"
      className="h-20 w-20 rounded-[2px] border border-border-strong bg-white p-1"
      shapeRendering="crispEdges"
      role="img"
      aria-label="KRA eTIMS Verification QR Code"
    >
      {matrix.map((row, rIdx) =>
        row.map((cell, cIdx) =>
          cell ? <rect key={`${rIdx}-${cIdx}`} x={cIdx} y={rIdx} width={1} height={1} fill="#09090B" /> : null
        )
      )}
    </svg>
  );
}

export function ThermalReceiptPreview({
  branch,
  cart,
  cartTotals,
  activeReceipt,
  onClearActiveReceipt,
  clearLabel = 'NEW CART',
}: ThermalReceiptPreviewProps) {
  const [daylightPaper, setDaylightPaper] = useState(false);

  const showingLiveCart = !activeReceipt;
  const isSigned = activeReceipt?.etims_status === 'ETIMS_SIGNED';

  const vatSummaryMeta = useMemo(() => {
    const rateSet = new Set<string>();
    let zeroOrExemptTotal = 0;

    if (showingLiveCart) {
      for (const { product, quantity } of cart) {
        rateSet.add(product.tax_category);
        if (product.tax_category === 'Z' || product.tax_category === 'X') {
          zeroOrExemptTotal += Number(product.retail_price_ksh) * quantity;
        }
      }
    } else if (activeReceipt) {
      for (const item of activeReceipt.items) {
        rateSet.add(item.tax_category_snapshot);
        if (item.tax_category_snapshot === 'Z' || item.tax_category_snapshot === 'X') {
          zeroOrExemptTotal += Number(item.line_total_ksh);
        }
      }
    }

    const hasA = rateSet.has('A');
    const hasE = rateSet.has('E');
    const hasZeroOrExempt = rateSet.has('Z') || rateSet.has('X');

    let vatLabel = 'VAT 16% (RATE A):';
    if (hasA && hasE) {
      vatLabel = 'TOTAL VAT (RATES A/E):';
    } else if (hasE && !hasA) {
      vatLabel = 'VAT 8% (RATE E):';
    } else if (hasA && hasZeroOrExempt) {
      vatLabel = 'VAT 16% (RATE A ITEMS):';
    } else if (!hasA && !hasE && hasZeroOrExempt) {
      vatLabel = 'VAT (ZERO-RATED / EXEMPT):';
    }

    return { vatLabel, zeroOrExemptTotal };
  }, [showingLiveCart, cart, activeReceipt]);

  const paperClasses = daylightPaper
    ? 'bg-[#FAF8F2] text-[#09090B]'
    : 'bg-surface-receipt text-text-primary';

  const mutedPaperText = daylightPaper ? 'text-[#52525B]' : 'text-text-secondary';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-[0.06em] uppercase">
          <Printer className="h-3.5 w-3.5" />
          <span>{showingLiveCart ? 'LIVE REGISTER TAPE' : 'KRA eTIMS THERMAL RECEIPT'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDaylightPaper((v) => !v)}
            className="keycap-btn flex h-6 items-center gap-1 bg-surface-elevated px-2 font-mono-tabular text-[10px] font-semibold text-text-primary"
            title="Toggle bright 80mm thermal paper preview"
          >
            <Eye className="h-3 w-3" />
            <span>{daylightPaper ? 'AUTO TAPE' : 'PAPER VIEW'}</span>
          </button>
          {activeReceipt && (
            <button
              type="button"
              onClick={onClearActiveReceipt}
              className="keycap-btn h-6 bg-brand-primary px-2 font-display text-[10px] font-bold text-on-brand uppercase"
            >
              {clearLabel}
            </button>
          )}
        </div>
      </div>

      {/* Zigzag Thermal Receipt Container */}
      <div className="drop-shadow-[2px_2px_0px_var(--token-shadow-hard)]">
        <div
          className="receipt-zigzag-top"
          style={
            daylightPaper
              ? {
                  background:
                    'linear-gradient(-45deg, #FAF8F2 5px, transparent 0), linear-gradient(45deg, #FAF8F2 5px, transparent 0)',
                  backgroundSize: '10px 7px',
                  backgroundRepeat: 'repeat-x',
                }
              : undefined
          }
        />

        <div className={`border-x-[1.5px] border-border-strong px-4 py-3 font-mono-tabular text-xs ${paperClasses}`}>
          {/* Merchant Header */}
          <div className="border-b border-dashed border-border-strong pb-2.5 text-center">
            <div className="font-display text-sm font-bold tracking-wider uppercase">
              {activeReceipt?.branch_name || branch?.name || 'DUKASYNC HARDWARE DEPOT'}
            </div>
            <div className={`mt-0.5 text-[11px] ${mutedPaperText}`}>
              KRA PIN: {activeReceipt?.branch_kra_pin || branch?.kra_pin || 'P051884921M'} • TILL:{' '}
              {activeReceipt?.branch_till_number || branch?.mpesa_till_number || '849210'}
            </div>
            <div className={`text-[10px] ${mutedPaperText}`}>
              {activeReceipt
                ? `RCPT: ${activeReceipt.provisional_receipt_no} • ${activeReceipt.terminal_code}`
                : 'ACTIVE CART PREVIEW • TAX INCLUSIVE (KSh)'}
            </div>
            {activeReceipt && (
              <>
                <div className={`mt-0.5 text-[10px] font-semibold ${mutedPaperText}`}>
                  DATE: {formatReceiptTimestamp(activeReceipt.client_created_at)}
                </div>
                <div className={`mt-0.5 text-[10px] ${mutedPaperText}`}>
                  CASHIER: {activeReceipt.cashier_name} • CUST: {activeReceipt.customer_name}
                </div>
              </>
            )}
          </div>

          {/* Line Items */}
          <div className="border-b border-dashed border-border-strong py-2.5">
            <div className={`mb-1.5 flex justify-between text-[10px] font-semibold uppercase ${mutedPaperText}`}>
              <span>ITEM / QTY</span>
              <span>TOTAL (KSh)</span>
            </div>

            {showingLiveCart ? (
              cart.length === 0 ? (
                <div className={`py-4 text-center text-[11px] ${mutedPaperText}`}>
                  TAP ANY SKU TILE ON THE LEFT TO RING UP ITEMS
                </div>
              ) : (
                <div className="space-y-2">
                  {cart.map(({ product, quantity }) => {
                    const lineTotal = Number(product.retail_price_ksh) * quantity;
                    return (
                      <div key={product.sku} className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">{product.name}</div>
                          <div className={`text-[10px] ${mutedPaperText}`}>
                            {quantity} × {Number(product.retail_price_ksh).toFixed(2)} [{product.tax_category}{' '}
                            {Number(product.tax_rate_percent)}%]
                          </div>
                        </div>
                        <div className="shrink-0 font-semibold">{lineTotal.toFixed(2)}</div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="space-y-2">
                {activeReceipt.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{item.product_name_snapshot}</div>
                      <div className={`text-[10px] ${mutedPaperText}`}>
                        {item.quantity} × {Number(item.unit_price_ksh).toFixed(2)} [{item.tax_category_snapshot}]
                      </div>
                    </div>
                    <div className="shrink-0 font-semibold">{Number(item.line_total_ksh).toFixed(2)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* VAT Breakdown */}
          <div className="space-y-1 border-b border-dashed border-border-strong py-2.5 text-[11px]">
            <div className="flex justify-between">
              <span className={mutedPaperText}>SUBTOTAL NET (TAX EXCL):</span>
              <span>
                {formatKsh(
                  showingLiveCart ? cartTotals.subtotalNetKsh : Number(activeReceipt.subtotal_net_ksh)
                )}
              </span>
            </div>
            {vatSummaryMeta.zeroOrExemptTotal > 0 && (
              <div className="flex justify-between">
                <span className={mutedPaperText}>ZERO-RATED / EXEMPT (Z/X):</span>
                <span>{formatKsh(vatSummaryMeta.zeroOrExemptTotal)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className={mutedPaperText}>{vatSummaryMeta.vatLabel}</span>
              <span>
                {formatKsh(
                  showingLiveCart ? cartTotals.totalVatKsh : Number(activeReceipt.total_vat_ksh)
                )}
              </span>
            </div>
            <div className="flex justify-between border-t border-border-subtle pt-1.5 text-sm font-bold">
              <span>GRAND TOTAL:</span>
              <span>
                {formatKsh(
                  showingLiveCart ? cartTotals.grandTotalKsh : Number(activeReceipt.grand_total_ksh)
                )}
              </span>
            </div>

            {activeReceipt && (
              <div className={`pt-1 text-[10px] ${mutedPaperText}`}>
                TENDER: {activeReceipt.payment_method}
                {activeReceipt.mpesa_receipt_code ? ` • REF: ${activeReceipt.mpesa_receipt_code}` : ''}
              </div>
            )}
          </div>

          {/* KRA eTIMS OSCU Fiscal Status Footer */}
          {activeReceipt && (
            <div className="pt-2.5">
              {isSigned ? (
                <div className="rounded-[4px] border border-etims-signed-fg bg-etims-signed-bg p-2.5 text-etims-signed-fg">
                  <div className="flex items-center gap-1.5 font-display text-[11px] font-bold tracking-wider uppercase">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>KRA eTIMS OSCU VERIFIED (DEMO)</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                    <div className="min-w-0 space-y-0.5">
                      <div>CU SERIAL: {activeReceipt.etims_cu_serial}</div>
                      <div>CU INV: {activeReceipt.etims_cu_invoice_no}</div>
                      <div>SIG: {activeReceipt.etims_signature_hash}</div>
                      {activeReceipt.etims_signed_at && (
                        <div>SIGNED: {formatReceiptTimestamp(activeReceipt.etims_signed_at)}</div>
                      )}
                    </div>
                    <DeterministicQrSvg payload={activeReceipt.etims_qr_payload} />
                  </div>
                </div>
              ) : (
                <div className="rounded-[4px] border border-offline-queued-fg bg-offline-queued-bg p-2.5 text-offline-queued-fg">
                  <div className="flex items-center gap-1.5 font-display text-[11px] font-bold tracking-wider uppercase">
                    <Clock className="h-3.5 w-3.5" />
                    <span>OFFLINE PROVISIONAL RECEIPT</span>
                  </div>
                  <div className="mt-1 text-[10px]">
                    QUEUED IN LOCAL INDEXEDDB OUTBOX — PENDING KRA eTIMS OSCU SIGNATURE ON RECONNECT
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="receipt-zigzag-bottom"
          style={
            daylightPaper
              ? {
                  background:
                    'linear-gradient(-135deg, #FAF8F2 5px, transparent 0), linear-gradient(135deg, #FAF8F2 5px, transparent 0)',
                  backgroundSize: '10px 7px',
                  backgroundRepeat: 'repeat-x',
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}

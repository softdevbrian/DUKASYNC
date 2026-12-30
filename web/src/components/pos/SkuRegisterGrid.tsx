'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import type { Category, ProductWithStock } from '@/lib/types';
import { formatKsh } from '@/lib/vat';

interface SkuRegisterGridProps {
  categories: Category[];
  products: ProductWithStock[];
  selectedCategory: string;
  onSelectCategory: (code: string) => void;
  cartQuantities: Record<string, number>;
  onAddToCart: (product: ProductWithStock) => void;
  fromCache: boolean;
}

export function SkuRegisterGrid({
  categories,
  products,
  selectedCategory,
  onSelectCategory,
  cartQuantities,
  onAddToCart,
  fromCache,
}: SkuRegisterGridProps) {
  return (
    <section className="keycap-card flex flex-col bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
        <div>
          <h2 className="font-display text-sm font-bold tracking-[0.06em] uppercase">
            POS QUICK-TAP SKU REGISTER
          </h2>
          <p className="font-mono-tabular text-[11px] text-text-secondary">
            SOURCE: {fromCache ? 'LOCAL INDEXEDDB SNAPSHOT' : 'LIVE DJANGO + LOCAL CACHE'} • TAP TILE TO ADD TO RECEIPT
          </p>
        </div>

        {/* Category Filter Keycaps */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            className={`keycap-btn px-2.5 py-1 font-display text-[10px] font-bold tracking-[0.06em] uppercase ${
              selectedCategory === 'ALL'
                ? 'bg-brand-primary text-on-brand'
                : 'bg-surface-elevated text-text-primary'
            }`}
          >
            ALL ({products.length})
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat.code;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.code)}
                className={`keycap-btn flex items-center gap-1.5 px-2.5 py-1 font-display text-[10px] font-bold tracking-[0.06em] uppercase ${
                  active
                    ? 'bg-brand-primary text-on-brand'
                    : 'bg-surface-elevated text-text-primary'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-[1px]"
                  style={{ backgroundColor: cat.accent_hex }}
                />
                <span>{cat.code}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mechanical 4px SKU Tiles */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((product) => {
          const inCart = cartQuantities[product.sku] ?? 0;
          const projectedStock = product.quantity_on_hand - inCart;
          const ratio = Math.max(
            0,
            Math.min(100, Math.round((projectedStock / Math.max(product.reorder_threshold * 3, 10)) * 100))
          );

          let barColor = 'bg-etims-signed-fg';
          let stockPillClass = 'border-etims-signed-fg bg-etims-signed-bg text-etims-signed-fg';
          if (projectedStock < 0) {
            barColor = 'bg-status-void-fg';
            stockPillClass = 'border-status-void-fg bg-status-void-bg text-status-void-fg';
          } else if (projectedStock === 0) {
            barColor = 'bg-status-void-fg';
            stockPillClass = 'border-status-void-fg bg-status-void-bg text-status-void-fg';
          } else if (projectedStock <= product.reorder_threshold) {
            barColor = 'bg-offline-queued-fg';
            stockPillClass = 'border-offline-queued-fg bg-offline-queued-bg text-offline-queued-fg';
          }

          return (
            <button
              key={product.id}
              type="button"
              onClick={() => onAddToCart(product)}
              className={`keycap-btn group relative flex flex-col justify-between overflow-hidden p-3 text-left ${
                inCart > 0 ? 'bg-brand-soft' : 'bg-surface-elevated'
              }`}
            >
              {/* Top Category Color Strip */}
              <div
                className="absolute inset-x-0 top-0 h-1"
                style={{ backgroundColor: product.category_accent_hex }}
              />

              <div className="mt-1 flex items-start justify-between gap-2">
                <span className="rounded-[2px] border border-border-subtle bg-surface px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-text-secondary">
                  {product.sku}
                </span>
                <div className="flex items-center gap-1">
                  <span
                    className={`rounded-[2px] border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                      product.tax_category === 'Z' || product.tax_category === 'X'
                        ? 'border-brand-secondary bg-brand-secondary-soft text-brand-secondary'
                        : 'border-border-subtle bg-surface text-text-secondary'
                    }`}
                  >
                    {product.tax_category === 'A' ? 'A 16%' : `${product.tax_category} ${Number(product.tax_rate_percent)}%`}
                  </span>
                  {inCart > 0 && (
                    <span className="rounded-[2px] border border-border-strong bg-brand-primary px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-on-brand">
                      ×{inCart}
                    </span>
                  )}
                </div>
              </div>

              <div className="my-2.5">
                <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-text-primary">
                  {product.name}
                </h3>
              </div>

              <div className="space-y-2 border-t border-border-subtle pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-base font-semibold text-text-primary">
                    {formatKsh(product.retail_price_ksh)}
                  </span>
                  <span className={`rounded-[2px] border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${stockPillClass}`}>
                    {projectedStock} {product.unit_of_measure}
                  </span>
                </div>

                {/* Live Stock Micro-Bar */}
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-[2px] bg-surface-subtle">
                    <div
                      className={`h-full transition-all ${barColor}`}
                      style={{ width: `${projectedStock <= 0 ? 100 : Math.max(8, ratio)}%` }}
                    />
                  </div>
                  <span className="flex h-5 w-5 items-center justify-center rounded-[2px] border border-border-strong bg-surface text-text-primary group-hover:bg-brand-primary group-hover:text-on-brand">
                    <Plus className="h-3 w-3" />
                  </span>
                </div>
              </div>
            </button>
          );
        })}

        {products.length === 0 && (
          <div className="col-span-full rounded-[4px] border border-dashed border-border-strong bg-surface-subtle p-8 text-center font-mono-tabular text-xs text-text-secondary">
            NO SKUs MATCH YOUR SEARCH OR CATEGORY FILTER.
          </div>
        )}
      </div>
    </section>
  );
}

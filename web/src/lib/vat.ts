import type { ProductWithStock, SaleLineItemPayload } from './types';

export interface CartEntry {
  product: ProductWithStock;
  quantity: number;
}

export interface ComputedVatBreakdown {
  subtotalNetKsh: number;
  totalVatKsh: number;
  rateAVatKsh: number;
  zeroRatedTotalKsh: number;
  grandTotalKsh: number;
  lineItems: SaleLineItemPayload[];
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes Kenyan tax-inclusive net and VAT splits matching the Django backend's
 * Decimal(1 + tax_rate / 100) formula so offline provisional receipts match eTIMS totals to the cent.
 */
export function computeCartVatBreakdown(cart: CartEntry[]): ComputedVatBreakdown {
  let subtotalNetKsh = 0;
  let totalVatKsh = 0;
  let rateAVatKsh = 0;
  let zeroRatedTotalKsh = 0;
  let grandTotalKsh = 0;

  const lineItems: SaleLineItemPayload[] = cart.map(({ product, quantity }) => {
    const unitPrice = Number(product.retail_price_ksh);
    const lineTotal = round2(unitPrice * quantity);
    const taxRate = Number(product.tax_rate_percent);

    let lineNet = lineTotal;
    let lineVat = 0;
    if (taxRate > 0) {
      lineNet = round2(lineTotal / (1 + taxRate / 100));
      lineVat = round2(lineTotal - lineNet);
    }

    subtotalNetKsh = round2(subtotalNetKsh + lineNet);
    totalVatKsh = round2(totalVatKsh + lineVat);
    grandTotalKsh = round2(grandTotalKsh + lineTotal);

    if (product.tax_category === 'A') {
      rateAVatKsh = round2(rateAVatKsh + lineVat);
    } else if (product.tax_category === 'Z' || product.tax_category === 'X') {
      zeroRatedTotalKsh = round2(zeroRatedTotalKsh + lineTotal);
    }

    return {
      sku: product.sku,
      quantity,
      unit_price_ksh: unitPrice,
      expected_local_stock_before: product.quantity_on_hand,
      product_name_snapshot: product.name,
      tax_category_snapshot: product.tax_category,
      line_net_ksh: lineNet,
      line_vat_ksh: lineVat,
      line_total_ksh: lineTotal,
    };
  });

  return {
    subtotalNetKsh,
    totalVatKsh,
    rateAVatKsh,
    zeroRatedTotalKsh,
    grandTotalKsh,
    lineItems,
  };
}

export function formatKsh(amount: number): string {
  return `KSh ${Number(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

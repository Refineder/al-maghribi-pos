import { Decimal, roundMoney, type MoneyLike } from "./money.js";

export interface TotalsLine {
  quantity: number;
  unitPrice: MoneyLike;
}

export interface TotalsOptions {
  discountAmount: MoneyLike;
  discountEnabled: boolean;
  taxEnabled: boolean;
  taxRatePercent: number;
}

export interface Totals {
  subtotal: Decimal;
  discountAmount: Decimal;
  taxAmount: Decimal;
  total: Decimal;
}

/**
 * Pure totals calculation for an invoice.
 * subtotal = Σ(unitPrice * quantity)
 * discount = discountEnabled ? min(discountAmount, subtotal) : 0
 * tax = taxEnabled ? round2((subtotal - discount) * rate/100) : 0
 * total = subtotal - discount + tax
 */
export function computeTotals(lines: TotalsLine[], opts: TotalsOptions): Totals {
  let subtotal = new Decimal(0);
  for (const line of lines) {
    subtotal = subtotal.plus(roundMoney(line.unitPrice).times(line.quantity));
  }
  subtotal = roundMoney(subtotal);

  let discountAmount = new Decimal(0);
  if (opts.discountEnabled) {
    discountAmount = Decimal.min(roundMoney(opts.discountAmount), subtotal);
    if (discountAmount.isNegative()) discountAmount = new Decimal(0);
  }

  const taxable = subtotal.minus(discountAmount);
  let taxAmount = new Decimal(0);
  if (opts.taxEnabled) {
    taxAmount = roundMoney(taxable.times(opts.taxRatePercent).div(100));
  }

  const total = roundMoney(taxable.plus(taxAmount));
  return { subtotal, discountAmount, taxAmount, total };
}

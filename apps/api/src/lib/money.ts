import { Decimal } from "decimal.js";

Decimal.set({ rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export type MoneyLike = Decimal | string | number;

export function toDecimal(value: MoneyLike): Decimal {
  return value instanceof Decimal ? value : new Decimal(value);
}

/** Round to 2 decimal places, half-up. */
export function roundMoney(value: MoneyLike): Decimal {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Format a money value as a fixed 2dp string, e.g. "1250.00". */
export function formatMoney(value: MoneyLike): string {
  return roundMoney(value).toFixed(2);
}

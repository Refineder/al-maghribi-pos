import { describe, expect, it } from "vitest";
import { computeTotals } from "../src/lib/totals.js";
import { formatMoney, roundMoney } from "../src/lib/money.js";

const noFlags = { discountEnabled: false, taxEnabled: false, taxRatePercent: 0, discountAmount: 0 };

describe("computeTotals", () => {
  it("sums line totals into the subtotal", () => {
    const t = computeTotals(
      [
        { quantity: 2, unitPrice: "1200.00" },
        { quantity: 1, unitPrice: "500.00" },
      ],
      noFlags,
    );
    expect(t.subtotal.toFixed(2)).toBe("2900.00");
    expect(t.total.toFixed(2)).toBe("2900.00");
    expect(t.discountAmount.toFixed(2)).toBe("0.00");
    expect(t.taxAmount.toFixed(2)).toBe("0.00");
  });

  it("clamps the discount to the subtotal", () => {
    const t = computeTotals([{ quantity: 1, unitPrice: "100.00" }], {
      discountEnabled: true,
      taxEnabled: false,
      taxRatePercent: 0,
      discountAmount: 250,
    });
    expect(t.discountAmount.toFixed(2)).toBe("100.00");
    expect(t.total.toFixed(2)).toBe("0.00");
  });

  it("ignores the discount when discounts are disabled", () => {
    const t = computeTotals([{ quantity: 1, unitPrice: "100.00" }], {
      discountEnabled: false,
      taxEnabled: false,
      taxRatePercent: 0,
      discountAmount: 40,
    });
    expect(t.discountAmount.toFixed(2)).toBe("0.00");
    expect(t.total.toFixed(2)).toBe("100.00");
  });

  it("computes tax on the discounted subtotal", () => {
    const t = computeTotals([{ quantity: 1, unitPrice: "1000.00" }], {
      discountEnabled: true,
      taxEnabled: true,
      taxRatePercent: 10,
      discountAmount: 100,
    });
    expect(t.subtotal.toFixed(2)).toBe("1000.00");
    expect(t.discountAmount.toFixed(2)).toBe("100.00");
    expect(t.taxAmount.toFixed(2)).toBe("90.00");
    expect(t.total.toFixed(2)).toBe("990.00");
  });

  it("rounds half-up at 0.005", () => {
    expect(roundMoney("1.005").toFixed(2)).toBe("1.01");
    expect(roundMoney("2.675").toFixed(2)).toBe("2.68");
    expect(roundMoney("0.005").toFixed(2)).toBe("0.01");
    expect(roundMoney("0.004").toFixed(2)).toBe("0.00");
  });

  it("rounds tax half-up", () => {
    // 33.33 * 15% = 4.9995 -> 5.00
    const t = computeTotals([{ quantity: 1, unitPrice: "33.33" }], {
      discountEnabled: false,
      taxEnabled: true,
      taxRatePercent: 15,
      discountAmount: 0,
    });
    expect(t.taxAmount.toFixed(2)).toBe("5.00");
    expect(t.total.toFixed(2)).toBe("38.33");
  });

  it("never uses floats: 0.1 + 0.2 style sums stay exact", () => {
    const t = computeTotals(
      [
        { quantity: 1, unitPrice: "0.10" },
        { quantity: 2, unitPrice: "0.10" },
      ],
      noFlags,
    );
    expect(t.subtotal.toFixed(2)).toBe("0.30");
  });

  it("handles an empty invoice", () => {
    const t = computeTotals([], {
      discountEnabled: true,
      taxEnabled: true,
      taxRatePercent: 20,
      discountAmount: 50,
    });
    expect(t.total.toFixed(2)).toBe("0.00");
  });
});

describe("formatMoney", () => {
  it("always renders 2 decimal places", () => {
    expect(formatMoney("1250")).toBe("1250.00");
    expect(formatMoney(0)).toBe("0.00");
    expect(formatMoney("99.999")).toBe("100.00");
  });
});

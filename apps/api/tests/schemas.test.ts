import { describe, expect, it } from "vitest";
import {
  loginSchema,
  payInvoiceSchema,
  saveInvoiceItemsSchema,
  upsertMenuItemSchema,
  upsertRoomSchema,
  upsertUserSchema,
  voidInvoiceSchema,
} from "@cafe/shared";

describe("invoice input schemas", () => {
  it("accepts a valid items payload and defaults discountAmount", () => {
    const parsed = saveInvoiceItemsSchema.parse({
      items: [{ menuItemId: "abc", quantity: 2 }],
    });
    expect(parsed.discountAmount).toBe(0);
  });

  it("rejects non-integer or out-of-range quantities", () => {
    expect(() =>
      saveInvoiceItemsSchema.parse({ items: [{ menuItemId: "a", quantity: 1.5 }] }),
    ).toThrow();
    expect(() =>
      saveInvoiceItemsSchema.parse({ items: [{ menuItemId: "a", quantity: 0 }] }),
    ).toThrow();
    expect(() =>
      saveInvoiceItemsSchema.parse({ items: [{ menuItemId: "a", quantity: 10000 }] }),
    ).toThrow();
  });

  it("rejects negative discounts and oversized item lists", () => {
    expect(() =>
      saveInvoiceItemsSchema.parse({ items: [], discountAmount: -5 }),
    ).toThrow();
    const tooMany = Array.from({ length: 201 }, () => ({ menuItemId: "x", quantity: 1 }));
    expect(() => saveInvoiceItemsSchema.parse({ items: tooMany })).toThrow();
  });

  it("payInvoiceSchema only allows known methods", () => {
    expect(payInvoiceSchema.parse({ paymentMethod: "CASH" }).paymentMethod).toBe("CASH");
    expect(() => payInvoiceSchema.parse({ paymentMethod: "BITCOIN" })).toThrow();
  });

  it("voidInvoiceSchema requires a reason of at least 3 chars", () => {
    expect(() => voidInvoiceSchema.parse({ reason: "no" })).toThrow();
    expect(voidInvoiceSchema.parse({ reason: "mistake" }).reason).toBe("mistake");
  });
});

describe("other schemas", () => {
  it("upsertMenuItemSchema rejects negative prices", () => {
    expect(() =>
      upsertMenuItemSchema.parse({ categoryId: "c", name: "Tea", price: -1 }),
    ).toThrow();
    const ok = upsertMenuItemSchema.parse({ categoryId: "c", name: "Tea", price: 600.5 });
    expect(ok.isActive).toBe(true);
    expect(ok.displayOrder).toBe(0);
  });

  it("upsertRoomSchema enforces integer room numbers", () => {
    expect(() => upsertRoomSchema.parse({ roomNumber: 0, name: "X" })).toThrow();
    expect(upsertRoomSchema.parse({ roomNumber: 3, name: "Room 3" }).isActive).toBe(true);
  });

  it("upsertUserSchema enforces username charset and password length", () => {
    expect(() =>
      upsertUserSchema.parse({ username: "bad name!", name: "X", role: "CASHIER" }),
    ).toThrow();
    expect(() =>
      upsertUserSchema.parse({ username: "ok.user", name: "X", role: "CASHIER", password: "short" }),
    ).toThrow();
    expect(
      upsertUserSchema.parse({ username: "ok.user", name: "X", role: "CASHIER", password: "long-enough" })
        .isActive,
    ).toBe(true);
  });

  it("loginSchema requires both fields", () => {
    expect(() => loginSchema.parse({ username: "admin" })).toThrow();
    expect(loginSchema.parse({ username: "admin", password: "x" }).username).toBe("admin");
  });
});

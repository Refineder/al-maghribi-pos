import { expect, test, type Locator, type Page } from "@playwright/test";

const USERNAME = process.env.E2E_USERNAME ?? "admin";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin-dev-2026";

// The app defaults to Arabic; force English so text selectors below keep working.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "en"));
});

// The POS needs menu items to sell. Ensure two E2E items exist (idempotent).
test.beforeAll(async ({ request }) => {
  const loginRes = await request.post("/api/auth/login", {
    data: { username: USERNAME, password: PASSWORD },
  });
  if (!loginRes.ok()) throw new Error(`E2E setup login failed: ${loginRes.status()}`);

  const categories = await (await request.get("/api/menu/categories")).json();
  let categoryId = categories.find((c: { name: string }) => c.name === "E2E Drinks")?.id;
  if (!categoryId) {
    const created = await request.post("/api/menu/categories", {
      data: { name: "E2E Drinks", displayOrder: 90 },
    });
    categoryId = (await created.json()).id;
  }

  const existing = await (
    await request.get("/api/menu/items?search=E2E&includeInactive=true")
  ).json();
  for (const [i, name] of ["E2E Coffee", "E2E Tea"].entries()) {
    const found = existing.find((it: { name: string }) => it.name === name);
    if (!found) {
      const res = await request.post("/api/menu/items", {
        data: { categoryId, name, price: 100 + i * 50, displayOrder: 90 + i },
      });
      if (!res.ok()) throw new Error(`E2E setup item creation failed: ${res.status()}`);
    } else if (!found.isActive) {
      await request.patch(`/api/menu/items/${found.id}`, {
        data: {
          categoryId: found.categoryId,
          name: found.name,
          description: found.description,
          price: parseFloat(found.price),
          displayOrder: found.displayOrder,
          isActive: true,
        },
      });
    }
  }
});

/** Parse a money string like "1,250.00 SDG" into a number. */
function money(text: string): number {
  return parseFloat(text.replace(/[^0-9.]/g, ""));
}

function formatMoney(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** The bold "Total … SDG" row inside a totals panel. */
function totalRow(page: Page): Locator {
  return page.locator("div.flex.justify-between.text-base.font-bold", { hasText: "Total" });
}

async function login(page: Page, username = USERNAME, password = PASSWORD) {
  await page.goto("/login");
  await page.locator("#username").fill(username);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}

/** Today's paid sales KPI value on the dashboard. */
async function readTodayPaidSales(page: Page): Promise<number> {
  const card = page.locator("div.rounded-lg.border.bg-card", { hasText: "Today's paid sales" });
  await expect(card).toBeVisible();
  return money(await card.locator(".text-2xl").innerText());
}

test("cashier flow: rooms → POS → save → print → pay → invoices → dashboard", async ({ page }) => {
  // Stub window.print before any app code runs; capture the .print-area text
  // synchronously because the component unmounts right after printing.
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__printCalls = 0;
    w.__printedText = null;
    window.print = () => {
      w.__printCalls = (w.__printCalls as number) + 1;
      w.__printedText = document.querySelector(".print-area")?.textContent ?? null;
    };
  });

  // 1. Sign in
  await login(page);

  // 2. Rooms → pick an AVAILABLE room → POS screen
  await page.getByRole("link", { name: "Rooms / POS" }).click();
  await expect(page.getByRole("heading", { name: "Rooms" })).toBeVisible();
  const availableRoom = page.getByRole("button").filter({ hasText: "Available" }).first();
  await expect(availableRoom).toBeVisible();
  const roomText = await availableRoom.innerText();
  const roomNumber = /Room (\d+)/.exec(roomText)?.[1];
  expect(roomNumber, "room card should show a room number").toBeTruthy();
  await availableRoom.click();
  await expect(page).toHaveURL(/\/pos\/[\w-]+/);

  const header = page.getByText(/Invoice #\d+/).first();
  await expect(header).toBeVisible();
  const invoiceNumber = /Invoice #(\d+)/.exec(await header.innerText())?.[1];
  expect(invoiceNumber, "POS header should show an invoice number").toBeTruthy();

  // 3. Add two different menu items; step one's quantity up with "+"
  const itemButtons = page.locator("button.product-card");
  await expect(itemButtons.first()).toBeVisible();
  const itemA = itemButtons.nth(0);
  const itemB = itemButtons.nth(1);
  const nameA = (await itemA.locator("span.line-clamp-2").innerText()).trim();
  const nameB = (await itemB.locator("span.line-clamp-2").innerText()).trim();
  const priceA = money(await itemA.locator("span.text-primary").innerText());
  const priceB = money(await itemB.locator("span.text-primary").innerText());
  expect(priceA).toBeGreaterThan(0);
  expect(priceB).toBeGreaterThan(0);

  await itemA.click();
  await itemB.click();

  const lineA = page.locator("li", { hasText: nameA });
  await expect(lineA).toBeVisible();
  await expect(page.locator("li", { hasText: nameB })).toBeVisible();

  // "+" stepper on line A: minus, [qty input], plus, trash → nth(1)
  await lineA.locator("button").nth(1).click();
  const qtyA = 2;

  const expectedSubtotal = priceA * qtyA + priceB;
  const subtotalRow = page.locator("div.flex.justify-between", { hasText: "Subtotal" }).first();
  await expect
    .poll(async () => money(await subtotalRow.innerText()))
    .toBeCloseTo(expectedSubtotal, 2);
  const displayedTotal = await totalRow(page).innerText();
  expect(money(displayedTotal)).toBeCloseTo(expectedSubtotal, 2); // tax & discount disabled

  // 4. Save Invoice → feedback: "Unsaved changes" disappears, button disables
  await page.getByRole("button", { name: "Save Invoice" }).click();
  await expect(page.getByText("Unsaved changes")).toBeHidden();
  await expect(page.getByRole("button", { name: "Save Invoice" })).toBeDisabled();

  // 5. Persistence: reload and confirm items/totals come back from the API
  await page.reload();
  await expect(page.getByText(`Invoice #${invoiceNumber}`).first()).toBeVisible();
  await expect(page.locator("li", { hasText: nameA })).toBeVisible();
  await expect(page.locator("li", { hasText: nameB })).toBeVisible();
  await expect
    .poll(async () => money(await totalRow(page).innerText()))
    .toBeCloseTo(expectedSubtotal, 2);

  // 6. Print (stubbed) → .print-area captured with invoice number, item, total
  await page.getByRole("button", { name: "Print saved" }).click();
  const printDialog = page.getByRole("dialog");
  await expect(printDialog.getByText("Print invoice")).toBeVisible();
  await printDialog.getByRole("button", { name: "Print", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __printCalls: number }).__printCalls))
    .toBe(1);
  const printedText = await page.evaluate(
    () => (window as unknown as { __printedText: string | null }).__printedText
  );
  expect(printedText, "print-area should have rendered").toBeTruthy();
  expect(printedText).toContain(`#${invoiceNumber}`);
  expect(printedText).toContain(nameA);
  expect(printedText).toContain(`${formatMoney(expectedSubtotal)} SDG`);

  // Dashboard KPI before payment
  await page.goto("/");
  const kpiBefore = await readTodayPaidSales(page);

  // Back to the open invoice via Rooms (room is now Occupied)
  await page.getByRole("link", { name: "Rooms / POS" }).click();
  const roomLabel = page.getByText(`Room ${roomNumber}`, { exact: true });
  const occupiedRoom = page
    .getByRole("button")
    .filter({ has: roomLabel })
    .filter({ hasText: "Occupied" });
  await expect(occupiedRoom).toBeVisible();
  await occupiedRoom.click();
  await expect(page).toHaveURL(/\/pos\/[\w-]+/);
  await expect(page.getByText(`Invoice #${invoiceNumber}`).first()).toBeVisible();

  // 7. Record payment: CASH, confirm → success toast, back to rooms
  await page.getByRole("button", { name: /Payment —/ }).click();
  const payDialog = page.getByRole("dialog");
  await expect(payDialog.getByText("Record payment")).toBeVisible();
  await payDialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "CASH" }).click();
  await payDialog.getByRole("button", { name: "Confirm payment" }).click();
  await expect(page.getByText("Payment recorded")).toBeVisible();
  await expect(page).toHaveURL(/\/rooms$/);

  // 8. Room shows Available again
  const freedRoom = page.getByRole("button").filter({ has: roomLabel });
  await expect(freedRoom.getByText("Available")).toBeVisible();

  // 9. Invoices: find by number → PAID → detail shows items/total/method
  await page.getByRole("link", { name: "Invoices" }).click();
  await page.locator("#f-number").fill(invoiceNumber!);
  await page.getByRole("button", { name: "Apply" }).click();
  const row = page.getByRole("row").filter({ hasText: `#${invoiceNumber}` });
  await expect(row).toBeVisible();
  await expect(row.getByText("PAID")).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/invoices\/[\w-]+/);
  await expect(page.getByRole("heading", { name: `Invoice #${invoiceNumber}` })).toBeVisible();
  await expect(page.getByText("PAID", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: nameA, exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: nameB, exact: true })).toBeVisible();
  await expect
    .poll(async () => money(await totalRow(page).innerText()))
    .toBeCloseTo(expectedSubtotal, 2);
  await expect(page.getByText("Payment method")).toBeVisible();
  await expect(page.getByText("CASH", { exact: true })).toBeVisible();

  // 10. Dashboard: today's paid sales increased by the invoice total
  await page.getByRole("link", { name: "Dashboard" }).click();
  const kpiAfter = await readTodayPaidSales(page);
  expect(kpiAfter).toBeGreaterThan(0);
  expect(kpiAfter - kpiBefore).toBeCloseTo(expectedSubtotal, 2);
});

test("auth guard: unauthenticated visit redirects to /login, wrong password shows error", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  await page.locator("#username").fill(USERNAME);
  await page.locator("#password").fill("definitely-wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/invalid credentials/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

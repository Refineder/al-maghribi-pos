/**
 * Development utility: wipes ALL sales + menu data so you can start fresh.
 * Keeps rooms, users, settings and the audit log. Resets invoice numbering to 1.
 *
 * Usage: CONFIRM=yes pnpm --filter @cafe/api db:clear
 */
import { PrismaClient } from "@prisma/client";

if (process.env.CONFIRM !== "yes") {
  console.error("Refusing to run without CONFIRM=yes — this deletes ALL invoices, payments and menu data.");
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const [payments, invoiceItems, invoices, menuItems, categories] = await prisma.$transaction([
    prisma.payment.deleteMany(),
    prisma.invoiceItem.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.menuItem.deleteMany(),
    prisma.menuCategory.deleteMany(),
  ]);
  await prisma.counter.update({ where: { key: "invoiceNumber" }, data: { value: 0 } });
  console.log(
    `Cleared: ${payments.count} payments, ${invoiceItems.count} line items, ${invoices.count} invoices, ` +
      `${menuItems.count} menu items, ${categories.count} categories. Invoice numbering reset.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

import { Prisma, type PrismaClient } from "@prisma/client";
import {
  type InvoiceDetail,
  type InvoiceItemDto,
  type InvoiceListItem,
  type SaveInvoiceItemsInput,
  type PaymentMethod,
  type SessionUser,
} from "@cafe/shared";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors.js";
import { computeTotals } from "../../lib/totals.js";
import { formatMoney, roundMoney } from "../../lib/money.js";
import { audit } from "../../lib/audit.js";
import { getSettings } from "../settings/service.js";

const detailInclude = {
  room: true,
  cashier: true,
  voidedBy: { select: { name: true } },
  items: true,
} satisfies Prisma.InvoiceInclude;

type InvoiceWithIncludes = Prisma.InvoiceGetPayload<{ include: typeof detailInclude }>;

function toItemDto(item: InvoiceWithIncludes["items"][number]): InvoiceItemDto {
  return {
    id: item.id,
    menuItemId: item.menuItemId,
    itemName: item.itemNameSnapshot,
    quantity: item.quantity,
    unitPrice: item.unitPrice.toFixed(2),
    lineTotal: item.lineTotal.toFixed(2),
  };
}

export function toInvoiceDetail(inv: InvoiceWithIncludes): InvoiceDetail {
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    roomId: inv.roomId,
    roomNumber: inv.room.roomNumber,
    roomName: inv.room.name,
    cashierId: inv.cashierId,
    cashierName: inv.cashier.name,
    status: inv.status,
    subtotal: inv.subtotal.toFixed(2),
    discountAmount: inv.discountAmount.toFixed(2),
    taxAmount: inv.taxAmount.toFixed(2),
    total: inv.total.toFixed(2),
    paymentMethod: inv.paymentMethod,
    receiptImageUrl: inv.receiptImageUrl,
    items: inv.items.map(toItemDto),
    createdAt: inv.createdAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
    paidAt: inv.paidAt?.toISOString() ?? null,
    voidedAt: inv.voidedAt?.toISOString() ?? null,
    voidedByName: inv.voidedBy?.name ?? null,
    voidReason: inv.voidReason,
  };
}

type ListInvoice = Prisma.InvoiceGetPayload<{
  include: { room: true; cashier: { select: { name: true } }; _count: { select: { items: true } } };
}>;

export function toInvoiceListItem(inv: ListInvoice): InvoiceListItem {
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    roomNumber: inv.room.roomNumber,
    roomName: inv.room.name,
    cashierName: inv.cashier.name,
    itemCount: inv._count.items,
    total: inv.total.toFixed(2),
    paymentMethod: inv.paymentMethod,
    status: inv.status,
    createdAt: inv.createdAt.toISOString(),
    paidAt: inv.paidAt?.toISOString() ?? null,
  };
}

export const listInclude = {
  room: true,
  cashier: { select: { name: true } },
  _count: { select: { items: true } },
} satisfies Prisma.InvoiceInclude;

async function loadDetail(prisma: PrismaClient, id: string): Promise<InvoiceDetail> {
  const inv = await prisma.invoice.findUnique({ where: { id }, include: detailInclude });
  if (!inv) throw notFound("Invoice not found");
  return toInvoiceDetail(inv);
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export async function createInvoice(
  prisma: PrismaClient,
  roomId: string,
  cashier: SessionUser,
): Promise<InvoiceDetail> {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw notFound("Room not found");
  if (!room.isActive) throw badRequest("Room is not active");

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ value: bigint }[]>`
        UPDATE "Counter" SET value = value + 1 WHERE key = 'invoiceNumber' RETURNING value`;
      if (rows.length === 0) throw new Error("invoiceNumber counter is missing");
      const invoiceNumber = Number(rows[0].value);
      return tx.invoice.create({
        data: { invoiceNumber, roomId, cashierId: cashier.id },
        include: detailInclude,
      });
    });
    return toInvoiceDetail(invoice);
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict("Room already has an open invoice");
    throw err;
  }
}

export async function saveInvoiceItems(
  prisma: PrismaClient,
  invoiceId: string,
  input: SaveInvoiceItemsInput,
  user: SessionUser,
): Promise<InvoiceDetail> {
  const settings = await getSettings(prisma);
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status !== "OPEN") throw conflict("Invoice is not open");
  if (invoice.cashierId !== user.id && user.role !== "MANAGER" && user.role !== "ADMIN") {
    // A waiter assigned to the invoice's room (either shift) may manage its invoice too.
    const isAssignedWaiter =
      user.role === "WAITER" &&
      (await prisma.room.count({
        where: {
          id: invoice.roomId,
          OR: [{ morningWaiterId: user.id }, { nightWaiterId: user.id }],
        },
      })) > 0;
    if (!isAssignedWaiter) {
      throw forbidden("Only the owning cashier, the room's assigned waiter, or a manager can edit this invoice");
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      const menuItemIds = [...new Set(input.items.map((i) => i.menuItemId))];
      const menuItems = await tx.menuItem.findMany({ where: { id: { in: menuItemIds } } });
      const byId = new Map(menuItems.map((m) => [m.id, m]));

      const bad: string[] = [];
      for (const line of input.items) {
        const item = byId.get(line.menuItemId);
        if (!item) bad.push(`${line.menuItemId} (unknown)`);
        else if (!item.isActive) bad.push(`${item.name} (inactive)`);
      }
      if (bad.length > 0) throw badRequest(`Invalid menu items: ${bad.join(", ")}`);

      await tx.invoiceItem.deleteMany({ where: { invoiceId } });

      // Merge duplicate menuItemIds by summing quantities.
      const merged = new Map<string, number>();
      for (const line of input.items) {
        merged.set(line.menuItemId, (merged.get(line.menuItemId) ?? 0) + line.quantity);
      }

      const lines: { quantity: number; unitPrice: Prisma.Decimal }[] = [];
      for (const [menuItemId, quantity] of merged) {
        const item = byId.get(menuItemId)!;
        const unitPrice = roundMoney(item.price);
        const lineTotal = roundMoney(unitPrice.times(quantity));
        lines.push({ quantity, unitPrice });
        await tx.invoiceItem.create({
          data: {
            invoiceId,
            menuItemId,
            itemNameSnapshot: item.name,
            quantity,
            unitPrice,
            lineTotal,
          },
        });
      }

      const totals = computeTotals(
        lines.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPrice })),
        {
          discountAmount: input.discountAmount,
          discountEnabled: settings.discountEnabled,
          taxEnabled: settings.taxEnabled,
          taxRatePercent: settings.taxRatePercent,
        },
      );

      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          subtotal: totals.subtotal,
          discountAmount: totals.discountAmount,
          taxAmount: totals.taxAmount,
          total: totals.total,
        },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) throw conflict("Could not save invoice items");
    throw err;
  }

  return loadDetail(prisma, invoiceId);
}

export async function payInvoice(
  prisma: PrismaClient,
  invoiceId: string,
  paymentMethod: PaymentMethod,
  user: SessionUser,
): Promise<InvoiceDetail> {
  try {
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) throw notFound("Invoice not found");

      // Conditional update guards against concurrent double-pay.
      const updated = await tx.invoice.updateMany({
        where: { id: invoiceId, status: "OPEN" },
        data: { status: "PAID", paidAt: new Date(), paymentMethod },
      });
      if (updated.count === 0) throw conflict("Invoice is not open");

      // Payment.invoiceId is unique — one payment per invoice.
      await tx.payment.create({
        data: {
          invoiceId,
          amount: invoice.total,
          paymentMethod,
          receivedById: user.id,
        },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict("Invoice has already been paid");
    throw err;
  }

  const detail = await loadDetail(prisma, invoiceId);
  await audit(prisma, user.id, "invoice.payment", "Invoice", invoiceId, {
    invoiceNumber: detail.invoiceNumber,
    paymentMethod,
    amount: formatMoney(detail.total),
  });
  return detail;
}

export async function voidInvoice(
  prisma: PrismaClient,
  invoiceId: string,
  reason: string,
  user: SessionUser,
): Promise<InvoiceDetail> {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw notFound("Invoice not found");
  if (invoice.status === "VOID") throw conflict("Invoice is already void");
  if (invoice.status === "OPEN" && user.role !== "MANAGER" && user.role !== "ADMIN") {
    throw forbidden("Voiding an open invoice requires a manager or administrator");
  }
  if (invoice.status === "PAID" && user.role !== "ADMIN") {
    throw forbidden("Voiding a paid invoice requires an administrator");
  }

  await prisma.invoice.update({
    where: { id: invoiceId },
    data: { status: "VOID", voidedAt: new Date(), voidedById: user.id, voidReason: reason },
  });

  const detail = await loadDetail(prisma, invoiceId);
  await audit(prisma, user.id, "invoice.void", "Invoice", invoiceId, {
    invoiceNumber: detail.invoiceNumber,
    previousStatus: invoice.status,
    reason,
  });
  return detail;
}

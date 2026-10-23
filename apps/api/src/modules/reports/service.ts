import type { Prisma, PrismaClient } from "@prisma/client";
import type { ReportData } from "@cafe/shared";
import { Decimal, formatMoney } from "../../lib/money.js";
import { localDayEndExclusive, localDayStartToUtc } from "../../lib/time.js";
import { listInclude, toInvoiceListItem } from "../invoices/service.js";

export interface ReportRange {
  from: string;
  to: string;
  fromUtc: Date;
  toUtcExclusive: Date;
  empty: boolean;
}

export function resolveRange(from: string, to: string, tz: string): ReportRange {
  return {
    from,
    to,
    fromUtc: localDayStartToUtc(from, tz),
    toUtcExclusive: localDayEndExclusive(to, tz),
    empty: from > to,
  };
}

function emptyReport(from: string, to: string): ReportData {
  return {
    range: { from, to },
    kpis: { totalRevenue: "0.00", paidInvoiceCount: 0, averageInvoiceValue: "0.00", itemsSold: 0 },
    salesByDay: [],
    bestSellers: [],
    roomPerformance: [],
    cashierPerformance: [],
    paymentMethods: [],
    openInvoices: [],
    voidedInvoices: [],
  };
}

export async function buildReportData(
  prisma: PrismaClient,
  range: ReportRange,
  tz: string,
): Promise<ReportData> {
  if (range.empty) return emptyReport(range.from, range.to);

  const paidWhere: Prisma.InvoiceWhereInput = {
    status: "PAID",
    paidAt: { gte: range.fromUtc, lt: range.toUtcExclusive },
  };

  const [
    revenueAgg,
    itemsAgg,
    salesByDayRows,
    bestSellerRows,
    roomRows,
    cashierRows,
    paymentRows,
    openInvoices,
    voidedInvoices,
  ] = await Promise.all([
    prisma.invoice.aggregate({
      where: paidWhere,
      _sum: { total: true },
      _count: true,
    }),
    prisma.invoiceItem.aggregate({
      where: { invoice: paidWhere },
      _sum: { quantity: true },
    }),
    prisma.$queryRaw<{ date: string; total: string; count: bigint }[]>`
      SELECT to_char(timezone(${tz}, "paidAt"), 'YYYY-MM-DD') AS date,
             SUM(total)::text AS total,
             COUNT(*)::bigint AS count
      FROM "Invoice"
      WHERE status = 'PAID' AND "paidAt" >= ${range.fromUtc} AND "paidAt" < ${range.toUtcExclusive}
      GROUP BY 1
      ORDER BY 1`,
    prisma.$queryRaw<{ name: string; quantity: bigint; revenue: string }[]>`
      SELECT ii."itemNameSnapshot" AS name,
             SUM(ii.quantity)::bigint AS quantity,
             SUM(ii."lineTotal")::text AS revenue
      FROM "InvoiceItem" ii
      JOIN "Invoice" i ON i.id = ii."invoiceId"
      WHERE i.status = 'PAID' AND i."paidAt" >= ${range.fromUtc} AND i."paidAt" < ${range.toUtcExclusive}
      GROUP BY 1
      ORDER BY quantity DESC, revenue DESC`,
    prisma.$queryRaw<{ roomNumber: number; name: string; invoiceCount: bigint; revenue: string }[]>`
      SELECT r."roomNumber", r.name,
             COUNT(i.id)::bigint AS "invoiceCount",
             SUM(i.total)::text AS revenue
      FROM "Invoice" i
      JOIN "Room" r ON r.id = i."roomId"
      WHERE i.status = 'PAID' AND i."paidAt" >= ${range.fromUtc} AND i."paidAt" < ${range.toUtcExclusive}
      GROUP BY r.id, r."roomNumber", r.name
      ORDER BY revenue DESC`,
    prisma.$queryRaw<{ cashierName: string; invoiceCount: bigint; revenue: string }[]>`
      SELECT u.name AS "cashierName",
             COUNT(i.id)::bigint AS "invoiceCount",
             SUM(i.total)::text AS revenue
      FROM "Invoice" i
      JOIN "User" u ON u.id = i."cashierId"
      WHERE i.status = 'PAID' AND i."paidAt" >= ${range.fromUtc} AND i."paidAt" < ${range.toUtcExclusive}
      GROUP BY u.id, u.name
      ORDER BY revenue DESC`,
    prisma.$queryRaw<{ method: string; count: bigint; total: string }[]>`
      SELECT "paymentMethod" AS method,
             COUNT(*)::bigint AS count,
             SUM(total)::text AS total
      FROM "Invoice"
      WHERE status = 'PAID' AND "paidAt" >= ${range.fromUtc} AND "paidAt" < ${range.toUtcExclusive}
      GROUP BY 1
      ORDER BY total DESC`,
    prisma.invoice.findMany({
      where: { status: "OPEN" },
      include: listInclude,
      orderBy: { createdAt: "desc" },
    }),
    prisma.invoice.findMany({
      where: { status: "VOID", voidedAt: { gte: range.fromUtc, lt: range.toUtcExclusive } },
      include: { ...listInclude, voidedBy: { select: { name: true } } },
      orderBy: { voidedAt: "desc" },
    }),
  ]);

  const totalRevenue = new Decimal(revenueAgg._sum.total ?? 0);
  const paidCount = revenueAgg._count;
  const average = paidCount > 0 ? totalRevenue.div(paidCount) : new Decimal(0);

  return {
    range: { from: range.from, to: range.to },
    kpis: {
      totalRevenue: formatMoney(totalRevenue),
      paidInvoiceCount: paidCount,
      averageInvoiceValue: formatMoney(average),
      itemsSold: itemsAgg._sum.quantity ?? 0,
    },
    salesByDay: salesByDayRows.map((r) => ({
      date: r.date,
      total: formatMoney(r.total),
      count: Number(r.count),
    })),
    bestSellers: bestSellerRows.map((r) => ({
      name: r.name,
      quantity: Number(r.quantity),
      revenue: formatMoney(r.revenue),
    })),
    roomPerformance: roomRows.map((r) => ({
      roomNumber: r.roomNumber,
      name: r.name,
      invoiceCount: Number(r.invoiceCount),
      revenue: formatMoney(r.revenue),
    })),
    cashierPerformance: cashierRows.map((r) => ({
      cashierName: r.cashierName,
      invoiceCount: Number(r.invoiceCount),
      revenue: formatMoney(r.revenue),
    })),
    paymentMethods: paymentRows.map((r) => ({
      method: r.method as ReportData["paymentMethods"][number]["method"],
      count: Number(r.count),
      total: formatMoney(r.total),
    })),
    openInvoices: openInvoices.map(toInvoiceListItem),
    voidedInvoices: voidedInvoices.map((inv) => ({
      ...toInvoiceListItem(inv),
      voidReason: inv.voidReason,
      voidedByName: inv.voidedBy?.name ?? null,
    })),
  };
}

export interface PaidInvoiceExportRow {
  invoiceNumber: number;
  paidAt: Date;
  roomLabel: string;
  cashierName: string;
  itemCount: number;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  total: string;
  paymentMethod: string | null;
}

export async function listPaidInvoicesForExport(
  prisma: PrismaClient,
  range: ReportRange,
): Promise<PaidInvoiceExportRow[]> {
  if (range.empty) return [];
  const invoices = await prisma.invoice.findMany({
    where: { status: "PAID", paidAt: { gte: range.fromUtc, lt: range.toUtcExclusive } },
    include: listInclude,
    orderBy: { paidAt: "asc" },
  });
  return invoices.map((inv) => ({
    invoiceNumber: inv.invoiceNumber,
    paidAt: inv.paidAt!,
    roomLabel: `${inv.room.roomNumber} — ${inv.room.name}`,
    cashierName: inv.cashier.name,
    itemCount: inv._count.items,
    subtotal: inv.subtotal.toFixed(2),
    discountAmount: inv.discountAmount.toFixed(2),
    taxAmount: inv.taxAmount.toFixed(2),
    total: inv.total.toFixed(2),
    paymentMethod: inv.paymentMethod,
  }));
}

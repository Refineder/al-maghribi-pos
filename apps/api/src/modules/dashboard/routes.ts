import type { FastifyInstance } from "fastify";
import type { DashboardSummary } from "@cafe/shared";
import { Decimal, formatMoney } from "../../lib/money.js";
import { addDays, localDayStartToUtc, recentDaysRange } from "../../lib/time.js";
import { getSettings } from "../settings/service.js";
import { listInclude, toInvoiceListItem } from "../invoices/service.js";

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get("/summary", { preHandler: [app.requireAuth] }, async (): Promise<DashboardSummary> => {
    const prisma = app.prisma;
    const settings = await getSettings(prisma);
    const tz = settings.timezone || app.config.defaultTimezone;

    const todayStr = recentDaysRange(tz, 1).todayStr;
    const todayStart = localDayStartToUtc(todayStr, tz);
    const tomorrowStart = localDayStartToUtc(addDays(todayStr, 1), tz);
    const chart = recentDaysRange(tz, 14);
    const thirtyDaysAgo = localDayStartToUtc(addDays(todayStr, -29), tz);

    const [
      todayPaid,
      totalRooms,
      openAgg,
      recentInvoices,
      chartRows,
      bestSellerRows,
      rooms,
      openRoomRows,
      todayByRoom,
    ] = await Promise.all([
      prisma.invoice.aggregate({
        where: { status: "PAID", paidAt: { gte: todayStart, lt: tomorrowStart } },
        _sum: { total: true },
        _count: true,
      }),
      prisma.room.count({ where: { isActive: true } }),
      prisma.invoice.aggregate({
        where: { status: "OPEN" },
        _sum: { total: true },
        _count: true,
      }),
      prisma.invoice.findMany({
        include: listInclude,
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.$queryRaw<{ date: string; total: string; count: bigint }[]>`
        SELECT to_char(timezone(${tz}, "paidAt"), 'YYYY-MM-DD') AS date,
               SUM(total)::text AS total,
               COUNT(*)::bigint AS count
        FROM "Invoice"
        WHERE status = 'PAID' AND "paidAt" >= ${chart.startUtc} AND "paidAt" < ${chart.endUtc}
        GROUP BY 1
        ORDER BY 1`,
      prisma.$queryRaw<{ name: string; quantity: bigint; revenue: string }[]>`
        SELECT ii."itemNameSnapshot" AS name,
               SUM(ii.quantity)::bigint AS quantity,
               SUM(ii."lineTotal")::text AS revenue
        FROM "InvoiceItem" ii
        JOIN "Invoice" i ON i.id = ii."invoiceId"
        WHERE i.status = 'PAID' AND i."paidAt" >= ${thirtyDaysAgo} AND i."paidAt" < ${tomorrowStart}
        GROUP BY 1
        ORDER BY quantity DESC, revenue DESC
        LIMIT 8`,
      prisma.room.findMany({ where: { isActive: true }, orderBy: { displayOrder: "asc" } }),
      prisma.invoice.findMany({ where: { status: "OPEN" }, select: { roomId: true } }),
      prisma.invoice.groupBy({
        by: ["roomId"],
        where: { status: "PAID", paidAt: { gte: todayStart, lt: tomorrowStart } },
        _sum: { total: true },
        _count: true,
      }),
    ]);

    const chartByDate = new Map(chartRows.map((r) => [r.date, r]));
    const salesChart = chart.dates.map((date) => {
      const row = chartByDate.get(date);
      return {
        date,
        total: row ? formatMoney(row.total) : "0.00",
        count: row ? Number(row.count) : 0,
      };
    });

    const openRoomIds = new Set(openRoomRows.map((r) => r.roomId));
    const todayByRoomMap = new Map(todayByRoom.map((r) => [r.roomId, r]));

    return {
      todayPaidSales: formatMoney(todayPaid._sum.total ?? new Decimal(0)),
      todayPaidInvoiceCount: todayPaid._count,
      occupiedRooms: openRoomIds.size,
      totalRooms,
      openInvoiceCount: openAgg._count,
      openInvoiceTotal: formatMoney(openAgg._sum.total ?? new Decimal(0)),
      recentInvoices: recentInvoices.map(toInvoiceListItem),
      salesChart,
      bestSellers: bestSellerRows.map((r) => ({
        name: r.name,
        quantity: Number(r.quantity),
        revenue: formatMoney(r.revenue),
      })),
      roomActivity: rooms.map((room) => {
        const todayStats = todayByRoomMap.get(room.id);
        return {
          roomNumber: room.roomNumber,
          name: room.name,
          occupied: openRoomIds.has(room.id),
          paidToday: formatMoney(todayStats?._sum.total ?? new Decimal(0)),
          invoicesToday: todayStats?._count ?? 0,
        };
      }),
    };
  });
}

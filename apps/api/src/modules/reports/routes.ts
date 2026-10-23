import type { FastifyInstance } from "fastify";
import { z } from "zod";
import ExcelJS from "exceljs";
import type { ReportData } from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { badRequest } from "../../lib/errors.js";
import { isValidDateString } from "../../lib/time.js";
import { getSettings } from "../settings/service.js";
import {
  buildReportData,
  listPaidInvoicesForExport,
  resolveRange,
  type PaidInvoiceExportRow,
} from "./service.js";

const rangeQuerySchema = z.object({
  from: z.string(),
  to: z.string(),
});

function moneyFormat(currency: string): string {
  return `#,##0.00 "${currency}"`;
}

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true };
}

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  const managerOnly = [app.requireAuth, app.requireRole("ADMIN", "MANAGER")];

  app.get("/summary", { preHandler: managerOnly }, async (request): Promise<ReportData> => {
    const q = parse(rangeQuerySchema, request.query);
    if (!isValidDateString(q.from) || !isValidDateString(q.to)) {
      throw badRequest("from and to must be valid YYYY-MM-DD dates");
    }
    const settings = await getSettings(app.prisma);
    const tz = settings.timezone || app.config.defaultTimezone;
    return buildReportData(app.prisma, resolveRange(q.from, q.to, tz), tz);
  });

  app.get("/export", { preHandler: managerOnly }, async (request, reply) => {
    const q = parse(rangeQuerySchema, request.query);
    if (!isValidDateString(q.from) || !isValidDateString(q.to)) {
      throw badRequest("from and to must be valid YYYY-MM-DD dates");
    }
    const settings = await getSettings(app.prisma);
    const tz = settings.timezone || app.config.defaultTimezone;
    const range = resolveRange(q.from, q.to, tz);
    const [report, invoices] = await Promise.all([
      buildReportData(app.prisma, range, tz),
      listPaidInvoicesForExport(app.prisma, range),
    ]);

    const currency = settings.currency || app.config.defaultCurrency;
    const money = moneyFormat(currency);
    const wb = new ExcelJS.Workbook();
    wb.creator = settings.cafeName;

    /* ---- Sheet: Sales Summary ---- */
    const summary = wb.addWorksheet("Sales Summary");
    summary.columns = [{ width: 24 }, { width: 20 }, { width: 14 }];
    summary.addRow([`${settings.cafeName} — Sales Report`]).font = { bold: true, size: 14 };
    summary.addRow([`Range: ${report.range.from} → ${report.range.to}`]);
    summary.addRow([]);
    const kpis: [string, string | number][] = [
      ["Total Revenue", Number(report.kpis.totalRevenue)],
      ["Paid Invoices", report.kpis.paidInvoiceCount],
      ["Average Invoice", Number(report.kpis.averageInvoiceValue)],
      ["Items Sold", report.kpis.itemsSold],
    ];
    for (const [label, value] of kpis) {
      const row = summary.addRow([label, value]);
      row.getCell(1).font = { bold: true };
      if (typeof value === "number" && label !== "Paid Invoices" && label !== "Items Sold") {
        row.getCell(2).numFmt = money;
      }
    }
    summary.addRow([]);
    styleHeader(summary.addRow(["Date", "Total", "Invoices"]));
    for (const day of report.salesByDay) {
      const row = summary.addRow([day.date, Number(day.total), day.count]);
      row.getCell(2).numFmt = money;
    }
    const totalRow = summary.addRow([
      "Total",
      Number(report.kpis.totalRevenue),
      report.kpis.paidInvoiceCount,
    ]);
    totalRow.font = { bold: true };
    totalRow.getCell(2).numFmt = money;

    /* ---- Sheet: Invoice Details ---- */
    const invSheet = wb.addWorksheet("Invoice Details");
    invSheet.columns = [
      { width: 10 },
      { width: 20 },
      { width: 18 },
      { width: 16 },
      { width: 8 },
      { width: 14 },
      { width: 14 },
      { width: 12 },
      { width: 14 },
      { width: 10 },
    ];
    styleHeader(
      invSheet.addRow([
        "Number",
        "Paid At",
        "Room",
        "Cashier",
        "Items",
        "Subtotal",
        "Discount",
        "Tax",
        "Total",
        "Method",
      ]),
    );
    const dtFmt = "yyyy-mm-dd hh:mm";
    for (const inv of invoices as PaidInvoiceExportRow[]) {
      const row = invSheet.addRow([
        inv.invoiceNumber,
        inv.paidAt,
        inv.roomLabel,
        inv.cashierName,
        inv.itemCount,
        Number(inv.subtotal),
        Number(inv.discountAmount),
        Number(inv.taxAmount),
        Number(inv.total),
        inv.paymentMethod ?? "",
      ]);
      row.getCell(2).numFmt = dtFmt;
      for (const col of [6, 7, 8, 9]) row.getCell(col).numFmt = money;
    }
    const invTotalRow = invSheet.addRow([
      "",
      "",
      "",
      "",
      invoices.reduce((s, i) => s + i.itemCount, 0),
      invoices.reduce((s, i) => s + Number(i.subtotal), 0),
      invoices.reduce((s, i) => s + Number(i.discountAmount), 0),
      invoices.reduce((s, i) => s + Number(i.taxAmount), 0),
      invoices.reduce((s, i) => s + Number(i.total), 0),
      "",
    ]);
    invTotalRow.font = { bold: true };
    for (const col of [6, 7, 8, 9]) invTotalRow.getCell(col).numFmt = money;

    /* ---- Sheet: Items Sold ---- */
    const items = wb.addWorksheet("Items Sold");
    items.columns = [{ width: 30 }, { width: 12 }, { width: 16 }];
    styleHeader(items.addRow(["Item", "Quantity", "Revenue"]));
    for (const item of report.bestSellers) {
      const row = items.addRow([item.name, item.quantity, Number(item.revenue)]);
      row.getCell(3).numFmt = money;
    }

    /* ---- Sheet: Room Summary ---- */
    const rooms = wb.addWorksheet("Room Summary");
    rooms.columns = [{ width: 12 }, { width: 22 }, { width: 12 }, { width: 16 }];
    styleHeader(rooms.addRow(["Room #", "Name", "Invoices", "Revenue"]));
    for (const room of report.roomPerformance) {
      const row = rooms.addRow([room.roomNumber, room.name, room.invoiceCount, Number(room.revenue)]);
      row.getCell(4).numFmt = money;
    }

    /* ---- Sheet: Payment Methods ---- */
    const methods = wb.addWorksheet("Payment Methods");
    methods.columns = [{ width: 14 }, { width: 10 }, { width: 16 }];
    styleHeader(methods.addRow(["Method", "Count", "Total"]));
    for (const pm of report.paymentMethods) {
      const row = methods.addRow([pm.method, pm.count, Number(pm.total)]);
      row.getCell(3).numFmt = money;
    }

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    reply.header(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    reply.header(
      "Content-Disposition",
      `attachment; filename="cafe-report-${q.from}-${q.to}.xlsx"`,
    );
    return reply.send(buffer);
  });
}

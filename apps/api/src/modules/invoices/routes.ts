import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  payInvoiceSchema,
  saveInvoiceItemsSchema,
  voidInvoiceSchema,
  INVOICE_STATUSES,
  type InvoiceListItem,
  type Paged,
} from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { badRequest, notFound } from "../../lib/errors.js";
import { isValidDateString } from "../../lib/time.js";
import fs from "node:fs";
import path from "node:path";
import {
  createInvoice,
  listInclude,
  payInvoice,
  saveInvoiceItems,
  toInvoiceDetail,
  toInvoiceListItem,
  voidInvoice,
} from "./service.js";

const createSchema = z.object({ roomId: z.string().min(1) });

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  number: z.coerce.number().int().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  roomId: z.string().optional(),
  cashierId: z.string().optional(),
  status: z.enum(INVOICE_STATUSES).optional(),
});

export async function invoiceRoutes(app: FastifyInstance): Promise<void> {
  app.post("/", { preHandler: [app.requireAuth] }, async (request, reply) => {
    const { roomId } = parse(createSchema, request.body);
    const detail = await createInvoice(app.prisma, roomId, request.user!);
    void reply.status(201);
    return detail;
  });

  app.get("/", { preHandler: [app.requireAuth] }, async (request): Promise<Paged<InvoiceListItem>> => {
    const q = parse(listQuerySchema, request.query);
    if ((q.from && !isValidDateString(q.from)) || (q.to && !isValidDateString(q.to))) {
      throw badRequest("from/to must be valid YYYY-MM-DD dates");
    }
    const where = {
      ...(q.number !== undefined ? { invoiceNumber: q.number } : {}),
      ...(q.roomId ? { roomId: q.roomId } : {}),
      ...(q.cashierId ? { cashierId: q.cashierId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: new Date(`${q.from}T00:00:00.000Z`) } : {}),
              ...(q.to ? { lt: new Date(`${q.to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      app.prisma.invoice.findMany({
        where,
        include: listInclude,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      app.prisma.invoice.count({ where }),
    ]);
    return { data: rows.map(toInvoiceListItem), total, page: q.page, pageSize: q.pageSize };
  });

  app.get("/:id", { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const inv = await app.prisma.invoice.findUnique({
      where: { id },
      include: {
        room: true,
        cashier: true,
        voidedBy: { select: { name: true } },
        items: true,
      },
    });
    if (!inv) throw notFound("Invoice not found");
    return toInvoiceDetail(inv);
  });

  app.put("/:id/items", { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const input = parse(saveInvoiceItemsSchema, request.body);
    return saveInvoiceItems(app.prisma, id, input, request.user!);
  });

  app.post("/:id/payments", { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const input = parse(payInvoiceSchema, request.body);
    return payInvoice(app.prisma, id, input.paymentMethod, request.user!);
  });

  app.post("/:id/void", { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const input = parse(voidInvoiceSchema, request.body);
    return voidInvoice(app.prisma, id, input.reason, request.user!);
  });

  /* ---------- Receipt photo (captured at payment time) ---------- */

  const RECEIPT_MIME_EXT: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
  };

  app.post("/:id/receipt-image", { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const invoice = await app.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw notFound("Invoice not found");
    if (invoice.status === "VOID") throw badRequest("Cannot attach a receipt to a voided invoice");

    const file = await request.file({ limits: { fileSize: 8 * 1024 * 1024 } });
    if (!file) throw badRequest("No image file uploaded");
    const ext = RECEIPT_MIME_EXT[file.mimetype];
    if (!ext) throw badRequest("Only JPEG, PNG or WebP images are allowed");

    const dir = path.resolve(process.cwd(), "uploads", "receipts");
    fs.mkdirSync(dir, { recursive: true });
    for (const e of Object.values(RECEIPT_MIME_EXT)) {
      const old = path.join(dir, `${id}${e}`);
      if (fs.existsSync(old)) fs.unlinkSync(old);
    }
    const buffer = await file.toBuffer().catch(() => null);
    if (!buffer || buffer.length === 0) throw badRequest("Invalid or too large image (max 8 MB)");
    fs.writeFileSync(path.join(dir, `${id}${ext}`), buffer);

    const receiptImageUrl = `/api/uploads/receipts/${id}${ext}?v=${Date.now()}`;
    await app.prisma.invoice.update({ where: { id }, data: { receiptImageUrl } });
    return { id, receiptImageUrl };
  });

  app.delete("/:id/receipt-image", { preHandler: [app.requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const invoice = await app.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw notFound("Invoice not found");
    const dir = path.resolve(process.cwd(), "uploads", "receipts");
    for (const e of Object.values(RECEIPT_MIME_EXT)) {
      const old = path.join(dir, `${id}${e}`);
      if (fs.existsSync(old)) fs.unlinkSync(old);
    }
    await app.prisma.invoice.update({ where: { id }, data: { receiptImageUrl: null } });
    return { ok: true };
  });
}

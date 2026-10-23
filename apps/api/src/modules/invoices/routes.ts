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
}

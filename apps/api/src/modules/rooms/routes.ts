import type { FastifyInstance } from "fastify";
import { getCurrentShift, upsertRoomSchema, type RoomSummary, type UpsertRoomInput } from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { audit } from "../../lib/audit.js";
import { getSettings } from "../settings/service.js";

export async function roomRoutes(app: FastifyInstance): Promise<void> {
  app.get("/", { preHandler: [app.requireAuth] }, async (): Promise<RoomSummary[]> => {
    const [settings, rooms] = await Promise.all([
      getSettings(app.prisma),
      app.prisma.room.findMany({
        orderBy: { displayOrder: "asc" },
        include: {
          morningWaiter: { select: { id: true, name: true } },
          nightWaiter: { select: { id: true, name: true } },
          invoices: {
            where: { status: "OPEN" },
            take: 1,
            include: { cashier: { select: { name: true } } },
          },
        },
      }),
    ]);
    const currentShift = getCurrentShift(settings);
    return rooms.map((room) => {
      const open = room.invoices[0];
      return {
        id: room.id,
        roomNumber: room.roomNumber,
        name: room.name,
        displayOrder: room.displayOrder,
        isActive: room.isActive,
        morningWaiterId: room.morningWaiterId,
        morningWaiterName: room.morningWaiter?.name ?? null,
        nightWaiterId: room.nightWaiterId,
        nightWaiterName: room.nightWaiter?.name ?? null,
        currentShift,
        onDutyWaiterName:
          (currentShift === "MORNING" ? room.morningWaiter?.name : room.nightWaiter?.name) ?? null,
        activeInvoice: open
          ? {
              id: open.id,
              invoiceNumber: open.invoiceNumber,
              total: open.total.toFixed(2),
              openedAt: open.createdAt.toISOString(),
              cashierName: open.cashier.name,
            }
          : null,
      };
    });
  });

  const assertValidWaiter = async (input: UpsertRoomInput) => {
    for (const waiterId of [input.morningWaiterId, input.nightWaiterId]) {
      if (!waiterId) continue;
      const waiter = await app.prisma.user.findUnique({
        where: { id: waiterId },
        select: { role: true, isActive: true },
      });
      if (!waiter || waiter.role !== "WAITER" || !waiter.isActive) {
        throw badRequest("Assigned user must be an active waiter");
      }
    }
  };

  app.post("/", { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] }, async (request, reply) => {
    const input = parse(upsertRoomSchema, request.body);
    const existing = await app.prisma.room.findUnique({ where: { roomNumber: input.roomNumber } });
    if (existing) throw conflict(`Room number ${input.roomNumber} already exists`);
    await assertValidWaiter(input);
    const room = await app.prisma.room.create({ data: input });
    await audit(app.prisma, request.user!.id, "room.create", "Room", room.id, input);
    void reply.status(201);
    return room;
  });

  app.patch("/:id", { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] }, async (request) => {
    const { id } = request.params as { id: string };
    const input = parse(upsertRoomSchema, request.body);
    const room = await app.prisma.room.findUnique({
      where: { id },
      include: { invoices: { where: { status: "OPEN" }, take: 1, select: { id: true } } },
    });
    if (!room) throw notFound("Room not found");
    const hasOpenInvoice = room.invoices.length > 0;
    if (hasOpenInvoice && !input.isActive) {
      throw conflict("Cannot deactivate a room with an open invoice");
    }
    if (hasOpenInvoice && input.roomNumber !== room.roomNumber) {
      throw conflict("Cannot change the room number while it has an open invoice");
    }
    if (input.roomNumber !== room.roomNumber) {
      const clash = await app.prisma.room.findUnique({ where: { roomNumber: input.roomNumber } });
      if (clash) throw conflict(`Room number ${input.roomNumber} already exists`);
    }
    await assertValidWaiter(input);
    const updated = await app.prisma.room.update({ where: { id }, data: input });
    await audit(app.prisma, request.user!.id, "room.update", "Room", id, input);
    return updated;
  });
}

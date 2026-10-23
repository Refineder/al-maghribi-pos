import type { FastifyInstance } from "fastify";
import type { AuditLogDto, Paged } from "@cafe/shared";
import { z } from "zod";
import { parse } from "../../lib/validate.js";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get("/", { preHandler: [app.requireAuth, app.requireRole("ADMIN")] }, async (request): Promise<Paged<AuditLogDto>> => {
    const { page, pageSize } = parse(querySchema, request.query);
    const [rows, total] = await Promise.all([
      app.prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { user: { select: { name: true } } },
      }),
      app.prisma.auditLog.count(),
    ]);
    return {
      data: rows.map((r) => ({
        id: r.id,
        userName: r.user?.name ?? null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        details: r.details,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  });
}

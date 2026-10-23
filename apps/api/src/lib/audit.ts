import type { Prisma, PrismaClient } from "@prisma/client";

type Client = PrismaClient | Prisma.TransactionClient;

export async function audit(
  prisma: Client,
  userId: string | null,
  action: string,
  entityType: string,
  entityId?: string,
  details?: unknown,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId,
      action,
      entityType,
      entityId: entityId ?? null,
      details: details === undefined ? undefined : (details as Prisma.InputJsonValue),
    },
  });
}

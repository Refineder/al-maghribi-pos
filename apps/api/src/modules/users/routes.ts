import type { FastifyInstance } from "fastify";
import { hash } from "@node-rs/argon2";
import { upsertUserSchema, type UserDto, type WaiterDto } from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { audit } from "../../lib/audit.js";

const ARGON_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

function toDto(u: { id: string; username: string; name: string; role: string; shift: string | null; isActive: boolean; createdAt: Date }): UserDto {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role as UserDto["role"],
    shift: u.shift as UserDto["shift"],
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
  };
}

export async function userRoutes(app: FastifyInstance): Promise<void> {
  app.get("/", { preHandler: [app.requireAuth, app.requireRole("ADMIN")] }, async (): Promise<UserDto[]> => {
    const users = await app.prisma.user.findMany({ orderBy: { createdAt: "asc" } });
    return users.map(toDto);
  });

  // Lightweight waiter list for room assignment (managers manage rooms but not users).
  app.get(
    "/waiters",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (): Promise<WaiterDto[]> => {
      const waiters = await app.prisma.user.findMany({
        where: { role: "WAITER", isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, username: true, shift: true },
      });
      return waiters;
    }
  );

  app.post("/", { preHandler: [app.requireAuth, app.requireRole("ADMIN")] }, async (request, reply) => {
    const input = parse(upsertUserSchema, request.body);
    if (!input.password) throw badRequest("password is required when creating a user");
    const existing = await app.prisma.user.findUnique({ where: { username: input.username } });
    if (existing) throw conflict(`Username "${input.username}" is taken`);
    const passwordHash = await hash(input.password, ARGON_OPTS);
    const user = await app.prisma.user.create({
      data: {
        username: input.username,
        name: input.name,
        role: input.role,
        shift: input.role === "WAITER" ? input.shift : null,
        isActive: input.isActive,
        passwordHash,
      },
    });
    await audit(app.prisma, request.user!.id, "user.create", "User", user.id, {
      username: input.username,
      role: input.role,
    });
    void reply.status(201);
    return toDto(user);
  });

  app.patch("/:id", { preHandler: [app.requireAuth, app.requireRole("ADMIN")] }, async (request) => {
    const { id } = request.params as { id: string };
    const input = parse(upsertUserSchema, request.body);
    const target = await app.prisma.user.findUnique({ where: { id } });
    if (!target) throw notFound("User not found");

    const isSelf = target.id === request.user!.id;
    const demoting = target.role === "ADMIN" && input.role !== "ADMIN";
    const deactivating = target.isActive && !input.isActive;
    if (isSelf && (demoting || deactivating)) {
      throw badRequest("You cannot demote or deactivate your own account");
    }
    if ((demoting || deactivating) && target.role === "ADMIN" && target.isActive) {
      const otherAdmins = await app.prisma.user.count({
        where: { role: "ADMIN", isActive: true, id: { not: target.id } },
      });
      if (otherAdmins === 0) throw badRequest("Cannot remove the last active administrator");
    }
    if (input.username !== target.username) {
      const clash = await app.prisma.user.findUnique({ where: { username: input.username } });
      if (clash) throw conflict(`Username "${input.username}" is taken`);
    }

    const passwordHash = input.password ? await hash(input.password, ARGON_OPTS) : undefined;
    const user = await app.prisma.user.update({
      where: { id },
      data: {
        username: input.username,
        name: input.name,
        role: input.role,
        shift: input.role === "WAITER" ? input.shift : null,
        isActive: input.isActive,
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
    await audit(app.prisma, request.user!.id, "user.update", "User", id, {
      username: input.username,
      role: input.role,
      isActive: input.isActive,
      passwordReset: Boolean(passwordHash),
    });
    return toDto(user);
  });
}

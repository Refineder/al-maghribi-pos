import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Role, SessionUser } from "@cafe/shared";
import { forbidden, unauthorized } from "../lib/errors.js";

export const SESSION_COOKIE = "sid";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

declare module "fastify" {
  interface FastifyInstance {
    requireAuth: preHandlerHookHandler;
    requireRole: (...roles: Role[]) => preHandlerHookHandler;
  }
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export function setSessionCookie(reply: FastifyReply, isProduction: boolean, sessionId: string, expiresAt: Date): void {
  reply.setCookie(SESSION_COOKIE, sessionId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    signed: true,
    secure: isProduction,
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

/** Decorates the root instance directly (no encapsulation), so no fastify-plugin needed. */
export async function registerAuth(app: FastifyInstance): Promise<void> {
  app.decorateRequest("user", null);

  app.decorate("requireAuth", async (request: FastifyRequest) => {
    const raw = request.cookies[SESSION_COOKIE];
    if (!raw) throw unauthorized("Not authenticated");
    const unsigned = request.unsignCookie(raw);
    if (!unsigned.valid || !unsigned.value) throw unauthorized("Not authenticated");

    const session = await app.prisma.session.findUnique({
      where: { id: unsigned.value },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) await app.prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      throw unauthorized("Session expired");
    }
    if (!session.user.isActive) throw unauthorized("Account is disabled");

    request.user = {
      id: session.user.id,
      username: session.user.username,
      name: session.user.name,
      role: session.user.role,
    };
  });

  app.decorate("requireRole", (...roles: Role[]) => {
    const guard: preHandlerHookHandler = async (request: FastifyRequest) => {
      if (!request.user) throw unauthorized("Not authenticated");
      if (!roles.includes(request.user.role)) throw forbidden("Insufficient permissions");
    };
    return guard;
  });
}

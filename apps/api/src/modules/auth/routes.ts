import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { verify } from "@node-rs/argon2";
import { loginSchema } from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { unauthorized } from "../../lib/errors.js";
import { SESSION_TTL_MS, clearSessionCookie, setSessionCookie } from "../../plugins/auth.js";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const { username, password } = parse(loginSchema, request.body);

      const user = await app.prisma.user.findUnique({ where: { username } });
      // Uniform failure for unknown user / wrong password.
      const passwordOk = user ? await verify(user.passwordHash, password) : false;
      if (!user || !passwordOk) throw unauthorized("Invalid credentials");
      if (!user.isActive) throw unauthorized("Invalid credentials");

      const sessionId = randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
      await app.prisma.session.create({
        data: { id: sessionId, userId: user.id, expiresAt },
      });

      setSessionCookie(reply, app.config.isProduction, sessionId, expiresAt);
      return {
        user: { id: user.id, username: user.username, name: user.name, role: user.role },
      };
    },
  );

  app.post("/logout", { preHandler: [app.requireAuth] }, async (request, reply) => {
    const raw = request.cookies.sid;
    if (raw) {
      const unsigned = request.unsignCookie(raw);
      if (unsigned.valid && unsigned.value) {
        await app.prisma.session.deleteMany({ where: { id: unsigned.value } });
      }
    }
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.get("/me", { preHandler: [app.requireAuth] }, async (request) => {
    return { user: request.user };
  });
}

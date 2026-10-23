import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import fs from "node:fs";
import path from "node:path";
import rateLimit from "@fastify/rate-limit";
import type { ApiError } from "@cafe/shared";
import { loadConfig, type AppConfig } from "./config.js";
import { HttpError } from "./lib/errors.js";
import { registerPrisma } from "./plugins/prisma.js";
import { registerAuth } from "./plugins/auth.js";
import { authRoutes } from "./modules/auth/routes.js";
import { roomRoutes } from "./modules/rooms/routes.js";
import { menuRoutes } from "./modules/menu/routes.js";
import { invoiceRoutes } from "./modules/invoices/routes.js";
import { dashboardRoutes } from "./modules/dashboard/routes.js";
import { reportRoutes } from "./modules/reports/routes.js";
import { userRoutes } from "./modules/users/routes.js";
import { settingsRoutes } from "./modules/settings/routes.js";
import { auditRoutes } from "./modules/audit/routes.js";

declare module "fastify" {
  interface FastifyInstance {
    config: AppConfig;
  }
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function buildApp(): Promise<FastifyInstance> {
  const config = loadConfig();
  const app = Fastify({
    logger: {
      level: config.isProduction ? "info" : "debug",
    },
    trustProxy: true,
  });

  app.decorate("config", config);

  await app.register(cookie, { secret: config.sessionSecret });
  await app.register(cors, {
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
  });
  await app.register(rateLimit, { global: false });

  const multipart = await import("@fastify/multipart");
  await app.register(multipart.default, {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  });
  const fastifyStatic = (await import("@fastify/static")).default;
  const uploadsDir = path.resolve(process.cwd(), "uploads");
  fs.mkdirSync(uploadsDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: "/api/uploads/",
    decorateReply: false,
  });

  await registerPrisma(app);
  await registerAuth(app);

  // CSRF guard: on mutating methods a present Origin header must be allowed.
  app.addHook("onRequest", async (request) => {
    if (!MUTATING_METHODS.has(request.method)) return;
    const origin = request.headers.origin;
    if (origin && !config.corsOrigins.includes(origin)) {
      throw new HttpError(403, "Origin not allowed", "Forbidden");
    }
  });

  app.setErrorHandler((err: unknown, request, reply) => {
    const isHttp = err instanceof HttpError;
    const fastifyErr = err as { statusCode?: number; message?: string; name?: string };
    const statusCode = isHttp ? err.statusCode : (fastifyErr.statusCode ?? 500);
    const body: ApiError = {
      statusCode,
      error:
        isHttp && err.error
          ? err.error
          : statusCode >= 500
            ? "Internal Server Error"
            : (fastifyErr.name ?? "Error").replace(/FastifyError$/, "") || "Error",
      message: statusCode >= 500 ? "An unexpected error occurred" : (fastifyErr.message ?? "Error"),
    };
    if (statusCode >= 500) request.log.error(err);
    void reply.status(statusCode).send(body);
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ApiError = {
      statusCode: 404,
      error: "Not Found",
      message: `Route ${request.method} ${request.url} not found`,
    };
    void reply.status(404).send(body);
  });

  app.get("/api/health", async () => ({ ok: true }));

  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(roomRoutes, { prefix: "/api/rooms" });
  await app.register(menuRoutes, { prefix: "/api/menu" });
  await app.register(invoiceRoutes, { prefix: "/api/invoices" });
  await app.register(dashboardRoutes, { prefix: "/api/dashboard" });
  await app.register(reportRoutes, { prefix: "/api/reports" });
  await app.register(userRoutes, { prefix: "/api/users" });
  await app.register(settingsRoutes, { prefix: "/api/settings" });
  await app.register(auditRoutes, { prefix: "/api/audit-logs" });

  return app;
}

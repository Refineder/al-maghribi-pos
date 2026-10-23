import type { FastifyInstance } from "fastify";
import { settingsSchema, type CafeSettings } from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { audit } from "../../lib/audit.js";
import { getSettings, saveSettings } from "./service.js";

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/", { preHandler: [app.requireAuth] }, async (): Promise<CafeSettings> => {
    return getSettings(app.prisma);
  });

  app.put("/", { preHandler: [app.requireAuth, app.requireRole("ADMIN")] }, async (request) => {
    const input = parse(settingsSchema, request.body);
    const settings = await saveSettings(app.prisma, input);
    await audit(app.prisma, request.user!.id, "settings.update", "Setting", undefined, input);
    return settings;
  });
}

import type { FastifyInstance } from "fastify";
import {
  upsertCategorySchema,
  upsertMenuItemSchema,
  type MenuCategoryDto,
  type MenuItemDto,
} from "@cafe/shared";
import { parse } from "../../lib/validate.js";
import { badRequest, conflict, notFound } from "../../lib/errors.js";
import { roundMoney } from "../../lib/money.js";
import { audit } from "../../lib/audit.js";
import fs from "node:fs";
import path from "node:path";

export async function menuRoutes(app: FastifyInstance): Promise<void> {
  /* ---------- Categories ---------- */

  app.get("/categories", { preHandler: [app.requireAuth] }, async (): Promise<MenuCategoryDto[]> => {
    const categories = await app.prisma.menuCategory.findMany({
      orderBy: { displayOrder: "asc" },
      include: { _count: { select: { items: true } } },
    });
    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      displayOrder: c.displayOrder,
      itemCount: c._count.items,
    }));
  });

  app.post(
    "/categories",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request, reply) => {
      const input = parse(upsertCategorySchema, request.body);
      const existing = await app.prisma.menuCategory.findUnique({ where: { name: input.name } });
      if (existing) throw conflict(`Category "${input.name}" already exists`);
      const category = await app.prisma.menuCategory.create({ data: input });
      await audit(app.prisma, request.user!.id, "category.create", "MenuCategory", category.id, input);
      void reply.status(201);
      return category;
    },
  );

  app.patch(
    "/categories/:id",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const input = parse(upsertCategorySchema, request.body);
      const category = await app.prisma.menuCategory.findUnique({ where: { id } });
      if (!category) throw notFound("Category not found");
      if (input.name !== category.name) {
        const clash = await app.prisma.menuCategory.findUnique({ where: { name: input.name } });
        if (clash) throw conflict(`Category "${input.name}" already exists`);
      }
      const updated = await app.prisma.menuCategory.update({ where: { id }, data: input });
      await audit(app.prisma, request.user!.id, "category.update", "MenuCategory", id, input);
      return updated;
    },
  );

  app.delete(
    "/categories/:id",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const category = await app.prisma.menuCategory.findUnique({
        where: { id },
        include: { _count: { select: { items: true } } },
      });
      if (!category) throw notFound("Category not found");
      if (category._count.items > 0) {
        throw conflict("Cannot delete a category that still has items");
      }
      await app.prisma.menuCategory.delete({ where: { id } });
      await audit(app.prisma, request.user!.id, "category.delete", "MenuCategory", id, {
        name: category.name,
      });
      return { ok: true };
    },
  );

  /* ---------- Items ---------- */

  app.get("/items", { preHandler: [app.requireAuth] }, async (request): Promise<MenuItemDto[]> => {
    const query = request.query as { search?: string; categoryId?: string; includeInactive?: string };
    const includeInactive = query.includeInactive === "true";
    const items = await app.prisma.menuItem.findMany({
      where: {
        ...(includeInactive ? {} : { isActive: true }),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" as const } } : {}),
      },
      orderBy: [{ category: { displayOrder: "asc" } }, { displayOrder: "asc" }, { name: "asc" }],
      include: { category: { select: { name: true } } },
    });
    const historyRows = await app.prisma.invoiceItem.findMany({
      where: { menuItemId: { in: items.map((i) => i.id) } },
      select: { menuItemId: true },
      distinct: ["menuItemId"],
    });
    const withHistory = new Set(historyRows.map((r) => r.menuItemId));
    return items.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      name: item.name,
      description: item.description,
      imageUrl: item.imageUrl,
      price: item.price.toFixed(2),
      isActive: item.isActive,
      displayOrder: item.displayOrder,
      hasHistory: withHistory.has(item.id),
    }));
  });

  app.post(
    "/items",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request, reply) => {
      const input = parse(upsertMenuItemSchema, request.body);
      const category = await app.prisma.menuCategory.findUnique({ where: { id: input.categoryId } });
      if (!category) throw badRequest("Category not found");
      const price = roundMoney(input.price);
      if (price.isNegative()) throw badRequest("Price cannot be negative");
      const item = await app.prisma.menuItem.create({
        data: { ...input, description: input.description ?? null, price },
      });
      void reply.status(201);
      return item;
    },
  );

  app.patch(
    "/items/:id",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const input = parse(upsertMenuItemSchema, request.body);
      const item = await app.prisma.menuItem.findUnique({ where: { id } });
      if (!item) throw notFound("Menu item not found");
      const category = await app.prisma.menuCategory.findUnique({ where: { id: input.categoryId } });
      if (!category) throw badRequest("Category not found");
      const price = roundMoney(input.price);
      if (price.isNegative()) throw badRequest("Price cannot be negative");

      const priceChanged = !price.equals(roundMoney(item.price));
      const updated = await app.prisma.menuItem.update({
        where: { id },
        data: { ...input, description: input.description ?? null, price },
      });
      if (priceChanged) {
        await audit(app.prisma, request.user!.id, "menuItem.priceChange", "MenuItem", id, {
          name: item.name,
          oldPrice: item.price.toFixed(2),
          newPrice: price.toFixed(2),
        });
      }
      await audit(app.prisma, request.user!.id, "menuItem.update", "MenuItem", id, input);
      return updated;
    },
  );

  /* ---------- Delete item (only when it has no sales history) ---------- */

  app.delete(
    "/items/:id",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const item = await app.prisma.menuItem.findUnique({
        where: { id },
        include: { _count: { select: { invoiceItems: true } } },
      });
      if (!item) throw notFound("Menu item not found");
      if (item._count.invoiceItems > 0) {
        throw conflict(
          "This item appears on past invoices and cannot be deleted — deactivate it instead",
        );
      }
      // remove any stored image file
      const uploadsDir = path.resolve(process.cwd(), "uploads", "menu");
      for (const ext of [".jpg", ".png", ".webp"]) {
        const p = path.join(uploadsDir, `${id}${ext}`);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      await app.prisma.menuItem.delete({ where: { id } });
      await audit(app.prisma, request.user!.id, "menuItem.delete", "MenuItem", id, {
        name: item.name,
      });
      return { ok: true };
    },
  );

  /* ---------- Item images ---------- */
  const IMAGE_MIME_EXT: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
  };

  app.post(
    "/items/:id/image",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const item = await app.prisma.menuItem.findUnique({ where: { id } });
      if (!item) throw notFound("Menu item not found");

      const file = await request.file();
      if (!file) throw badRequest("No image file uploaded");
      const ext = IMAGE_MIME_EXT[file.mimetype];
      if (!ext) throw badRequest("Only JPEG, PNG or WebP images are allowed");

      const uploadsDir = path.resolve(process.cwd(), "uploads", "menu");
      fs.mkdirSync(uploadsDir, { recursive: true });

      // Remove previous image file(s) for this item
      for (const oldExt of Object.values(IMAGE_MIME_EXT)) {
        const oldPath = path.join(uploadsDir, `${id}${oldExt}`);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }

      const filename = `${id}${ext}`;
      const buffer = await file.toBuffer().catch(() => null);
      if (!buffer || buffer.length === 0) throw badRequest("Invalid or too large image (max 5 MB)");
      fs.writeFileSync(path.join(uploadsDir, filename), buffer);

      const imageUrl = `/api/uploads/menu/${filename}?v=${Date.now()}`;
      const updated = await app.prisma.menuItem.update({ where: { id }, data: { imageUrl } });
      await audit(app.prisma, request.user!.id, "menuItem.image", "MenuItem", id, {
        name: item.name,
      });
      void reply.status(200);
      return { id: updated.id, imageUrl: updated.imageUrl };
    },
  );

  app.delete(
    "/items/:id/image",
    { preHandler: [app.requireAuth, app.requireRole("ADMIN", "MANAGER")] },
    async (request) => {
      const { id } = request.params as { id: string };
      const item = await app.prisma.menuItem.findUnique({ where: { id } });
      if (!item) throw notFound("Menu item not found");
      const uploadsDir = path.resolve(process.cwd(), "uploads", "menu");
      for (const ext of Object.values(IMAGE_MIME_EXT)) {
        const p = path.join(uploadsDir, `${id}${ext}`);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      await app.prisma.menuItem.update({ where: { id }, data: { imageUrl: null } });
      await audit(app.prisma, request.user!.id, "menuItem.imageRemove", "MenuItem", id, {
        name: item.name,
      });
      return { ok: true };
    },
  );
}

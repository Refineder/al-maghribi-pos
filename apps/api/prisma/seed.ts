/**
 * Seed: exactly 10 rooms, demo menu categories/items, default settings.
 * Idempotent — safe to run multiple times. Never creates user accounts
 * (use `pnpm seed:admin` for the first administrator).
 */
import { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS } from "@cafe/shared";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const prisma = new PrismaClient();

const rooms = Array.from({ length: 10 }, (_, i) => ({
  roomNumber: i + 1,
  name: `Room ${i + 1}`,
  displayOrder: i + 1,
}));

const categories: { name: string; displayOrder: number; items: { name: string; price: string; description?: string }[] }[] = [
  {
    name: "Hot Drinks",
    displayOrder: 1,
    items: [
      { name: "Espresso", price: "800.00", description: "Single shot" },
      { name: "Cappuccino", price: "1200.00" },
      { name: "Turkish Coffee", price: "900.00" },
      { name: "Karak Tea", price: "600.00" },
    ],
  },
  {
    name: "Cold Drinks",
    displayOrder: 2,
    items: [
      { name: "Iced Latte", price: "1500.00" },
      { name: "Fresh Orange Juice", price: "1000.00" },
      { name: "Mango Smoothie", price: "1800.00" },
      { name: "Soft Drink", price: "500.00" },
    ],
  },
  {
    name: "Desserts",
    displayOrder: 3,
    items: [
      { name: "Cheesecake Slice", price: "2000.00" },
      { name: "Chocolate Brownie", price: "1500.00" },
      { name: "Kunafa", price: "2200.00" },
    ],
  },
  {
    name: "Snacks",
    displayOrder: 4,
    items: [
      { name: "Club Sandwich", price: "2500.00" },
      { name: "Fries", price: "1200.00" },
      { name: "Croissant", price: "900.00" },
    ],
  },
];

async function main() {
  console.log("Seeding rooms...");
  for (const room of rooms) {
    await prisma.room.upsert({
      where: { roomNumber: room.roomNumber },
      update: { name: room.name, displayOrder: room.displayOrder, isActive: true },
      create: room,
    });
  }

  console.log("Seeding menu...");
  const seedImagesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "seed-images");
  const IMAGE_KEYS: Record<string, string> = {
    Espresso: "espresso",
    Cappuccino: "cappuccino",
    "Turkish Coffee": "turkish",
    "Karak Tea": "tea",
    "Iced Latte": "icedlatte",
    "Fresh Orange Juice": "oj",
    "Mango Smoothie": "smoothie",
    "Soft Drink": "soda",
    "Cheesecake Slice": "cheesecake",
    "Chocolate Brownie": "brownie",
    Kunafa: "kunafa",
    "Club Sandwich": "sandwich",
    Fries: "fries",
    Croissant: "croissant",
  };
  const uploadsDir = path.resolve(process.cwd(), "uploads", "menu");
  for (const cat of categories) {
    const category = await prisma.menuCategory.upsert({
      where: { name: cat.name },
      update: { displayOrder: cat.displayOrder },
      create: { name: cat.name, displayOrder: cat.displayOrder },
    });
    for (const [i, item] of cat.items.entries()) {
      let existing = await prisma.menuItem.findFirst({
        where: { categoryId: category.id, name: item.name },
      });
      if (!existing) {
        existing = await prisma.menuItem.create({
          data: {
            categoryId: category.id,
            name: item.name,
            description: item.description ?? "[DEMO] demonstration product",
            price: item.price,
            displayOrder: i + 1,
          },
        });
      }
      // Assign a demo image when the item has none and a bundled image exists.
      const imageKey = IMAGE_KEYS[item.name];
      if (!existing.imageUrl && imageKey) {
        const src = path.join(seedImagesDir, `${imageKey}.jpg`);
        if (fs.existsSync(src)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
          fs.copyFileSync(src, path.join(uploadsDir, `${existing.id}.jpg`));
          await prisma.menuItem.update({
            where: { id: existing.id },
            data: { imageUrl: `/api/uploads/menu/${existing.id}.jpg` },
          });
        }
      }
    }
  }

  console.log("Seeding settings...");
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({
      where: { key },
      update: {},
      create: { key, value: value as never },
    });
  }

  await prisma.counter.upsert({
    where: { key: "invoiceNumber" },
    update: {},
    create: { key: "invoiceNumber", value: 0 },
  });

  const roomCount = await prisma.room.count({ where: { isActive: true } });
  const itemCount = await prisma.menuItem.count();
  console.log(`Seed complete: ${roomCount} active rooms, ${itemCount} menu items.`);
  console.log("No user accounts were created. Run `pnpm seed:admin` to create the first administrator.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

import type { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS, type CafeSettings, type SettingsInput } from "@cafe/shared";

export async function getSettings(prisma: PrismaClient): Promise<CafeSettings> {
  const rows = await prisma.setting.findMany();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const v = map.get(key);
    if (v !== undefined && v !== null) out[key] = v;
  }
  return out as unknown as CafeSettings;
}

export async function saveSettings(prisma: PrismaClient, input: SettingsInput): Promise<CafeSettings> {
  for (const [key, value] of Object.entries(input)) {
    await prisma.setting.upsert({
      where: { key },
      update: { value: value as never },
      create: { key, value: value as never },
    });
  }
  return getSettings(prisma);
}

import type { MoneyString } from "@cafe/shared";
import i18n from "@/i18n";

export function parseMoney(value: MoneyString | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "string" ? parseFloat(value) : value;
  return Number.isFinite(n) ? n : 0;
}

function currentLocale(): string {
  return i18n.language?.startsWith("ar") ? "ar-SD-u-nu-latn" : "en-GB";
}

/** Display label for the configured currency code. */
export function displayCurrency(currency: string): string {
  if (currency === "SDG" && i18n.language?.startsWith("ar")) return "ج.س";
  return currency;
}

export function formatMoney(value: MoneyString | number | null | undefined, currency = "SDG"): string {
  const n = parseMoney(value);
  const formatted = n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${displayCurrency(currency)}`;
}

export function formatDateTime(iso: string | null | undefined, timezone = "Africa/Khartoum"): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(currentLocale(), {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDayShort(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(currentLocale(), { day: "numeric", month: "short" }).format(date);
}

export function formatDate(iso: string | null | undefined, timezone = "Africa/Khartoum"): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(currentLocale(), {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

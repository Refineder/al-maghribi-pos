import { z } from "zod";

/* ================= Enums ================= */

export const ROLES = ["ADMIN", "MANAGER", "CASHIER", "WAITER"] as const;
export type Role = (typeof ROLES)[number];

export const SHIFTS = ["MORNING", "NIGHT"] as const;
export type Shift = (typeof SHIFTS)[number];

export const INVOICE_STATUSES = ["OPEN", "PAID", "VOID"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = ["CASH", "BANKAK"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const RECEIPT_LAYOUTS = ["thermal80", "a4"] as const;
export type ReceiptLayout = (typeof RECEIPT_LAYOUTS)[number];

/* ================= Money =================
 * Money is always serialized as a string with 2 decimal places
 * (e.g. "1250.00") to avoid float errors. Parse for display only.
 */
export type MoneyString = string;

/* ================= Auth ================= */

export const loginSchema = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: Role;
}

/* ================= Rooms ================= */

export interface RoomSummary {
  id: string;
  roomNumber: number;
  name: string;
  displayOrder: number;
  isActive: boolean;
  morningWaiterId: string | null;
  morningWaiterName: string | null;
  nightWaiterId: string | null;
  nightWaiterName: string | null;
  currentShift: Shift;
  onDutyWaiterName: string | null;
  activeInvoice: {
    id: string;
    invoiceNumber: number;
    total: MoneyString;
    openedAt: string;
    cashierName: string;
  } | null;
}

export const upsertRoomSchema = z.object({
  roomNumber: z.number().int().min(1).max(9999),
  name: z.string().min(1).max(100),
  displayOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  morningWaiterId: z.string().uuid().nullable().default(null),
  nightWaiterId: z.string().uuid().nullable().default(null),
});
export type UpsertRoomInput = z.infer<typeof upsertRoomSchema>;

export interface WaiterDto {
  id: string;
  name: string;
  username: string;
  shift: Shift | null;
}

/* ================= Menu ================= */

export interface MenuCategoryDto {
  id: string;
  name: string;
  displayOrder: number;
  itemCount: number;
}

export const upsertCategorySchema = z.object({
  name: z.string().min(1).max(100),
  displayOrder: z.number().int().min(0).default(0),
});
export type UpsertCategoryInput = z.infer<typeof upsertCategorySchema>;

export interface MenuItemDto {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: MoneyString;
  isActive: boolean;
  displayOrder: number;
  hasHistory: boolean;
}

export const upsertMenuItemSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(1).max(150),
  description: z.string().max(500).nullish(),
  price: z.number().nonnegative().max(999999999),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().min(0).default(0),
});
export type UpsertMenuItemInput = z.infer<typeof upsertMenuItemSchema>;

/* ================= Invoices ================= */

export interface InvoiceItemDto {
  id: string;
  menuItemId: string | null;
  itemName: string;
  quantity: number;
  unitPrice: MoneyString;
  lineTotal: MoneyString;
}

export interface InvoiceListItem {
  id: string;
  invoiceNumber: number;
  roomNumber: number;
  roomName: string;
  cashierName: string;
  itemCount: number;
  total: MoneyString;
  paymentMethod: PaymentMethod | null;
  status: InvoiceStatus;
  createdAt: string;
  paidAt: string | null;
}

export interface InvoiceDetail {
  id: string;
  invoiceNumber: number;
  roomId: string;
  roomNumber: number;
  roomName: string;
  cashierId: string;
  cashierName: string;
  status: InvoiceStatus;
  subtotal: MoneyString;
  discountAmount: MoneyString;
  taxAmount: MoneyString;
  total: MoneyString;
  paymentMethod: PaymentMethod | null;
  receiptImageUrl: string | null;
  items: InvoiceItemDto[];
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
}

export const invoiceItemInputSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().min(1).max(9999),
});

export const saveInvoiceItemsSchema = z.object({
  items: z.array(invoiceItemInputSchema).max(200),
  discountAmount: z.number().nonnegative().max(999999999).default(0),
});
export type SaveInvoiceItemsInput = z.infer<typeof saveInvoiceItemsSchema>;

export const payInvoiceSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS),
});
export type PayInvoiceInput = z.infer<typeof payInvoiceSchema>;

export const voidInvoiceSchema = z.object({
  reason: z.string().min(3).max(500),
});
export type VoidInvoiceInput = z.infer<typeof voidInvoiceSchema>;

export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

/* ================= Dashboard ================= */

export interface DashboardSummary {
  todayPaidSales: MoneyString;
  todayPaidInvoiceCount: number;
  occupiedRooms: number;
  totalRooms: number;
  openInvoiceCount: number;
  openInvoiceTotal: MoneyString;
  recentInvoices: InvoiceListItem[];
  salesChart: { date: string; total: MoneyString; count: number }[];
  bestSellers: { name: string; quantity: number; revenue: MoneyString }[];
  roomActivity: {
    roomNumber: number;
    name: string;
    occupied: boolean;
    paidToday: MoneyString;
    invoicesToday: number;
  }[];
}

/* ================= Reports ================= */

export interface ReportData {
  range: { from: string; to: string };
  kpis: {
    totalRevenue: MoneyString;
    paidInvoiceCount: number;
    averageInvoiceValue: MoneyString;
    itemsSold: number;
  };
  salesByDay: { date: string; total: MoneyString; count: number }[];
  bestSellers: { name: string; quantity: number; revenue: MoneyString }[];
  roomPerformance: {
    roomNumber: number;
    name: string;
    invoiceCount: number;
    revenue: MoneyString;
  }[];
  cashierPerformance: {
    cashierName: string;
    invoiceCount: number;
    revenue: MoneyString;
  }[];
  paymentMethods: { method: PaymentMethod; count: number; total: MoneyString }[];
  openInvoices: InvoiceListItem[];
  voidedInvoices: (InvoiceListItem & { voidReason: string | null; voidedByName: string | null })[];
}

/* ================= Users ================= */

export interface UserDto {
  id: string;
  username: string;
  name: string;
  role: Role;
  shift: Shift | null;
  isActive: boolean;
  createdAt: string;
}

export const upsertUserSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(50)
    .regex(/^[a-zA-Z0-9_.-]+$/, "letters, digits, _ . - only"),
  name: z.string().min(1).max(100),
  role: z.enum(ROLES),
  shift: z.enum(SHIFTS).nullable().default(null),
  password: z.string().min(8).max(200).optional(),
  isActive: z.boolean().default(true),
});
export type UpsertUserInput = z.infer<typeof upsertUserSchema>;

/* ================= Settings ================= */

export interface CafeSettings {
  cafeName: string;
  cafeAddress: string;
  cafePhone: string;
  currency: string;
  timezone: string;
  receiptLayout: ReceiptLayout;
  receiptFooter: string;
  taxEnabled: boolean;
  taxRatePercent: number;
  discountEnabled: boolean;
  morningShiftStart: string;
  nightShiftStart: string;
}

const shiftTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");

export const settingsSchema = z.object({
  cafeName: z.string().min(1).max(150),
  cafeAddress: z.string().max(300),
  cafePhone: z.string().max(50),
  currency: z.string().min(1).max(10),
  timezone: z.string().min(1).max(60),
  receiptLayout: z.enum(RECEIPT_LAYOUTS),
  receiptFooter: z.string().max(300),
  taxEnabled: z.boolean(),
  taxRatePercent: z.number().min(0).max(100),
  discountEnabled: z.boolean(),
  morningShiftStart: shiftTimeSchema,
  nightShiftStart: shiftTimeSchema,
});
export type SettingsInput = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: CafeSettings = {
  cafeName: "Al-Maghribi Cafe",
  cafeAddress: "",
  cafePhone: "",
  currency: "SDG",
  timezone: "Africa/Khartoum",
  receiptLayout: "thermal80",
  receiptFooter: "Thank you for visiting!",
  taxEnabled: false,
  taxRatePercent: 0,
  discountEnabled: false,
  morningShiftStart: "08:00",
  nightShiftStart: "20:00",
};

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Which shift is active right now, in the cafe's timezone. */
export function getCurrentShift(
  settings: Pick<CafeSettings, "morningShiftStart" | "nightShiftStart" | "timezone">,
  now: Date = new Date()
): Shift {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: settings.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const mins = hour * 60 + minute;
  const morningStart = toMinutes(settings.morningShiftStart);
  const nightStart = toMinutes(settings.nightShiftStart);
  return mins >= morningStart && mins < nightStart ? "MORNING" : "NIGHT";
}

/* ================= Audit ================= */

export interface AuditLogDto {
  id: string;
  userName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
}

/* ================= Errors ================= */

export interface ApiError {
  statusCode: number;
  error: string;
  message: string;
}

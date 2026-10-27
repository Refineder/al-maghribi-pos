import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Banknote,
  Camera,
  Loader2,
  Minus,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  PAYMENT_METHODS,
  type InvoiceDetail,
  type MenuCategoryDto,
  type MenuItemDto,
  type PaymentMethod,
  type ReceiptLayout,
  type SaveInvoiceItemsInput,
} from "@cafe/shared";
import { PrintInvoice, PrintInvoiceButton } from "@/components/PrintInvoice";
import { MenuItemImage } from "@/components/MenuItemImage";
import { StatusBadge } from "@/components/StatusBadge";
import { ErrorState } from "@/components/Feedback";
import { useSettings } from "@/hooks/useSettings";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayCurrency, formatDateTime, formatMoney, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

interface CartLine {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export default function Pos() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const currency = settings.currency;

  const invoiceQuery = useQuery<InvoiceDetail>({
    queryKey: ["invoices", invoiceId],
    queryFn: () => api.get<InvoiceDetail>(`/api/invoices/${invoiceId}`),
    enabled: !!invoiceId,
  });
  const invoice = invoiceQuery.data;

  const categoriesQuery = useQuery<MenuCategoryDto[]>({
    queryKey: ["menu", "categories"],
    queryFn: () => api.get<MenuCategoryDto[]>("/api/menu/categories"),
  });

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [categoryId, setCategoryId] = useState<string>("all");

  const itemsQuery = useQuery<MenuItemDto[]>({
    queryKey: ["menu", "items", "pos", debouncedSearch, categoryId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (categoryId !== "all") params.set("categoryId", categoryId);
      const qs = params.toString();
      return api.get<MenuItemDto[]>(`/api/menu/items${qs ? `?${qs}` : ""}`);
    },
  });

  /* ---------------- Cart state ---------------- */
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountInput, setDiscountInput] = useState("0");
  const [dirty, setDirty] = useState(false);
  const syncedKeyRef = useRef<string>("");
  const editVersionRef = useRef(0);
  const saveIssuedVersionRef = useRef(0);

  const markDirty = () => {
    editVersionRef.current += 1;
    setDirty(true);
  };

  useEffect(() => {
    if (!invoice) return;
    const key = `${invoice.id}:${invoice.updatedAt}`;
    if (syncedKeyRef.current === key && dirty) return;
    syncedKeyRef.current = key;
    setCart(
      invoice.items
        .filter((i) => i.menuItemId !== null)
        .map((i) => ({
          menuItemId: i.menuItemId as string,
          name: i.itemName,
          unitPrice: parseMoney(i.unitPrice),
          quantity: i.quantity,
        }))
    );
    setDiscountInput(invoice.discountAmount);
    setDirty(false);
  }, [invoice, dirty]);

  const readOnly = !invoice || invoice.status !== "OPEN";
  const canVoid =
    !!invoice && invoice.status === "OPEN" && !!user && ["ADMIN", "MANAGER"].includes(user.role);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    [cart]
  );
  const discountValue = Math.min(Math.max(parseMoney(discountInput), 0), subtotal);
  const taxValue = settings.taxEnabled
    ? ((subtotal - discountValue) * settings.taxRatePercent) / 100
    : 0;
  const total = subtotal - discountValue + taxValue;

  const addToCart = (item: MenuItemDto) => {
    if (readOnly) return;
    markDirty();
    setCart((prev) => {
      const existing = prev.find((l) => l.menuItemId === item.id);
      if (existing) {
        return prev.map((l) =>
          l.menuItemId === item.id ? { ...l, quantity: Math.min(l.quantity + 1, 9999) } : l
        );
      }
      return [
        ...prev,
        { menuItemId: item.id, name: item.name, unitPrice: parseMoney(item.price), quantity: 1 },
      ];
    });
  };

  const setQuantity = (menuItemId: string, quantity: number) => {
    markDirty();
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((l) => l.menuItemId !== menuItemId)
        : prev.map((l) =>
            l.menuItemId === menuItemId ? { ...l, quantity: Math.min(quantity, 9999) } : l
          )
    );
  };

  const removeLine = (menuItemId: string) => {
    markDirty();
    setCart((prev) => prev.filter((l) => l.menuItemId !== menuItemId));
  };

  const invalidateOps = () => {
    queryClient.invalidateQueries({ queryKey: ["invoices"] });
    queryClient.invalidateQueries({ queryKey: ["rooms"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  /* ---------------- Mutations ---------------- */
  const [printJob, setPrintJob] = useState<{ layout: ReceiptLayout } | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const receiptPreview = useMemo(
    () => (receiptFile ? URL.createObjectURL(receiptFile) : null),
    [receiptFile],
  );
  useEffect(() => () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
  }, [receiptPreview]);

  const uploadReceipt = async () => {
    if (!receiptFile) return;
    const fd = new FormData();
    fd.append("file", receiptFile);
    await api.upload(`/api/invoices/${invoiceId}/receipt-image`, fd);
  };

  const saveMutation = useMutation({
    mutationFn: (input: SaveInvoiceItemsInput) =>
      api.put<InvoiceDetail>(`/api/invoices/${invoiceId}/items`, input),
    onSuccess: (updated) => {
      // Ignore stale responses when the cart was edited while the save was in
      // flight; the debounced auto-save will persist the newer state.
      if (saveIssuedVersionRef.current !== editVersionRef.current) return;
      queryClient.setQueryData(["invoices", invoiceId], updated);
      setDirty(false);
      invalidateOps();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("pos.saveFailed")),
  });

  const buildPayload = (): SaveInvoiceItemsInput => ({
    items: cart.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity })),
    discountAmount: discountValue,
  });

  const saveCart = (options?: { onSuccess?: () => void }) => {
    saveIssuedVersionRef.current = editVersionRef.current;
    saveMutation.mutate(buildPayload(), options);
  };

  // Auto-save pending cart changes shortly after the last edit so items
  // survive navigating away and back.
  useEffect(() => {
    if (!dirty || readOnly || !invoice) return;
    const t = setTimeout(() => saveCart(), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, discountInput, dirty, readOnly]);

  const payMutation = useMutation({
    mutationFn: (paymentMethod: PaymentMethod) =>
      api.post<InvoiceDetail>(`/api/invoices/${invoiceId}/payments`, { paymentMethod }),
    onSuccess: async () => {
      toast.success(t("pos.paymentRecorded"));
      if (receiptFile) {
        try {
          await uploadReceipt();
          toast.success(t("pos.receiptAttached"));
        } catch (e) {
          toast.error(e instanceof Error ? e.message : t("pos.receiptUploadFailed"));
        }
      }
      invalidateOps();
      setReceiptFile(null);
      navigate("/rooms");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("pos.paymentFailed")),
  });

  const voidMutation = useMutation({
    mutationFn: (reason: string) =>
      api.post<InvoiceDetail>(`/api/invoices/${invoiceId}/void`, { reason }),
    onSuccess: () => {
      toast.success(t("pos.invoiceVoided"));
      invalidateOps();
      navigate("/rooms");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("pos.voidFailed")),
  });

  const [payOpen, setPayOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");

  const anyPending = saveMutation.isPending || payMutation.isPending || voidMutation.isPending;

  /* ---------------- Render ---------------- */
  if (invoiceQuery.isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <Skeleton className="h-[70vh]" />
        <Skeleton className="h-[70vh]" />
      </div>
    );
  }

  if (invoiceQuery.isError || !invoice) {
    return (
      <ErrorState
        message={
          invoiceQuery.error instanceof Error
            ? invoiceQuery.error.message
            : t("pos.loadFailed")
        }
        onRetry={() => invoiceQuery.refetch()}
      />
    );
  }

  const categories = (categoriesQuery.data ?? [])
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const menuItems = itemsQuery.data ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
      {/* -------- Left: menu -------- */}
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              if (dirty && !readOnly) saveCart();
              navigate("/rooms");
            }}
          >
            <ArrowLeft />
          </Button>
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("pos.searchPlaceholder")}
              className="ps-9"
              autoFocus
              disabled={readOnly}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setCategoryId("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              categoryId === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card hover:bg-accent"
            )}
          >
            {t("common.all")}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setCategoryId(cat.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                categoryId === cat.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:bg-accent"
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {itemsQuery.isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : menuItems.length === 0 ? (
          <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
            {t("pos.noItems")}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {menuItems
              .filter((i) => i.isActive)
              .map((item) => {
                const inCart = cart.find((l) => l.menuItemId === item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => addToCart(item)}
                    disabled={readOnly}
                    className={cn(
                      "product-card relative flex flex-col overflow-hidden rounded-lg border bg-card text-start shadow-sm transition-shadow hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60",
                      inCart && "border-primary ring-1 ring-primary"
                    )}
                  >
                    {inCart && (
                      <span className="absolute end-2 top-2 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground">
                        {inCart.quantity}
                      </span>
                    )}
                    <MenuItemImage
                      imageUrl={item.imageUrl}
                      alt={item.name}
                      className="aspect-video w-full"
                    />
                    <div className="flex w-full flex-1 flex-col justify-between gap-1 p-3">
                      <span className="line-clamp-2 text-sm font-medium">{item.name}</span>
                      <span className="text-sm font-semibold tabular-nums text-primary">
                        {formatMoney(item.price, currency)}
                      </span>
                    </div>
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {/* -------- Right: invoice panel — 2x viewport height, grows taller as items are added -------- */}
      <Card className="flex min-h-[calc(200vh-14rem)] flex-col self-start">
        <CardHeader className="space-y-2 pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">{t("pos.invoiceNumber", { number: invoice.invoiceNumber })}</CardTitle>
            <StatusBadge status={invoice.status} />
          </div>
          <div className="grid grid-cols-2 gap-1 text-xs text-muted-foreground">
            <span>
              Room {invoice.roomNumber} — {invoice.roomName}
            </span>
            <span className="text-end">{invoice.cashierName}</span>
            <span>{formatDateTime(invoice.createdAt, settings.timezone)}</span>
            {dirty && !readOnly && (
              <span className="text-end font-medium text-amber-600">{t("pos.unsavedChanges")}</span>
            )}
          </div>
        </CardHeader>
        <Separator />
        <CardContent className="flex flex-1 flex-col gap-3 p-3">
          <div>
            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t("pos.emptyCart")}
              </p>
            ) : (
              <ul className="space-y-2">
                {cart.map((line) => (
                  <li
                    key={line.menuItemId}
                    className="flex items-center gap-2 rounded-md border bg-card p-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{line.name}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {formatMoney(line.unitPrice, currency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        disabled={readOnly}
                        onClick={() => setQuantity(line.menuItemId, line.quantity - 1)}
                      >
                        <Minus />
                      </Button>
                      <Input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={line.quantity}
                        disabled={readOnly}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/[^0-9]/g, "");
                          const q = parseInt(digits, 10);
                          if (Number.isFinite(q)) setQuantity(line.menuItemId, q);
                        }}
                        className="h-7 w-14 px-1 text-center tabular-nums"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        disabled={readOnly}
                        onClick={() => setQuantity(line.menuItemId, line.quantity + 1)}
                      >
                        <Plus />
                      </Button>
                    </div>
                    <span className="w-20 text-end text-sm font-semibold tabular-nums">
                      {formatMoney(line.unitPrice * line.quantity, currency)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      disabled={readOnly}
                      onClick={() => removeLine(line.menuItemId)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {settings.discountEnabled && !readOnly && (
            <div className="flex items-center gap-2">
              <Label htmlFor="discount" className="shrink-0 text-xs">
                {t("pos.discountLabel", { currency: displayCurrency(currency) })}
              </Label>
              <Input
                id="discount"
                type="text"
                inputMode="decimal"
                value={discountInput}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9.]/g, "");
                  setDiscountInput(v);
                  markDirty();
                }}
                className="h-8 tabular-nums"
              />
            </div>
          )}

          <Separator />
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("pos.subtotal")}</span>
              <span className="tabular-nums">{formatMoney(subtotal, currency)}</span>
            </div>
            {settings.discountEnabled && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("pos.discount")}</span>
                <span className="tabular-nums">-{formatMoney(discountValue, currency)}</span>
              </div>
            )}
            {settings.taxEnabled && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  {t("pos.tax", { rate: settings.taxRatePercent })}
                </span>
                <span className="tabular-nums">{formatMoney(taxValue, currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold">
              <span>{t("pos.total")}</span>
              <span className="tabular-nums">{formatMoney(total, currency)}</span>
            </div>
            {readOnly && invoice.status !== "OPEN" && (
              <p className="pt-1 text-end text-xs text-muted-foreground">
                {t("pos.savedTotal", { total: formatMoney(invoice.total, currency) })}
              </p>
            )}
          </div>
          <Separator />

          <div className="grid grid-cols-2 gap-2">
            {!readOnly && (
              <>
                <Button
                  variant="outline"
                  disabled={anyPending || !dirty}
                  onClick={() => saveCart()}
                >
                  {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                  {t("pos.saveInvoice")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={anyPending}
                  onClick={() =>
                    saveCart({
                      onSuccess: () => setPrintJob({ layout: settings.receiptLayout }),
                    })
                  }
                >
                  {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Printer />}
                  {t("pos.saveAndPrint")}
                </Button>
                <Button
                  className="col-span-2"
                  disabled={anyPending || cart.length === 0}
                  onClick={() => {
                    if (dirty) saveCart();
                    setPayOpen(true);
                  }}
                >
                  <Banknote />
                  {t("pos.paymentButton", { total: formatMoney(total, currency) })}
                </Button>
              </>
            )}
            <PrintInvoiceButton
              invoiceId={invoice.id}
              label={readOnly ? t("pos.print") : t("pos.printSaved")}
              variant="outline"
            />
            {canVoid && (
              <Button variant="destructive" disabled={anyPending} onClick={() => setVoidOpen(true)}>
                <X />
                {t("pos.void")}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* -------- Payment dialog -------- */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("pos.recordPayment")}</DialogTitle>
            <DialogDescription>
              {t("pos.recordPaymentDesc", {
                number: invoice.invoiceNumber,
                total: formatMoney(total, currency),
              })}
            </DialogDescription>
            {dirty && (
              <DialogDescription className="text-amber-600">
                {t("pos.unsavedWarning")}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="space-y-2">
            <Label>{t("pos.paymentMethod")}</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {t(`payment.${m}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{t("pos.receiptPhoto")}</Label>
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f && f.size > 8 * 1024 * 1024) {
                  toast.error(t("pos.receiptTooLarge"));
                  e.target.value = "";
                  return;
                }
                setReceiptFile(f);
              }}
            />
            {receiptPreview ? (
              <div className="flex items-center gap-3 rounded-md border p-2">
                <img
                  src={receiptPreview}
                  alt={t("pos.receiptPhoto")}
                  className="h-16 w-16 rounded object-cover"
                />
                <div className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {receiptFile?.name}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    setReceiptFile(null);
                    if (receiptInputRef.current) receiptInputRef.current.value = "";
                  }}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => receiptInputRef.current?.click()}
              >
                <Camera />
                {t("pos.attachReceipt")}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">{t("pos.receiptHint")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayOpen(false)} disabled={payMutation.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={payMutation.isPending}
              onClick={() => payMutation.mutate(method)}
            >
              {payMutation.isPending && <Loader2 className="animate-spin" />}
              {t("pos.confirmPayment")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------- Void dialog -------- */}
      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("pos.voidTitle", { number: invoice.invoiceNumber })}</DialogTitle>
            <DialogDescription>
              {t("pos.voidDesc")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="void-reason">{t("pos.voidReason")}</Label>
            <Textarea
              id="void-reason"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder={t("pos.voidPlaceholder")}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidOpen(false)} disabled={voidMutation.isPending}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={voidMutation.isPending || voidReason.trim().length < 3}
              onClick={() => voidMutation.mutate(voidReason.trim())}
            >
              {voidMutation.isPending && <Loader2 className="animate-spin" />}
              {t("pos.voidInvoice")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {printJob && (
        <PrintInvoice
          invoiceId={invoice.id}
          layout={printJob.layout}
          onDone={() => setPrintJob(null)}
        />
      )}
    </div>
  );
}

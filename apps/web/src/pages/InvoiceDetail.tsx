import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote, Camera, Loader2, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  PAYMENT_METHODS,
  type InvoiceDetail,
  type PaymentMethod,
} from "@cafe/shared";
import { ErrorState } from "@/components/Feedback";
import { PrintInvoiceButton } from "@/components/PrintInvoice";
import { StatusBadge } from "@/components/StatusBadge";
import { useSettings } from "@/hooks/useSettings";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatMoney, parseMoney } from "@/lib/format";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const currency = settings.currency;

  const invoiceQuery = useQuery<InvoiceDetail>({
    queryKey: ["invoices", id],
    queryFn: () => api.get<InvoiceDetail>(`/api/invoices/${id}`),
    enabled: !!id,
  });
  const invoice = invoiceQuery.data;

  const [payOpen, setPayOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const receiptInputRef = useRef<HTMLInputElement>(null);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["invoices"] });
    queryClient.invalidateQueries({ queryKey: ["rooms"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const receiptUploadMutation = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return api.upload(`/api/invoices/${id}/receipt-image`, fd);
    },
    onSuccess: () => {
      toast.success(t("invoiceDetail.receiptAttached"));
      invalidateAll();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("invoiceDetail.receiptFailed")),
  });

  const receiptRemoveMutation = useMutation({
    mutationFn: () => api.delete(`/api/invoices/${id}/receipt-image`),
    onSuccess: () => {
      toast.success(t("invoiceDetail.receiptRemoved"));
      invalidateAll();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("invoiceDetail.receiptFailed")),
  });

  const payMutation = useMutation({
    mutationFn: (paymentMethod: PaymentMethod) =>
      api.post<InvoiceDetail>(`/api/invoices/${id}/payments`, { paymentMethod }),
    onSuccess: () => {
      toast.success(t("pos.paymentRecorded"));
      setPayOpen(false);
      invalidateAll();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("pos.paymentFailed")),
  });

  const voidMutation = useMutation({
    mutationFn: (reason: string) => api.post<InvoiceDetail>(`/api/invoices/${id}/void`, { reason }),
    onSuccess: () => {
      toast.success(t("pos.invoiceVoided"));
      setVoidOpen(false);
      invalidateAll();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("pos.voidFailed")),
  });

  if (invoiceQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (invoiceQuery.isError || !invoice) {
    return (
      <ErrorState
        message={
          invoiceQuery.error instanceof Error ? invoiceQuery.error.message : t("invoiceDetail.notFound")
        }
        onRetry={() => invoiceQuery.refetch()}
      />
    );
  }

  const discount = parseMoney(invoice.discountAmount);
  const tax = parseMoney(invoice.taxAmount);
  const isOpen = invoice.status === "OPEN";
  const canVoid = isOpen && !!user && ["ADMIN", "MANAGER"].includes(user.role);
  const canPay = isOpen && !!user;

  const history: { label: string; detail: string; at: string | null }[] = [
    {
      label: t("invoiceDetail.created"),
      detail: t("invoiceDetail.byName", { name: invoice.cashierName }),
      at: invoice.createdAt,
    },
    ...(invoice.paidAt
      ? [
          {
            label: t("invoiceDetail.paid"),
            detail: invoice.paymentMethod
              ? t("invoiceDetail.viaMethod", { method: t(`payment.${invoice.paymentMethod}`) })
              : "",
            at: invoice.paidAt,
          },
        ]
      : []),
    ...(invoice.voidedAt
      ? [
          {
            label: t("invoiceDetail.voided"),
            detail: `${t("invoiceDetail.byName", { name: invoice.voidedByName ?? t("invoiceDetail.unknown") })}${invoice.voidReason ? ` — ${invoice.voidReason}` : ""}`,
            at: invoice.voidedAt,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate("/invoices")}>
          <ArrowLeft />
        </Button>
        <div className="me-auto">
          <h1 className="flex items-center gap-3 text-xl font-bold">
            {t("pos.invoiceNumber", { number: invoice.invoiceNumber })}
            <StatusBadge status={invoice.status} />
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("invoiceDetail.roomLine", { number: invoice.roomNumber, name: invoice.roomName, cashier: invoice.cashierName })}
          </p>
        </div>
        {isOpen && (
          <Button variant="secondary" onClick={() => navigate(`/pos/${invoice.id}`)}>
            {t("invoiceDetail.openInPos")}
          </Button>
        )}
        <PrintInvoiceButton invoiceId={invoice.id} label={t("invoiceDetail.reprint")} />
        {canPay && (
          <Button onClick={() => setPayOpen(true)}>
            <Banknote />
            {t("invoiceDetail.recordPayment")}
          </Button>
        )}
        {canVoid && (
          <Button variant="destructive" onClick={() => setVoidOpen(true)}>
            <X />
            {t("invoiceDetail.void")}
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{t("invoiceDetail.items")}</CardTitle>
          </CardHeader>
          <CardContent>
            {invoice.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("invoiceDetail.noItems")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("table.item")}</TableHead>
                    <TableHead className="text-center">{t("table.qty")}</TableHead>
                    <TableHead className="text-end">{t("table.unitPrice")}</TableHead>
                    <TableHead className="text-end">{t("table.lineTotal")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoice.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.itemName}</TableCell>
                      <TableCell className="text-center tabular-nums">{item.quantity}</TableCell>
                      <TableCell className="text-end tabular-nums">
                        {formatMoney(item.unitPrice, currency)}
                      </TableCell>
                      <TableCell className="text-end font-medium tabular-nums">
                        {formatMoney(item.lineTotal, currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("invoiceDetail.totals")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("invoiceDetail.subtotal")}</span>
                <span className="tabular-nums">{formatMoney(invoice.subtotal, currency)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("invoiceDetail.discount")}</span>
                  <span className="tabular-nums">
                    -{formatMoney(invoice.discountAmount, currency)}
                  </span>
                </div>
              )}
              {tax > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("invoiceDetail.tax")}</span>
                  <span className="tabular-nums">{formatMoney(invoice.taxAmount, currency)}</span>
                </div>
              )}
              <Separator className="my-2" />
              <div className="flex justify-between text-base font-bold">
                <span>{t("invoiceDetail.total")}</span>
                <span className="tabular-nums">{formatMoney(invoice.total, currency)}</span>
              </div>
              {invoice.paymentMethod && (
                <div className="flex justify-between pt-1">
                  <span className="text-muted-foreground">{t("invoiceDetail.paymentMethod")}</span>
                  <span className="font-medium">{t(`payment.${invoice.paymentMethod}`)}</span>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("invoiceDetail.receiptPhoto")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <input
                ref={receiptInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 8 * 1024 * 1024) {
                    toast.error(t("pos.receiptTooLarge"));
                    e.target.value = "";
                    return;
                  }
                  receiptUploadMutation.mutate(f);
                  e.target.value = "";
                }}
              />
              {invoice.receiptImageUrl ? (
                <>
                  <a href={invoice.receiptImageUrl} target="_blank" rel="noreferrer">
                    <img
                      src={invoice.receiptImageUrl}
                      alt={t("invoiceDetail.receiptPhoto")}
                      className="w-full rounded-md border object-contain"
                    />
                  </a>
                  {invoice.status !== "VOID" && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        disabled={receiptUploadMutation.isPending || receiptRemoveMutation.isPending}
                        onClick={() => receiptInputRef.current?.click()}
                      >
                        <Camera />
                        {t("invoiceDetail.receiptReplace")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={receiptUploadMutation.isPending || receiptRemoveMutation.isPending}
                        onClick={() => receiptRemoveMutation.mutate()}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </>
              ) : invoice.status !== "VOID" ? (
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={receiptUploadMutation.isPending}
                  onClick={() => receiptInputRef.current?.click()}
                >
                  {receiptUploadMutation.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Camera />
                  )}
                  {t("invoiceDetail.receiptAdd")}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">{t("invoiceDetail.noReceipt")}</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("invoiceDetail.history")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {history.map((h) => (
                  <li key={h.label} className="text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{h.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(h.at, settings.timezone)}
                      </span>
                    </div>
                    {h.detail && <p className="text-xs text-muted-foreground">{h.detail}</p>}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Payment dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("invoiceDetail.recordPayment")}</DialogTitle>
            <DialogDescription>
              {t("invoiceDetail.totalDesc", { total: formatMoney(invoice.total, currency) })}
            </DialogDescription>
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
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayOpen(false)} disabled={payMutation.isPending}>
              {t("common.cancel")}
            </Button>
            <Button disabled={payMutation.isPending} onClick={() => payMutation.mutate(method)}>
              {payMutation.isPending && <Loader2 className="animate-spin" />}
              {t("pos.confirmPayment")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Void dialog */}
      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("pos.voidTitle", { number: invoice.invoiceNumber })}</DialogTitle>
            <DialogDescription>{t("pos.voidDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="void-reason">{t("pos.voidReason")}</Label>
            <Textarea
              id="void-reason"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              rows={3}
              placeholder={t("pos.voidPlaceholder")}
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
    </div>
  );
}

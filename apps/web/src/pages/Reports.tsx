import { useQuery } from "@tanstack/react-query";
import { format, startOfMonth, startOfWeek, subDays } from "date-fns";
import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ReportData } from "@cafe/shared";
import { EmptyState, ErrorState } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { useSettings } from "@/hooks/useSettings";
import { API_BASE, api } from "@/lib/api";
import { formatDateTime, formatDayShort, formatMoney, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Preset = "today" | "week" | "month" | "custom";

function presetRange(preset: Exclude<Preset, "custom">): { from: string; to: string } {
  const today = new Date();
  const to = format(today, "yyyy-MM-dd");
  if (preset === "today") return { from: to, to };
  if (preset === "week") return { from: format(startOfWeek(today, { weekStartsOn: 1 }), "yyyy-MM-dd"), to };
  return { from: format(startOfMonth(today), "yyyy-MM-dd"), to };
}

const PRESETS: { key: Exclude<Preset, "custom">; labelKey: string }[] = [
  { key: "today", labelKey: "reports.today" },
  { key: "week", labelKey: "reports.thisWeek" },
  { key: "month", labelKey: "reports.thisMonth" },
];

function Kpi({ title, value }: { title: string; value: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tabular-nums">{value}</div>
      </CardContent>
    </Card>
  );
}

export default function Reports() {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const currency = settings.currency;

  const [preset, setPreset] = useState<Preset>("week");
  const [customFrom, setCustomFrom] = useState(format(subDays(new Date(), 14), "yyyy-MM-dd"));
  const [customTo, setCustomTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const [exporting, setExporting] = useState(false);

  const range =
    preset === "custom" ? { from: customFrom, to: customTo } : presetRange(preset);

  const report = useQuery<ReportData>({
    queryKey: ["reports", range.from, range.to],
    queryFn: () =>
      api.get<ReportData>(`/api/reports/summary?from=${range.from}&to=${range.to}`),
    enabled: !!range.from && !!range.to,
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/reports/export?from=${range.from}&to=${range.to}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        let message = res.statusText;
        try {
          const body = await res.json();
          if (body?.message) message = body.message;
        } catch {
          /* ignore */
        }
        throw new Error(message || `${t("reports.exportFailed")} (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `report-${range.from}-to-${range.to}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t("reports.reportDownloaded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("reports.exportFailed"));
    } finally {
      setExporting(false);
    }
  };

  const chartData = (report.data?.salesByDay ?? []).map((d) => ({
    ...d,
    value: parseMoney(d.total),
    label: formatDayShort(d.date),
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t("reports.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("reports.subtitle")}</p>
        </div>
        <Button variant="outline" onClick={handleExport} disabled={exporting || report.isLoading}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          {t("reports.exportExcel")}
        </Button>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex gap-1 rounded-md border bg-muted/50 p-1">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPreset(p.key)}
                className={cn(
                  "rounded-sm px-3 py-1 text-sm transition-colors",
                  preset === p.key
                    ? "bg-card font-medium shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t(p.labelKey)}
              </button>
            ))}
            <button
              onClick={() => setPreset("custom")}
              className={cn(
                "rounded-sm px-3 py-1 text-sm transition-colors",
                preset === "custom"
                  ? "bg-card font-medium shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("reports.custom")}
            </button>
          </div>
          {preset === "custom" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="r-from" className="text-xs">
                  {t("reports.from")}
                </Label>
                <Input
                  id="r-from"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-40"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r-to" className="text-xs">
                  {t("reports.to")}
                </Label>
                <Input
                  id="r-to"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-40"
                />
              </div>
            </>
          )}
          <span className="ms-auto text-sm text-muted-foreground tabular-nums">
            {range.from} → {range.to}
          </span>
        </CardContent>
      </Card>

      {report.isLoading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      ) : report.isError || !report.data ? (
        <ErrorState
          message={report.error instanceof Error ? report.error.message : t("reports.loadFailed")}
          onRetry={() => report.refetch()}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi title={t("reports.kpiRevenue")} value={formatMoney(report.data.kpis.totalRevenue, currency)} />
            <Kpi title={t("reports.kpiPaidInvoices")} value={String(report.data.kpis.paidInvoiceCount)} />
            <Kpi
              title={t("reports.kpiAverageInvoice")}
              value={formatMoney(report.data.kpis.averageInvoiceValue, currency)}
            />
            <Kpi title={t("reports.kpiItemsSold")} value={String(report.data.kpis.itemsSold)} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("reports.salesByDay")}</CardTitle>
            </CardHeader>
            <CardContent>
              {chartData.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {t("reports.noSalesInRange")}
                </p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        fontSize={12}
                        tickFormatter={(v: number) => v.toLocaleString("en-US")}
                      />
                      <Tooltip
                        formatter={(value) => [formatMoney(Number(value), currency), t("reports.revenueTooltip")]}
                      />
                      <Area
                        type="monotone"
                        dataKey="value"
                        stroke="hsl(var(--primary))"
                        fill="hsl(var(--accent))"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("reports.bestSellers")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {report.data.bestSellers.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("reports.noSalesInRangeShort")} />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("table.item")}</TableHead>
                        <TableHead className="text-center">{t("table.qty")}</TableHead>
                        <TableHead className="text-end">{t("table.revenue")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.data.bestSellers.map((b) => (
                        <TableRow key={b.name}>
                          <TableCell className="font-medium">{b.name}</TableCell>
                          <TableCell className="text-center tabular-nums">{b.quantity}</TableCell>
                          <TableCell className="text-end tabular-nums">
                            {formatMoney(b.revenue, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("reports.roomPerformance")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {report.data.roomPerformance.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("reports.noDataInRange")} />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("table.room")}</TableHead>
                        <TableHead className="text-center">{t("table.invoices")}</TableHead>
                        <TableHead className="text-end">{t("table.revenue")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.data.roomPerformance.map((r) => (
                        <TableRow key={r.roomNumber}>
                          <TableCell className="font-medium">
                            {r.roomNumber} — {r.name}
                          </TableCell>
                          <TableCell className="text-center tabular-nums">{r.invoiceCount}</TableCell>
                          <TableCell className="text-end tabular-nums">
                            {formatMoney(r.revenue, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("reports.cashierPerformance")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {report.data.cashierPerformance.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("reports.noDataInRange")} />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("table.cashier")}</TableHead>
                        <TableHead className="text-center">{t("table.invoices")}</TableHead>
                        <TableHead className="text-end">{t("table.revenue")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.data.cashierPerformance.map((c) => (
                        <TableRow key={c.cashierName}>
                          <TableCell className="font-medium">{c.cashierName}</TableCell>
                          <TableCell className="text-center tabular-nums">{c.invoiceCount}</TableCell>
                          <TableCell className="text-end tabular-nums">
                            {formatMoney(c.revenue, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("reports.paymentMethods")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {report.data.paymentMethods.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("reports.noPaymentsInRange")} />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("table.method")}</TableHead>
                        <TableHead className="text-center">{t("table.count")}</TableHead>
                        <TableHead className="text-end">{t("table.total")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.data.paymentMethods.map((p) => (
                        <TableRow key={p.method}>
                          <TableCell className="font-medium">{t(`payment.${p.method}`)}</TableCell>
                          <TableCell className="text-center tabular-nums">{p.count}</TableCell>
                          <TableCell className="text-end tabular-nums">
                            {formatMoney(p.total, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("reports.openInvoices")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {report.data.openInvoices.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("reports.noOpenInvoices")} />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>{t("table.room")}</TableHead>
                        <TableHead>{t("table.cashier")}</TableHead>
                        <TableHead className="text-end">{t("table.total")}</TableHead>
                        <TableHead>{t("table.opened")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.data.openInvoices.map((inv) => (
                        <TableRow key={inv.id}>
                          <TableCell className="font-medium">#{inv.invoiceNumber}</TableCell>
                          <TableCell>
                            {inv.roomNumber} — {inv.roomName}
                          </TableCell>
                          <TableCell>{inv.cashierName}</TableCell>
                          <TableCell className="text-end tabular-nums">
                            {formatMoney(inv.total, currency)}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDateTime(inv.createdAt, settings.timezone)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("reports.voidedInvoices")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {report.data.voidedInvoices.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("reports.noVoidedInvoices")} />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>{t("table.status")}</TableHead>
                        <TableHead className="text-end">{t("table.total")}</TableHead>
                        <TableHead>{t("table.voidedBy")}</TableHead>
                        <TableHead>{t("table.reason")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.data.voidedInvoices.map((inv) => (
                        <TableRow key={inv.id}>
                          <TableCell className="font-medium">#{inv.invoiceNumber}</TableCell>
                          <TableCell>
                            <StatusBadge status={inv.status} />
                          </TableCell>
                          <TableCell className="text-end tabular-nums">
                            {formatMoney(inv.total, currency)}
                          </TableCell>
                          <TableCell>{inv.voidedByName ?? "—"}</TableCell>
                          <TableCell className="max-w-40 truncate text-muted-foreground">
                            {inv.voidReason ?? "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

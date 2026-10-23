import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Banknote,
  DoorOpen,
  FilePlus2,
  ReceiptText,
  Timer,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardSummary } from "@cafe/shared";
import { ErrorState } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { useSettings } from "@/hooks/useSettings";
import { api } from "@/lib/api";
import { formatDateTime, formatDayShort, formatMoney, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function KpiCard({
  title,
  value,
  hint,
  icon,
}: {
  title: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className="text-primary [&_svg]:h-4 [&_svg]:w-4">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tabular-nums">{value}</div>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const summary = useQuery<DashboardSummary>({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardSummary>("/api/dashboard/summary"),
    refetchInterval: 60_000,
  });

  if (summary.isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
        <Skeleton className="h-56" />
      </div>
    );
  }

  if (summary.isError || !summary.data) {
    return (
      <ErrorState
        message={summary.error instanceof Error ? summary.error.message : t("dashboard.loadFailed")}
        onRetry={() => summary.refetch()}
      />
    );
  }

  const data = summary.data;
  const currency = settings.currency;
  const chartData = data.salesChart.map((d) => ({
    ...d,
    totalValue: parseMoney(d.total),
    label: formatDayShort(d.date),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t("dashboard.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("dashboard.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate("/rooms")}>
            <ArrowRight />
            {t("dashboard.openPos")}
          </Button>
          <Button onClick={() => navigate("/rooms")}>
            <FilePlus2 />
            {t("dashboard.newInvoice")}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title={t("dashboard.kpiTodayPaidSales")}
          value={formatMoney(data.todayPaidSales, currency)}
          icon={<Banknote />}
        />
        <KpiCard
          title={t("dashboard.kpiPaidInvoicesToday")}
          value={String(data.todayPaidInvoiceCount)}
          icon={<ReceiptText />}
        />
        <KpiCard
          title={t("dashboard.kpiOccupiedRooms")}
          value={`${data.occupiedRooms}/${data.totalRooms}`}
          icon={<DoorOpen />}
        />
        <KpiCard
          title={t("dashboard.kpiOpenInvoices")}
          value={String(data.openInvoiceCount)}
          hint={formatMoney(data.openInvoiceTotal, currency)}
          icon={<Timer />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.salesLast14Days")}</CardTitle>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">{t("dashboard.noSalesYet")}</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                      tickFormatter={(v: number) => v.toLocaleString("en-US")}
                    />
                    <Tooltip
                      formatter={(value) => [formatMoney(Number(value), currency), t("dashboard.salesTooltip")]}
                      cursor={{ fill: "hsl(var(--muted))" }}
                    />
                    <Bar dataKey="totalValue" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.bestSellers14Days")}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.bestSellers.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("dashboard.noSalesYet")}</p>
            ) : (
              <ul className="space-y-3">
                {data.bestSellers.map((item, i) => (
                  <li key={item.name} className="flex items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-secondary text-xs font-semibold">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">{t("dashboard.sold", { count: item.quantity })}</p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">
                      {formatMoney(item.revenue, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.roomActivity")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-5 gap-2">
              {data.roomActivity.map((room) => (
                <div
                  key={room.roomNumber}
                  title={t("dashboard.roomTooltip", { name: room.name, count: room.invoicesToday, amount: formatMoney(room.paidToday, currency) })}
                  className={cn(
                    "flex h-12 flex-col items-center justify-center rounded-md border text-xs font-semibold",
                    room.occupied
                      ? "border-primary/40 bg-accent text-accent-foreground"
                      : "bg-card text-muted-foreground"
                  )}
                >
                  <span className="text-sm">{room.roomNumber}</span>
                  <span className="font-normal">{room.occupied ? t("dashboard.busy") : t("dashboard.free")}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">{t("dashboard.recentInvoices")}</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/invoices">{t("dashboard.viewAll")}</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {data.recentInvoices.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("dashboard.noInvoicesYet")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>{t("table.room")}</TableHead>
                    <TableHead>{t("table.cashier")}</TableHead>
                    <TableHead>{t("table.status")}</TableHead>
                    <TableHead className="text-end">{t("table.total")}</TableHead>
                    <TableHead>{t("table.created")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentInvoices.map((inv) => (
                    <TableRow
                      key={inv.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/invoices/${inv.id}`)}
                    >
                      <TableCell className="font-medium">#{inv.invoiceNumber}</TableCell>
                      <TableCell>
                        {inv.roomNumber} — {inv.roomName}
                      </TableCell>
                      <TableCell>{inv.cashierName}</TableCell>
                      <TableCell>
                        <StatusBadge status={inv.status} />
                      </TableCell>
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
      </div>
    </div>
  );
}

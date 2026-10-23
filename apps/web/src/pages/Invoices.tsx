import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, Filter, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  INVOICE_STATUSES,
  type InvoiceListItem,
  type InvoiceStatus,
  type Paged,
  type RoomSummary,
  type UserDto,
} from "@cafe/shared";
import { EmptyState, ErrorState } from "@/components/Feedback";
import { StatusBadge } from "@/components/StatusBadge";
import { useSettings } from "@/hooks/useSettings";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const PAGE_SIZE = 15;

interface Filters {
  number: string;
  from: string;
  to: string;
  status: string;
  roomId: string;
  cashierId: string;
}

const EMPTY_FILTERS: Filters = {
  number: "",
  from: "",
  to: "",
  status: "all",
  roomId: "all",
  cashierId: "all",
};

export default function Invoices() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const { user } = useAuth();
  const canFilterCashier = !!user && ["ADMIN", "MANAGER"].includes(user.role);

  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const roomsQuery = useQuery<RoomSummary[]>({
    queryKey: ["rooms"],
    queryFn: () => api.get<RoomSummary[]>("/api/rooms"),
  });

  const usersQuery = useQuery<UserDto[]>({
    queryKey: ["users"],
    queryFn: () => api.get<UserDto[]>("/api/users"),
    enabled: canFilterCashier,
  });
  const cashiers = (usersQuery.data ?? []).filter(
    (u) => u.role === "CASHIER" || u.role === "WAITER"
  );

  const invoicesQuery = useQuery<Paged<InvoiceListItem>>({
    queryKey: ["invoices", "list", page, filters],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));
      if (filters.number) params.set("number", filters.number);
      if (filters.from) params.set("from", filters.from);
      if (filters.to) params.set("to", filters.to);
      if (filters.status !== "all") params.set("status", filters.status);
      if (filters.roomId !== "all") params.set("roomId", filters.roomId);
      if (filters.cashierId !== "all") params.set("cashierId", filters.cashierId);
      return api.get<Paged<InvoiceListItem>>(`/api/invoices?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<InvoiceListItem>[]>(
    () => [
      {
        accessorKey: "invoiceNumber",
        header: "#",
        cell: (c) => <span className="font-medium">#{c.getValue<number>()}</span>,
      },
      {
        id: "room",
        header: t("table.room"),
        cell: ({ row }) => `${row.original.roomNumber} — ${row.original.roomName}`,
      },
      { accessorKey: "cashierName", header: t("table.cashier") },
      {
        accessorKey: "itemCount",
        header: t("table.items"),
        cell: (c) => <span className="tabular-nums">{c.getValue<number>()}</span>,
      },
      {
        accessorKey: "total",
        header: () => <span className="block text-end">{t("table.total")}</span>,
        cell: (c) => (
          <span className="block text-end font-medium tabular-nums">
            {formatMoney(c.getValue<string>(), settings.currency)}
          </span>
        ),
      },
      {
        accessorKey: "paymentMethod",
        header: t("table.payment"),
        cell: (c) => {
          const m = c.getValue<string | null>();
          return m ? t(`payment.${m}`) : "—";
        },
      },
      {
        accessorKey: "status",
        header: t("table.status"),
        cell: (c) => <StatusBadge status={c.getValue<InvoiceStatus>()} />,
      },
      {
        accessorKey: "createdAt",
        header: t("table.created"),
        cell: (c) => (
          <span className="text-muted-foreground">
            {formatDateTime(c.getValue<string>(), settings.timezone)}
          </span>
        ),
      },
    ],
    [settings.currency, settings.timezone, t]
  );

  const table = useReactTable({
    data: invoicesQuery.data?.data ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
  });

  const total = invoicesQuery.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const applyFilters = () => {
    setPage(1);
    setFilters(draft);
  };

  const resetFilters = () => {
    setPage(1);
    setDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">{t("invoices.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("invoices.subtitle")}</p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Filter className="h-4 w-4" />
            {t("invoices.filters")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters();
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="f-number">{t("invoices.invoiceNumberLabel")}</Label>
              <Input
                id="f-number"
                value={draft.number}
                onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                placeholder={t("invoices.numberPlaceholder")}
                inputMode="numeric"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-from">{t("invoices.from")}</Label>
              <Input
                id="f-from"
                type="date"
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-to">{t("invoices.to")}</Label>
              <Input
                id="f-to"
                type="date"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{t("invoices.statusLabel")}</Label>
              <Select
                value={draft.status}
                onValueChange={(v) => setDraft({ ...draft, status: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("invoices.allStatuses")}</SelectItem>
                  {INVOICE_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`status.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{t("invoices.roomLabel")}</Label>
              <Select
                value={draft.roomId}
                onValueChange={(v) => setDraft({ ...draft, roomId: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("invoices.allRooms")}</SelectItem>
                  {(roomsQuery.data ?? [])
                    .slice()
                    .sort((a, b) => a.roomNumber - b.roomNumber)
                    .map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.roomNumber} — {r.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {canFilterCashier && (
              <div className="space-y-1">
                <Label>{t("invoices.cashierLabel")}</Label>
                <Select
                  value={draft.cashierId}
                  onValueChange={(v) => setDraft({ ...draft, cashierId: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("invoices.allCashiers")}</SelectItem>
                    {cashiers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="col-span-2 flex items-end gap-2 md:col-span-3 xl:col-span-6">
              <Button type="submit" size="sm">
                {t("invoices.apply")}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                <RotateCcw />
                {t("invoices.reset")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {invoicesQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : invoicesQuery.isError ? (
            <div className="p-4">
              <ErrorState
                message={
                  invoicesQuery.error instanceof Error
                    ? invoicesQuery.error.message
                    : t("invoices.loadFailed")
                }
                onRetry={() => invoicesQuery.refetch()}
              />
            </div>
          ) : (invoicesQuery.data?.data.length ?? 0) === 0 ? (
            <div className="p-4">
              <EmptyState title={t("invoices.noInvoices")} description={t("invoices.noInvoicesHint")} />
            </div>
          ) : (
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((h) => (
                      <TableHead key={h.id}>
                        {h.isPlaceholder
                          ? null
                          : flexRender(h.column.columnDef.header, h.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/invoices/${row.original.id}`)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span className="tabular-nums">
          {t("invoices.pageSummary", { total, page, pageCount })}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft />
            {t("invoices.previous")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("invoices.next")}
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Armchair, Loader2, Pencil, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import type { InvoiceDetail, RoomSummary, UpsertRoomInput, WaiterDto } from "@cafe/shared";
import { ErrorState } from "@/components/Feedback";
import { useSettings } from "@/hooks/useSettings";
import { api, ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Skeleton } from "@/components/ui/skeleton";

const NO_WAITER = "__none__";

interface RoomFormState {
  roomNumber: string;
  name: string;
  displayOrder: string;
  isActive: boolean;
  morningWaiterId: string;
  nightWaiterId: string;
}

function emptyForm(): RoomFormState {
  return {
    roomNumber: "",
    name: "",
    displayOrder: "0",
    isActive: true,
    morningWaiterId: NO_WAITER,
    nightWaiterId: NO_WAITER,
  };
}

function formFromRoom(room: RoomSummary): RoomFormState {
  return {
    roomNumber: String(room.roomNumber),
    name: room.name,
    displayOrder: String(room.displayOrder),
    isActive: room.isActive,
    morningWaiterId: room.morningWaiterId ?? NO_WAITER,
    nightWaiterId: room.nightWaiterId ?? NO_WAITER,
  };
}

export default function Rooms() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { settings } = useSettings();
  const { user } = useAuth();
  const { t } = useTranslation();
  const canManage = !!user && ["ADMIN", "MANAGER"].includes(user.role);

  const rooms = useQuery<RoomSummary[]>({
    queryKey: ["rooms"],
    queryFn: () => api.get<RoomSummary[]>("/api/rooms"),
    refetchInterval: 30_000,
  });

  const waiters = useQuery<WaiterDto[]>({
    queryKey: ["users", "waiters"],
    queryFn: () => api.get<WaiterDto[]>("/api/users/waiters"),
    enabled: canManage,
  });

  const openInvoice = useMutation({
    mutationFn: (roomId: string) => api.post<InvoiceDetail>("/api/invoices", { roomId }),
    onSuccess: (invoice) => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate(`/pos/${invoice.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiRequestError && e.status === 409) {
        toast.error(e.message || t("rooms.alreadyOccupied"));
        rooms.refetch();
      } else {
        toast.error(e instanceof Error ? e.message : t("rooms.openFailed"));
      }
    },
  });

  /* ---------------- Room create/edit dialog (ADMIN/MANAGER) ---------------- */
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomSummary | null>(null);
  const [form, setForm] = useState<RoomFormState>(emptyForm());

  const openAddDialog = () => {
    setEditingRoom(null);
    setForm(emptyForm());
    setDialogOpen(true);
  };

  const openEditDialog = (room: RoomSummary) => {
    setEditingRoom(room);
    setForm(formFromRoom(room));
    setDialogOpen(true);
  };

  const saveRoom = useMutation({
    mutationFn: (input: UpsertRoomInput) =>
      editingRoom
        ? api.patch(`/api/rooms/${editingRoom.id}`, input)
        : api.post("/api/rooms", input),
    onSuccess: () => {
      toast.success(t("rooms.roomSaved"));
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
      setDialogOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("rooms.saveFailed")),
  });

  const submitRoom = () => {
    const roomNumber = parseInt(form.roomNumber, 10);
    const displayOrder = parseInt(form.displayOrder, 10) || 0;
    if (!Number.isInteger(roomNumber) || roomNumber < 1 || !form.name.trim()) return;
    saveRoom.mutate({
      roomNumber,
      name: form.name.trim(),
      displayOrder,
      isActive: form.isActive,
      morningWaiterId: form.morningWaiterId === NO_WAITER ? null : form.morningWaiterId,
      nightWaiterId: form.nightWaiterId === NO_WAITER ? null : form.nightWaiterId,
    });
  };

  const handleRoomClick = (room: RoomSummary) => {
    if (openInvoice.isPending) return;
    if (room.activeInvoice) {
      navigate(`/pos/${room.activeInvoice.id}`);
    } else {
      openInvoice.mutate(room.id);
    }
  };

  if (rooms.isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{t("rooms.title")}</h1>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      </div>
    );
  }

  if (rooms.isError || !rooms.data) {
    return (
      <ErrorState
        message={rooms.error instanceof Error ? rooms.error.message : t("rooms.loadFailed")}
        onRetry={() => rooms.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{t("rooms.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("rooms.subtitle")}</p>
        </div>
        <div className="flex items-center gap-3">
          {openInvoice.isPending && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("rooms.openingInvoice")}
            </div>
          )}
          {canManage && (
            <Button variant="outline" size="sm" onClick={openAddDialog}>
              <Plus />
              {t("rooms.addRoom")}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {rooms.data
          .slice()
          .sort((a, b) => a.displayOrder - b.displayOrder || a.roomNumber - b.roomNumber)
          .map((room) => {
            const occupied = room.activeInvoice !== null;
            return (
              <Card
                key={room.id}
                role="button"
                tabIndex={0}
                onClick={() => handleRoomClick(room)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleRoomClick(room);
                  }
                }}
                className={cn(
                  "cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  occupied && "border-primary/50 bg-accent/40"
                )}
              >
                <CardContent className="flex h-full flex-col gap-2 p-4">
                  <div className="flex items-start justify-between">
                    <div
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-md",
                        occupied
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary text-secondary-foreground"
                      )}
                    >
                      <Armchair className="h-4 w-4" />
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant={occupied ? "default" : "secondary"}>
                        {occupied ? t("rooms.occupied") : t("rooms.available")}
                      </Badge>
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground"
                          title={t("rooms.editRoom")}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditDialog(room);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-lg font-bold tabular-nums">{t("rooms.roomNumber", { number: room.roomNumber })}</p>
                    <p className="truncate text-xs text-muted-foreground">{room.name}</p>
                    {room.onDutyWaiterName && (
                      <p className="truncate text-xs font-medium text-primary">
                        {t("rooms.onDuty", { name: room.onDutyWaiterName })}
                        <span className="font-normal text-muted-foreground">
                          {" "}· {t(`shift.${room.currentShift}`)}
                        </span>
                      </p>
                    )}
                  </div>
                  {occupied && room.activeInvoice ? (
                    <div className="mt-auto space-y-0.5 border-t pt-2 text-xs">
                      <p className="font-medium">#{room.activeInvoice.invoiceNumber}</p>
                      <p className="tabular-nums text-muted-foreground">
                        {formatMoney(room.activeInvoice.total, settings.currency)}
                      </p>
                      <p className="truncate text-muted-foreground">
                        {room.activeInvoice.cashierName}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-auto border-t pt-2 text-xs text-muted-foreground">
                      {t("rooms.tapToOpen")}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editingRoom
                ? t("rooms.editRoomTitle", { number: editingRoom.roomNumber })
                : t("rooms.addRoomTitle")}
            </DialogTitle>
            <DialogDescription>{t("rooms.roomDialogDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="room-number">{t("table.room")} #</Label>
                <Input
                  id="room-number"
                  type="number"
                  min={1}
                  value={form.roomNumber}
                  onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="room-order">{t("rooms.displayOrder")}</Label>
                <Input
                  id="room-order"
                  type="number"
                  min={0}
                  value={form.displayOrder}
                  onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="room-name">{t("rooms.name")}</Label>
              <Input
                id="room-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>{t("rooms.morningWaiter")}</Label>
              <Select
                value={form.morningWaiterId}
                onValueChange={(v) => setForm({ ...form, morningWaiterId: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_WAITER}>{t("rooms.noWaiter")}</SelectItem>
                  {(waiters.data ?? []).map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} ({w.username}){w.shift ? ` — ${t(`shift.${w.shift}`)}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{t("rooms.nightWaiter")}</Label>
              <Select
                value={form.nightWaiterId}
                onValueChange={(v) => setForm({ ...form, nightWaiterId: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_WAITER}>{t("rooms.noWaiter")}</SelectItem>
                  {(waiters.data ?? []).map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} ({w.username}){w.shift ? ` — ${t(`shift.${w.shift}`)}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="room-active"
                checked={form.isActive}
                onCheckedChange={(c) => setForm({ ...form, isActive: c === true })}
              />
              <Label htmlFor="room-active">{t("rooms.active")}</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saveRoom.isPending}>
              {t("common.cancel")}
            </Button>
            <Button onClick={submitRoom} disabled={saveRoom.isPending}>
              {saveRoom.isPending && <Loader2 className="animate-spin" />}
              {t("common.saveChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ROLES, SHIFTS, upsertUserSchema, type UpsertUserInput, type UserDto } from "@cafe/shared";
import { ErrorState } from "@/components/Feedback";
import { translateValidation } from "@/i18n";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function UserDialog({
  open,
  onOpenChange,
  user,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserDto | null;
}) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const form = useForm<UpsertUserInput>({
    resolver: zodResolver(upsertUserSchema),
    defaultValues: { username: "", name: "", role: "CASHIER", shift: null, password: "", isActive: true },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        username: user?.username ?? "",
        name: user?.name ?? "",
        role: user?.role ?? "CASHIER",
        shift: user?.shift ?? null,
        password: "",
        isActive: user?.isActive ?? true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.id]);

  const mutation = useMutation({
    mutationFn: (values: UpsertUserInput) => {
      const payload: UpsertUserInput = {
        ...values,
        password: values.password ? values.password : undefined,
      };
      return user
        ? api.patch<UserDto>(`/api/users/${user.id}`, payload)
        : api.post<UserDto>("/api/users", payload);
    },
    onSuccess: () => {
      toast.success(user ? t("users.userUpdated") : t("users.userCreated"));
      queryClient.invalidateQueries({ queryKey: ["users"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("users.saveFailed")),
  });

  const errors = form.formState.errors;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? t("users.editUserTitle", { name: user.name }) : t("users.addUserTitle")}</DialogTitle>
          <DialogDescription>
            {user
              ? t("users.editDesc")
              : t("users.createDesc")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <div className="space-y-1.5">
            <Label htmlFor="u-username">{t("users.username")}</Label>
            <Input id="u-username" autoComplete="off" {...form.register("username")} />
            {errors.username && <p className="text-xs text-destructive">{translateValidation(errors.username.message)}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-name">{t("users.fullName")}</Label>
            <Input id="u-name" {...form.register("name")} />
            {errors.name && <p className="text-xs text-destructive">{translateValidation(errors.name.message)}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>{t("users.role")}</Label>
            <Select
              value={form.watch("role")}
              onValueChange={(v) => form.setValue("role", v as UpsertUserInput["role"])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`role.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {form.watch("role") === "WAITER" && (
            <div className="space-y-1.5">
              <Label>{t("users.shift")}</Label>
              <Select
                value={form.watch("shift") ?? ""}
                onValueChange={(v) => form.setValue("shift", v as UpsertUserInput["shift"])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SHIFTS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`shift.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="u-password">
              {user ? t("users.passwordOptional") : t("users.passwordNew")}
            </Label>
            <Input
              id="u-password"
              type="password"
              autoComplete="new-password"
              {...form.register("password")}
            />
            {errors.password && <p className="text-xs text-destructive">{translateValidation(errors.password.message)}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="u-active"
              checked={form.watch("isActive")}
              onCheckedChange={(v) => form.setValue("isActive", v === true)}
            />
            <Label htmlFor="u-active" className="font-normal">
              {t("users.activeCanSignIn")}
            </Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              {user ? t("common.saveChanges") : t("users.createUser")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function UsersPage() {
  const { t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);

  const usersQuery = useQuery<UserDto[]>({
    queryKey: ["users"],
    queryFn: () => api.get<UserDto[]>("/api/users"),
  });

  if (usersQuery.isError) {
    return (
      <ErrorState
        message={usersQuery.error instanceof Error ? usersQuery.error.message : t("users.loadFailed")}
        onRetry={() => usersQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t("users.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("users.subtitle")}</p>
        </div>
        <Button
          onClick={() => {
            setEditingUser(null);
            setDialogOpen(true);
          }}
        >
          <Plus />
          {t("users.addUser")}
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {usersQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("table.username")}</TableHead>
                  <TableHead>{t("table.name")}</TableHead>
                  <TableHead>{t("table.role")}</TableHead>
                  <TableHead>{t("table.shift")}</TableHead>
                  <TableHead>{t("table.status")}</TableHead>
                  <TableHead>{t("table.created")}</TableHead>
                  <TableHead className="text-end">{t("table.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(usersQuery.data ?? []).map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">{u.username}</TableCell>
                    <TableCell>{u.name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{t(`role.${u.role}`)}</Badge>
                    </TableCell>
                    <TableCell>
                      {u.role === "WAITER" && u.shift ? (
                        <Badge variant="outline">{t(`shift.${u.shift}`)}</Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {u.isActive ? (
                        <Badge variant="outline" className="border-transparent bg-emerald-100 text-emerald-800">
                          {t("common.active")}
                        </Badge>
                      ) : (
                        <Badge variant="muted">{t("common.inactive")}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(u.createdAt)}
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingUser(u);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil />
                        {t("common.edit")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <UserDialog open={dialogOpen} onOpenChange={setDialogOpen} user={editingUser} />
    </div>
  );
}

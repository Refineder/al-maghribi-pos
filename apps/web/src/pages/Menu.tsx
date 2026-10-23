import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ImageUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  upsertMenuItemSchema,
  type MenuCategoryDto,
  type MenuItemDto,
  type UpsertMenuItemInput,
} from "@cafe/shared";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MenuItemImage } from "@/components/MenuItemImage";
import { translateValidation } from "@/i18n";
import { EmptyState, ErrorState } from "@/components/Feedback";
import { useSettings } from "@/hooks/useSettings";
import { api, uploadMenuItemImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";

/* ================= Categories pane ================= */

function CategoriesPane({
  categories,
  selectedId,
  onSelect,
  canEdit,
}: {
  categories: MenuCategoryDto[];
  selectedId: string;
  onSelect: (id: string) => void;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<MenuCategoryDto | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["menu"] });
  };

  const addMutation = useMutation({
    mutationFn: (name: string) =>
      api.post<MenuCategoryDto>("/api/menu/categories", {
        name,
        displayOrder: categories.length,
      }),
    onSuccess: () => {
      setNewName("");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.categoryAddFailed")),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name, displayOrder }: { id: string; name: string; displayOrder: number }) =>
      api.patch<MenuCategoryDto>(`/api/menu/categories/${id}`, { name, displayOrder }),
    onSuccess: () => {
      setEditingId(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.categoryRenameFailed")),
  });

  const moveMutation = useMutation({
    mutationFn: async ({ a, b }: { a: MenuCategoryDto; b: MenuCategoryDto }) => {
      await api.patch(`/api/menu/categories/${a.id}`, {
        name: a.name,
        displayOrder: b.displayOrder,
      });
      await api.patch(`/api/menu/categories/${b.id}`, {
        name: b.name,
        displayOrder: a.displayOrder,
      });
    },
    onSuccess: invalidate,
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.reorderFailed")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/menu/categories/${id}`),
    onSuccess: () => {
      toast.success(t("menu.categoryDeleted"));
      setDeleteTarget(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.categoryDeleteFailed")),
  });

  const busy =
    addMutation.isPending || renameMutation.isPending || moveMutation.isPending || deleteMutation.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("menu.categories")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <ul className="space-y-1">
          {categories.map((cat, idx) => (
            <li
              key={cat.id}
              className={cn(
                "flex items-center gap-1 rounded-md border px-2 py-1.5",
                selectedId === cat.id && "border-primary bg-accent/50"
              )}
            >
              {editingId === cat.id ? (
                <>
                  <Input
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    className="h-7 flex-1"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && editingName.trim()) {
                        renameMutation.mutate({
                          id: cat.id,
                          name: editingName.trim(),
                          displayOrder: cat.displayOrder,
                        });
                      }
                      if (e.key === "Escape") setEditingId(null);
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={!editingName.trim() || busy}
                    onClick={() =>
                      renameMutation.mutate({
                        id: cat.id,
                        name: editingName.trim(),
                        displayOrder: cat.displayOrder,
                      })
                    }
                  >
                    <Check />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setEditingId(null)}
                  >
                    <X />
                  </Button>
                </>
              ) : (
                <>
                  <button
                    className="min-w-0 flex-1 truncate text-start text-sm font-medium"
                    onClick={() => onSelect(cat.id)}
                  >
                    {cat.name}
                    <span className="ms-2 text-xs font-normal text-muted-foreground">
                      {cat.itemCount}
                    </span>
                  </button>
                  {canEdit && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={idx === 0 || busy}
                        title={t("menu.moveUp")}
                        onClick={() => moveMutation.mutate({ a: cat, b: categories[idx - 1] })}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={idx === categories.length - 1 || busy}
                        title={t("menu.moveDown")}
                        onClick={() => moveMutation.mutate({ a: cat, b: categories[idx + 1] })}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={t("menu.rename")}
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditingName(cat.name);
                        }}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title={
                          cat.itemCount > 0
                            ? t("menu.cannotDeleteCategory")
                            : t("menu.deleteCategory")
                        }
                        disabled={cat.itemCount > 0 || busy}
                        onClick={() => setDeleteTarget(cat)}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>

        {canEdit && (
          <form
            className="flex gap-2 pt-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) addMutation.mutate(newName.trim());
            }}
          >
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("menu.newCategoryPlaceholder")}
              className="h-8"
            />
            <Button type="submit" size="sm" disabled={!newName.trim() || busy}>
              {addMutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              {t("menu.add")}
            </Button>
          </form>
        )}
      </CardContent>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("menu.deleteCategoryTitle", { name: deleteTarget?.name })}
        description={t("menu.cannotBeUndone")}
        destructive
        confirmLabel={t("common.delete")}
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </Card>
  );
}

/* ================= Item dialog ================= */

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function ItemDialog({
  open,
  onOpenChange,
  item,
  categories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: MenuItemDto | null;
  categories: MenuCategoryDto[];
}) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeImageOpen, setRemoveImageOpen] = useState(false);
  const form = useForm<UpsertMenuItemInput>({
    resolver: zodResolver(upsertMenuItemSchema),
    defaultValues: {
      categoryId: "",
      name: "",
      description: "",
      price: 0,
      isActive: true,
      displayOrder: 0,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        categoryId: item?.categoryId ?? categories[0]?.id ?? "",
        name: item?.name ?? "",
        description: item?.description ?? "",
        price: item ? parseFloat(item.price) : 0,
        isActive: item?.isActive ?? true,
        displayOrder: item?.displayOrder ?? 0,
      });
      setImageFile(null);
      setImagePreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setRemoveImageOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

  useEffect(
    () => () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    },
    [imagePreview]
  );

  const uploadMutation = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => uploadMenuItemImage(id, file),
    onSuccess: () => {
      toast.success(t("menu.imageUploaded"));
      queryClient.invalidateQueries({ queryKey: ["menu"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.imageUploadFailed")),
  });

  const removeImageMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/menu/items/${id}/image`),
    onSuccess: () => {
      toast.success(t("menu.imageRemoved"));
      setRemoveImageOpen(false);
      queryClient.invalidateQueries({ queryKey: ["menu"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.imageRemoveFailed")),
  });

  const onImageSelected = (file: File | null) => {
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast.error(t("menu.imageTypeError"));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error(t("menu.imageTooLarge"));
      return;
    }
    if (item) {
      uploadMutation.mutate({ id: item.id, file });
    } else {
      setImageFile(file);
      setImagePreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
    }
  };

  const mutation = useMutation({
    mutationFn: async (values: UpsertMenuItemInput) => {
      const saved = item
        ? await api.patch<MenuItemDto>(`/api/menu/items/${item.id}`, values)
        : await api.post<MenuItemDto>("/api/menu/items", values);
      let imageError: string | null = null;
      if (!item && imageFile) {
        try {
          await uploadMenuItemImage(saved.id, imageFile);
        } catch (e) {
          imageError = e instanceof Error ? e.message : t("menu.imageUploadFailed");
        }
      }
      return { imageError };
    },
    onSuccess: ({ imageError }) => {
      toast.success(item ? t("menu.itemUpdated") : t("menu.itemCreated"));
      if (imageError) toast.error(imageError);
      queryClient.invalidateQueries({ queryKey: ["menu"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.saveItemFailed")),
  });

  const errors = form.formState.errors;
  const shownImageUrl = item ? item.imageUrl : imagePreview;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? t("menu.editItem") : t("menu.addItemTitle")}</DialogTitle>
          <DialogDescription>
            {item ? t("menu.updateItemDesc", { name: item.name }) : t("menu.createItemDesc")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <div className="space-y-1.5">
            <Label>{t("menu.categoryLabel")}</Label>
            <Select
              value={form.watch("categoryId")}
              onValueChange={(v) => form.setValue("categoryId", v, { shouldValidate: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("menu.selectCategory")} />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.categoryId && (
              <p className="text-xs text-destructive">{translateValidation(errors.categoryId.message)}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mi-name">{t("menu.nameLabel")}</Label>
            <Input id="mi-name" {...form.register("name")} />
            {errors.name && <p className="text-xs text-destructive">{translateValidation(errors.name.message)}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mi-desc">{t("menu.descriptionLabel")}</Label>
            <Textarea id="mi-desc" rows={2} {...form.register("description")} />
            {errors.description && (
              <p className="text-xs text-destructive">{translateValidation(errors.description.message)}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mi-price">{t("menu.priceLabel")}</Label>
              <Input
                id="mi-price"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                {...form.register("price", {
                  setValueAs: (v) => {
                    const n = parseFloat(String(v ?? "").replace(/[^0-9.]/g, ""));
                    return Number.isFinite(n) ? n : NaN;
                  },
                })}
              />
              {errors.price && <p className="text-xs text-destructive">{translateValidation(errors.price.message)}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mi-order">{t("menu.displayOrderLabel")}</Label>
              <Input
                id="mi-order"
                type="text"
                inputMode="numeric"
                {...form.register("displayOrder", {
                  setValueAs: (v) => {
                    const n = parseInt(String(v ?? "").replace(/[^0-9]/g, ""), 10);
                    return Number.isFinite(n) ? n : 0;
                  },
                })}
              />
              {errors.displayOrder && (
                <p className="text-xs text-destructive">{translateValidation(errors.displayOrder.message)}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="mi-active"
              checked={form.watch("isActive")}
              onCheckedChange={(v) => form.setValue("isActive", v === true)}
            />
            <Label htmlFor="mi-active">{t("menu.activePosLabel")}</Label>
          </div>
          <div className="space-y-1.5">
            <Label>{t("menu.imageLabel")}</Label>
            <div className="flex items-center gap-3">
              <MenuItemImage
                imageUrl={shownImageUrl}
                alt={item?.name ?? ""}
                className="h-20 w-20 rounded-md border"
                iconClassName="h-6 w-6"
              />
              <div className="flex flex-col gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => onImageSelected(e.target.files?.[0] ?? null)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadMutation.isPending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadMutation.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <ImageUp />
                  )}
                  {t("menu.uploadImage")}
                </Button>
                {item?.imageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={removeImageMutation.isPending}
                    onClick={() => setRemoveImageOpen(true)}
                  >
                    <Trash2 />
                    {t("menu.removeImage")}
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">{t("menu.imageHint")}</p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="animate-spin" />}
              {item ? t("common.saveChanges") : t("menu.createItem")}
            </Button>
          </DialogFooter>
        </form>
        <ConfirmDialog
          open={removeImageOpen}
          onOpenChange={setRemoveImageOpen}
          title={t("menu.removeImageTitle", { name: item?.name })}
          description={t("menu.cannotBeUndone")}
          destructive
          confirmLabel={t("menu.removeImage")}
          loading={removeImageMutation.isPending}
          onConfirm={() => item && removeImageMutation.mutate(item.id)}
        />
      </DialogContent>
    </Dialog>
  );
}

/* ================= Menu page ================= */

export default function MenuPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { settings } = useSettings();
  const queryClient = useQueryClient();
  const canEdit = !!user && ["ADMIN", "MANAGER"].includes(user.role);

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemDto | null>(null);
  const [toggleTarget, setToggleTarget] = useState<MenuItemDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MenuItemDto | null>(null);

  const categoriesQuery = useQuery<MenuCategoryDto[]>({
    queryKey: ["menu", "categories"],
    queryFn: () => api.get<MenuCategoryDto[]>("/api/menu/categories"),
  });

  const itemsQuery = useQuery<MenuItemDto[]>({
    queryKey: ["menu", "items", "manage", search, categoryId, includeInactive],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (categoryId !== "all") params.set("categoryId", categoryId);
      if (includeInactive) params.set("includeInactive", "true");
      const qs = params.toString();
      return api.get<MenuItemDto[]>(`/api/menu/items${qs ? `?${qs}` : ""}`);
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (item: MenuItemDto) =>
      api.patch<MenuItemDto>(`/api/menu/items/${item.id}`, {
        categoryId: item.categoryId,
        name: item.name,
        description: item.description,
        price: parseFloat(item.price),
        displayOrder: item.displayOrder,
        isActive: !item.isActive,
      }),
    onSuccess: (updated) => {
      toast.success(updated.isActive ? t("menu.itemActivated") : t("menu.itemDeactivated"));
      setToggleTarget(null);
      queryClient.invalidateQueries({ queryKey: ["menu"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("menu.updateItemFailed")),
  });

  const deleteItemMutation = useMutation({
    mutationFn: (item: MenuItemDto) => api.delete(`/api/menu/items/${item.id}`),
    onSuccess: () => {
      toast.success(t("menu.itemDeleted"));
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["menu"] });
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : t("menu.deleteItemFailed"));
      setDeleteTarget(null);
    },
  });

  const categories = useMemo(
    () => (categoriesQuery.data ?? []).slice().sort((a, b) => a.displayOrder - b.displayOrder),
    [categoriesQuery.data]
  );

  if (categoriesQuery.isError || itemsQuery.isError) {
    const err = categoriesQuery.error ?? itemsQuery.error;
    return (
      <ErrorState
        message={err instanceof Error ? err.message : t("menu.loadFailed")}
        onRetry={() => {
          categoriesQuery.refetch();
          itemsQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t("menu.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {canEdit ? t("menu.subtitleEdit") : t("menu.subtitleReadonly")}
          </p>
        </div>
        {canEdit && (
          <Button
            onClick={() => {
              setEditingItem(null);
              setDialogOpen(true);
            }}
            disabled={categories.length === 0}
            title={categories.length === 0 ? t("menu.createCategoryFirst") : undefined}
          >
            <Plus />
            {t("menu.addItem")}
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        {categoriesQuery.isLoading ? (
          <Skeleton className="h-96" />
        ) : (
          <CategoriesPane
            categories={categories}
            selectedId={categoryId}
            onSelect={setCategoryId}
            canEdit={canEdit}
          />
        )}

        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-48 flex-1">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("menu.searchPlaceholder")}
                  className="ps-9"
                />
              </div>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("menu.allCategories")}</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="show-inactive"
                  checked={includeInactive}
                  onCheckedChange={(v) => setIncludeInactive(v === true)}
                />
                <Label htmlFor="show-inactive" className="text-sm font-normal">
                  {t("menu.showInactive")}
                </Label>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {itemsQuery.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : (itemsQuery.data ?? []).length === 0 ? (
              <div className="p-4">
                <EmptyState title={t("menu.noItemsFound")} description={t("menu.noItemsHint")} />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("table.image")}</TableHead>
                    <TableHead>{t("table.name")}</TableHead>
                    <TableHead>{t("table.category")}</TableHead>
                    <TableHead className="text-end">{t("table.price")}</TableHead>
                    <TableHead>{t("table.status")}</TableHead>
                    {canEdit && <TableHead className="text-end">{t("table.actions")}</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(itemsQuery.data ?? []).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <MenuItemImage
                          imageUrl={item.imageUrl}
                          alt={item.name}
                          className="h-10 w-10 rounded-md border"
                          iconClassName="h-4 w-4"
                        />
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{item.name}</p>
                        {item.description && (
                          <p className="max-w-72 truncate text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{item.categoryName}</TableCell>
                      <TableCell className="text-end font-medium tabular-nums">
                        {formatMoney(item.price, settings.currency)}
                      </TableCell>
                      <TableCell>
                        {item.isActive ? (
                          <Badge variant="outline" className="border-transparent bg-emerald-100 text-emerald-800">
                            {t("menu.active")}
                          </Badge>
                        ) : (
                          <Badge variant="muted">{t("menu.inactive")}</Badge>
                        )}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-end">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingItem(item);
                                setDialogOpen(true);
                              }}
                            >
                              <Pencil />
                              {t("common.edit")}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={toggleActiveMutation.isPending}
                              onClick={() => {
                                if (item.isActive && item.hasHistory) {
                                  setToggleTarget(item);
                                } else {
                                  toggleActiveMutation.mutate(item);
                                }
                              }}
                            >
                              {item.isActive ? t("menu.deactivate") : t("menu.activate")}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              disabled={deleteItemMutation.isPending}
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 />
                              {t("common.delete")}
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <ItemDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        item={
          editingItem
            ? ((itemsQuery.data ?? []).find((i) => i.id === editingItem.id) ?? editingItem)
            : null
        }
        categories={categories}
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={t("menu.deactivateTitle", { name: toggleTarget?.name })}
        description={t("menu.deactivateDesc")}
        destructive
        confirmLabel={t("menu.deactivate")}
        loading={toggleActiveMutation.isPending}
        onConfirm={() => toggleTarget && toggleActiveMutation.mutate(toggleTarget)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("menu.deleteTitle", { name: deleteTarget?.name })}
        description={
          deleteTarget?.hasHistory ? t("menu.deleteHasHistoryDesc") : t("menu.deleteDesc")
        }
        destructive
        confirmLabel={t("common.delete")}
        loading={deleteItemMutation.isPending}
        onConfirm={() => deleteTarget && deleteItemMutation.mutate(deleteTarget)}
      />
    </div>
  );
}

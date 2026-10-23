import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  RECEIPT_LAYOUTS,
  settingsSchema,
  type CafeSettings,
  type SettingsInput,
} from "@cafe/shared";
import { ErrorState } from "@/components/Feedback";
import { translateValidation } from "@/i18n";
import { useSettings } from "@/hooks/useSettings";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Textarea } from "@/components/ui/textarea";

export default function SettingsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const queryClient = useQueryClient();
  const settingsQuery = useSettings();

  const form = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    defaultValues: settingsQuery.settings,
  });

  useEffect(() => {
    if (settingsQuery.data) form.reset(settingsQuery.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (values: SettingsInput) => api.put<CafeSettings>("/api/settings", values),
    onSuccess: (updated) => {
      queryClient.setQueryData(["settings"], updated);
      toast.success(t("settings.saved"));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("settings.saveFailed")),
  });

  if (settingsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (settingsQuery.isError) {
    return (
      <ErrorState
        message={
          settingsQuery.error instanceof Error
            ? settingsQuery.error.message
            : t("settings.loadFailed")
        }
        onRetry={() => settingsQuery.refetch()}
      />
    );
  }

  const errors = form.formState.errors;
  const disabled = !isAdmin || saveMutation.isPending;
  const taxEnabled = form.watch("taxEnabled");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">{t("settings.title")}</h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin ? t("settings.subtitle") : t("settings.subtitleReadonly")}
        </p>
      </div>

      <form
        onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        className="grid gap-4 lg:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("settings.cafeDetails")}</CardTitle>
            <CardDescription>{t("settings.cafeDetailsDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="s-name">{t("settings.cafeName")}</Label>
              <Input id="s-name" disabled={disabled} {...form.register("cafeName")} />
              {errors.cafeName && (
                <p className="text-xs text-destructive">{translateValidation(errors.cafeName.message)}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-address">{t("settings.address")}</Label>
              <Input id="s-address" disabled={disabled} {...form.register("cafeAddress")} />
              {errors.cafeAddress && (
                <p className="text-xs text-destructive">{translateValidation(errors.cafeAddress.message)}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-phone">{t("settings.phone")}</Label>
              <Input id="s-phone" disabled={disabled} {...form.register("cafePhone")} />
              {errors.cafePhone && (
                <p className="text-xs text-destructive">{translateValidation(errors.cafePhone.message)}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="s-currency">{t("settings.currency")}</Label>
                <Input
                  id="s-currency"
                  disabled={disabled}
                  placeholder="SDG"
                  {...form.register("currency")}
                />
                {errors.currency && (
                <p className="text-xs text-destructive">{translateValidation(errors.currency.message)}</p>
              )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-tz">{t("settings.timezone")}</Label>
                <Input
                  id="s-tz"
                  disabled={disabled}
                  placeholder="Africa/Khartoum"
                  {...form.register("timezone")}
                />
                {errors.timezone && (
                <p className="text-xs text-destructive">{translateValidation(errors.timezone.message)}</p>
              )}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("settings.receipt")}</CardTitle>
              <CardDescription>{t("settings.receiptDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label>{t("settings.defaultLayout")}</Label>
                <Select
                  value={form.watch("receiptLayout")}
                  onValueChange={(v) =>
                    form.setValue("receiptLayout", v as SettingsInput["receiptLayout"])
                  }
                  disabled={disabled}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RECEIPT_LAYOUTS.map((l) => (
                      <SelectItem key={l} value={l}>
                        {l === "thermal80" ? t("settings.thermal80") : t("settings.a4")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-footer">{t("settings.receiptFooter")}</Label>
                <Textarea
                  id="s-footer"
                  rows={2}
                  disabled={disabled}
                  {...form.register("receiptFooter")}
                />
                {errors.receiptFooter && (
                <p className="text-xs text-destructive">{translateValidation(errors.receiptFooter.message)}</p>
              )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("settings.shifts")}</CardTitle>
              <CardDescription>{t("settings.shiftsDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="s-morning">{t("settings.morningShiftStart")}</Label>
                  <Input
                    id="s-morning"
                    type="time"
                    disabled={disabled}
                    {...form.register("morningShiftStart")}
                  />
                  {errors.morningShiftStart && (
                    <p className="text-xs text-destructive">{translateValidation(errors.morningShiftStart.message)}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-night">{t("settings.nightShiftStart")}</Label>
                  <Input
                    id="s-night"
                    type="time"
                    disabled={disabled}
                    {...form.register("nightShiftStart")}
                  />
                  {errors.nightShiftStart && (
                    <p className="text-xs text-destructive">{translateValidation(errors.nightShiftStart.message)}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("settings.billing")}</CardTitle>
              <CardDescription>{t("settings.billingDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="s-tax"
                  checked={taxEnabled}
                  disabled={disabled}
                  onCheckedChange={(v) => form.setValue("taxEnabled", v === true)}
                />
                <Label htmlFor="s-tax" className="font-normal">
                  {t("settings.enableTax")}
                </Label>
              </div>
              {taxEnabled && (
                <div className="space-y-1.5">
                  <Label htmlFor="s-taxrate">{t("settings.taxRate")}</Label>
                  <Input
                    id="s-taxrate"
                    type="text"
                    inputMode="decimal"
                    disabled={disabled}
                    {...form.register("taxRatePercent", {
                      setValueAs: (v) => {
                        const n = parseFloat(String(v ?? "").replace(/[^0-9.]/g, ""));
                        return Number.isFinite(n) ? n : NaN;
                      },
                    })}
                  />
                  {errors.taxRatePercent && (
                <p className="text-xs text-destructive">{translateValidation(errors.taxRatePercent.message)}</p>
              )}
                </div>
              )}
              <div className="flex items-center gap-2">
                <Checkbox
                  id="s-discount"
                  checked={form.watch("discountEnabled")}
                  disabled={disabled}
                  onCheckedChange={(v) => form.setValue("discountEnabled", v === true)}
                />
                <Label htmlFor="s-discount" className="font-normal">
                  {t("settings.enableDiscounts")}
                </Label>
              </div>
            </CardContent>
          </Card>

          {isAdmin && (
            <div className="flex justify-end">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                {t("settings.saveSettings")}
              </Button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}

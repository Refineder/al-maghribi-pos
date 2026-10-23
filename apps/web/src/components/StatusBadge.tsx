import { useTranslation } from "react-i18next";
import type { InvoiceStatus } from "@cafe/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusStyles: Record<InvoiceStatus, string> = {
  OPEN: "border-transparent bg-amber-100 text-amber-800",
  PAID: "border-transparent bg-emerald-100 text-emerald-800",
  VOID: "border-transparent bg-red-100 text-red-700",
};

export function StatusBadge({ status, className }: { status: InvoiceStatus; className?: string }) {
  const { t } = useTranslation();
  return (
    <Badge variant="outline" className={cn(statusStyles[status], className)}>
      {t(`status.${status}`)}
    </Badge>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CafeSettings, InvoiceDetail, ReceiptLayout } from "@cafe/shared";
import { isRtl } from "@/i18n";
import { useSettings } from "@/hooks/useSettings";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney, parseMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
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

function Divider() {
  return <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />;
}

function Receipt80({ invoice, settings }: { invoice: InvoiceDetail; settings: CafeSettings }) {
  const { t } = useTranslation();
  const currency = settings.currency;
  const discount = parseMoney(invoice.discountAmount);
  const tax = parseMoney(invoice.taxAmount);
  return (
    <div className="receipt-80mm">
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: "14px", fontWeight: "bold" }}>{settings.cafeName}</div>
        {settings.cafeAddress && <div>{settings.cafeAddress}</div>}
        {settings.cafePhone && (
          <div>
            {t("print.tel")}: {settings.cafePhone}
          </div>
        )}
      </div>
      <Divider />
      <table>
        <tbody>
          <tr>
            <td>{t("print.invoice")}:</td>
            <td style={{ textAlign: "end" }}>#{invoice.invoiceNumber}</td>
          </tr>
          <tr>
            <td>{t("print.date")}:</td>
            <td style={{ textAlign: "end" }}>
              {formatDateTime(invoice.createdAt, settings.timezone)}
            </td>
          </tr>
          <tr>
            <td>{t("print.room")}:</td>
            <td style={{ textAlign: "end" }}>
              {invoice.roomNumber} — {invoice.roomName}
            </td>
          </tr>
          <tr>
            <td>{t("print.cashier")}:</td>
            <td style={{ textAlign: "end" }}>{invoice.cashierName}</td>
          </tr>
        </tbody>
      </table>
      <Divider />
      <table>
        <thead>
          <tr>
            <th style={{ textAlign: "start" }}>{t("print.item")}</th>
            <th style={{ textAlign: "center" }}>{t("print.qty")}</th>
            <th style={{ textAlign: "end" }}>{t("print.total")}</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => (
            <tr key={item.id}>
              <td>
                {item.itemName}
                <div style={{ fontSize: "10px" }}>
                  {item.quantity} x {formatMoney(item.unitPrice, currency)}
                </div>
              </td>
              <td style={{ textAlign: "center" }}>{item.quantity}</td>
              <td style={{ textAlign: "end" }}>{formatMoney(item.lineTotal, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Divider />
      <table>
        <tbody>
          <tr>
            <td>{t("print.subtotal")}:</td>
            <td style={{ textAlign: "end" }}>{formatMoney(invoice.subtotal, currency)}</td>
          </tr>
          {discount > 0 && (
            <tr>
              <td>{t("print.discount")}:</td>
              <td style={{ textAlign: "end" }}>-{formatMoney(invoice.discountAmount, currency)}</td>
            </tr>
          )}
          {tax > 0 && (
            <tr>
              <td>{t("print.tax")}:</td>
              <td style={{ textAlign: "end" }}>{formatMoney(invoice.taxAmount, currency)}</td>
            </tr>
          )}
          <tr>
            <td style={{ fontWeight: "bold", fontSize: "13px" }}>{t("print.totalCaps")}:</td>
            <td style={{ textAlign: "end", fontWeight: "bold", fontSize: "13px" }}>
              {formatMoney(invoice.total, currency)}
            </td>
          </tr>
        </tbody>
      </table>
      <Divider />
      <table>
        <tbody>
          <tr>
            <td>{t("print.payment")}:</td>
            <td style={{ textAlign: "end" }}>
              {invoice.paymentMethod ? t(`payment.${invoice.paymentMethod}`) : "—"}
            </td>
          </tr>
          <tr>
            <td>{t("print.status")}:</td>
            <td style={{ textAlign: "end" }}>{t(`status.${invoice.status}`)}</td>
          </tr>
        </tbody>
      </table>
      <Divider />
      <div style={{ textAlign: "center" }}>{settings.receiptFooter}</div>
    </div>
  );
}

function A4Invoice({ invoice, settings }: { invoice: InvoiceDetail; settings: CafeSettings }) {
  const { t } = useTranslation();
  const currency = settings.currency;
  const discount = parseMoney(invoice.discountAmount);
  const tax = parseMoney(invoice.taxAmount);
  return (
    <div className="a4-invoice">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "24px" }}>
        <div>
          <div style={{ fontSize: "22px", fontWeight: "bold" }}>{settings.cafeName}</div>
          {settings.cafeAddress && <div>{settings.cafeAddress}</div>}
          {settings.cafePhone && (
            <div>
              {t("print.tel")}: {settings.cafePhone}
            </div>
          )}
        </div>
        <div style={{ textAlign: "end" }}>
          <div style={{ fontSize: "18px", fontWeight: "bold" }}>{t("print.invoiceTitle")}</div>
          <div>#{invoice.invoiceNumber}</div>
          <div>{formatDateTime(invoice.createdAt, settings.timezone)}</div>
        </div>
      </div>
      <table style={{ marginBottom: "16px", border: "none" }}>
        <tbody>
          <tr>
            <td style={{ border: "none", padding: "2px 8px 2px 0" }}>
              <strong>{t("print.room")}:</strong> {invoice.roomNumber} — {invoice.roomName}
            </td>
            <td style={{ border: "none", padding: "2px 0" }}>
              <strong>{t("print.cashier")}:</strong> {invoice.cashierName}
            </td>
            <td style={{ border: "none", padding: "2px 0", textAlign: "end" }}>
              <strong>{t("print.status")}:</strong> {t(`status.${invoice.status}`)}
              {invoice.paymentMethod ? ` (${t(`payment.${invoice.paymentMethod}`)})` : ""}
            </td>
          </tr>
        </tbody>
      </table>
      <table>
        <thead>
          <tr>
            <th style={{ textAlign: "start" }}>#</th>
            <th style={{ textAlign: "start" }}>{t("print.item")}</th>
            <th style={{ textAlign: "center" }}>{t("print.qty")}</th>
            <th style={{ textAlign: "end" }}>{t("print.unitPrice")}</th>
            <th style={{ textAlign: "end" }}>{t("print.lineTotal")}</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, idx) => (
            <tr key={item.id}>
              <td>{idx + 1}</td>
              <td>{item.itemName}</td>
              <td style={{ textAlign: "center" }}>{item.quantity}</td>
              <td style={{ textAlign: "end" }}>{formatMoney(item.unitPrice, currency)}</td>
              <td style={{ textAlign: "end" }}>{formatMoney(item.lineTotal, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
        <table style={{ width: "260px" }}>
          <tbody>
            <tr>
              <td>{t("print.subtotal")}</td>
              <td style={{ textAlign: "end" }}>{formatMoney(invoice.subtotal, currency)}</td>
            </tr>
            {discount > 0 && (
              <tr>
                <td>{t("print.discount")}</td>
                <td style={{ textAlign: "end" }}>
                  -{formatMoney(invoice.discountAmount, currency)}
                </td>
              </tr>
            )}
            {tax > 0 && (
              <tr>
                <td>{t("print.tax")}</td>
                <td style={{ textAlign: "end" }}>{formatMoney(invoice.taxAmount, currency)}</td>
              </tr>
            )}
            <tr>
              <td style={{ fontWeight: "bold", fontSize: "15px" }}>{t("print.grandTotal")}</td>
              <td style={{ textAlign: "end", fontWeight: "bold", fontSize: "15px" }}>
                {formatMoney(invoice.total, currency)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: "32px", textAlign: "center", color: "#555" }}>
        {settings.receiptFooter}
      </div>
    </div>
  );
}

/**
 * Renders an invoice (fetched by id) into a hidden .print-area div and triggers
 * window.print() once the data is ready. Calls onDone after printing.
 */
export function PrintInvoice({
  invoiceId,
  layout,
  onDone,
}: {
  invoiceId: string;
  layout: ReceiptLayout;
  onDone?: () => void;
}) {
  const { settings } = useSettings();
  const { data: invoice } = useQuery<InvoiceDetail>({
    queryKey: ["invoices", invoiceId],
    queryFn: () => api.get<InvoiceDetail>(`/api/invoices/${invoiceId}`),
  });
  const printedRef = useRef(false);

  useEffect(() => {
    if (!invoice || printedRef.current) return;
    const timer = setTimeout(() => {
      printedRef.current = true;
      window.print();
      onDone?.();
    }, 200);
    return () => clearTimeout(timer);
  }, [invoice, onDone]);

  if (!invoice) return null;

  return (
    <div className="print-area" dir={isRtl() ? "rtl" : "ltr"}>
      {layout === "thermal80" ? (
        <Receipt80 invoice={invoice} settings={settings} />
      ) : (
        <A4Invoice invoice={invoice} settings={settings} />
      )}
    </div>
  );
}

/**
 * Button + dialog that lets the user pick a receipt layout (default from
 * settings) before printing the invoice by id.
 */
export function PrintInvoiceButton({
  invoiceId,
  label,
  variant = "outline",
  size = "default",
}: {
  invoiceId: string;
  label?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
}) {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [layout, setLayout] = useState<ReceiptLayout>(settings.receiptLayout);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (open) setLayout(settings.receiptLayout);
  }, [open, settings.receiptLayout]);

  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <Printer />
        {label ?? t("print.print")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("print.printInvoice")}</DialogTitle>
            <DialogDescription>{t("print.chooseLayout")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{t("print.layout")}</Label>
            <Select value={layout} onValueChange={(v) => setLayout(v as ReceiptLayout)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="thermal80">{t("print.thermal80")}</SelectItem>
                <SelectItem value="a4">{t("print.a4")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                setPrinting(true);
              }}
            >
              <Printer />
              {t("print.print")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {printing && (
        <PrintInvoice invoiceId={invoiceId} layout={layout} onDone={() => setPrinting(false)} />
      )}
    </>
  );
}

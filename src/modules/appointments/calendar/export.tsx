"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { logAppointmentExport } from "@/lib/api";
import { bi } from "@/lib/mock/bi";
import { csvBlob, saveBlob, xlsxBlob } from "@/lib/export/files";
import { pdfDocument } from "@/lib/export/pdf";
import { useDates } from "@/i18n/dates";
import { Icon } from "@/components/ds/icon";
import { RadioOption } from "@/components/ds/radio-option";
import { ResponsiveDialog } from "@/components/ds/responsive-dialog";
import { toast } from "@/components/ds/toast";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/radio-group";
import { hhmm } from "../data";
import { fetchRange, useCalendarContext, type CalAppt } from "./data";

/**
 * Appointments › Export (same flow as Patients / Dashboard): format → the visible range (day, week or month,
 * ticked doctors) is built in the browser → file saved → DS success toast.
 */
export function ExportDialog({
  open,
  onOpenChange,
  from,
  to,
  doctors,
  rangeLabel,
  fileStem,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  from: string;
  to: string;
  /** Ids of the ticked doctors. */
  doctors: number[];
  rangeLabel: string;
  fileStem: string;
}) {
  const t = useTranslations("appointments");
  const tx = useTranslations("appointments.exportDialog");
  const tp = useTranslations("patients.exportDialog");
  const tc = useTranslations("common");
  const locale = useLocale();
  const dates = useDates();
  const [fmt, setFmt] = React.useState<"excel" | "pdf" | "csv">("excel");
  const [busy, setBusy] = React.useState(false);
  const { doctors: board } = useCalendarContext();
  const [load, setLoad] = React.useState<
    | { state: "loading" }
    | { state: "error" }
    | { state: "ready"; rows: CalAppt[] }
  >({ state: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  // The range is read page by page when the dialog opens (a month of a busy branch is many pages).
  React.useEffect(() => {
    let alive = true;
    fetchRange({ from, to, ids: [] })
      .then((rows) => alive && setLoad({ state: "ready", rows }))
      .catch(() => alive && setLoad({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [from, to, attempt]);
  const list = React.useMemo(
    () =>
      load.state === "ready"
        ? load.rows.filter((a) => doctors.includes(a.doctor))
        : [],
    [load, doctors],
  );

  const run = async () => {
    const head = [
      tx("col.date"),
      tx("col.time"),
      tx("col.minutes"),
      tx("col.patient"),
      tx("col.doctor"),
      tx("col.clinic"),
      tx("col.reason"),
      tx("col.type"),
      tx("col.status"),
    ];
    const rows = list.map((a) => {
      const d = board.find((x) => x.id === a.doctor);
      return [
        dates.short(a.date),
        `${hhmm(a.start)}–${hhmm(a.start + a.duration)}`,
        String(a.duration),
        bi(a.patient.name, locale),
        d ? bi(d.name, locale) : "—",
        d ? bi(d.clinic, locale) : "—",
        a.reason ? bi(a.reason, locale) : "—",
        a.telehealth ? tx("video") : tx("inClinic"),
        t(`status.${a.status}`),
      ];
    });
    const name = `appointments-${fileStem}`;
    setBusy(true);
    try {
      if (fmt === "excel")
        saveBlob(
          xlsxBlob(head, rows, { sheet: tx("pdfTitle"), rtl: locale === "ar" }),
          `${name}.xlsx`,
        );
      else if (fmt === "csv") saveBlob(csvBlob(head, rows), `${name}.csv`);
      else {
        const blob = await pdfDocument(
          [
            { kind: "brand", title: tx("pdfBrand"), subtitle: rangeLabel },
            { kind: "title", text: tx("pdfTitle") },
            {
              kind: "meta",
              text: tx("description", {
                range: rangeLabel,
                count: list.length,
              }),
            },
            {
              kind: "table",
              head,
              rows,
              weights: [1.1, 1.1, 0.6, 1.6, 1.6, 1.1, 1.3, 0.9, 1],
            },
          ],
          { dir: locale === "ar" ? "rtl" : "ltr", title: name },
        );
        saveBlob(blob, `${name}.pdf`);
      }
      // The audit row of the export: ids, range and count only, never the rows.
      void logAppointmentExport({
        from,
        to,
        format: fmt === "excel" ? "xlsx" : fmt,
        rows: list.length,
      }).catch(() => undefined);
      onOpenChange(false);
      toast.success(tx("downloaded"), {
        description: tx("downloadedText", {
          count: list.length,
          format: { excel: "Excel", pdf: "PDF", csv: "CSV" }[fmt],
        }),
      });
    } catch {
      toast.error(tx("failed"), {
        description: tx("failedText"),
        retry: () => void run(),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="export"
      title={tx("title")}
      description={
        load.state === "ready"
          ? tx("description", { range: rangeLabel, count: list.length })
          : rangeLabel
      }
      width="sm:max-w-125"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("actions.cancel")}
        </Button>
      }
      primary={
        <Button
          onClick={run}
          loading={busy || load.state === "loading"}
          disabled={load.state !== "ready" || !list.length}
        >
          {!busy && <Icon name="export" size={20} />}
          {tx("confirm")}
        </Button>
      }
    >
      {load.state === "error" && (
        <p
          className="flex items-center gap-2 text-sm text-destructive"
          role="alert"
        >
          {t("calendar.loadError")}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLoad({ state: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            {tc("actions.tryAgain")}
          </Button>
        </p>
      )}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{tx("format")}</p>
        <RadioGroup
          value={fmt}
          onValueChange={(v) => setFmt(v as typeof fmt)}
          className="gap-2"
        >
          <RadioOption
            value="excel"
            title={tp("excel")}
            description={tx("excelHint")}
          />
          <RadioOption
            value="pdf"
            title={tp("pdf")}
            description={tx("pdfHint")}
          />
          <RadioOption value="csv" title={tp("csv")} />
        </RadioGroup>
      </div>
    </ResponsiveDialog>
  );
}

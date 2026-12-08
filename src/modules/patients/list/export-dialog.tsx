"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import { dateFormatter } from "@/i18n/dates"
import { toast } from "@/components/ds/toast"
import type { DateRange } from "react-day-picker"

import { bi } from "@/lib/mock/bi"
import { csvBlob, saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { pdfDocument } from "@/lib/export/pdf"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DateRangePicker } from "@/components/ds/pickers"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup } from "@/components/ui/radio-group"
import { REGIONS, type Patient } from "../data"

type Col = "name" | "contact" | "lastVisit" | "tags"

/**
 * Overlay · Export (centred dialog; mobile bottom sheet): format (Excel / PDF / CSV), period, columns.
 * The file (Excel workbook / PDF / CSV) is generated in the browser from the current (filtered) list, then a DS
 * success toast confirms it (server-side exports later).
 * `selected` (bulk actions, design v9.5): "Export selected" — only the selected rows, no period, the activity-log note,
 * "Export 3 rows", file patients-selected-3.xlsx; `onExported` gets the file name (the caller logs and clears).
 */
export function ExportDialog({
  open,
  onOpenChange,
  rows,
  selected,
  onExported,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  rows: Patient[]
  selected?: boolean
  onExported?: (file: string) => void
}) {
  const t = useTranslations("patients.exportDialog")
  const tb = useTranslations("patients.bulk.exp")
  const tTags = useTranslations("patients.tags")
  const tc = useTranslations("common.actions")
  const format = useFormatter()
  const locale = useLocale()
  const [fmt, setFmt] = React.useState<"excel" | "pdf" | "csv">("excel")
  const [period, setPeriod] = React.useState<DateRange | undefined>({ from: new Date(2026, 10, 1), to: new Date(2026, 10, 15) })
  const [cols, setCols] = React.useState<Record<Col, boolean>>({ name: true, contact: true, lastVisit: true, tags: false })

  const [busy, setBusy] = React.useState(false)

  const run = async () => {
    const head: string[] = []
    if (cols.name) head.push(t("patient"), "MRN")
    if (cols.contact) head.push(t("mobile"), t("region"))
    if (cols.lastVisit) head.push(t("colLastVisit"))
    if (cols.tags) head.push(t("colTags"))
    const lines = rows.map((p) => {
      const r: string[] = []
      if (cols.name) r.push(bi(p.name, locale), p.mrn)
      if (cols.contact) r.push(p.mobile ?? "", bi(REGIONS[p.region].short, locale))
      if (cols.lastVisit) r.push(p.lastVisit)
      if (cols.tags) r.push(p.tags.map((x) => tTags(x)).join(" | "))
      return r
    })
    const base = selected ? `patients-selected-${rows.length}` : `patients-${stamp()}`
    const label = { excel: "Excel", pdf: "PDF", csv: "CSV" }[fmt]
    setBusy(true)
    try {
      if (fmt === "csv") saveBlob(csvBlob(head, lines), `${base}.csv`)
      else if (fmt === "excel") saveBlob(xlsxBlob(head, lines, { sheet: t("sheet"), rtl: locale === "ar" }), `${base}.xlsx`)
      else
        saveBlob(
          await pdfDocument(
            [
              { kind: "title", text: t("pdfTitle") },
              {
                kind: "meta",
                text: t("pdfMeta", { count: format.number(rows.length, "integer"), date: dateFormatter(locale).doc(new Date()) }),
              },
              { kind: "table", head, rows: lines },
            ],
            { dir: locale === "ar" ? "rtl" : "ltr", title: base },
          ),
          `${base}.pdf`,
        )
      onOpenChange(false)
      const file = `${base}.${{ excel: "xlsx", pdf: "pdf", csv: "csv" }[fmt]}`
      if (selected) toast.success(tb("ready"), { description: tb("readyText", { file }) })
      else toast.success(t("downloaded"), { description: t("downloadedText", { count: format.number(rows.length, "integer"), format: label }) })
      onExported?.(file)
    } catch {
      toast.error(t("failed"), { description: t("failedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="export"
      title={selected ? tb("title") : t("title")}
      description={selected ? tb("description", { n: rows.length }) : t("description", { count: format.number(rows.length, "integer") })}
      width="sm:max-w-125"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="pt-x-confirm" onClick={run} loading={busy}>
          {!busy && <Icon name="export" size={20} />}
          {selected ? tb("confirm", { n: rows.length }) : t("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("format")}</p>
        <RadioGroup data-flow="pt-x-format" value={fmt} onValueChange={(v) => setFmt(v as typeof fmt)} className="gap-2">
          <RadioOption value="excel" title={t("excel")} description={t("excelHint")} />
          <RadioOption value="pdf" title={t("pdf")} description={t("pdfHint")} />
          <RadioOption value="csv" title={t("csv")} />
        </RadioGroup>
      </div>
      {!selected && <Field label={t("period")}>{(c) => <DateRangePicker {...c} value={period} onChange={setPeriod} placeholder="—" daysLabel={(n) => String(n)} />}</Field>}
      <fieldset data-flow="pt-x-cols" className="flex flex-col gap-3">
        <legend className="mb-2 text-xs font-medium">{t("columns")}</legend>
        {(
          [
            ["name", t("colName")],
            ["contact", t("colContact")],
            ["lastVisit", t("colLastVisit")],
            ["tags", t("colTags")],
          ] as [Col, string][]
        ).map(([k, label]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={cols[k]} onCheckedChange={(v) => setCols((s) => ({ ...s, [k]: v === true }))} />
            {label}
          </label>
        ))}
      </fieldset>
      {selected && (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
          <Icon name="shield-tick" size={18} className="shrink-0" />
          <span>{tb("logged")}</span>
        </p>
      )}
    </ResponsiveDialog>
  )
}

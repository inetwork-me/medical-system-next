"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { dateFormatter } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { ApiError, exportBillingInvoices, type ApiExportPeriod, type ApiInvoiceFilter } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useListView } from "./list-view"

type Period = "thisMonth" | "last7" | "lastMonth" | "thisYear"
const PERIOD: Record<Period, ApiExportPeriod> = { thisMonth: "month", last7: "last7", lastMonth: "last_month", thisYear: "year" }

/** The period's first and last day in Riyadh, for the labels (the server holds the real range). */
function range(p: Period): [string, string] {
  const now = new Date(Date.now() + 3 * 3600 * 1000)
  const iso = (x: Date) => x.toISOString().slice(0, 10)
  const y = now.getUTCFullYear()
  const m = now.getUTCMonth()
  if (p === "last7") return [iso(new Date(now.getTime() - 6 * 864e5)), iso(now)]
  if (p === "lastMonth") return [iso(new Date(Date.UTC(y, m - 1, 1))), iso(new Date(Date.UTC(y, m, 0)))]
  if (p === "thisYear") return [`${y}-01-01`, iso(now)]
  return [iso(new Date(Date.UTC(y, m, 1))), iso(now)]
}

/**
 * Overlay · Export for the Invoices tab, on the real API: What, Period, Format, "Only what the filter shows", "VAT on its own column" and
 * "Patient names" (off by default, PDPL). The server builds the CSV, leaves the names out unless asked, and logs the export (who, what, period,
 * rows, names). Summary, claims and contracts have their own pages; Excel and PDF are not built (D33): both stay on screen, switched off.
 */
export function ExportInvoicesDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("billing.export")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const ar = locale === "ar"
  const view = useListView("invoices")
  const filter = (view?.filter ?? "all") as ApiInvoiceFilter
  const [period, setPeriod] = React.useState<Period>("thisMonth")
  const [onlyFilter, setOnlyFilter] = React.useState(true)
  const [vat, setVat] = React.useState(true)
  const [names, setNames] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const ids = { only: React.useId(), vat: React.useId(), names: React.useId() }
  const g = dateFormatter(locale, "gregory")
  const periodLabel = (p: Period) => {
    const [a, z] = range(p)
    return t(`period.${p}`, { from: String(Number(a.slice(8, 10))), to: g.dayMonth(z), month: g.monthName(a), year: a.slice(0, 4) })
  }

  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      const file = await exportBillingInvoices({ period: PERIOD[period], only_filter: onlyFilter, status: filter, q: view?.query ?? "", vat_column: vat, names, locale: ar ? "ar" : "en" })
      const name = `billing-invoices-${range(period)[0].slice(0, 7)}.csv`
      saveBlob(file, name)
      onOpenChange(false)
      toast.success(t("readyToast"), { description: <bdi>{t("readyToastText", { file: name })}</bdi> })
    } catch (e) {
      const big = e instanceof ApiError && e.code === "export_too_large"
      toast.error(big ? t("live.tooBig") : t("failed"), { description: big ? t("live.tooBigText") : t("failedText"), retry: big ? undefined : () => void download() })
    } finally {
      setBusy(false)
    }
  }

  const soon = <span className="text-xs text-muted-foreground"> · {tc("notAvailable")}</span>
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="export"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void download()} disabled={busy}>
          {t("download")}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
        <Field label={t("whatLabel")} required>
          {(fp) => (
            <Select value="invoices">
              <SelectTrigger {...fp} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["summary", "invoices", "claims", "contracts"] as const).map((w) => (
                  <SelectItem key={w} value={w} disabled={w !== "invoices"}>
                    {t(`what.${w}`)}
                    {w !== "invoices" && soon}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("periodLabel")} required>
          {(fp) => (
            <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
              <SelectTrigger {...fp} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PERIOD) as Period[]).map((p) => (
                  <SelectItem key={p} value={p}>
                    {periodLabel(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("formatLabel")} required helper={t("live.csvOnly")}>
        {(fp) => (
          <Segmented
            {...fp}
            value="csv"
            onValueChange={() => undefined}
            aria-label={t("formatLabel")}
            className="w-full *:flex-1"
            options={[
              { value: "excel", label: "Excel", disabled: true, title: tc("notAvailable") },
              { value: "csv", label: "CSV" },
              { value: "pdf", label: "PDF", disabled: true, title: tc("notAvailable") },
            ]}
          />
        )}
      </Field>
      <div className="flex flex-col gap-3">
        <label htmlFor={ids.only} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox id={ids.only} checked={onlyFilter} onCheckedChange={(v) => setOnlyFilter(v === true)} />
          {t("onlyFilter", { filter: t(`filterName.invoices.${filter}`) })}
        </label>
        <label htmlFor={ids.vat} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox id={ids.vat} checked={vat} onCheckedChange={(v) => setVat(v === true)} />
          {t("vatColumn")}
        </label>
        <label htmlFor={ids.names} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox id={ids.names} checked={names} onCheckedChange={(v) => setNames(v === true)} />
          {t("names")}
        </label>
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="shrink-0" />
        <span>{t("note")}</span>
      </p>
    </ResponsiveDialog>
  )
}

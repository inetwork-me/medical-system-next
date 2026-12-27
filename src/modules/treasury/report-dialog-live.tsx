"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { runTreasuryReport, type ApiTreasuryReportFile, type ApiTreasuryReportRow, type ApiTreasuryRow } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { riyadhToday, useLiveText } from "./live-parts"
import { Note } from "./parts"

/** The longest range the API runs, both days included. */
const MAX_DAYS = 366
/** The one report that is about a single treasury. */
const ONE_TREASURY = "treasury-statement"
const toDate = (iso: string) => (iso ? new Date(`${iso}T12:00`) : undefined)
const fromDate = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")
const daysOf = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1

type Props = {
  report: ApiTreasuryReportRow
  treasuries: ApiTreasuryRow[]
  onOpenChange: (open: boolean) => void
  /** The report ran: `run` is set when the queue still makes the file. */
  onRan: (run: ApiTreasuryReportFile | null) => void
}

/** Open on a report: which treasury and which days. A report of a normal size downloads at once; a long one is made in the queue and kept in the list. */
export function RunReportLive({ report, treasuries, onOpenChange, onRan }: Props) {
  const t = useTranslations("treasuryChecks.rep.run")
  const tt = useTranslations("treasuryChecks.toast")
  const tr = useTranslations("treasury")
  const ta = useTranslations("treasury.actions")
  const { b, locale, named } = useLiveText()
  const one = report.key === ONE_TREASURY
  const today = riyadhToday()
  const [treasury, setTreasury] = React.useState(one ? "" : "all")
  const [from, setFrom] = React.useState(today)
  const [to, setTo] = React.useState(today)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)

  const days = from && to ? daysOf(from, to) : 0
  const rangeError = days < 1 ? t("rangeError") : days > MAX_DAYS ? t("tooLong", { n: MAX_DAYS }) : undefined
  const change = (set: (v: string) => void) => (v: string) => {
    set(v)
    setFailed(false)
  }

  const run = () => {
    if (busy) return
    setTried(true)
    if (!treasury || rangeError) return
    setBusy(true)
    setFailed(false)
    runTreasuryReport(report.key, { treasury: treasury === "all" ? null : Number(treasury), from, to, locale }).then(
      ({ file, run: queued }) => {
        if (file) {
          saveBlob(file, `${report.key}-${from === to ? from : `${from}-${to}`}.csv`)
          toast.success(tt("reportReady"), { description: tt("reportReadyText", { name: b(report.name) }) })
        } else toast.info(t("queuedTitle"), { description: t("queued") })
        onRan(queued)
        onOpenChange(false)
      },
      () => {
        setBusy(false)
        setFailed(true)
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="receipt-text"
      title={b(report.name)}
      description={b(report.description)}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={run} loading={busy}>
          {t("action")}
        </Button>
      }
    >
      <Field label={t("treasury")} required={one} error={tried && !treasury ? t("treasuryError") : undefined}>
        {(c) => (
          <Select value={treasury} onValueChange={change(setTreasury)}>
            <SelectTrigger {...c} className="w-full">
              <SelectValue placeholder={t("treasuryPick")} />
            </SelectTrigger>
            <SelectContent>
              {!one && <SelectItem value="all">{tr("allTreasuries")}</SelectItem>}
              {treasuries.map((x) => (
                <SelectItem key={x.id} value={String(x.id)}>
                  {named(x)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("from")}>
          {(c) => <DatePicker {...c} value={toDate(from)} onChange={(d) => change(setFrom)(fromDate(d))} max={toDate(today)} placeholder={t("from")} className="w-full" />}
        </Field>
        <Field label={t("to")} error={rangeError}>
          {(c) => <DatePicker {...c} value={toDate(to)} onChange={(d) => change(setTo)(fromDate(d))} max={toDate(today)} placeholder={t("to")} className="w-full" />}
        </Field>
      </div>
      {failed && <Note tone="destructive">{t("failed")}</Note>}
    </ResponsiveDialog>
  )
}

"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, exportAppointments } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { RadioGroup } from "@/components/ui/radio-group"

/**
 * Appointments › Export: the visible range (day, week or month) and the ticked doctors are built as a CSV on the server
 * (needs the export permission, writes an audit entry) → file saved → DS success toast. Excel and PDF are not available yet.
 */
export function CalendarExportDialog({
  open,
  onOpenChange,
  from,
  to,
  doctors,
  allDoctors = false,
  count,
  rangeLabel,
  fileStem,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  from: string
  to: string
  /** Ids of the ticked doctors. */
  doctors: number[]
  /** Every doctor of the branch: no doctor filter is sent (the server scopes to the session branch). */
  allDoctors?: boolean
  /** Appointments the export holds, from the rows or day counts already on the screen; null when the screen cannot tell. */
  count: number | null
  rangeLabel: string
  fileStem: string
}) {
  const tx = useTranslations("appointments.exportDialog")
  const tp = useTranslations("patients.exportDialog")
  const tc = useTranslations("common")
  const locale = useLocale()
  const [fmt, setFmt] = React.useState<"excel" | "pdf" | "csv">("csv")
  const [busy, setBusy] = React.useState(false)

  const run = async () => {
    setBusy(true)
    try {
      const file = await exportAppointments({
        from,
        to,
        doctorIds: doctors,
        locale: locale === "ar" ? "ar" : "en",
      })
      saveBlob(file, `appointments-${fileStem}.csv`)
      onOpenChange(false)
      toast.success(tx("downloaded"), {
        description:
          count === null
            ? undefined
            : tx("downloadedText", { count, format: "CSV" }),
      })
    } catch (e) {
      if (e instanceof ApiError && e.code === "export_too_large")
        toast.warning(tx("tooLarge"), { description: tx("tooLargeText") })
      else
        toast.error(tx("failed"), {
          description: tx("failedText"),
          retry: () => void run(),
        })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="export"
      title={tx("title")}
      description={
        count === null ? rangeLabel : tx("description", { range: rangeLabel, count })
      }
      width="sm:max-w-125"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={run} loading={busy} disabled={count === 0 || (!allDoctors && !doctors.length)}>
          {!busy && <Icon name="export" size={20} />}
          {tx("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{tx("format")}</p>
        <RadioGroup
          value={fmt}
          onValueChange={(v) => setFmt(v as typeof fmt)}
          className="gap-2"
        >
          <RadioOption
            value="excel"
            disabled
            title={tp("excel")}
            description={tc("availability.notAvailable")}
          />
          <RadioOption
            value="pdf"
            disabled
            title={tp("pdf")}
            description={tc("availability.notAvailable")}
          />
          <RadioOption value="csv" title={tp("csv")} />
        </RadioGroup>
      </div>
    </ResponsiveDialog>
  )
}

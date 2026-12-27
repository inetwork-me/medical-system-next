"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, exportAppointmentList, type ApiApptChip, type ApiApptPlace } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { RadioGroup } from "@/components/ui/radio-group"

/**
 * Appointments › List › Export today's list. The server builds the CSV of the status chip on screen (D33); Excel and PDF stay
 * visible and switched off until they exist (D49).
 */
export function ExportListDialog({ open, onOpenChange, chip, place, count, day }: { open: boolean; onOpenChange: (o: boolean) => void; chip: ApiApptChip; place: ApiApptPlace | null; count: number; day: string }) {
  const tx = useTranslations("appointments.exportDialog")
  const tl = useTranslations("appointments.list")
  const tp = useTranslations("patients.exportDialog")
  const tc = useTranslations("common")
  const locale = useLocale()
  const dates = useDates()
  const [busy, setBusy] = React.useState(false)

  const run = async () => {
    setBusy(true)
    try {
      const blob = await exportAppointmentList(chip, locale === "ar" ? "ar" : "en", place)
      saveBlob(blob, `appointments-list-${day}.csv`)
      onOpenChange(false)
      toast.success(tx("downloaded"), { description: tx("downloadedText", { count, format: "CSV" }) })
    } catch (e) {
      if (e instanceof ApiError && e.code === "export_too_large") toast.warning(tl("exportTooMany"), { description: tl("exportTooManyText") })
      else toast.error(tx("failed"), { description: tx("failedText"), retry: () => void run() })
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
      description={tx("description", { range: day ? dates.full(day) : "", count })}
      width="sm:max-w-125"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={run} loading={busy} disabled={count === 0}>
          {!busy && <Icon name="export" size={20} />}
          {tx("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{tx("format")}</p>
        <RadioGroup value="csv" className="gap-2">
          <RadioOption value="excel" disabled title={tp("excel")} description={tc("availability.notAvailable")} />
          <RadioOption value="pdf" disabled title={tp("pdf")} description={tc("availability.notAvailable")} />
          <RadioOption value="csv" title={tp("csv")} />
        </RadioGroup>
      </div>
    </ResponsiveDialog>
  )
}

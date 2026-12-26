"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, rejectTube, type ApiLabTube, type ApiRejectedTube, type ApiRejectReason } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup } from "@/components/ui/radio-group"
import { TUBES } from "./data"
import { Latin } from "./parts"
import { useLabText } from "./text"

const REASONS: ApiRejectReason[] = ["hemolyzed", "clotted", "qns", "wrong_tube", "label"]

/** The message key of a reject reason (`labs.reject.<key>`). */
export const reasonKey = (r: ApiRejectReason) => (r === "wrong_tube" ? "wrongTube" : r)

/**
 * Overlay · Reject sample on the real API (opened from the Check sample card of Receive samples and from the lab order; destructive). Reason radios, "Ask for
 * a new sample now" and "Tell <doctor>". Confirm sends the reject; the server adds the repeat tube and writes the staff chat message,
 * and says whether the doctor was reached. A failed save keeps the dialog open.
 */
export function RejectLive({
  orderNo,
  tubeNo,
  tubeType,
  barcode,
  doctor,
  raised,
  onClose,
}: {
  orderNo: string
  tubeNo: number
  tubeType: ApiLabTube
  barcode: string
  /** The ordering doctor, as the name to show; null when the order has none. */
  doctor: string | null
  /** A raised value of this tube that a damaged sample can cause: the dialog warns about it. */
  raised?: { name: string; value: string }
  /** Called when the dialog closes; the result is set when the tube was rejected. */
  onClose: (result: ApiRejectedTube | null) => void
}) {
  const t = useTranslations("labs.reject")
  const { b, t: tl } = useLabText()
  const [reason, setReason] = React.useState<ApiRejectReason>("hemolyzed")
  const [recollect, setRecollect] = React.useState(true)
  const [tell, setTell] = React.useState(doctor !== null)
  const [saving, setSaving] = React.useState(false)
  const who = doctor ?? t("theDoctor")

  const confirm = async () => {
    if (saving) return
    setSaving(true)
    try {
      const res = await rejectTube(orderNo, tubeNo, { reason, recollect, tell_doctor: tell })
      const d = res.data
      const parts: string[] = []
      if (d.new_tube_no !== null) parts.push(t("toastNew"))
      if (d.told_doctor) parts.push(d.doctor_notified ? t("toastTold", { doctor: who }) : t("notReached", { doctor: who }))
      toast.warning(t("toast"), { description: parts.length ? parts.join(" · ") : undefined })
      onClose(d)
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && (e.status === 404 || e.status === 422)) {
        toast.warning(t("notRejectable"))
        onClose(null)
        return
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose(null)}
      title={t("title")}
      description={
        <>
          {t("text", { no: orderNo, tube: b(TUBES[tubeType].the), barcode: "" })}
          <Latin>{barcode}</Latin>
        </>
      }
      icon="close-circle"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onClose(null)} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void confirm()} disabled={saving}>
          {t("confirm")}
        </Button>
      }
    >
      {raised && (
        <p className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs font-medium text-warning-soft-foreground">
          <Icon name="warning-2" size={18} className="shrink-0" />
          <span>{t("falseHigh", { analyte: raised.name, value: raised.value })}</span>
        </p>
      )}
      <div className="flex flex-col gap-2">
        <span id="reject-reason" className="text-sm font-medium">
          {t("reason")}
        </span>
        <RadioGroup value={reason} onValueChange={(v) => setReason(v as ApiRejectReason)} aria-labelledby="reject-reason" className="gap-3">
          {REASONS.map((r) => (
            <RadioOption key={r} value={r} className="items-center [&_.font-medium]:font-normal" title={tl(`reject.${reasonKey(r)}`)} />
          ))}
        </RadioGroup>
      </div>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={recollect} onCheckedChange={(v) => setRecollect(v === true)} />
        {t("recollect")}
      </label>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={tell} onCheckedChange={(v) => setTell(v === true)} disabled={doctor === null} />
        {t("tell", { doctor: who })}
      </label>
    </ResponsiveDialog>
  )
}

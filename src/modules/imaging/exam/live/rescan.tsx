"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, requestImagingRescan, type ApiImagingOrderPage, type ApiImagingRescanReason } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup } from "@/components/ui/radio-group"
import { Notice, ltrRun } from "../../parts"
import { RESCAN_REASONS } from "../../types"
import { useApiName } from "../header-live"
import { ExamPick } from "./order-dialogs"

/** Overlay · Ask for a rescan on the real API: the exam, the reason, "Rescan now on <scanner>" and "Tell <doctor>", which is a staff chat message. */
export function RescanLive({ order: page, onClose, onSaved }: { order: ApiImagingOrderPage; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("imaging.rescan")
  const tr = useTranslations("imaging.reason")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const [exams] = React.useState(() => page.exams.filter((e) => e.can.rescan))
  const [examNo, setExamNo] = React.useState(exams[0]?.exam_no ?? "")
  const [reason, setReason] = React.useState<ApiImagingRescanReason | "">("")
  const [now, setNow] = React.useState(true)
  const [tell, setTell] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const e = exams.find((x) => x.exam_no === examNo)
  const { doctor } = page.order
  const scanner = e?.scanner ? (e.scanner.is_partner ? t("partner") : e.scanner.code) : "—"

  const confirm = async () => {
    setTried(true)
    if (!e || !reason || saving) return
    setSaving(true)
    try {
      await requestImagingRescan(e.exam_no, { reason, now, tell: tell && !!doctor })
      toast.success(t("toast"), {
        description: <bdi>{tell && doctor ? t("toastTell", { exam: name(e), doctor: name(doctor), via: t("viaInbox") }) : t("toastText", { exam: name(e) })}</bdi>,
      })
      onSaved()
    } catch (err) {
      setSaving(false)
      if (err instanceof ApiError && (err.refused || err.status === 404)) {
        toast.warning(ts("changed"))
        return onSaved()
      }
      toast.error(tw("failed"), { description: tw("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{e ? t("text", { no: ltrRun(page.order.no), exam: name(e), scanner: ltrRun(scanner) }) : ltrRun(page.order.no)}</bdi>}
      icon="refresh"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void confirm()} disabled={!e || saving}>
          {t("confirm")}
        </Button>
      }
    >
      <Notice tone="warning">{t("warning")}</Notice>
      <ExamPick exams={exams} value={examNo} onChange={setExamNo} />
      <Field label={t("reason")} required error={tried && !reason ? t("needReason") : undefined}>
        {() => (
          <RadioGroup
            value={reason}
            onValueChange={(v) => {
              const next = RESCAN_REASONS.find((r) => r === v)
              if (next) setReason(next)
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {RESCAN_REASONS.map((r) => (
              <RadioOption key={r} value={r} title={tr(r)} />
            ))}
          </RadioGroup>
        )}
      </Field>
      <div className="flex flex-col gap-3">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={now} onCheckedChange={(v) => setNow(v === true)} />
          <bdi>{t("now", { scanner: ltrRun(scanner) })}</bdi>
        </label>
        {doctor && (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox checked={tell} onCheckedChange={(v) => setTell(v === true)} />
            {t("tell", { doctor: name(doctor) })}
          </label>
        )}
      </div>
    </ResponsiveDialog>
  )
}

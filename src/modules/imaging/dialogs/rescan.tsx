"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { isModuleEnabled } from "@/lib/modules"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { IMG_NOW, SIGNER, scannerOf } from "../data"
import { requestRescan } from "../machine"
import { Notice, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { applyStep, nextTicket, useImagingOrder } from "../store"
import { useImgText } from "../text"
import { RESCAN_REASONS, type RescanReason } from "../types"

/**
 * Overlay · Ask for a rescan (destructive): which exam, the reason (patient moved, wrong position, not prepared,
 * metal artefact, wrong side or body part), "Rescan now on <scanner>" (back on the scan queue with a ticket) and
 * "Tell <doctor>". The exam's status becomes Rescan; swaps to the "rescan-requested" toast.
 */
export function RescanDialog({ orderId, examId, onOpenChange }: { orderId: string; examId?: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.rescan")
  const tr = useTranslations("imaging.reason")
  const { examName, doctorName } = useImgText()
  const o = useImagingOrder(orderId)
  const scanned = React.useMemo(() => (o ? o.exams.filter((e) => e.startedAt && e.status !== "rescan" && e.status !== "cancelled" && e.status !== "reported") : []), [o])
  const [exam, setExam] = React.useState(examId ?? scanned[0]?.id ?? "")
  const [reason, setReason] = React.useState<RescanReason | "">("")
  const [now, setNow] = React.useState(true)
  const [tell, setTell] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  if (!o) return null

  const e = o.exams.find((x) => x.id === exam)
  const scanner = e ? (scannerOf(e.scannerId)?.partner ? t("partner") : e.scannerId) : ""
  const doctor = doctorName(o.orderedBy)
  const ok = !!e && !!reason && imgCan("scan")

  const confirm = () => {
    setTried(true)
    if (!ok || !e || !reason) return
    const step = applyStep(o.id, (x) => requestRescan(x, e.id, reason, IMG_NOW, SIGNER, now ? (x.ticket ?? nextTicket()) : undefined))
    if (!step.ok) return
    onOpenChange(false)
    const via = isModuleEnabled("messages") ? t("viaInbox") : t("viaSms")
    toast.success(t("toast"), {
      description: <bdi>{tell ? t("toastTell", { exam: examName(e), doctor, via }) : t("toastText", { exam: examName(e) })}</bdi>,
    })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{e ? t("text", { no: ltrRun(o.id), exam: examName(e), scanner: ltrRun(scanner) }) : ltrRun(o.id)}</bdi>}
      icon="refresh"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-rs-confirm" variant="destructive" onClick={confirm} disabled={!e || !imgCan("scan")}>
          {t("confirm")}
        </Button>
      }
    >
      <Notice tone="warning">{t("warning")}</Notice>
      {scanned.length > 1 && (
        <Field label={t("exam")} required>
          {(p) => (
            <Select value={exam} onValueChange={setExam}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {scanned.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {examName(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <Field label={t("reason")} required error={tried && !reason ? t("needReason") : undefined}>
        {() => (
          <RadioGroup data-flow="im-rs-reason" value={reason} onValueChange={(v) => setReason(v as RescanReason)} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {RESCAN_REASONS.map((r) => (
              <RadioOption key={r} value={r} title={tr(r)} />
            ))}
          </RadioGroup>
        )}
      </Field>
      <div data-flow="im-rs-options" className="flex flex-col gap-3">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={now} onCheckedChange={(v) => setNow(v === true)} />
          <bdi>{t("now", { scanner: ltrRun(scanner) })}</bdi>
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={tell} onCheckedChange={(v) => setTell(v === true)} />
          {t("tell", { doctor })}
        </label>
      </div>
    </ResponsiveDialog>
  )
}

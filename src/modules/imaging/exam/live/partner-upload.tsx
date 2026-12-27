"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, uploadImagingPartnerPdf, type ApiImagingPartnerExam } from "@/lib/api"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { DropZone, UploadItem, toMb } from "@/components/ds/upload"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ltrRun } from "../../parts"
import { useApiName } from "../header-live"
import { newKey } from "../images-source"

const MAX_BYTES = 20 * 1024 * 1024

/** Overlay · Upload the partner's report (D384): one PDF, and whether it holds a critical finding, which starts the 30 minutes to call the doctor. */
export function PartnerUpload({ exam, onClose, onSaved }: { exam: ApiImagingPartnerExam; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("imaging.report")
  const te = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const tu = useTranslations("common.upload")
  const name = useApiName()
  const [picked, setPicked] = React.useState<{ file: File; key: string } | null>(null)
  const [critical, setCritical] = React.useState(false)
  const [state, setState] = React.useState<"idle" | "sending" | "failed">("idle")
  const [percent, setPercent] = React.useState(0)
  const sending = state === "sending"

  const confirm = async () => {
    if (!picked || sending) return
    setState("sending")
    setPercent(0)
    try {
      await uploadImagingPartnerPdf(exam.exam_no, { request_key: picked.key, file: picked.file, critical }, setPercent)
      toast.success(t("partnerUploaded"), { description: <bdi>{name(exam)}</bdi> })
      onSaved()
    } catch (e) {
      setState("failed")
      if (e instanceof ApiError && (e.refused || e.status === 404)) {
        toast.warning(ts("changed"))
        return onSaved()
      }
      if (e instanceof ApiError && e.status === 422) return void toast.warning(tu("dropError"))
      toast.error(tw("failed"), { description: tw("loadFailedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !sending && onClose()}
      title={t("partnerUpload")}
      description={<bdi>{`${ltrRun(exam.exam_no)} · ${name(exam)}`}</bdi>}
      icon="document-upload"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={sending}>
          {te("back")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={!picked || sending}>
          {t("partnerUpload")}
        </Button>
      }
    >
      {picked ? (
        <UploadItem
          name={picked.file.name}
          state={sending ? "uploading" : state === "failed" ? "error" : "complete"}
          progress={percent}
          doneMb={toMb((picked.file.size * percent) / 100)}
          totalMb={toMb(picked.file.size)}
          completeText={tu("ready", { size: toMb(picked.file.size) })}
          onRemove={
            sending
              ? undefined
              : () => {
                  setPicked(null)
                  setState("idle")
                }
          }
          onRetry={() => void confirm()}
        />
      ) : (
        <DropZone accept=".pdf" maxBytes={MAX_BYTES} multiple={false} hint={t("partnerHint")} onFiles={([file]) => file && setPicked({ file, key: newKey() })} />
      )}
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={critical} disabled={sending} onCheckedChange={(v) => setCritical(v === true)} />
        {t("partnerCritical")}
      </label>
    </ResponsiveDialog>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

/** Leaving with text that was not saved. */
export function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const t = useTranslations("imaging.write")
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onStay()}
      icon="warning-2"
      tone="warning"
      width="sm:max-w-110"
      title={t("leave")}
      description={t("leaveText")}
      secondary={
        <Button variant="outline" onClick={onStay}>
          {t("stay")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={onLeave}>
          {t("leaveNow")}
        </Button>
      }
    />
  )
}

/** A critical flag that is taken away before the doctor was called needs a reason; it stays in the file with the finding. */
export function CriticalOffDialog({ sections, action, onCancel, onReason }: { sections: string; action: string; onCancel: () => void; onReason: (reason: string) => void }) {
  const t = useTranslations("imaging.write")
  const tc = useTranslations("common.actions")
  const [reason, setReason] = React.useState("")
  const ok = reason.trim().length >= 3
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onCancel()}
      icon="warning-2"
      tone="warning"
      width="sm:max-w-110"
      title={t("criticalOffReason")}
      description={<bdi>{sections}</bdi>}
      secondary={
        <Button variant="outline" onClick={onCancel}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button disabled={!ok} onClick={() => onReason(reason.trim())}>
          {action}
        </Button>
      }
    >
      <Textarea dir="auto" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t("criticalOffReason")} />
    </ResponsiveDialog>
  )
}

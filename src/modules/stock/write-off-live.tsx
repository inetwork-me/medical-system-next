"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, writeOffStockBatch, type ApiStockExpiryRow } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { formatMoney } from "@/modules/billing/money"
import { CheckRow } from "./form-parts"
import { Latin, Note } from "./parts"

/**
 * Write off expired stock? on the API. Asking the supplier for a credit note needs mail, so it is switched off. When the API refuses the batch (not expired, or
 * written off by someone else) the dialog says so and `onDone` lets the list behind it read again.
 */
export function WriteOffLive({ row, onOpenChange, onDone }: { row: ApiStockExpiryRow; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const t = useTranslations("stock.dialog.writeOff")
  const tl = useTranslations("stock.batches.live")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const tv = useTranslations("common.availability")
  const locale = useLocale()
  const ar = locale === "ar"
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<"notExpired" | "empty" | "failed" | null>(null)
  const refused = problem === "notExpired" || problem === "empty"

  const save = () => {
    if (saving || refused) return
    setSaving(true)
    setProblem(null)
    writeOffStockBatch(row.id).then(
      () => {
        toast.success(tt("writtenOff"), {
          description: (
            <>
              {tt("writtenOffNoCredit")}
              <span className="block text-xs">{tv("notAvailable")}</span>
            </>
          ),
        })
        onDone()
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        const code = e instanceof ApiError ? e.code : null
        if (code !== "batch_not_expired" && code !== "batch_empty") return setProblem("failed")
        setProblem(code === "batch_empty" ? "empty" : "notExpired")
        onDone()
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="trash"
      tone="destructive"
      title={t("title")}
      description={
        <>
          {ar ? row.short_ar : row.short_en} · {ar ? row.branch_ar : row.branch_en} · <Latin>{row.batch_no}</Latin>
        </>
      }
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={save} disabled={saving || refused}>
          {ta("writeOff")}
        </Button>
      }
    >
      <Note tone="destructive" icon="trash">
        {t("text", { n: row.qty, value: formatMoney(row.value, locale, { whole: true }) })}
      </Note>
      <Unavailable reason="thirdParty" align="start">
        <CheckRow checked={false} disabled>
          {t("credit")}
        </CheckRow>
      </Unavailable>
      {problem && <Note tone={refused ? "warning" : "destructive"}>{tl(problem === "failed" ? "saveFailed" : problem)}</Note>}
    </ResponsiveDialog>
  )
}

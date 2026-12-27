"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, returnPharmacyBatches, writeOffPharmacyBatches, type ApiPharmacyBatchShort } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Note, num, usePharmacyText } from "./parts"

export type CloseKind = "expired" | "returned"

/**
 * Write off / Return to supplier on the API, confirmed first because it can't be undone. The server takes all the batches or none, and refuses when one of
 * them changed: the list is then read again. The credit note of a return waits for supplier bills, so its text says it is not available yet.
 */
export function CloseBatchesLive({ batches, kind, onOpenChange, onDone }: { batches: ApiPharmacyBatchShort[]; kind: CloseKind; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const t = useTranslations("pharmacy.closeDlg")
  const tb = useTranslations("pharmacy.batches")
  const tl = useTranslations("pharmacy.products.live")
  const ta = useTranslations("pharmacy.actions")
  const tt = useTranslations("pharmacy.toast")
  const later = useTranslations("common.availability")("notAvailable")
  const { ar, money } = usePharmacyText()
  const keyFor = useRequestKey()
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const packs = batches.reduce((n, x) => n + x.qty, 0)
  const cost = batches.reduce((n, x) => n + x.qty * (x.cost ?? 0), 0)
  const ret = kind === "returned"

  const confirm = () => {
    if (saving) return
    setSaving(true)
    setFailed(false)
    const body = batches.map((x) => ({ id: x.id, qty: x.qty }))
    const input = { request_key: keyFor({ kind, body }), batches: body }
    const call = ret ? returnPharmacyBatches(input) : writeOffPharmacyBatches(input)
    call.then(
      ({ data }) => {
        if (ret)
          toast.success(tt("returnedMany", { n: data.batches }), {
            description: (
              <span className="flex flex-col">
                <span>{tt("returnedNoNote", { n: num(data.packs) })}</span>
                <span>
                  {tt("creditNotes")} · {later}
                </span>
              </span>
            ),
          })
        else toast.success(tt("writtenOff", { n: data.batches, amount: money(data.cost) }), { description: tt("writtenOffText") })
        onDone()
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        // Someone else was first, or the day changed: what the dialog shows is no longer true.
        const stale = e instanceof ApiError && (e.status === 409 || e.status === 404 || e.code === "batch_not_expired" || e.reason === "batch_not_returnable")
        if (!stale) return setFailed(true)
        toast.warning(tb("changed"))
        onDone()
        onOpenChange(false)
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon={ret ? "box" : "trash"}
      tone={ret ? undefined : "destructive"}
      title={ret ? t("returnTitle", { n: batches.length }) : t("writeOffTitle", { n: batches.length })}
      description={ret ? `${t("returnText")} · ${later}` : t("writeOffText")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ph-close-confirm" variant={ret ? "default" : "destructive"} onClick={confirm} disabled={saving} aria-busy={saving}>
          {!ret && <Icon name="trash" size={16} />}
          {ret ? ta("returnToSupplier") : ta("writeOff")}
        </Button>
      }
    >
      <div data-flow="ph-close-summary" className="grid grid-cols-3 gap-2 rounded-lg border p-3 text-sm">
        {[
          [t("batches"), num(batches.length)],
          [t("packs"), num(packs)],
          [t("cost"), <bdi key="c">{money(cost)}</bdi>],
        ].map(([label, value], i) => (
          <div key={i} className="flex flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className={ret ? "font-semibold text-foreground tabular-nums" : "font-semibold text-destructive tabular-nums"}>{value}</span>
          </div>
        ))}
      </div>
      <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto text-xs text-muted-foreground">
        {batches.map((x) => (
          <li key={x.id}>{t("line", { name: ar ? x.short_ar : x.short_en, n: num(x.qty), batch: x.batch_no })}</li>
        ))}
      </ul>
      {failed && <Note tone="destructive">{tl("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

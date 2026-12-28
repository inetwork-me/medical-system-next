"use client"

import * as React from "react"

import { linkHomecareRequestOrder, type ApiHomecareRequest } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { HcNotice, Latin, ltrRun } from "../parts"
import { useHcLive } from "../live-text"

/** Link the signed order of a doctor to a request that waits for it, by the number of the order. */
export function OrderLive({ row, onOpenChange, onSaved, onStale }: { row: ApiHomecareRequest; onOpenChange: (open: boolean) => void; onSaved: (row: ApiHomecareRequest) => void; onStale: () => void }) {
  const { t, tl, name, refusal } = useHcLive()
  const [order, setOrder] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!order.trim()) return
    setBusy(true)
    try {
      const { data } = await linkHomecareRequestOrder(row.number, { order: order.trim(), version: row.version })
      onSaved(data)
      onOpenChange(false)
      toast.success(tl("req.orderDone", { no: ltrRun(data.number) }))
    } catch (e) {
      const why = refusal(e)
      setBusy(false)
      setFailed(why ?? tl("saveFailedText"))
      if (why) onStale()
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="document-text"
      title={
        <>
          {tl("req.orderAdd")} · <Latin>{row.number}</Latin>
        </>
      }
      description={<bdi>{`${name(row.patient)} · ${name(row.service)}`}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} loading={busy}>
          {tl("save")}
        </Button>
      }
    >
      <Field label={tl("req.orderNo")} required helper={tl("req.orderHint")} error={tried && !order.trim() ? tl("req.orderBad") : undefined}>
        <Input value={order} maxLength={24} onChange={(e) => setOrder(e.target.value)} autoComplete="off" dir="ltr" className="rtl:text-right" />
      </Field>
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

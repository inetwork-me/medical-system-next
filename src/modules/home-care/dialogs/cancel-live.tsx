"use client"

import * as React from "react"

import { ApiError, cancelHomecareRequest, type ApiHomecareCancelReason, type ApiHomecareRequest } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HcNotice, Latin, ltrRun } from "../parts"
import { useHcLive } from "../live-text"

const REASONS = [
  ["patient", "patient"],
  ["not_home", "notHome"],
  ["hospital", "hospital"],
  ["no_unit", "noUnit"],
  ["mistake", "mistake"],
  ["other", "other"],
] as const satisfies readonly (readonly [ApiHomecareCancelReason, string])[]

/** Cancel a request with a reason. After the ambulance has left, the crew is called first. */
export function CancelLive({ row, onOpenChange, onSaved, onStale }: { row: ApiHomecareRequest; onOpenChange: (open: boolean) => void; onSaved: (row: ApiHomecareRequest) => void; onStale: () => void }) {
  const { t, tl, name, refusal } = useHcLive()
  const id = React.useId()
  const [reason, setReason] = React.useState<ApiHomecareCancelReason>()
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  // The ambulance that is on its way: known from the row, or told by a refused cancel when it left meanwhile.
  const [left, setLeft] = React.useState<string | null>(row.status === "on_the_way" ? (row.unit?.number ?? "") : null)
  const [called, setCalled] = React.useState(false)

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!reason || (left !== null && !called)) return
    setBusy(true)
    try {
      const { data } = await cancelHomecareRequest(row.number, { reason, crew_called: called || undefined, version: row.version })
      onSaved(data)
      onOpenChange(false)
      toast.success(tl("req.cancelDone", { no: ltrRun(data.number) }))
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.reason === "homecare_call_crew") {
        setLeft(String(e.details?.unit ?? row.unit?.number ?? ""))
        return
      }
      const why = refusal(e)
      setFailed(why ?? tl("saveFailedText"))
      if (why) onStale()
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="close-circle"
      title={
        <>
          {t("requests.cancel")} · <Latin>{row.number}</Latin>
        </>
      }
      description={<bdi>{`${name(row.patient)} · ${name(row.service)}`}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {tl("req.keep")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void save()} loading={busy} disabled={left !== null && !called}>
          {t("requests.cancel")}
        </Button>
      }
    >
      <Field label={t("requests.reason")} required error={tried && !reason ? tl("req.reasonPick") : undefined}>
        {(p) => (
          <Select value={reason} onValueChange={(x) => setReason(x as ApiHomecareCancelReason)}>
            <SelectTrigger {...p} className="w-full min-w-0">
              <SelectValue placeholder={tl("req.reasonPick")} />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map(([value, key]) => (
                <SelectItem key={value} value={value}>
                  {t(`requests.reasons.${key}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {left !== null && (
        <>
          <HcNotice tone="warning">{tl("req.callCrew", { unit: ltrRun(left) })}</HcNotice>
          <label htmlFor={`${id}-called`} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <Checkbox id={`${id}-called`} checked={called} onCheckedChange={(x) => setCalled(x === true)} />
            {tl("req.crewCalled")}
          </label>
        </>
      )}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

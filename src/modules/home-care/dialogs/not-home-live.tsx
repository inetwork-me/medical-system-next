"use client"

import * as React from "react"

import { notHomeHomecareVisit, type ApiHomecareDayVisit } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useHcLive } from "../live-text"
import { HcNotice } from "../parts"
import type { StepWindow } from "./arrive-live"

/** How long the crew waits at the door before it may leave (D436). */
const WAIT = 10
/** The longest wait the server takes. */
const MOST = 240

/** Patient not home: two calls and the waiting time are noted. The visit is free. */
export function NotHomeLive({ visit, onOpenChange, onSaved, onStale }: StepWindow & { visit: ApiHomecareDayVisit }) {
  const { t, tl, name, refusal } = useHcLive()
  const [called, setCalled] = React.useState(false)
  const [waited, setWaited] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const short = waited === "" || Number(waited) < WAIT
  const long = Number(waited) > MOST

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!called || short || long) return
    setBusy(true)
    try {
      const day = await notHomeHomecareVisit(visit.number, { called: true, waited: Number(waited) })
      onSaved(day, visit.number, t("notHome.done", { name: name(visit.patient) }))
      onOpenChange(false)
    } catch (e) {
      setBusy(false)
      const why = refusal(e)
      setFailed(why ?? t("steps.notSaved"))
      if (why) onStale()
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="house"
      title={t("notHome.title")}
      description={t("notHome.text")}
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" className="max-sm:h-11" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button className="max-sm:h-11" onClick={() => void save()} loading={busy}>
          {t("notHome.button")}
        </Button>
      }
    >
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={called} onCheckedChange={(v) => setCalled(v === true)} aria-invalid={tried && !called ? true : undefined} />
          {t("notHome.calls")}
        </label>
        {tried && !called && <p className="text-xs text-destructive">{t("notHome.callsBad")}</p>}
      </div>
      <Field label={t("notHome.waited")} required error={long ? t("finish.measureBad") : tried && short ? t("notHome.waitedBad") : undefined}>
        <Input value={waited} onChange={(e) => setWaited(toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 3))} inputMode="numeric" dir="ltr" className="max-sm:h-11 rtl:text-right" />
      </Field>
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

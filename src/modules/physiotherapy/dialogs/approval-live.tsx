"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, savePhysioApproval, type ApiPhysioApprovalCheck, type ApiPhysioApprovalInput } from "@/lib/api"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { riyadhToday } from "@/modules/labs/worklist-source"
import { ltrRun } from "../parts"

const MAX_SESSIONS = 200
const MIN_REASON = 3

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/**
 * Enter approval: what the insurer answered (its number, the sessions and the last day), typed by the front desk. The open approvals stand
 * above the form; a wrong one is ended with a reason, never changed. It opens in place inside Check in and Start session, so nothing typed
 * there is lost.
 */
export function ApprovalLive({ planNo, check, onSaved }: { planNo: string; /** The open approvals, when the caller has them. */ check: ApiPhysioApprovalCheck["approvals"]; onSaved: (check: ApiPhysioApprovalCheck) => void }) {
  const t = useTranslations("physiotherapy.approval")
  const ts = useTranslations("physiotherapy.start")
  const dates = useDates()
  const [open, setOpen] = React.useState(false)
  const [number, setNumber] = React.useState("")
  const [sessions, setSessions] = React.useState("")
  const [until, setUntil] = React.useState<Date | undefined>()
  const [ending, setEnding] = React.useState<number | null>(null)
  const [reason, setReason] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const count = Number(sessions)
  const ok = number.trim() !== "" && count >= 1 && count <= MAX_SESSIONS && !!until && !busy
  const today = new Date(`${riyadhToday()}T00:00:00`)

  const save = async (body: ApiPhysioApprovalInput) => {
    setBusy(true)
    setError(null)
    try {
      const { data } = await savePhysioApproval(planNo, body)
      if ("end_id" in body) {
        setEnding(null)
        setReason("")
        toast.success(t("ended"))
      } else {
        setOpen(false)
        setNumber("")
        setSessions("")
        setUntil(undefined)
        toast.success(t("saved"), { description: t("savedText", { n: data.approval.approved }) })
      }
      onSaved(data)
    } catch (e) {
      if (e instanceof ApiError && e.reason === "approval_exists") setError(t("exists"))
      else if (e instanceof ApiError && e.reason === "not_insured") setError(t("notInsured"))
      else toast.error(t("failed"), { description: ts("failedText"), retry: () => void save(body) })
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <Button variant="outline" size="sm" className="self-start" onClick={() => setOpen(true)}>
        {t("enter")}
      </Button>
    )

  return (
    <div className="flex flex-col gap-3 rounded-md border bg-card p-3 text-foreground">
      {check.length > 0 && (
        <ul className="flex flex-col gap-2">
          {check.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  <bdi>{t("openLine", { no: ltrRun(a.number), n: a.sessions, date: dates.short(a.valid_until) })}</bdi>
                </span>
                {ending !== a.id && (
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => (setEnding(a.id), setReason(""))}>
                    {t("end")}
                  </Button>
                )}
              </div>
              {ending === a.id && (
                <Field label={t("endReason")} required>
                  {(p) => (
                    <div className="flex gap-2">
                      <Input {...p} value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} className="flex-1" />
                      <Button variant="outline" disabled={busy || reason.trim().length < MIN_REASON} onClick={() => void save({ end_id: a.id, reason: reason.trim() })}>
                        {t("end")}
                      </Button>
                    </div>
                  )}
                </Field>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("no")} required error={error ?? undefined} className="sm:col-span-2">
          {(p) => (
            <Input
              {...p}
              value={number}
              maxLength={60}
              onChange={(e) => {
                setNumber(e.target.value)
                setError(null)
              }}
              dir="ltr"
              className="tabular-nums rtl:text-right"
            />
          )}
        </Field>
        <Field label={t("sessions")} required>
          {(p) => <Input {...p} inputMode="numeric" maxLength={3} value={sessions} onChange={(e) => setSessions(e.target.value.replace(/\D/g, ""))} aria-invalid={count > MAX_SESSIONS || undefined} dir="ltr" className="tabular-nums rtl:text-right" />}
        </Field>
        <Field label={t("until")} required>
          {(p) => <DatePicker {...p} value={until} onChange={setUntil} min={today} placeholder="dd/mm/yyyy" />}
        </Field>
      </div>
      <ButtonGroup stack="sm">
        <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
          {ts("cancel")}
        </Button>
        <Button disabled={!ok} onClick={() => until && void save({ number: number.trim(), sessions: count, valid_until: isoOf(until) })}>
          {t("enter")}
        </Button>
      </ButtonGroup>
    </div>
  )
}

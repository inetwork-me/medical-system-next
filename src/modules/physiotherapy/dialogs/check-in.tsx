"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ButtonGroup } from "@/components/ds/button-group"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PT_NOW, sessionExercises, timeOf } from "../data"
import { approvalShort, checkIn, markMissed, requestApproval } from "../machine"
import { KvRow, Latin, TypeChip, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { applyPlan, applySession, getSession, nextTicket, usePlans, useSessions } from "../store"
import { usePtText } from "../text"
import type { Session } from "../types"

type Scanned = { id: string; state: "in" | "already" | "missed"; at: string }

/**
 * Overlay · Check in patients (physio reception): scan the app QR or the wristband (or type the MRN); each patient is
 * checked in the moment it's read. When the insurer approved fewer sessions than this session's number, it stops
 * first: "Check this patient before the session" — Request approval and start the session, or Mark as missed.
 * Done swaps to the "patients-checked-in" toast.
 */
export function CheckInDialog({ onOpenChange, onStart }: { onOpenChange: (open: boolean) => void; onStart?: (sessionId: string) => void }) {
  const t = useTranslations("physiotherapy.checkIn")
  const tt = useTranslations("physiotherapy")
  const { b, staffName, exercises } = usePtText()
  const sessions = useSessions()
  const plans = usePlans()
  const [mrn, setMrn] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [held, setHeld] = React.useState<string | null>(null)
  const [list, setList] = React.useState<Scanned[]>([])
  const can = ptCan("checkIn")
  const planOf = (s: Session) => plans.find((p) => p.id === s.planId)

  const doCheckIn = (s: Session) => {
    if (s.status === "upcoming") applySession(s.id, (x) => checkIn(x, PT_NOW, nextTicket()))
    setList((l) => [{ id: s.id, state: "in", at: PT_NOW }, ...l.filter((x) => x.id !== s.id)])
  }

  const add = () => {
    const v = mrn.trim().toUpperCase().replace(/^(\d)/, "MRN-$1")
    if (!v) return
    const mine = sessions.filter((s) => planOf(s)?.patient.mrn.toUpperCase() === v && s.status !== "missed" && s.status !== "cancelled")
    const s = mine.find((x) => x.status === "upcoming" || x.status === "checked_in") ?? mine[0]
    if (!s) {
      setError(t("notFound", { mrn: v }))
      return
    }
    setError(null)
    setMrn("")
    if (approvalShort(planOf(s), s) && (s.status === "upcoming" || s.status === "checked_in")) {
      setHeld(s.id)
      return
    }
    if (s.status !== "upcoming") {
      setList((l) => [{ id: s.id, state: "already", at: s.checkedInAt ?? s.startedAt ?? s.start }, ...l.filter((x) => x.id !== s.id)])
      return
    }
    doCheckIn(s)
  }

  const heldSession = held ? sessions.find((s) => s.id === held) : undefined
  const heldPlan = heldSession ? planOf(heldSession) : undefined
  const needs = heldPlan ? [...new Set(sessionExercises(heldPlan).flatMap((c) => exercises.find((e) => e.code === c)?.equipment.map(b) ?? []))] : []

  const approveStart = () => {
    if (!heldSession || !heldPlan) return
    applyPlan(heldPlan.id, requestApproval)
    doCheckIn(getSession(heldSession.id) ?? heldSession)
    toast.message(t("approvalToast", { payer: heldPlan.insurer ? b(heldPlan.insurer) : "" }), { description: <bdi>{t("approvalToastText", { no: ltrRun(heldPlan.id), n: heldSession.n })}</bdi> })
    setHeld(null)
    if (onStart) {
      onOpenChange(false)
      onStart(heldSession.id)
    }
  }
  const missed = () => {
    if (!heldSession) return
    applySession(heldSession.id, (x) => markMissed(x, "insurance", undefined, false))
    setList((l) => [{ id: heldSession.id, state: "missed", at: PT_NOW }, ...l])
    toast.success(tt("missed.toast"))
    setHeld(null)
  }

  const done = list.filter((x) => x.state === "in").length
  const finish = () => {
    onOpenChange(false)
    if (!done) return
    const first = sessions.find((s) => s.id === list.find((x) => x.state === "in")?.id)
    const p = first ? planOf(first) : undefined
    toast.success(t("toast"), { description: p && first ? t("toastText", { name: b(p.patient.name), therapist: staffName(first.therapistId).split(" ")[0] }) : undefined })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="scan-barcode"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("close")}
        </Button>
      }
      primary={
        <Button onClick={finish} disabled={!done} data-flow="py-ci-done">
          {t("done", { n: done })}
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-primary/50 bg-accent/40 p-4 text-center">
        <Icon name="scan-barcode" size={28} className="text-primary" />
        <span className="text-sm font-medium text-foreground">{t("ready")}</span>
        <span className="text-xs text-muted-foreground">{t("readyText")}</span>
      </div>

      <Field label={t("mrn")} error={error ?? undefined}>
        {(p) => (
          <div className="flex gap-2">
            <Input
              {...p}
              value={mrn}
              onChange={(e) => setMrn(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="MRN-…"
              data-flow="py-ci-mrn"
              dir="ltr"
              className="flex-1 tabular-nums rtl:text-right"
              disabled={!can}
            />
            <Button variant="outline" onClick={add} disabled={!can || !mrn.trim()} data-flow="py-ci-add">
              {t("add")}
            </Button>
          </div>
        )}
      </Field>

      {heldSession && heldPlan && (
        <section data-flow="py-ci-warn" className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-warning-soft-foreground" aria-live="polite">
          <div className="flex items-start gap-2.5">
            <Icon name="warning-2" size={20} className="mt-px shrink-0" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{t("warnTitle")}</span>
              <span className="text-xs">
                <bdi>
                  {b(heldPlan.patient.name)} · {heldPlan.program.map(b).join(tt("listSep"))}
                  {heldPlan.week ? tt("weekN", { n: heldPlan.week }) : ""} · <Latin>{heldPlan.id}</Latin>
                </bdi>
              </span>
            </div>
          </div>
          <dl className="flex flex-col rounded-md bg-card p-3 text-foreground">
            {needs.length > 0 && <KvRow label={t("needs")}>{needs.join(tt("listSep"))}</KvRow>}
            <KvRow label={t("approval")} tone="text-destructive">
              <bdi>{t("approvalText", { used: heldPlan.approvedSessions ?? 0, from: (heldPlan.approvedSessions ?? 0) + 1, to: heldPlan.sessionsPlanned })}</bdi>
            </KvRow>
            <KvRow label={t("why")}>
              <bdi>{t("whyText", { payer: heldPlan.insurer ? b(heldPlan.insurer) : "", n: heldPlan.approvedSessions ?? 0, session: heldSession.n })}</bdi>
            </KvRow>
          </dl>
          <ButtonGroup stack="sm">
            <Button variant="outline" onClick={missed} data-flow="py-ci-missed">
              {t("markMissed")}
            </Button>
            <Button onClick={approveStart} data-flow="py-ci-approve">
              {t("approveStart")}
            </Button>
          </ButtonGroup>
        </section>
      )}

      {list.length > 0 && (
        <section data-flow="py-ci-list" className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-foreground">{t("scannedNow", { n: list.length })}</h3>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {list.map((x) => {
              const s = sessions.find((y) => y.id === x.id)
              const p = s ? planOf(s) : undefined
              if (!s || !p) return null
              return (
                <li key={x.id} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                  <Avatar size="sm">
                    <AvatarFallback>{p.patient.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{b(p.patient.name)}</span>
                      {p.type === "pediatric" && <TypeChip type={p.type} />}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>
                        {b(p.program[0])} · <Latin>{p.id}</Latin>
                      </bdi>
                    </span>
                  </div>
                  <span className={x.state === "in" ? "text-xs font-medium text-success" : x.state === "missed" ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
                    <bdi>{t(`state.${x.state}${p.patient.sex === "female" ? "F" : "M"}`, { time: timeOf(x.at) })}</bdi>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </ResponsiveDialog>
  )
}

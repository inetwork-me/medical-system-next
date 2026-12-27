"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, checkInPhysioSession, findPhysioCheckIn, missPhysioSession, type ApiPhysioApprovalCheck, type ApiPhysioCheckIn, type ApiPhysioEquipment, type ApiPhysioName, type ApiPhysioSession } from "@/lib/api"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { KvRow, Latin, TypeChip, ltrRun } from "../parts"
import { usePtText } from "../text"
import { ApprovalLive } from "./approval-live"

const EQUIPMENT = { mat: "mat", ankle_weight: "ankleWeight", band: "band", ball: "ball" } as const satisfies Record<ApiPhysioEquipment, string>

type Seen = { session: ApiPhysioSession; check: ApiPhysioApprovalCheck; state: "in" | "already" | "missed"; at: string }

/**
 * Overlay · Check in patients on the real API: the MRN is typed, or read by a scanner that types like a keyboard. A patient is checked in at
 * once, so closing the dialog loses nothing. When more sessions are used than the insurer approved, the check stops first: check in anyway,
 * enter the approval, or mark the session as missed. Checking in never starts a session. Asking the insurer and reading the app QR wait for
 * outside services.
 */
export function CheckInLive({ onOpenChange, onChanged }: { onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  const t = useTranslations("physiotherapy.checkIn")
  const ta = useTranslations("physiotherapy.approval")
  const tm = useTranslations("physiotherapy.missed")
  const te = useTranslations("physiotherapy.addEx.equip")
  const tr = useTranslations("physiotherapy")
  const tav = useTranslations("common.availability")
  const { ar } = usePtText()
  const mayEnter = useHolds("physiotherapy.approvals.edit")
  const [mrn, setMrn] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [held, setHeld] = React.useState<ApiPhysioCheckIn | null>(null)
  const [list, setList] = React.useState<Seen[]>([])
  const [busy, setBusy] = React.useState(false)
  const name = (n: ApiPhysioName) => (ar ? n.name_ar : n.name_en)

  const put = (row: Seen) => {
    setList((l) => [row, ...l.filter((x) => x.session.no !== row.session.no)])
    setHeld(null)
    setMrn("")
  }

  /** Runs one step; a session that changed is read again, any other failure keeps everything typed. */
  const run = async (step: () => Promise<void>, who: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await step()
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setHeld(null)
        setError(t("notFound", { mrn: ltrRun(who) }))
      } else if (e instanceof ApiError && e.reason === "too_early") toast.warning(t("tooEarly"))
      else if (e instanceof ApiError && e.status === 409) {
        toast.warning(t("changed"))
        setHeld(null)
        onChanged()
      } else toast.error(t("failed"), { description: t("failedText"), retry: () => void run(step, who) })
    } finally {
      setBusy(false)
    }
  }

  const checkIn = async (found: ApiPhysioCheckIn) => {
    const { data, already } = await checkInPhysioSession(found.data.no)
    onChanged()
    put({ session: data, check: found.check, state: already ? "already" : "in", at: data.arrived_at ?? new Date().toISOString() })
  }

  const add = () => {
    const who = mrn.trim()
    if (!who) return
    void run(async () => {
      const found = await findPhysioCheckIn(who)
      const s = found.data
      if (s.status !== "upcoming") {
        put({ session: s, check: found.check, state: "already", at: s.arrived_at ?? s.started_at ?? s.start_at ?? new Date().toISOString() })
        return
      }
      if (found.check.approval.payer && found.check.approval.short) setHeld(found)
      else await checkIn(found)
    }, who)
  }

  const missed = (found: ApiPhysioCheckIn) =>
    void run(async () => {
      const { data } = await missPhysioSession(found.data.no, { reason: "insurance", tell_doctor: false })
      onChanged()
      put({ session: data, check: found.check, state: "missed", at: new Date().toISOString() })
      toast.success(tm("toast"))
    }, found.data.patient.mrn)

  const done = list.filter((x) => x.state === "in").length
  const finish = () => {
    onOpenChange(false)
    const first = list.find((x) => x.state === "in")?.session
    if (!first) return
    toast.success(t("toast"), { description: first.therapist ? t("toastText", { name: name(first.patient), therapist: name(first.therapist).split(" ")[0] }) : undefined })
  }

  const approval = held?.check.approval
  const payer = approval?.payer
  const needs = held?.check.needs ?? []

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
        <Button onClick={finish} disabled={!done || busy}>
          {t("done", { n: done })}
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-primary/50 bg-accent/40 p-4 text-center">
        <Icon name="scan-barcode" size={28} className="text-primary" />
        <span className="text-sm font-medium text-foreground">{t("ready")}</span>
        <span className="text-xs text-muted-foreground">{t("readyText")}</span>
        <span className="text-xs text-muted-foreground">{t("qr", { state: tav("thirdParty") })}</span>
      </div>

      <Field label={t("mrn")} error={error ?? undefined}>
        {(p) => (
          <div className="flex gap-2">
            <Input
              {...p}
              autoFocus
              value={mrn}
              maxLength={40}
              onChange={(e) => setMrn(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return
                e.preventDefault()
                add()
              }}
              placeholder="MRN-…"
              dir="ltr"
              className="flex-1 tabular-nums rtl:text-right"
            />
            <Button variant="outline" onClick={add} disabled={busy || !mrn.trim()}>
              {t("add")}
            </Button>
          </div>
        )}
      </Field>

      {held && approval && payer && (
        <section className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-warning-soft-foreground" aria-live="polite">
          <div className="flex items-start gap-2.5">
            <Icon name="warning-2" size={20} className="mt-px shrink-0" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{t("warnTitle")}</span>
              <span className="text-xs">
                <bdi>
                  {name(held.data.patient)} · {held.data.program.map(name).join(tr("listSep"))} · <Latin>{held.data.plan.no}</Latin>
                </bdi>
              </span>
            </div>
          </div>
          <dl className="flex flex-col rounded-md bg-card p-3 text-foreground">
            {needs.length > 0 && <KvRow label={t("needs")}>{needs.map((k) => te(EQUIPMENT[k])).join(tr("listSep"))}</KvRow>}
            <KvRow label={t("approval")} tone="text-destructive">
              <bdi>{approval.short ? (approval.approved > 0 ? t("approvalText", { used: approval.approved, from: approval.approved + 1, to: Math.max(approval.planned, approval.approved + 1) }) : ta("none")) : ta("savedText", { n: approval.approved })}</bdi>
            </KvRow>
            {approval.short && approval.approved > 0 && (
              <KvRow label={t("why")}>
                <bdi>{t("whyText", { payer: name(payer), n: approval.approved, session: held.data.n })}</bdi>
              </KvRow>
            )}
          </dl>
          {mayEnter && <ApprovalLive key={held.data.no} planNo={held.data.plan.no} check={held.check.approvals} onSaved={(c) => setHeld((h) => (h ? { ...h, check: { ...h.check, ...c } } : h))} />}
          <UnavailableTip reason="thirdParty">
            <Button variant="outline" size="sm" disabled>
              {t("approveStart")}
            </Button>
          </UnavailableTip>
          <ButtonGroup stack="sm">
            <Button variant="outline" onClick={() => missed(held)} disabled={busy}>
              {t("markMissed")}
            </Button>
            <Button onClick={() => void run(() => checkIn(held), held.data.patient.mrn)} disabled={busy}>
              {t("add")}
            </Button>
          </ButtonGroup>
        </section>
      )}

      {list.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-foreground">{t("scannedNow", { n: list.length })}</h3>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {list.map((x) => (
              <li key={x.session.no} className="flex flex-col gap-2 border-b px-3 py-2.5 last:border-b-0">
                <div className="flex items-center gap-2.5">
                  <Avatar size="sm">
                    <AvatarFallback>{x.session.patient.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{name(x.session.patient)}</span>
                      {x.session.plan.care_type === "pediatric" && <TypeChip type="pediatric" />}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>
                        {x.session.program[0] && `${name(x.session.program[0])} · `}
                        <Latin>{x.session.plan.no}</Latin>
                        {x.session.ticket && x.state !== "missed" && (
                          <>
                            {" · "}
                            <Latin>{x.session.ticket}</Latin>
                          </>
                        )}
                      </bdi>
                    </span>
                  </div>
                  <span className={x.state === "in" ? "text-xs font-medium text-success" : x.state === "missed" ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
                    <bdi>{t(`state.${x.state}${x.session.patient.sex === "female" ? "F" : "M"}`, { time: ltrRun(riyadhTime(x.at)) })}</bdi>
                  </span>
                </div>
                {mayEnter && x.check.approval.payer && x.state !== "missed" && (
                  <ApprovalLive planNo={x.session.plan.no} check={x.check.approvals} onSaved={(c) => setList((l) => l.map((y) => (y.session.no === x.session.no ? { ...y, check: { ...y.check, ...c } } : y)))} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </ResponsiveDialog>
  )
}

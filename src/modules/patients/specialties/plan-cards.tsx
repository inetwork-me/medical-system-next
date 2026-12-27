"use client"

import * as React from "react"
import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Bi } from "@/lib/mock/bi"
import { PIN_LENGTH, validPinShape } from "@/modules/records/pin"
import { PCard } from "../profile/side"
import { useText } from "../profile/use-patient"
import { toothName, type DentalChartRecord, type PreApproval } from "./data"
import { PlanCompact, useSarFn } from "./dental-tab"
import { PlanTable } from "./plan"

/**
 * The cards of the treatment plan page: Insurance & approvals and Patient consent, with their dialogs. They only draw what they are
 * handed, so the sample build and the real session share them. `live` is the real session: no insurer, WhatsApp or SMS service is
 * connected, and the cards say so next to the texts that speak of one (D49).
 */

/** What the pre-approval card and its dialog draw. The times of the steps are clinic time, "2026-11-17T13:14". */
export type PreApprovalModel = Pick<PreApproval, "teeth" | "steps" | "current" | "status" | "notifyGuardian"> & {
  work: { key: string; cdt: string; name: Bi }[]
  amount: number
  diagnoses: { code: string; name: Bi }[]
  xrays: number
  note: boolean
}

export type PlanInsuranceModel = {
  insured: boolean
  payer: Bi
  payerShort: Bi
  className: string
  policy: string
  /** Null: the yearly limit is not kept anywhere yet. */
  limit: { annualLimit: number; used: number; usedPct: number; leftAfter: number } | null
}

/**
 * Desktop: wide plan table + patient consent, Insurance & approvals on the side. Tablet: compact plan, then insurance and consent side
 * by side. `add` left out = the role may not add treatments.
 */
export function PlanLayout({
  rec,
  selected,
  onSelect,
  add,
  addHref,
  insurance,
  consent,
}: {
  rec: DentalChartRecord
  selected?: number | null
  onSelect: (fdi: number) => void
  add?: () => void
  addHref?: string
  insurance: (className: string) => React.ReactNode
  consent: React.ReactNode
}) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4" data-print-area>
        <PlanTable rec={rec} selected={selected} onSelect={onSelect} onAdd={add} className="max-xl:hidden" />
        <PlanCompact rec={rec} addHref={addHref} className="xl:hidden" />
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-1">
          {insurance("xl:hidden")}
          {consent}
        </div>
      </div>
      {insurance("max-xl:hidden xl:sticky xl:top-20")}
    </div>
  )
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

function ThirdPartyNote({ className }: { className?: string }) {
  const t = useTranslations("common.availability")
  return <p className={cn("text-xs text-muted-foreground", className)}>{t("thirdParty")}</p>
}

/* ---------------------------------------------------------------- insurance & approvals */

/** Widget / Dental Insurance: annual dental limit, pre-approval steps, Send for pre-approval. `onSend` answers true to close the dialog. */
export function InsuranceCard({
  insurance: ins,
  preApproval: pa,
  onSend,
  busy,
  readOnly,
  live,
  className,
}: {
  insurance: PlanInsuranceModel
  preApproval: PreApprovalModel | null
  onSend: (notifyGuardian: boolean) => boolean | Promise<boolean>
  busy?: boolean
  readOnly?: boolean
  live?: boolean
  className?: string
}) {
  const t = useTranslations("specialties.ins")
  const na = useTranslations("common.availability")("notAvailable")
  const { b } = useText()
  const sar = useSarFn()
  const format = useFormatter()
  const dates = useDates()
  const [open, setOpen] = React.useState(false)
  const s = ins.limit
  const sent = !!pa?.steps.find((x) => x.key === "sent")?.at
  const when = (iso: string) => `${dates.dayMonth(iso)} · ${iso.slice(11, 16)}`
  if (!ins.insured)
    return (
      <PCard title={t("title")} description={b(ins.payer)} className={className}>
        <p className="flex items-start gap-2 rounded-[10px] bg-muted p-3 text-xs text-muted-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          {t("noInsurance")}
        </p>
      </PCard>
    )
  return (
    <PCard
      title={t("title")}
      description={<bdi>{t("description", { payer: b(ins.payer), cls: ins.className, policy: ins.policy })}</bdi>}
      className={className}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium">{t("limit")}</span>
          <span className="text-muted-foreground tabular-nums">
            {s ? t("used", { used: format.number(s.used, "integer"), limit: format.number(s.annualLimit, "integer") }) : na}
          </span>
        </div>
        {s ? (
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={s.used} aria-valuemax={s.annualLimit} aria-label={t("limit")}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${s.usedPct}%` }} />
          </div>
        ) : (
          <div className="h-2 rounded-full bg-muted" aria-hidden />
        )}
        {s && (
          <span className={cn("text-xs tabular-nums", s.leftAfter < 0 ? "text-destructive" : "text-warning-soft-foreground")}>
            {s.leftAfter < 0 ? t("overBy", { amount: sar(-s.leftAfter) }) : t("leftAfter", { amount: sar(s.leftAfter) })}
          </span>
        )}
      </div>
      {pa && (
        <div className="flex flex-col rounded-[10px] border p-3.5">
          <span className="text-sm font-medium">{t("paTitle", { teeth: pa.teeth.join(", ") })}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t("paWhat", { what: cap(pa.work.map((w) => b(w.name)).join(" + ")), amount: sar(pa.amount) })}
          </span>
          <ol className="flex flex-col gap-2.5 pt-3">
            {pa.steps.map((st) => {
              const done = !!st.at || (st.key === "decision" && pa.status !== "pending")
              const now = !done && st.key === pa.current
              return (
                <li key={st.key} className="flex items-center gap-2.5" aria-current={now ? "step" : undefined}>
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full",
                      done ? "bg-success text-primary-foreground" : now ? "bg-primary" : "bg-muted",
                    )}
                  >
                    {done && <Icon name="tick-circle" size={14} />}
                  </span>
                  <span className={cn("flex-1 text-xs", now && "font-medium", !done && !now && "text-muted-foreground")}>{t(`step.${st.key}`, { payer: b(ins.payerShort) })}</span>
                  {st.at && <span className="text-xs text-muted-foreground tabular-nums">{when(st.at)}</span>}
                </li>
              )
            })}
          </ol>
        </div>
      )}
      {pa && !readOnly && (
        <Button onClick={() => setOpen(true)} disabled={sent} className="w-full">
          <Icon name={sent ? "clock" : "send-2"} size={20} />
          {sent ? t("waiting", { payer: b(ins.payerShort) }) : t("send")}
        </Button>
      )}
      {pa && live && <ThirdPartyNote />}
      {pa && !sent && !readOnly && <PreApprovalDialog insurance={ins} pa={pa} open={open} onOpenChange={setOpen} onSend={onSend} busy={busy} live={live} />}
    </PCard>
  )
}

/** Overlay · Send pre-approval → swaps to the "Pre-approval sent to Bupa" toast. */
function PreApprovalDialog({
  insurance: ins,
  pa,
  open,
  onOpenChange,
  onSend,
  busy,
  live,
}: {
  insurance: PlanInsuranceModel
  pa: PreApprovalModel
  open: boolean
  onOpenChange: (v: boolean) => void
  onSend: (notifyGuardian: boolean) => boolean | Promise<boolean>
  busy?: boolean
  live?: boolean
}) {
  const t = useTranslations("specialties.ins")
  const tc = useTranslations("common.actions")
  const na = useTranslations("common.availability")("notAvailable")
  const { b } = useText()
  const sar = useSarFn()
  const [notifyGuardian, setNotify] = React.useState(pa.notifyGuardian)
  const payer = b(ins.payerShort)
  const rows: [string, React.ReactNode][] = [
    [t("dlg.tooth"), `${pa.teeth.join(", ")} · ${pa.teeth.map((f) => b(toothName(f))).join(", ")}`],
    [
      t("dlg.procedures"),
      pa.work.map((w, k) => (
        <React.Fragment key={w.key}>
          {k > 0 && " + "}
          <bdi dir="ltr">{w.cdt}</bdi> {b(w.name)}
        </React.Fragment>
      )),
    ],
    [
      t("dlg.diagnosis"),
      pa.diagnoses.length
        ? pa.diagnoses.map((d, k) => (
            <React.Fragment key={d.code}>
              {k > 0 && " + "}
              <bdi dir="ltr">{d.code}</bdi> · {b(d.name)}
            </React.Fragment>
          ))
        : na,
    ],
    [t("dlg.amount"), sar(pa.amount)],
  ]
  const attached = [...(pa.xrays ? [t("dlg.xrays", { count: pa.xrays })] : []), t("dlg.chart"), ...(pa.note ? [t("dlg.note")] : [])]
  const send = async () => {
    if (await onSend(notifyGuardian)) onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="shield-tick"
      tone="primary"
      title={t("dlg.title")}
      description={<bdi>{t("description", { payer: b(ins.payer), cls: ins.className, policy: ins.policy })}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void send()} disabled={busy}>
          <Icon name="send-2" size={20} />
          {t("dlg.send", { payer })}
        </Button>
      }
    >
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start gap-3 border-b py-2.5 last:border-0">
            <dt className="w-[110px] shrink-0 pt-0.5 text-xs text-muted-foreground">{k}</dt>
            <dd className="min-w-0 flex-1 text-sm font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium">{t("dlg.attached")}</span>
        {attached.map((x) => (
          <span key={x} className="flex items-center gap-2 text-sm">
            <Icon name="tick-circle" size={18} className="text-success" />
            {x}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="pa-notify" checked={notifyGuardian} onCheckedChange={(v) => setNotify(v === true)} />
        <Label htmlFor="pa-notify" className="text-sm font-normal">
          {t("dlg.notify", { payer })}
        </Label>
      </div>
      {live && <ThirdPartyNote />}
    </ResponsiveDialog>
  )
}

/* ---------------------------------------------------------------- consent */

export type ConsentModel = {
  status: "unsigned" | "sent" | "signed"
  /** The line under the title: who has to sign. */
  text: string
  /** Null: the patient is under 18 and the file has no guardian, nobody can sign. */
  signer: string | null
  relation: string
  initials: string
  /** The clinic asks for the member's signing PIN (D3). */
  pinRequired: boolean
}

/** Patient consent: under 18 the guardian signs — WhatsApp link or signature on this device. */
export function ConsentCard({
  consent: c,
  onSendLink,
  onSign,
  busy,
  disabled,
  pinWrong,
  readOnly,
  live,
  className,
}: {
  consent: ConsentModel
  onSendLink: () => void
  onSign: SignHandler
  busy?: boolean
  /** Nothing to sign yet. */
  disabled?: boolean
  pinWrong?: boolean
  readOnly?: boolean
  live?: boolean
  className?: string
}) {
  const t = useTranslations("specialties.consent")
  const [sign, setSign] = React.useState(false)
  const tone = c.status === "signed" ? "success" : c.status === "sent" ? "info" : "warning"
  const off = busy || disabled || c.signer == null
  return (
    <PCard title={t("title")} description={c.text} className={className}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground" aria-hidden>
          {c.initials}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{c.signer ?? "—"}</span>
          <span className="text-xs text-muted-foreground">{c.relation}</span>
        </div>
        <StatusBadge tone={tone}>{t(`status.${c.status}`)}</StatusBadge>
      </div>
      {!readOnly && c.status !== "signed" && (
        <ButtonGroup className="flex-wrap *:min-w-0 *:flex-1 *:basis-40">
          <Button variant="outline" onClick={onSendLink} disabled={off}>
            <Icon name="message" size={20} />
            <span className="truncate">{c.status === "sent" ? t("resend") : t("whatsapp")}</span>
          </Button>
          <Button onClick={() => setSign(true)} disabled={off}>
            <Icon name="edit-2" size={20} />
            <span className="truncate">{t("sign")}</span>
          </Button>
        </ButtonGroup>
      )}
      {live && c.status !== "signed" && (!readOnly || c.status === "sent") && <ThirdPartyNote />}
      <SignDialog open={sign && c.status !== "signed"} onOpenChange={setSign} signer={c.signer ?? "—"} onSign={onSign} busy={busy} pinRequired={c.pinRequired} pinWrong={pinWrong} />
    </PCard>
  )
}

/** Gets the drawn signature; answers true to close the dialog. */
export type SignHandler = (signature: HTMLCanvasElement, pin: string | null) => boolean | Promise<boolean>

/** Signature pad (not in the design): draw with finger / mouse, Clear, Sign. */
function SignDialog({
  open,
  onOpenChange,
  signer,
  onSign,
  busy,
  pinRequired,
  pinWrong,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  signer: string
  onSign: SignHandler
  busy?: boolean
  pinRequired: boolean
  pinWrong?: boolean
}) {
  const t = useTranslations("specialties.consent")
  const tp = useTranslations("records.sign")
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const ref = React.useRef<HTMLCanvasElement>(null)
  const [drawn, setDrawn] = React.useState(false)
  const last = React.useRef<{ x: number; y: number } | null>(null)
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * e.currentTarget.width) / r.width, y: ((e.clientY - r.top) * e.currentTarget.height) / r.height }
  }
  const clear = () => {
    const c = ref.current
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height)
    setDrawn(false)
  }
  const change = (v: boolean) => {
    if (!v) {
      clear()
      setPin("")
      setTried(false)
    }
    onOpenChange(v)
  }
  const submit = async () => {
    setTried(true)
    if (!ref.current || !drawn || busy || (pinRequired && !validPinShape(pin))) return
    if (await onSign(ref.current, pinRequired ? pin : null)) change(false)
  }
  const pinError = tried && !validPinShape(pin) ? tp("pinError") : pinWrong ? tp("pinWrong") : undefined
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={change}
      icon="edit-2"
      tone="primary"
      title={t("signTitle")}
      description={t("signText", { name: signer })}
      secondary={
        <Button variant="outline" onClick={clear} disabled={busy}>
          {t("clearSig")}
        </Button>
      }
      primary={
        <Button disabled={!drawn || busy} onClick={() => void submit()}>
          <Icon name="tick-circle" size={20} />
          {t("confirmSign")}
        </Button>
      }
    >
      <canvas
        ref={ref}
        width={880}
        height={320}
        aria-label={t("pad")}
        className="h-40 w-full touch-none rounded-lg border border-dashed bg-muted/40"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          last.current = pos(e)
        }}
        onPointerMove={(e) => {
          if (!last.current) return
          const ctx = e.currentTarget.getContext("2d")!
          const p = pos(e)
          ctx.strokeStyle = "#0f172a"
          ctx.lineWidth = 4
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.moveTo(last.current.x, last.current.y)
          ctx.lineTo(p.x, p.y)
          ctx.stroke()
          last.current = p
          if (!drawn) setDrawn(true)
        }}
        onPointerUp={() => (last.current = null)}
      />
      {pinRequired && (
        <Field label={tp("pin")} required helper={tp("pinHint", { n: PIN_LENGTH })} error={pinError}>
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            maxLength={PIN_LENGTH}
            value={pin}
            onChange={(ev) => setPin(ev.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
            onKeyDown={(ev) => ev.key === "Enter" && void submit()}
            startIcon={<Icon name="lock" size={20} className="text-muted-foreground" />}
            className="tracking-[0.3em]"
          />
        </Field>
      )}
    </ResponsiveDialog>
  )
}

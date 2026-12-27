"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { ApiError, getVisitPage, recordVisitPrint, type ApiVisitPage } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { patientHref } from "@/modules/patients/href"
import { VISITS_HREF } from "./href"
import { InitialsAvatar, Latin } from "./parts"
import { Card, StepDot } from "./visit-page"
import { NATIONALITIES, PAYERS, PAYER_SHORT, type Payer } from "./visits-data"

/*
 * Records > Visit on the API (REC-03). The same screen as the sample page in visit-page.tsx, from one read of
 * GET /api/records/visits/{number}. The server writes the "opened" audit entry with that read. What needs modules that are not
 * built yet (visit note, orders, prescription, documents, invoice, claim) stays on the screen, switched off and labelled.
 */

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

const ZONE = "Asia/Riyadh"
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" })
const hm = (iso: string | null) => (iso ? clock.format(new Date(iso)) : "")
const initialsOf = (name: string) => {
  const w = name.split(/\s+/).filter(Boolean)
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? (w.at(-1)?.[0] ?? "") : ""}`.toUpperCase()
}
const VIA: Record<string, "app" | "phone" | "reception" | "callCentre"> = { app: "app", phone: "phone", reception: "reception", call_centre: "callCentre" }
const TYPE_KEY: Record<string, "followUp" | "new" | "urgent" | "procedure" | "labOnly" | "session"> = { follow_up: "followUp", new: "new", urgent: "urgent", procedure: "procedure", lab_only: "labOnly", session: "session" }
const isOpen = (v: ApiVisitPage) => v.status === "waiting" || v.status === "with_doctor"

type State = { kind: "loading" } | { kind: "ready"; visit: ApiVisitPage } | { kind: "notFound" } | { kind: "noAccess" } | { kind: "error" }

function useVisitPage(id: string) {
  const [state, setState] = React.useState<{ id: string; attempt: number; value: State }>({ id: "", attempt: -1, value: { kind: "loading" } })
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    if (!id) return
    const ctl = new AbortController()
    getVisitPage(id, ctl.signal)
      .then((res) => setState({ id, attempt, value: { kind: "ready", visit: res.data } }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        const kind = e instanceof ApiError && e.status === 404 ? "notFound" : e instanceof ApiError && e.status === 403 ? "noAccess" : "error"
        setState({ id, attempt, value: { kind } })
      })
    return () => ctl.abort()
  }, [id, attempt])
  const value: State = !id ? { kind: "notFound" } : state.id === id && state.attempt === attempt ? state.value : { kind: "loading" }
  return { state: value, reload: () => setAttempt((n) => n + 1) }
}

/** Names of the visit's people in the page language. */
function useText() {
  const locale = useLocale()
  const pick = (en: string, ar: string | null | undefined) => (locale === "ar" && ar ? ar : en)
  return {
    pick,
    patient: (p: { name_en: string; name_ar: string }) => pick(p.name_en, p.name_ar),
    doctor: (d: { name_en: string; name_ar: string }) => pick(d.name_en, d.name_ar),
    payer: (key: string | null) => (key && key in PAYERS ? pick(PAYERS[key as Payer].en, PAYERS[key as Payer].ar) : (key ?? "")),
    payerShort: (key: string | null) => (key && key in PAYER_SHORT ? pick(PAYER_SHORT[key as Payer].en, PAYER_SHORT[key as Payer].ar) : (key ?? "")),
    nationality: (code: string) => {
      const known = NATIONALITIES[code.toUpperCase()]
      return known ? pick(known.en, known.ar) : code
    },
  }
}

function useIdText() {
  const t = useTranslations("records.visits.id")
  return (r: ApiVisitPage["returns"]) => {
    if (!r.id_type || !r.id_last) return t("none")
    if (r.id_type === "passport") return t("passport")
    const known = ["national", "iqama", "gcc", "border"] as const
    const type = (known as readonly string[]).includes(r.id_type) ? t(`type.${r.id_type as (typeof known)[number]}`) : r.id_type
    return t("endsIn", { type, last: r.id_last })
  }
}

/* ------------------------------------------------------------------ cards */

type StepState = "done" | "current" | "future"
type Step = { key: "booked" | "checkedIn" | "vitals" | "doctor" | "checkedOut"; state: StepState; sub: string }

function useSteps(v: ApiVisitPage): { steps: Step[]; subtitle: string; open: boolean } {
  const t = useTranslations("records.visit.went")
  const tl = useTranslations("records.visit.live")
  const dates = useDates()
  const tm = v.timeline
  const open = isOpen(v)
  const steps: Step[] = [
    { key: "booked", state: "done", sub: tm.booked_at ? t("bookedSub", { date: dates.dayMonth(new Date(tm.booked_at)), via: t(`via.${VIA[tm.booked_via ?? ""] ?? "reception"}`) }) : t("walkIn") },
    { key: "checkedIn", state: "done", sub: t("checkedInSub", { time: hm(tm.checked_in_at) }) },
    {
      key: "vitals",
      state: tm.vitals_at ? "done" : "future",
      sub: tm.vitals_at ? (tm.vitals_by ? t("vitalsSub", { time: hm(tm.vitals_at), name: tm.vitals_by }) : tl("vitalsTime", { time: hm(tm.vitals_at) })) : tm.lab ? t("notNeeded") : t("pending"),
    },
    {
      key: "doctor",
      state: tm.seen_from ? (tm.seen_to || !open ? "done" : "current") : "future",
      sub: tm.seen_from ? (tm.seen_to ? t("fromTo", { from: hm(tm.seen_from), to: hm(tm.seen_to) }) : t("since", { time: hm(tm.seen_from) })) : t("pending"),
    },
    {
      key: "checkedOut",
      state: tm.checked_out_at ? "done" : "future",
      sub: tm.checked_out_at ? t(tm.paid ? "checkedOutSub" : "checkedOutOnly", { time: hm(tm.checked_out_at) }) : v.status === "not_checked_out" ? t("notOut") : t("pending"),
    },
  ]
  if (open && !steps.some((s) => s.state === "current")) {
    const next = steps.find((s) => s.state === "future" && !(tm.lab && s.key === "vitals"))
    if (next) next.state = "current"
  }
  const subtitle = tm.seen_from
    ? tm.total_minutes !== null
      ? t("waitedTotal", { wait: tm.wait_minutes, total: tm.total_minutes })
      : open
        ? t("withDoctorNow", { wait: tm.wait_minutes })
        : t("waited", { wait: tm.wait_minutes })
    : t("waiting", { wait: tm.wait_minutes })
  return { steps, subtitle, open }
}

function HowItWent({ v }: { v: ApiVisitPage }) {
  const t = useTranslations("records.visit.went")
  const { steps, subtitle, open } = useSteps(v)
  const label = (k: Step["key"]) => (k === "doctor" && v.timeline.lab ? t("step.lab") : t(`step.${k}`))
  const ruleOn = (i: number) => steps[i].state === "done" && (i === steps.length - 1 || steps[i + 1].state !== "future")
  const labelClass = (s: Step) => (s.state === "current" ? "text-primary" : s.state === "done" ? "text-foreground" : "text-muted-foreground")
  return (
    <Card id="visit-went" title={open ? t("titleOpen") : t("title")} subtitle={subtitle} className="@container/went">
      <ol className="hidden grid-cols-5 @lg/went:grid">
        {steps.map((s, i) => (
          <li key={s.key} className="flex min-w-0 flex-col gap-2" aria-current={s.state === "current" ? "step" : undefined}>
            <span className="flex items-center">
              <StepDot state={s.state} n={i + 1} />
              <span aria-hidden className={cn("h-0.5 flex-1 rounded-full", i < steps.length - 1 ? "mx-2" : "ms-2", ruleOn(i) ? "bg-success" : "bg-border")} />
            </span>
            <span className="flex flex-col gap-1 pe-2">
              <span className={cn("text-sm", labelClass(s))}>{label(s.key)}</span>
              <span className="text-xs text-muted-foreground">{s.sub}</span>
            </span>
          </li>
        ))}
      </ol>
      <ol className="flex flex-col gap-3 @lg/went:hidden">
        {steps.map((s, i) => (
          <li key={s.key} className="flex items-start gap-2.5" aria-current={s.state === "current" ? "step" : undefined}>
            <StepDot state={s.state} n={i + 1} />
            <span className="flex flex-col gap-0.5">
              <span className={cn("text-sm", labelClass(s))}>{label(s.key)}</span>
              <span className="text-xs text-muted-foreground">{s.sub}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function VisitDetails({ v }: { v: ApiVisitPage }) {
  const t = useTranslations("records.visit.details")
  const ty = useTranslations("records.visits.type")
  const dates = useDates()
  const x = useText()
  const d = v.details
  const clinic = d.clinic ? x.pick(d.clinic.name_en, d.clinic.name_ar) : ""
  const typeKey = d.type ? TYPE_KEY[d.type] : undefined
  const typeText = typeKey ? ty(typeKey) : (d.type ?? "")
  const payer = x.payer(d.payer)
  const rows: [string, React.ReactNode][] = [
    [t("no"), <Latin key="no">{d.number}</Latin>],
    [t("date"), dates.short(new Date(d.checked_in_at))],
    [t("branch"), d.branch ? x.pick(d.branch.name_en, d.branch.name_ar) : ""],
    [t("clinic"), d.room ? t("clinicRoom", { clinic, room: d.room }) : clinic],
    [t("doctor"), d.doctor ? x.doctor(d.doctor) : ""],
    [t("type"), typeText ? t("typeValue", { type: typeText, how: t(d.walk_in ? "walkIn" : "booked") }) : ""],
    [t("payer"), d.payer_class ? t("payerClass", { payer, cls: d.payer_class }) : payer],
    [t("approval"), d.approval ? <Latin key="ap">{d.approval}</Latin> : t("notNeeded")],
    [
      t("dx"),
      <span key="dx" className={cn(v.returns.diagnosis.state === "missing" ? "text-warning-soft-foreground" : "text-muted-foreground")}>
        {v.returns.diagnosis.state === "missing" ? t("dxMissing") : t("dxLater")}
      </span>,
    ],
  ]
  return (
    <Card id="visit-details" title={t("title")} className="@container/det">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 @lg/det:grid-cols-3">
        {rows.map(([k, val]) => (
          <div key={k} className="flex min-w-0 flex-col gap-1">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-sm text-foreground">{val}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

/** The note, orders, prescription, documents, invoice and claim need modules that are not built yet: shown, switched off, labelled. */
function WhatHappened({ v }: { v: ApiVisitPage }) {
  const t = useTranslations("records.visit.linked")
  const tt = useTranslations("shell.tabs.records")
  const ta = useTranslations("common.availability")
  const open = isOpen(v)
  const items: { key: string; icon: IconName; title: string }[] = [
    { key: "note", icon: "note-2", title: t("note") },
    { key: "orders", icon: "heart", title: t("ordersNone") },
    { key: "rx", icon: "health", title: t("rx") },
    { key: "documents", icon: "document-text", title: tt("documents") },
    { key: "invoice", icon: "receipt-2", title: t("invoice") },
    { key: "claim", icon: "shield-tick", title: t("claimInsurance") },
  ]
  return (
    <Card id="visit-linked" title={open ? t("titleOpen") : t("title")} subtitle={open ? t("subtitleOpen") : <>{t("subtitle", { no: "" })}<Latin>{v.number}</Latin></>}>
      <ul className="-my-1 flex flex-col">
        {items.map((it) => (
          <li key={it.key} className="border-b last:border-b-0">
            <div className="flex items-center gap-3 py-4" aria-disabled>
              <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center self-start rounded-lg bg-muted text-muted-foreground">
                <Icon name={it.icon} size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="text-sm text-muted-foreground">{it.title}</span>
                <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function ForReturns({ v }: { v: ApiVisitPage }) {
  const t = useTranslations("records.visit.returns")
  const ty = useTranslations("records.visits.type")
  const ta = useTranslations("common.availability")
  const x = useText()
  const idText = useIdText()
  const r = v.returns
  const open = isOpen(v)
  type RowState = "ok" | "missing" | "waiting"
  const typeKey = r.type ? TYPE_KEY[r.type] : undefined
  const rows: { key: string; label: string; value: React.ReactNode; state: RowState; add?: boolean }[] = [
    { key: "nationality", label: t("nationality"), value: r.nationality ? x.nationality(r.nationality) : t("missing"), state: r.nationality ? "ok" : "missing", add: true },
    { key: "id", label: t("id"), value: r.id_type && r.id_last ? idText(r) : t("missing"), state: r.id_type && r.id_last ? "ok" : "missing", add: true },
    { key: "dx", label: t("dx"), value: r.diagnosis.state === "later" ? t("doctorAdds") : t("missing"), state: r.diagnosis.state === "later" ? "waiting" : "missing" },
    { key: "type", label: t("type"), value: typeKey ? ty(typeKey) : (r.type ?? ""), state: "ok" },
    { key: "payer", label: t("payer"), value: r.payer_class ? t("payerClass", { payer: x.payerShort(r.payer), cls: r.payer_class }) : x.payerShort(r.payer), state: "ok" },
  ]
  const icon: Record<RowState, IconName> = { ok: "tick-circle", missing: "warning-2", waiting: "timer-1" }
  const iconClass: Record<RowState, string> = { ok: "text-success", missing: "text-warning", waiting: "text-muted-foreground" }
  return (
    <Card id="visit-returns" title={t("title")} subtitle={open ? t(`subtitleOpen.${v.patient?.gender === "female" ? "f" : "m"}`) : t("subtitle")}>
      <dl className="-mt-1 flex flex-col">
        {rows.map((row) => (
          <div key={row.key} className="flex min-h-[53px] items-center gap-3 border-b py-2.5 last:border-b-0">
            <dt className="flex w-[130px] shrink-0 items-center gap-2 text-xs text-muted-foreground">
              <Icon name={icon[row.state]} size={18} className={iconClass[row.state]} />
              {row.label}
            </dt>
            <dd className={cn("min-w-0 flex-1 text-sm", row.state === "ok" ? "text-foreground" : row.state === "missing" ? "text-warning-soft-foreground" : "text-muted-foreground")}>{row.value}</dd>
            {row.state === "missing" && row.add && v.can_edit_ids && (
              <span className="flex flex-col items-end gap-1">
                <Button size="sm" variant="outline" disabled aria-label={t("addLabel", { what: row.label })}>
                  {t("add")}
                </Button>
                <span className="text-[11px] leading-none text-muted-foreground">{ta("notAvailable")}</span>
              </span>
            )}
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {r.missing === 0 && r.waiting === 0 ? (
          <StatusBadge tone="success">{t("allFilled")}</StatusBadge>
        ) : (
          <StatusBadge tone={r.missing ? "warning" : "neutral"}>
            {[r.missing ? t("missingN", { n: r.missing }) : "", r.waiting ? t("waitingN", { n: r.waiting }) : ""].filter(Boolean).join(" · ")}
          </StatusBadge>
        )}
      </div>
    </Card>
  )
}

function Activity({ v }: { v: ApiVisitPage }) {
  const t = useTranslations("records.visit.activity")
  const tl = useTranslations("records.visit.live.activity")
  const dates = useDates()
  const x = useText()
  const doctor = v.details.doctor ? x.doctor(v.details.doctor) : ""
  const rows = v.activity.map((a) => {
    const at = a.at ? (a.kind === "booked" ? dates.dayMonth(new Date(a.at)) : hm(a.at)) : ""
    switch (a.kind) {
      case "booked":
        return { at, text: t(`booked.${VIA[a.via ?? ""] ?? "reception"}`) }
      case "checked_in": {
        const text = a.by ? tl("checkedIn", { name: a.by }) : tl("checkedInPlain")
        return { at, text: a.no_id ? t("noIdCard", { text }) : text }
      }
      case "vitals":
        return { at, text: tl("vitals", { name: a.by ?? "" }) }
      case "doctor_opened":
        return { at, text: v.timeline.lab ? tl("samples", { name: doctor }) : tl("opened", { name: doctor }) }
      case "paid":
        return { at, text: a.by ? tl("paid", { name: a.by }) : t("out") }
      case "checked_out":
        return { at, text: t("out") }
      default:
        return { at, text: t("notOut") }
    }
  })
  return (
    <Card id="visit-activity" title={t("title")}>
      <ol className="flex flex-col gap-3">
        {rows.map((r, i) => (
          <li key={i} className="flex items-start gap-3 text-xs">
            <span className="w-[62px] shrink-0 text-muted-foreground">
              <bdi>{r.at}</bdi>
            </span>
            <span className="min-w-0 flex-1 text-foreground">{r.text}</span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function LiveBanner({ v }: { v: ApiVisitPage }) {
  const t = useTranslations("records.banner")
  const x = useText()
  const p = v.patient
  if (!p) return null
  const chip = "inline-flex h-[22px] items-center rounded-full px-2.5 text-xs whitespace-nowrap"
  const name = x.patient(p)
  return (
    <section aria-label={t("label")} className="@container/ban rounded-xl border bg-card">
      <div className="flex flex-col gap-3 p-4 @2xl/ban:flex-row @2xl/ban:items-center @2xl/ban:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <InitialsAvatar initials={initialsOf(p.name_en)} size={48} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-lg font-semibold text-foreground">{name}</span>
            <span className="text-xs text-muted-foreground">
              {p.age !== null && <>{t("sub", { age: p.age, sex: t(`sex.${p.gender === "female" ? "f" : "m"}`) })} · </>}
              <Latin>{p.mrn}</Latin>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {p.flags.new_patient && <span className={cn(chip, "bg-accent text-primary")}>{t("newPatient")}</span>}
          {p.flags.no_id && <span className={cn(chip, "bg-warning-soft text-warning-soft-foreground")}>{t("noId")}</span>}
          {p.flags.no_allergies && <span className={cn(chip, "border bg-card text-foreground")}>{t("noAllergies")}</span>}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ print */

function usePrintSummary(v: ApiVisitPage) {
  const t = useTranslations("records.visit")
  const tl = useTranslations("records.visit.live")
  const td = useTranslations("records.visit.details")
  const ty = useTranslations("records.visits.type")
  const tw = useTranslations("records.visit.went")
  const locale = useLocale()
  const dates = useDates()
  const x = useText()
  const { steps } = useSteps(v)
  const run = async () => {
    const file = `${v.number}.pdf`
    try {
      const d = v.details
      const typeKey = d.type ? TYPE_KEY[d.type] : undefined
      const blocks: PdfBlock[] = [
        { kind: "title", text: `${v.number} · ${v.patient ? x.patient(v.patient) : ""}` },
        { kind: "meta", text: `${v.patient?.mrn ?? ""} · ${dates.long(new Date(d.checked_in_at))} · ${d.clinic ? x.pick(d.clinic.name_en, d.clinic.name_ar) : ""}` },
        {
          kind: "kv",
          rows: [
            [td("doctor"), d.doctor ? x.doctor(d.doctor) : ""],
            [td("type"), typeKey ? ty(typeKey) : (d.type ?? "")],
            [td("payer"), x.payer(d.payer)],
            [td("dx"), "—"],
          ],
        },
        { kind: "table", head: [tw("title"), ""], rows: steps.map((s) => [s.key === "doctor" && v.timeline.lab ? tw("step.lab") : tw(`step.${s.key}`), s.sub]) },
      ]
      saveBlob(await pdfDocument(blocks, { dir: locale === "ar" ? "rtl" : "ltr", title: file }), file)
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
      return
    }
    try {
      await recordVisitPrint(v.number, 1)
      toast.success(t("pdfToast"), { description: t("pdfToastText") })
    } catch {
      toast.error(tl("printNotLogged"), { description: tl("printNotLoggedText"), retry: () => void recordVisitPrint(v.number, 1).catch(() => undefined) })
    }
  }
  return run
}

/* ------------------------------------------------------------------ page */

export function LiveVisitPage() {
  const t = useTranslations("records.visit")
  const tl = useTranslations("records.visit.live")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const tc = useTranslations("common.actions")
  const id = useSearchParams().get("id") ?? ""
  const canView = useHolds("records.visit.view")
  const { state, reload } = useVisitPage(canView ? id : "")
  const crumbs = [
    { label: tn("records"), href: "/records" },
    { label: tt("visits"), href: VISITS_HREF },
  ]
  const back = (
    <Button variant="outline" asChild>
      <Link href={VISITS_HREF}>
        <Icon name="arrow-left" size={16} />
        {t("backToList")}
      </Link>
    </Button>
  )
  const shell = (body: React.ReactNode) => (
    <PageContainer>
      <PageTitle title={t("mobileTitle")} crumbs={crumbs} back={VISITS_HREF} />
      {body}
    </PageContainer>
  )
  if (!canView || state.kind === "noAccess")
    return shell(
      <div className="rounded-xl border bg-card">
        <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" actions={back} />
      </div>,
    )
  if (state.kind === "notFound")
    return shell(
      <div className="rounded-xl border bg-card">
        <EmptyState icon="calendar-2" title={t("notFound")} description={t("notFoundText")} className="py-16" actions={back} />
      </div>,
    )
  if (state.kind === "error")
    return shell(
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-sm font-medium">{tl("loadFailed")}</p>
          <p className="text-xs text-muted-foreground">{tl("loadFailedText")}</p>
        </div>
        <Button variant="outline" onClick={reload}>
          {tc("tryAgain")}
        </Button>
      </div>,
    )
  if (state.kind === "loading")
    return shell(
      <div aria-busy aria-live="polite" className="flex flex-col gap-4">
        <SkeletonCard className="h-24" />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex flex-col gap-4">
            <SkeletonCard className="h-40" />
            <SkeletonCard className="h-48" />
            <SkeletonCard className="h-64" />
          </div>
          <div className="flex flex-col gap-4">
            <SkeletonCard className="h-64" />
            <SkeletonCard className="h-48" />
          </div>
        </div>
      </div>,
    )
  return <VisitBody v={state.visit} crumbs={crumbs} />
}

function VisitBody({ v, crumbs }: { v: ApiVisitPage; crumbs: { label: string; href: string }[] }) {
  const t = useTranslations("records.visit")
  const ta = useTranslations("common.availability")
  const router = useRouter()
  const x = useText()
  const print = usePrintSummary(v)
  const name = v.patient ? x.patient(v.patient) : ""
  const fix = v.can_edit_ids && v.patient ? (!v.returns.nationality ? "nationality" : !v.returns.id_type || !v.returns.id_last ? "id" : null) : null
  const fileOk = !!v.patient && isModuleEnabled("patients")
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(v.number)
    } catch {}
    toast.success(t("copied"), { description: v.number })
  }
  const actions = fix ? (
    <span className="flex flex-col items-start gap-1">
      <Button variant="outline" disabled>
        <Icon name={fix === "id" ? "personalcard" : "global"} size={18} />
        {fix === "id" ? t("addId") : t("addNationality")}
      </Button>
      <span className="text-[11px] leading-none text-muted-foreground">{ta("notAvailable")}</span>
    </span>
  ) : (
    <Button variant="outline" onClick={() => void print()}>
      <Icon name="printer" size={18} />
      {t("print")}
    </Button>
  )
  return (
    <>
      <PageTitle title={t("title", { no: v.number, name })} crumbs={crumbs} back={VISITS_HREF} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={VISITS_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
        <ActionMenu
          title={t("title", { no: v.number, name })}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[
            [
              { key: "print", icon: "printer", label: t("print"), onSelect: () => void print() },
              ...(fileOk && v.patient ? [{ key: "file", icon: "profile-2user" as const, label: t("openFile"), onSelect: () => router.push(patientHref(String(v.patient!.id))) }] : []),
              { key: "copy", icon: "copy", label: t("copy"), onSelect: copy },
            ],
          ]}
        />
      </div>
      <PageContainer>
        <PageHeader actions={<div className="flex w-full flex-wrap gap-2 md:w-auto">{actions}</div>} />
        <LiveBanner v={v} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <HowItWent v={v} />
            <VisitDetails v={v} />
            <WhatHappened v={v} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <ForReturns v={v} />
            <Activity v={v} />
          </div>
        </div>
      </PageContainer>
    </>
  )
}

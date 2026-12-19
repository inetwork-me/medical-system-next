"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import {
  ApiError,
  RX_DAYS,
  RX_DOSES,
  RX_FREQUENCIES,
  checkPrescription,
  getPrescription,
  getPrescriptionStatus,
  savePrescription,
  searchDrugs,
  sendPrescription,
  type ApiRx,
  type ApiRxChecks,
  type ApiRxDose,
  type ApiRxFrequency,
  type ApiRxMedicine,
  type ApiRxOpen,
  type ApiRxStatus,
} from "@/lib/api"
import { Link, useRouter } from "@/i18n/navigation"
import { Unavailable } from "@/components/auth/parts"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { RestrictedFileDialog } from "./access-dialogs"
import { NOTES_HREF, noteHref } from "./href"
import { Banner } from "./live-note-page"
import { Latin, Strip } from "./parts"
import { PIN_LENGTH, validPinShape } from "./pin"

/*
 * Records > Prescription on the API (REC-08). The same screen as the sample page in prescription.tsx. One request opens the prescription of
 * the visit (a draft is made on the first open) with the banner and the checks; Save draft stores the medicines, the note to the pharmacist
 * and the acknowledged interactions; Send issues it once the visit note is signed. What the user may do comes from the server (`can`).
 * Texts or messages to the patient and the pharmacy scan wait for an outside service that is not connected (D49).
 */

const SEARCH_WAIT_MS = 150
const STATUS_POLL_MS = 5000

/** One medicine line of the form, as the cards hold it. */
type Line = { medicine: ApiRxMedicine; dose: ApiRxDose; frequency: ApiRxFrequency; days: number; qty: number; isNew: boolean }
type Form = { lines: Line[]; note: string; acknowledged: string[] }

const DOSE_N: Record<ApiRxDose, number> = { half: 0.5, one: 1, two: 2 }
const PER_DAY: Record<ApiRxFrequency, number> = { morning: 1, night: 1, after_food: 1, twice: 2, thrice: 3, as_needed: 0 }
/** Quantity for the course (dose x times a day x days, rounded up); "when needed" keeps what the doctor typed. */
const qtyFor = (l: Pick<Line, "dose" | "frequency" | "days">, current: number) => (PER_DAY[l.frequency] ? Math.ceil(DOSE_N[l.dose] * PER_DAY[l.frequency] * l.days) : current)
const freqKey = (f: ApiRxFrequency) => (f === "after_food" ? "afterFood" : f === "as_needed" ? "asNeeded" : f)

const formOf = (rx: ApiRxOpen): Form => ({
  lines: rx.prescription.items.map((i) => ({ medicine: i.medicine, dose: i.dose, frequency: i.frequency, days: i.days, qty: i.qty ?? 0, isNew: i.is_new })),
  note: rx.prescription.pharmacist_note ?? "",
  acknowledged: rx.prescription.acknowledged,
})

const bodyOf = (f: Form, lang: "en" | "ar") => ({
  items: f.lines.map((l) => ({ medicine_id: l.medicine.id, dose: l.dose, frequency: l.frequency, days: l.days, qty: l.qty })),
  pharmacist_note: f.note.trim() === "" ? null : f.note,
  acknowledged: f.acknowledged,
  lang,
})

const authLost = (e: unknown) => e instanceof ApiError && e.status === 401

/* ------------------------------------------------------------------ labels */

function useRxText() {
  const t = useTranslations("records.rx")
  const locale = useLocale()
  return {
    name: (m: { name_en: string; name_ar: string }) => (locale === "ar" && m.name_ar ? m.name_ar : m.name_en),
    dose: (m: ApiRxMedicine, d: ApiRxDose) => t(`dose.${(m.form ?? "").toLowerCase().includes("capsule") ? "capsule" : "tablet"}.${d}`),
    freq: (f: ApiRxFrequency) => t(`freq.${freqKey(f)}`),
    days: (n: number) => t("days", { n }),
    brand: (m: ApiRxMedicine) => {
      const brand = locale === "ar" && m.brand_ar ? m.brand_ar : m.brand_en
      return brand ? t("brand", { brand, form: m.form ?? "", route: m.route ?? "" }) : ""
    },
  }
}

/* ------------------------------------------------------------------ the open prescription */

type State = { kind: "loading" } | { kind: "ready"; rx: ApiRx } | { kind: "notFound" } | { kind: "error" }

function useRxPage(visit: string, no: string) {
  const [state, setState] = React.useState<{ key: string; value: State }>({ key: "", value: { kind: "loading" } })
  const [attempt, setAttempt] = React.useState(0)
  const key = `${visit}|${no}|${attempt}`
  React.useEffect(() => {
    if (!visit) return
    const ctl = new AbortController()
    getPrescription(visit, no || null, ctl.signal)
      .then((res) => setState({ key, value: { kind: "ready", rx: res.data } }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted || authLost(e)) return
        setState({ key, value: { kind: e instanceof ApiError && (e.status === 404 || e.status === 403) ? "notFound" : "error" } })
      })
    return () => ctl.abort()
  }, [visit, no, key])
  const value: State = !visit ? { kind: "notFound" } : state.key === key ? state.value : { kind: "loading" }
  return { state: value, reload: () => setAttempt((n) => n + 1) }
}

/* ------------------------------------------------------------------ checks */

/** The allergy check (green strip, or a red card per clash that blocks sending) and one amber card per interaction. */
function Checks({
  rx,
  checks,
  lines,
  acknowledged,
  onAck,
  error,
  readOnly,
  busy,
}: {
  rx: ApiRxOpen
  checks: ApiRxChecks | null
  lines: Line[]
  acknowledged: string[]
  onAck: (key: string) => void
  error: boolean
  readOnly: boolean
  busy: boolean
}) {
  const t = useTranslations("records.rx")
  const locale = useLocale()
  const x = useRxText()
  if (!checks)
    return (
      <Strip tone="info" icon="timer-1">
        {t("checking")}
      </Strip>
    )
  const allergies = checks.allergies_checked.join(locale === "ar" ? " ولا " : " or ")
  const lower = (s: string) => s.toLocaleLowerCase(locale === "ar" ? "ar" : "en")
  const nameOf = (id: number) => {
    const m = lines.find((l) => l.medicine.id === id)?.medicine
    return m ? x.name(m) : ""
  }
  return (
    <div className="flex flex-col gap-3">
      {checks.allergy.length === 0 ? (
        <Strip tone="success" icon="tick-circle">
          {rx.patient.allergies.length ? t("allergyOk", { allergy: allergies }) : t("noAllergies")}
        </Strip>
      ) : (
        checks.allergy.map((h) => (
          <div key={`${h.medicine_id}-${h.allergy}`} role="alert" className="flex flex-col gap-1 rounded-xl border border-destructive/40 bg-destructive-soft p-4 text-destructive-soft-foreground">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Icon name="danger" size={20} />
              {t("allergyHit", { allergy: h.allergy, drug: nameOf(h.medicine_id) })}
            </span>
            <span className="text-xs">{t("allergyHitText", { drug: nameOf(h.medicine_id), allergy: lower(h.allergy) })}</span>
          </div>
        ))
      )}
      {checks.interactions.map((i) => {
        const done = acknowledged.includes(i.key)
        return (
          <div
            key={i.key}
            role={error && !done ? "alert" : undefined}
            className={cn("flex flex-col gap-2 rounded-xl border bg-warning-soft p-4 text-warning-soft-foreground", error && !done ? "border-destructive" : "border-warning")}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <Icon name="info-circle" size={20} />
              {t("interaction", { a: x.name(i.a), b: lower(x.name(i.b)), severity: t(`severity.${i.severity}`) })}
            </span>
            <span className="text-xs">{locale === "ar" ? i.text_ar : i.text_en}</span>
            <Button
              data-flow={done ? undefined : "rc-rx-ack"}
              variant="outline"
              size="sm"
              className="self-end bg-card text-foreground"
              onClick={() => onAck(i.key)}
              aria-pressed={done}
              disabled={readOnly || busy}
            >
              <Icon name={done ? "tick-circle" : "add"} size={20} />
              {t(done ? "acked" : "ack")}
            </Button>
            {error && !done && <span className="text-xs text-destructive">{t("ackError")}</span>}
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ medicines */

function MedicineCard({ line, onChange, onRemove, readOnly, invalid, flow }: { line: Line; onChange: (l: Line) => void; onRemove: () => void; readOnly: boolean; invalid: boolean; flow?: string }) {
  const t = useTranslations("records.rx")
  const x = useRxText()
  const [open, setOpen] = React.useState(false)
  const m = line.medicine
  const set = (patch: Partial<Line>) => {
    const next = { ...line, ...patch }
    onChange("qty" in patch ? next : { ...next, qty: qtyFor(next, line.qty) })
  }
  const summary = `${x.dose(m, line.dose)} · ${x.freq(line.frequency)} · ${x.days(line.days)} · ${t("qtyN", { n: line.qty })}`
  const fields = (
    <div className="grid grid-cols-2 gap-3 @xl/rx:grid-cols-4">
      <Field label={t("doseLabel")}>
        {(fp) => (
          <Select value={line.dose} onValueChange={(v) => set({ dose: v as ApiRxDose })} disabled={readOnly}>
            <SelectTrigger {...fp} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RX_DOSES.map((d) => (
                <SelectItem key={d} value={d}>
                  {x.dose(m, d)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("freqLabel")}>
        {(fp) => (
          <Select value={line.frequency} onValueChange={(v) => set({ frequency: v as ApiRxFrequency })} disabled={readOnly}>
            <SelectTrigger
              {...fp}
              className="w-full py-1 text-start leading-tight whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-9 *:data-[slot=select-value]:block *:data-[slot=select-value]:line-clamp-2"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RX_FREQUENCIES.map((f) => (
                <SelectItem key={f} value={f}>
                  {x.freq(f)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("daysLabel")}>
        {(fp) => (
          <Select value={String(line.days)} onValueChange={(v) => set({ days: Number(v) })} disabled={readOnly}>
            <SelectTrigger {...fp} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RX_DAYS.map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {x.days(d)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("qtyLabel")} error={invalid ? t("qtyError") : undefined}>
        <Input inputMode="numeric" dir="ltr" value={line.qty ? String(line.qty) : ""} onChange={(e) => set({ qty: Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0 })} disabled={readOnly} />
      </Field>
    </div>
  )
  return (
    <li data-flow={flow} className="flex flex-col gap-3 rounded-lg border p-3 @xl/rx:p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="health" size={20} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium text-foreground">{x.name(m)}</span>
          <span className="text-xs text-muted-foreground">{x.brand(m)}</span>
        </span>
        {line.isNew && <span className="inline-flex h-[22px] items-center rounded-full bg-accent px-2.5 text-xs text-primary">{t("new")}</span>}
        {!readOnly && (
          <Button variant="ghost" size="icon" className="size-8" onClick={onRemove} aria-label={t("remove", { name: x.name(m) })}>
            <Icon name="trash" size={22} />
          </Button>
        )}
      </div>
      {readOnly ? (
        <p className="text-sm text-foreground">{summary}</p>
      ) : (
        <>
          <div className="hidden @xl/rx:block">{fields}</div>
          <div className="flex flex-col gap-3 @xl/rx:hidden">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className={cn("flex items-center gap-2 rounded-sm text-start text-xs text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", invalid && "text-destructive")}
            >
              <span className="min-w-0 flex-1">{summary}</span>
              <Icon name={open ? "arrow-up-1" : "edit-2"} size={16} className="text-muted-foreground" />
            </button>
            {open && fields}
          </div>
        </>
      )}
    </li>
  )
}

/** Dashed "Add a medicine" opens a search box (generic or brand name, English or Arabic) with the matching medicines from the server. */
function AddMedicine({ have, onAdd }: { have: number[]; onAdd: (m: ApiRxMedicine) => void }) {
  const t = useTranslations("records.rx")
  const x = useRxText()
  const [open, setOpen] = React.useState(false)
  const [q, setQ] = React.useState("")
  const [res, setRes] = React.useState<{ q: string; rows: ApiRxMedicine[] | "error" } | null>(null)
  const term = q.trim()
  React.useEffect(() => {
    if (!open) return
    const ctl = new AbortController()
    const id = setTimeout(() => {
      searchDrugs(term, ctl.signal)
        .then((r) => setRes({ q: term, rows: r.data }))
        .catch((e: unknown) => {
          if (ctl.signal.aborted || authLost(e)) return
          setRes({ q: term, rows: "error" })
        })
    }, SEARCH_WAIT_MS)
    return () => {
      clearTimeout(id)
      ctl.abort()
    }
  }, [open, term])
  if (!open)
    return (
      <button
        type="button"
        data-flow="rc-rx-add"
        onClick={() => setOpen(true)}
        className="flex min-h-11 items-center gap-2 rounded-lg border border-dashed bg-muted px-4 py-2.5 text-start text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Icon name="add" size={18} className="text-primary" />
        {t("add")}
      </button>
    )
  const rows = res && res.rows !== "error" ? res.rows.filter((m) => !have.includes(m.id)) : []
  const waiting = !res || res.q !== term
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed bg-muted p-3">
      <Input
        data-flow="rc-rx-search"
        type="search"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder={t("addPlaceholder")}
        aria-label={t("add")}
        startIcon={<Icon name="search-normal-1" size={18} />}
        end={
          <button type="button" onClick={() => setOpen(false)} aria-label={t("closeSearch")} className="text-muted-foreground hover:text-foreground">
            <Icon name="close" size={16} />
          </button>
        }
      />
      {res?.rows === "error" ? (
        <p role="alert" className="px-1 text-xs text-destructive">
          {t("searchFailed")}
        </p>
      ) : waiting && rows.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">{t("searching")}</p>
      ) : rows.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">{t("noMatch")}</p>
      ) : (
        <ul data-flow="rc-rx-results" className="flex max-h-60 flex-col overflow-y-auto rounded-md border bg-card">
          {rows.map((m) => (
            <li key={m.id} className="border-b last:border-b-0">
              <button
                type="button"
                onClick={() => {
                  onAdd(m)
                  setQ("")
                  setOpen(false)
                }}
                className="flex w-full flex-col px-3 py-2 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted"
              >
                <span className="text-sm text-foreground">{x.name(m)}</span>
                <span className="text-xs text-muted-foreground">{x.brand(m)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ summary */

function Summary({ rx, lines, status }: { rx: ApiRxOpen; lines: Line[]; status: ApiRxStatus }) {
  const t = useTranslations("records.rx")
  const ts = useTranslations("records.status.rx")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const p = rx.patient
  const fresh = lines.filter((l) => l.isNew).length
  const by = rx.prescription.by
  const pharmacy = status === "sent"
  const rows: [string, React.ReactNode][] = [
    [t("sum.patient"), locale === "ar" ? p.name_ar : p.name_en],
    [t("sum.medicines"), lines.length ? t("sum.medicinesValue", { n: lines.length, fresh }) : t("sum.none")],
    [t("sum.valid"), t("days", { n: rx.prescription.valid_days })],
    [t("sum.refills"), rx.prescription.refills ? t("sum.refillsValue", { n: rx.prescription.refills }) : t("sum.noRefills")],
    [
      t("sum.sentBy"),
      <span key="sms" className="flex flex-col gap-0.5">
        {t("sum.sms")}
        <span className="text-xs text-muted-foreground">{tc("thirdParty")}</span>
      </span>,
    ],
    [t("sum.signedBy"), by ? (locale === "ar" ? by.name_ar : by.name_en) : "—"],
  ]
  if (rx.prescription.code) rows.push([t("sum.code"), <Latin key="c">{rx.prescription.code}</Latin>])
  return (
    <section aria-labelledby="rx-sum" data-flow="rc-rx-summary" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rx-sum" className="text-lg font-semibold text-foreground">
          {t("sum.title")}
        </h2>
        <p className="text-xs text-muted-foreground">
          <Latin>{rx.prescription.no}</Latin> · {ts(status).toLocaleLowerCase()}
        </p>
      </header>
      <dl className="flex flex-col">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex items-start gap-3 border-b py-3.5 last:border-b-0">
            <dt className="w-[130px] shrink-0 pt-0.5 text-xs text-muted-foreground">{k}</dt>
            <dd className="min-w-0 flex-1 text-sm text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      {status === "dispensed" ? (
        <Strip tone="success" icon="tick-circle">
          {t("sum.dispensed")}
        </Strip>
      ) : status === "expired" ? (
        <Strip tone="warning" icon="warning-2">
          {t("sum.expired")}
        </Strip>
      ) : pharmacy ? (
        <>
          <Strip tone="info" icon="timer-1">
            {t("sum.waiting")}
          </Strip>
          <Unavailable reason="thirdParty" align="start">
            <span className="block text-xs text-muted-foreground">{t("sum.info")}</span>
          </Unavailable>
        </>
      ) : (
        <Unavailable reason="thirdParty" align="start">
          <Strip tone="info" icon="info-circle">
            {t("sum.info")}
          </Strip>
        </Unavailable>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ PIN */

function SendPinDialog({ onOpenChange, onConfirm, busy, wrong }: { onOpenChange: (open: boolean) => void; onConfirm: (pin: string) => void; busy: boolean; wrong: boolean }) {
  const t = useTranslations("records.rx")
  const ts = useTranslations("records.sign")
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const submit = () => {
    setTried(true)
    if (validPinShape(pin) && !busy) onConfirm(pin)
  }
  const error = tried && !validPinShape(pin) ? ts("pinError") : wrong ? ts("pinWrong") : undefined
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("pinTitle")}
      description={t("pinText")}
      icon="lock"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ts("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="rc-rx-pin-confirm" onClick={submit} disabled={busy}>
          {busy ? t("sending") : t("send")}
        </Button>
      }
    >
      <Field label={ts("pin")} required helper={ts("pinHint", { n: PIN_LENGTH })} error={error}>
        <Input
          data-flow="rc-rx-pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          maxLength={PIN_LENGTH}
          value={pin}
          onChange={(ev) => setPin(ev.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          onKeyDown={(ev) => ev.key === "Enter" && submit()}
          startIcon={<Icon name="lock" size={20} className="text-muted-foreground" />}
          className="tracking-[0.3em]"
        />
      </Field>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ page */

function MobileBar({ back }: { back: string }) {
  const t = useTranslations("records.rx")
  const router = useRouter()
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={back} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={t("mobileTitle")}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            { key: "note", icon: "note-2", label: t("openNote"), onSelect: () => router.push(back) },
            { key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() },
          ],
        ]}
      />
    </div>
  )
}

function Empty({ icon, title, text, actions }: { icon: "health" | "lock" | "warning-2"; title: string; text: string; actions: React.ReactNode }) {
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState icon={icon} title={title} description={text} className="py-16" actions={actions} />
      </div>
    </PageContainer>
  )
}

export function LivePrescriptionPage() {
  const t = useTranslations("records.rx")
  const tn = useTranslations("records.note")
  const params = useSearchParams()
  const visit = params.get("visit") ?? ""
  const no = params.get("no") ?? ""
  const { state, reload } = useRxPage(visit, no)
  const [unlocking, setUnlocking] = React.useState(false)
  const locale = useLocale()
  const back = (
    <Button variant="outline" asChild>
      <Link href={NOTES_HREF}>
        <Icon name="arrow-left" size={16} />
        {t("backToList")}
      </Link>
    </Button>
  )
  if (state.kind === "notFound") return <Empty icon="health" title={t("notFound")} text={t("notFoundText")} actions={back} />
  if (state.kind === "error")
    return (
      <Empty
        icon="warning-2"
        title={tn("live.loadFailed")}
        text={tn("live.loadFailedText")}
        actions={
          <>
            {back}
            <Button onClick={reload}>{tn("live.retry")}</Button>
          </>
        }
      />
    )
  if (state.kind === "loading")
    return (
      <PageContainer>
        <div aria-busy aria-live="polite" className="flex flex-col gap-4">
          <SkeletonCard className="h-24" />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex flex-col gap-4">
              <SkeletonCard className="h-16" />
              <SkeletonCard className="h-64" />
              <SkeletonCard className="h-32" />
            </div>
            <SkeletonCard className="h-72" />
          </div>
        </div>
      </PageContainer>
    )
  const rx = state.rx
  if (rx.restricted) {
    const name = locale === "ar" ? rx.patient.name_ar : rx.patient.name_en
    return (
      <>
        <Empty
          icon="lock"
          title={tn("restrictedTitle")}
          text={tn("restrictedText", { name })}
          actions={
            <>
              {back}
              <Button onClick={() => setUnlocking(true)}>{tn("restrictedOpen")}</Button>
            </>
          }
        />
        {unlocking && <RestrictedFileDialog patient="" live={{ patientId: rx.patient.id, name, vip: true }} onOpenChange={setUnlocking} onGranted={reload} />}
      </>
    )
  }
  return <RxBody key={rx.prescription.no} first={rx} />
}

function RxBody({ first }: { first: ApiRxOpen }) {
  const t = useTranslations("records.rx")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const locale = useLocale()
  const lang: "en" | "ar" = locale === "ar" ? "ar" : "en"
  const [rx, setRx] = React.useState<ApiRxOpen>(first)
  const [form, setForm] = React.useState<Form>(() => formOf(first))
  const [checks, setChecks] = React.useState<ApiRxChecks | null>(first.checks)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [asking, setAsking] = React.useState(false)
  const [wrongPin, setWrongPin] = React.useState(false)
  const [status, setStatus] = React.useState<ApiRxStatus>(first.prescription.status)

  const readOnly = !rx.can.edit || status !== "draft"
  const name = locale === "ar" ? rx.patient.name_ar : rx.patient.name_en
  const back = noteHref(String(rx.note.id))
  const ids = form.lines.map((l) => l.medicine.id)
  const idKey = ids.join(",")

  // The checks run again whenever the set of medicines changes (the first answer came with the page).
  const seen = React.useRef(idKey)
  React.useEffect(() => {
    if (readOnly || seen.current === idKey) return
    seen.current = idKey
    const ctl = new AbortController()
    const id = setTimeout(() => {
      checkPrescription(rx.prescription.no, idKey ? idKey.split(",").map(Number) : [], ctl.signal)
        .then((r) => {
          setChecks(r.data)
          setForm((f) => {
            const valid = new Set(r.data.interactions.map((i) => i.key))
            return { ...f, acknowledged: f.acknowledged.filter((k) => valid.has(k)) }
          })
        })
        .catch(() => undefined)
    }, SEARCH_WAIT_MS)
    return () => {
      clearTimeout(id)
      ctl.abort()
    }
  }, [idKey, readOnly, rx.prescription.no])

  // Once sent, ask for the dispensing status until it is dispensed or has expired.
  React.useEffect(() => {
    if (status !== "sent") return
    const ctl = new AbortController()
    const ask = () =>
      getPrescriptionStatus(rx.prescription.no, ctl.signal)
        .then((r) => setStatus(r.data.status))
        .catch(() => undefined)
    const id = setInterval(ask, STATUS_POLL_MS)
    return () => {
      clearInterval(id)
      ctl.abort()
    }
  }, [status, rx.prescription.no])

  const hits = checks?.allergy ?? []
  const open = checks?.interactions ?? []
  const problems = {
    empty: form.lines.length === 0,
    qty: form.lines.some((l) => !(l.qty > 0)),
    allergy: hits.length > 0,
    unacked: open.filter((i) => !form.acknowledged.includes(i.key)).length,
  }
  const blocked = problems.empty || problems.qty || problems.allergy || problems.unacked > 0

  const setLines = (lines: Line[]) => setForm((f) => ({ ...f, lines }))
  const removeLine = (i: number) => {
    setLines(form.lines.filter((_, j) => j !== i))
    toast.info(t("removedToast"), { description: t("removedToastText") })
  }
  const addLine = (m: ApiRxMedicine) => {
    const line: Line = { medicine: m, dose: "one", frequency: "morning", days: 30, qty: 30, isNew: !rx.current_medicine_ids.includes(m.id) }
    setLines([...form.lines, line])
  }

  const take = (next: ApiRxOpen) => {
    setRx(next)
    setStatus(next.prescription.status)
    setChecks(next.checks)
  }

  /** Store the whole form; the server's copy comes back (the checks and which interactions count as acknowledged). */
  const store = async (f: Form) => {
    const res = await savePrescription(rx.prescription.no, bodyOf(f, lang))
    take(res.data)
    return res
  }

  const saveDraft = async () => {
    if (saving || readOnly) return
    setSaving(true)
    try {
      await store(form)
      toast.success(t("draftToast"), { description: t("draftToastText") })
    } catch (e) {
      if (!authLost(e)) toast.error(t("saveFailed"), { description: t("saveFailedText"), retry: () => void saveDraft() })
    } finally {
      setSaving(false)
    }
  }

  const ack = async (key: string) => {
    if (saving || readOnly) return
    const on = form.acknowledged.includes(key)
    const next: Form = { ...form, acknowledged: on ? form.acknowledged.filter((k) => k !== key) : [...form.acknowledged, key] }
    setForm(next)
    if (on) return
    setSaving(true)
    try {
      const res = await store(next)
      if (res.meta?.advice_added) toast.success(t("adviceToast", { sex: rx.patient.gender === "female" ? "f" : "m" }), { description: t("adviceToastText", { sex: rx.patient.gender === "female" ? "f" : "m" }) })
    } catch (e) {
      setForm(form)
      if (!authLost(e)) toast.error(t("saveFailed"), { description: t("saveFailedText"), retry: () => void ack(key) })
    } finally {
      setSaving(false)
    }
  }

  const send = async (pin?: string) => {
    setTried(true)
    if (blocked || sending || readOnly) return
    if (rx.sign.pin_required && pin === undefined) {
      setWrongPin(false)
      setAsking(true)
      return
    }
    setSending(true)
    try {
      await store(form)
      const res = await sendPrescription(rx.prescription.no, pin === undefined ? {} : { pin })
      take(res.data)
      setForm(formOf(res.data))
      setAsking(false)
      toast.success(t("issuedToast"), { description: t("issuedToastText") })
    } catch (e) {
      if (authLost(e)) return
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.pin) setWrongPin(true)
      else if (e instanceof ApiError && e.status === 409 && !rx.note.signed) {
        setAsking(false)
        toast.warning(t("signFirst"), { description: t("signFirstText") })
      } else if (e instanceof ApiError && e.status === 422) {
        setAsking(false)
        toast.warning(t("failed"), { description: t("failedText") })
      } else {
        setAsking(false)
        toast.error(t("failed"), { description: t("failedText"), retry: () => void send(pin) })
      }
    } finally {
      setSending(false)
    }
  }

  const actions = !readOnly && (
    <>
      <Button variant="outline" onClick={() => void saveDraft()} disabled={saving || sending}>
        {t("save")}
      </Button>
      {rx.can.send && (
        <Button data-flow="rc-rx-send" onClick={() => void send()} disabled={sending || saving}>
          <Icon name="send-2" size={20} />
          {sending ? t("sending") : t("send")}
        </Button>
      )}
    </>
  )

  return (
    <>
      <PageTitle
        title={t("title", { name })}
        crumbs={[
          { label: tn("records"), href: "/records" },
          { label: tt("notes"), href: NOTES_HREF },
        ]}
        back={back}
      />
      <MobileBar back={back} />
      <PageContainer className={cn("@container/rxp", actions && "pb-28 md:pb-6")}>
        <PageHeader actions={actions ? <div className="hidden gap-2 md:flex">{actions}</div> : undefined} />
        <Banner patient={rx.patient} />
        <div className="grid gap-4 @[66rem]/rxp:grid-cols-[minmax(0,1fr)_320px] @[66rem]/rxp:items-start @[66rem]/rxp:gap-6">
          <div className="order-2 flex min-w-0 flex-col gap-4 @[66rem]/rxp:order-1">
            {tried && (problems.empty || problems.qty) && (
              <Strip tone="destructive" icon="warning-2">
                {problems.empty ? t("emptyError") : t("qtyErrorStrip")}
              </Strip>
            )}
            <div data-flow="rc-rx-checks">
              <Checks rx={rx} checks={checks} lines={form.lines} acknowledged={form.acknowledged} onAck={(k) => void ack(k)} error={tried} readOnly={readOnly} busy={saving || sending} />
            </div>
            <section aria-labelledby="rx-meds" className="@container/rx flex flex-col gap-4 rounded-xl border bg-card p-4 @xl/rx:p-6">
              <header className="flex flex-col gap-1">
                <h2 id="rx-meds" className="text-lg font-semibold text-foreground">
                  {t("medicines")}
                </h2>
                <p className="text-xs text-muted-foreground">{t("medicinesText")}</p>
              </header>
              {form.lines.length > 0 && (
                <ul className="flex flex-col gap-3">
                  {form.lines.map((l, i) => (
                    <MedicineCard
                      key={l.medicine.id}
                      line={l}
                      flow={i === form.lines.length - 1 ? "rc-rx-last" : undefined}
                      readOnly={readOnly}
                      invalid={tried && !(l.qty > 0)}
                      onRemove={() => removeLine(i)}
                      onChange={(n) => setLines(form.lines.map((x, j) => (j === i ? n : x)))}
                    />
                  ))}
                </ul>
              )}
              {!readOnly && <AddMedicine have={ids} onAdd={addLine} />}
            </section>
            <section aria-labelledby="rx-note" className="flex flex-col gap-4 rounded-xl border bg-card p-4 @xl/rx:p-6 md:p-6">
              <header className="flex flex-col gap-1">
                <h2 id="rx-note" className="text-lg font-semibold text-foreground">
                  {t("pharmacist")}
                </h2>
                <p className="text-xs text-muted-foreground">{t("optional")}</p>
              </header>
              {readOnly ? (
                <p className="text-sm whitespace-pre-wrap text-foreground">{form.note || "—"}</p>
              ) : (
                <Field label={t("note")}>
                  <Textarea data-flow="rc-rx-note" rows={3} maxLength={1000} value={form.note} onChange={(ev) => setForm((f) => ({ ...f, note: ev.target.value }))} />
                </Field>
              )}
            </section>
          </div>
          <div className="order-1 @[66rem]/rxp:order-2">
            <Summary rx={rx} lines={form.lines} status={status} />
          </div>
        </div>
      </PageContainer>
      {actions && <MobileActionBar>{actions}</MobileActionBar>}
      {asking && <SendPinDialog onOpenChange={setAsking} onConfirm={(pin) => void send(pin)} busy={sending} wrong={wrongPin} />}
    </>
  )
}

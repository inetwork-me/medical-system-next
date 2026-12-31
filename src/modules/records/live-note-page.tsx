"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import {
  ApiError,
  NOTE_FOLLOW_UPS,
  NOTE_OUTCOMES,
  getVisitNote,
  removeNoteDiagnosis,
  saveNoteDraft,
  type ApiNote,
  type ApiNoteFollowUp,
  type ApiNoteOpen,
  type ApiNotePatient,
  type ApiNoteOutcome,
  type NoteDraftInput,
} from "@/lib/api"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { UnsavedDialog, useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { patientHref } from "@/modules/patients/href"
import { useMedicineText } from "@/modules/patients/medicine-text"
import { RestrictedFileDialog } from "./access-dialogs"
import { NOTES_HREF, prescriptionHref } from "./href"
import { LiveAddDiagnosisDialog, LiveAddendumDialog, LiveSignDialog } from "./live-note-page-dialogs"
import { Card, KvList } from "./note-page"
import { InitialsAvatar, Latin, OrderStatusBadge, RxStatusBadge, Strip } from "./parts"
import { vitalTone, type VitalKey } from "./rules"

/*
 * Records > Visit note on the API (REC-07). The same screen as the sample page in note-page.tsx: one request reads the note with its banner,
 * vitals, diagnoses, orders, prescription, addenda, problem list, current medicines and past visits. The author edits text, follow-up,
 * outcome and advice (Save draft sends only what changed), adds and removes diagnoses, signs, and adds addenda to a signed note. What the
 * user may do comes from the server (`can`). The prescription opens its own page (REC-08). Sick leave, referral and medical report belong to pages that are not built yet
 * (REC-10), so their controls are visible, switched off, and say "Not available yet".
 */

const ZONE = "Asia/Riyadh"
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" })
const hm = (iso: string) => clock.format(new Date(iso))
const initialsOf = (name: string) => {
  const w = name.split(/\s+/).filter(Boolean)
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? (w.at(-1)?.[0] ?? "") : ""}`.toUpperCase()
}
const ORDER_STATUS = { done: "done", in_lab: "inLab", booked: "booked" } as const
const followKey = (f: ApiNoteFollowUp) => (f === "as_needed" ? "asNeeded" : f)

type Open = Extract<ApiNote, { restricted: false }>
type Restricted = Extract<ApiNote, { restricted: true }>

/** The editable parts of a draft, as the boxes hold them. */
type Form = { subjective: string; objective: string; advice: string; followUp: ApiNoteFollowUp | ""; outcome: ApiNoteOutcome | "" }
const formOf = (n: ApiNoteOpen): Form => ({ subjective: n.subjective ?? "", objective: n.objective ?? "", advice: n.advice ?? "", followUp: n.follow_up ?? "", outcome: n.outcome ?? "" })
/** Only the fields that differ from what the server holds. */
function changes(n: ApiNoteOpen, f: Form): NoteDraftInput {
  const base = formOf(n)
  const out: NoteDraftInput = {}
  if (f.subjective !== base.subjective) out.subjective = f.subjective
  if (f.objective !== base.objective) out.objective = f.objective
  if (f.advice !== base.advice) out.advice = f.advice
  if (f.followUp !== base.followUp) out.follow_up = f.followUp || null
  if (f.outcome !== base.outcome) out.outcome = f.outcome || null
  return out
}
const textOrNull = (s: string) => (s.trim() === "" ? null : s)

type State = { kind: "loading" } | { kind: "ready"; note: ApiNote } | { kind: "notFound" } | { kind: "error" }

function useNotePage(id: number | null) {
  const [state, setState] = React.useState<{ id: number | null; attempt: number; value: State }>({ id: null, attempt: -1, value: { kind: "loading" } })
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    if (id === null) return
    const ctl = new AbortController()
    getVisitNote(id, ctl.signal)
      .then((res) => setState({ id, attempt, value: { kind: "ready", note: res.data } }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setState({ id, attempt, value: { kind: e instanceof ApiError && (e.status === 404 || e.status === 403) ? "notFound" : "error" } })
      })
    return () => ctl.abort()
  }, [id, attempt])
  const value: State = id === null ? { kind: "notFound" } : state.id === id && state.attempt === attempt ? state.value : { kind: "loading" }
  const replace = (note: ApiNote) => setState({ id, attempt, value: { kind: "ready", note } })
  return { state: value, replace, reload: () => setAttempt((n) => n + 1) }
}

/* ------------------------------------------------------------------ cards */

/** The patient banner (also on the prescription page). */
export function Banner({ patient }: { patient: ApiNotePatient }) {
  const t = useTranslations("records.banner")
  const locale = useLocale()
  const dates = useDates()
  const p = patient
  const pick = (en: string, ar: string | null) => (locale === "ar" && ar ? ar : en)
  const chip = "inline-flex h-[22px] items-center rounded-full px-2.5 text-xs whitespace-nowrap"
  const name = pick(p.name_en, p.name_ar)
  const linked = isModuleEnabled("patients")
  return (
    <section aria-label={t("label")} className="@container/ban rounded-xl border bg-card">
      <div className="flex flex-col gap-3 p-4 @2xl/ban:flex-row @2xl/ban:items-center @2xl/ban:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <InitialsAvatar initials={initialsOf(p.name_en)} size={48} />
          <div className="flex min-w-0 flex-col gap-0.5">
            {linked ? (
              <Link href={patientHref(String(p.id))} className="truncate rounded-sm text-lg font-semibold text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                {name}
              </Link>
            ) : (
              <span className="truncate text-lg font-semibold text-foreground">{name}</span>
            )}
            <span className="text-xs text-muted-foreground">
              {p.age !== null && <>{t("sub", { age: p.age, sex: t(`sex.${p.gender === "female" ? "f" : "m"}`) })} · </>}
              <Latin>{p.mrn}</Latin>
              {p.insurance && (
                <>
                  {" "}
                  · {pick(p.insurance.insurer_en, p.insurance.insurer_ar)}
                  {p.insurance.class_en && <> · {pick(p.insurance.class_en, p.insurance.class_ar)}</>}
                </>
              )}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {p.allergies.map((a) => (
            <span key={a} className={cn(chip, "bg-destructive-soft text-destructive-soft-foreground")}>
              {t("allergy", { name: a })}
            </span>
          ))}
          <Unavailable reason="notAvailable" align="start">
            <span className={cn(chip, "bg-warning-soft text-warning-soft-foreground")}>{t("riskyMedicine")}</span>
          </Unavailable>
          {p.last_visit_on && <span className={cn(chip, "border bg-card text-foreground")}>{t("lastVisit", { date: dates.dayMonth(p.last_visit_on) })}</span>}
        </div>
      </div>
    </section>
  )
}

/** Vitals tiles from nursing; a missing reading shows a dash and no tint. */
function Vitals({ v }: { v: ApiNoteOpen["vitals"] }) {
  const t = useTranslations("records.vitals")
  const locale = useLocale()
  if (!v)
    return (
      <Card title={t("title")} labelledBy="rec-vitals">
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      </Card>
    )
  const bp = v.bp_systolic !== null && v.bp_diastolic !== null ? ([v.bp_systolic, v.bp_diastolic] as [number, number]) : null
  const toneOf = (k: VitalKey) => {
    const known = k === "bp" ? bp !== null : ({ pulse: v.pulse, temp: v.temp_c, spo2: v.spo2, weight: v.weight_kg, bmi: v.bmi } as const)[k] !== null
    if (!known) return undefined
    return vitalTone(k, { bp: bp ?? [0, 0], pulse: v.pulse ?? 0, temp: Number(v.temp_c ?? 0), spo2: v.spo2 ?? 0, weight: Number(v.weight_kg ?? 0), bmi: Number(v.bmi ?? 0) } as Parameters<typeof vitalTone>[1])
  }
  const tiles: [VitalKey, string, string][] = [
    ["bp", bp ? `${bp[0]}/${bp[1]}` : "—", "mmHg"],
    ["pulse", v.pulse === null ? "—" : String(v.pulse), "bpm"],
    ["temp", v.temp_c === null ? "—" : Number(v.temp_c).toFixed(1), "°C"],
    ["spo2", v.spo2 === null ? "—" : String(v.spo2), "%"],
    ["weight", v.weight_kg === null ? "—" : String(Number(v.weight_kg)), "kg"],
    ["bmi", v.bmi === null ? "—" : Number(v.bmi).toFixed(1), ""],
  ]
  const by = v.by ? (locale === "ar" ? v.by.name_ar : v.by.name_en).split(" ")[0] : ""
  return (
    <Card title={t("title")} subtitle={by ? t("by", { name: by, time: hm(v.taken_at) }) : undefined} labelledBy="rec-vitals">
      <div className="@container/vit">
        <dl className="grid grid-cols-3 gap-2 @xl/vit:grid-cols-6">
          {tiles.map(([k, val, unit]) => {
            const tone = toneOf(k)
            return (
              <div
                key={k}
                className={cn(
                  "flex min-w-0 flex-col gap-1 rounded-lg px-3 py-2.5",
                  tone === "destructive" ? "bg-destructive-soft text-destructive-soft-foreground" : tone === "warning" ? "bg-warning-soft text-warning-soft-foreground" : "bg-muted",
                )}
              >
                <dt className={cn("text-xs", !tone && "text-muted-foreground")}>
                  {t(`k.${k}`)}
                  {tone && <span className="sr-only"> · {t(tone === "destructive" ? "high" : "borderline")}</span>}
                </dt>
                <dd dir="ltr" className="flex items-baseline gap-1 rtl:justify-end">
                  <span className={cn("text-lg font-semibold tabular-nums", !tone && "text-foreground")}>{val}</span>
                  {unit && val !== "—" && <span className={cn("text-xs", !tone && "text-muted-foreground")}>{unit}</span>}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    </Card>
  )
}

function TextBlock({ id, title, label, value, onChange, editable, flow }: { id: string; title: string; label: string; value: string; onChange: (v: string) => void; editable: boolean; flow?: string }) {
  return (
    <Card title={title} labelledBy={id}>
      {editable ? (
        <Field label={label}>
          <Textarea data-flow={flow} rows={3} value={value} maxLength={5000} onChange={(e) => onChange(e.target.value)} />
        </Field>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-foreground">{label}</span>
          <p className="text-sm whitespace-pre-wrap text-foreground">{value || "—"}</p>
        </div>
      )}
    </Card>
  )
}

function Diagnoses({ n, editable, onAdd, onChange }: { n: ApiNoteOpen; editable: boolean; onAdd: () => void; onChange: (n: ApiNoteOpen) => void }) {
  const t = useTranslations("records.note")
  const td = useTranslations("records.addDiagnosis")
  const tr = useTranslations("records.removed")
  const locale = useLocale()
  const [busy, setBusy] = React.useState<string | null>(null)
  const remove = async (code: string) => {
    if (busy) return
    setBusy(code)
    try {
      const res = await removeNoteDiagnosis(n.id, code)
      onChange(res.data)
      toast.info(tr("toast"), { description: tr("toastText") })
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast.error(t("live.removeFailed"), { description: t("live.removeFailedText"), retry: () => void remove(code) })
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card
      title={t("diagnoses")}
      subtitle={t("diagnosesText")}
      labelledBy="rec-dx"
      end={
        editable && (
          <Button data-flow="rc-n-add-dx" variant="outline" size="sm" onClick={onAdd}>
            <Icon name="add" size={18} />
            {t("addDiagnosis")}
          </Button>
        )
      }
    >
      {n.diagnoses.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noDiagnoses")}</p>
      ) : (
        <ul className="rounded-lg border">
          {n.diagnoses.map((d) => (
            <li key={d.code} className="flex min-h-12 items-center gap-3 border-b px-3 py-2 last:border-b-0">
              <Latin className="w-16 shrink-0 text-sm text-primary">{d.code}</Latin>
              <span className="min-w-0 flex-1 text-sm text-foreground">{locale === "ar" ? d.name_ar : d.name_en}</span>
              {d.type === "main" && <StatusBadge tone="info">{td("types.main")}</StatusBadge>}
              {d.type === "suspected" && <StatusBadge tone="neutral">{td("types.suspected")}</StatusBadge>}
              {editable && (
                <Button variant="ghost" size="icon" className="size-8" disabled={busy !== null} onClick={() => void remove(d.code)} aria-label={t("removeDiagnosis", { code: d.code })}>
                  <Icon name="trash" size={20} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Opens a page from the note. Unsaved edits are saved before the page changes. */
type Leave = (e: { preventDefault: () => void }, href: string) => void

function Plan({ n, form, set, editable, onLeave }: { n: ApiNoteOpen; form: Form; set: (p: Partial<Form>) => void; editable: boolean; onLeave: Leave }) {
  const t = useTranslations("records.note")
  const tr = useTranslations("patients.ov.rx")
  const { dose, often } = useMedicineText()
  const locale = useLocale()
  const label = "text-xs font-medium text-foreground"
  const rx = n.prescription
  const rxHref = n.visit ? prescriptionHref(n.visit.number, rx?.no ?? undefined) : null
  const pick = (en: string | null, ar: string | null) => (locale === "ar" && ar ? ar : (en ?? ar ?? ""))
  const sep = locale === "ar" ? "، " : ", "
  return (
    <Card title={t("plan")} subtitle={t("planText")} labelledBy="rec-plan">
      <div className="flex flex-col gap-2">
        <span className={label}>{t("orders")}</span>
        {n.orders.length ? (
          <ul className="rounded-lg border">
            {n.orders.map((o) => (
              <li key={`${o.kind}-${o.id}`} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
                <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon name={o.kind === "imaging" ? "gallery" : "glass"} size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm text-foreground">
                    {o.tests
                      .map((x) => pick(x.name_en, x.name_ar))
                      .filter(Boolean)
                      .join(sep) || o.no}
                  </span>
                  <Latin className="text-xs text-muted-foreground">{o.no}</Latin>
                </span>
                <OrderStatusBadge status={ORDER_STATUS[o.status]} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("noOrders")}</p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span className={cn(label, "flex items-center gap-2")}>
          {t("medicines")}
          {rx && <RxStatusBadge status={rx.status} />}
        </span>
        {rx && rx.items.length ? (
          <ul className="rounded-lg border">
            {rx.items.map((m) => (
              <li key={m.id} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
                <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                  <Icon name="health" size={20} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm text-foreground">{pick(m.medicine.name_en, m.medicine.name_ar)}</span>
                  <span className="text-xs text-muted-foreground">
                    {dose(m.medicine.form, m.dose)} · {often(m.frequency)} · {tr("days", { n: m.days })}
                    {m.is_new && <> · {t("new")}</>}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("noMedicines")}</p>
        )}
        {(editable || n.can.addendum) && rxHref && (
          <Button data-flow="rc-n-rx" variant="outline" asChild className="self-start">
            <Link href={rxHref} data-leave="saves" onNavigate={(e) => onLeave(e, rxHref)}>
              <Icon name="health" size={20} />
              {t(!rx ? "addPrescription" : rx.status === "draft" ? "editPrescription" : "openPrescription")}
            </Link>
          </Button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("followUp")}>
          {(fp) =>
            editable ? (
              <Select value={form.followUp} onValueChange={(v) => set({ followUp: v as ApiNoteFollowUp })}>
                <SelectTrigger {...fp} data-flow="rc-n-follow" className="w-full">
                  <SelectValue placeholder={t("pick")} />
                </SelectTrigger>
                <SelectContent>
                  {NOTE_FOLLOW_UPS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {t(`followUps.${followKey(f)}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={fp.id} className="text-sm text-foreground">
                {form.followUp ? t(`followUps.${followKey(form.followUp)}`) : "—"}
              </p>
            )
          }
        </Field>
        <Field label={t("outcome")}>
          {(fp) =>
            editable ? (
              <Select value={form.outcome} onValueChange={(v) => set({ outcome: v as ApiNoteOutcome })}>
                <SelectTrigger {...fp} data-flow="rc-n-outcome" className="w-full">
                  <SelectValue placeholder={t("pick")} />
                </SelectTrigger>
                <SelectContent>
                  {NOTE_OUTCOMES.map((o) => (
                    <SelectItem key={o} value={o}>
                      {t(`outcomes.${o}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={fp.id} className="text-sm text-foreground">
                {form.outcome ? t(`outcomes.${form.outcome}`) : "—"}
              </p>
            )
          }
        </Field>
      </div>
      {editable ? (
        <Field label={t("advice")}>
          <Textarea data-flow="rc-n-advice" rows={3} value={form.advice} maxLength={5000} onChange={(e) => set({ advice: e.target.value })} />
        </Field>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className={label}>{t("advice")}</span>
          <p className="text-sm whitespace-pre-wrap text-foreground">{form.advice || "—"}</p>
        </div>
      )}
    </Card>
  )
}

function Addenda({ n }: { n: ApiNoteOpen }) {
  const t = useTranslations("records.note")
  const ta = useTranslations("records.addendum")
  const locale = useLocale()
  const dates = useDates()
  if (!n.addenda.length) return null
  return (
    <Card title={t("addenda")} labelledBy="rec-addenda">
      <ul className="flex flex-col gap-3">
        {n.addenda.map((a) => (
          <li key={a.id} className="flex flex-col gap-1 rounded-lg border-s-2 border-info bg-info-soft/40 px-3 py-2">
            <span className="text-xs text-muted-foreground">
              {a.by ? (locale === "ar" ? a.by.name_ar : a.by.name_en) : ""} · {dates.dayMonth(a.at)} <span className="tabular-nums">{hm(a.at)}</span> · {ta(`reasons.${a.reason}`)}
            </span>
            <p className="text-sm whitespace-pre-wrap text-foreground">{a.text}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Side: Create for this visit. The prescription opens its page (REC-08); the documents wait for REC-10 and say "Not available yet". */
function CreateCard({ n, onLeave }: { n: ApiNoteOpen; onLeave: Leave }) {
  const t = useTranslations("records.note")
  const rxHref = n.visit ? prescriptionHref(n.visit.number, n.prescription?.no ?? undefined) : null
  const items: ["prescription" | "sickLeave" | "referral" | "report", IconName][] = [
    ...(rxHref ? [] : ([["prescription", "health"]] as ["prescription", IconName][])),
    ["sickLeave", "calendar-edit"],
    ["referral", "arrow-swap-horizontal"],
    ["report", "document-text"],
  ]
  const row = "flex h-12 items-center gap-3 rounded-lg border bg-card px-3 text-start text-sm text-foreground outline-none"
  const chip = (icon: IconName) => (
    <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
      <Icon name={icon} size={18} />
    </span>
  )
  return (
    <Card title={t("create")} labelledBy="rec-create">
      <div className="flex flex-col gap-2">
        {rxHref && (
          <Link href={rxHref} data-leave="saves" onNavigate={(e) => onLeave(e, rxHref)} data-flow="rc-create-prescription" className={cn(row, "hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
            {chip("health")}
            {t("createItems.prescription")}
          </Link>
        )}
        <Unavailable reason="notAvailable" align="start">
          <div className="flex flex-col gap-2">
            {items.map(([k, icon]) => (
              <button key={k} type="button" disabled data-flow={`rc-create-${k}`} className={cn(row, "opacity-60")}>
                {chip(icon)}
                {t(`createItems.${k}`)}
              </button>
            ))}
          </div>
        </Unavailable>
      </div>
    </Card>
  )
}

/** Side: problem list, what the patient already takes, past visits. */
function Side({ n }: { n: ApiNoteOpen }) {
  const t = useTranslations("records.note")
  const { dose, often } = useMedicineText()
  const locale = useLocale()
  const dates = useDates()
  const pick = (en: string | null, ar: string | null) => (locale === "ar" && ar ? ar : (en ?? ar ?? ""))
  return (
    <>
      <Card title={t("problems")} labelledBy="rec-problems">
        {n.problems.length ? (
          <KvList rows={n.problems.map((p) => [pick(p.name_en, p.name_ar), t("live.since", { date: dates.short(p.since) })])} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("noProblems")}</p>
        )}
      </Card>
      <Card title={t("before")} labelledBy="rec-meds">
        {n.medicines_before.length ? (
          <KvList rows={n.medicines_before.map((m) => [pick(m.medicine.name_en, m.medicine.name_ar), `${dose(m.medicine.form, m.dose)} · ${often(m.frequency)}`])} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("noMeds")}</p>
        )}
      </Card>
      <Card title={t("past")} labelledBy="rec-past">
        {n.past_visits.length ? (
          <ul className="flex flex-col gap-3">
            {n.past_visits.map((v) => (
              <li key={v.id} className="flex gap-4 text-xs">
                <span className="w-16 shrink-0 whitespace-nowrap text-muted-foreground">{dates.dayMonth(v.on).replace(/^(\d)\b/, "0$1")}</span>
                <span className="text-foreground">
                  {[v.clinic ? pick(v.clinic.name_en, v.clinic.name_ar) : "", v.diagnosis ? pick(v.diagnosis.name_en, v.diagnosis.name_ar) : ""].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("noPast")}</p>
        )}
      </Card>
    </>
  )
}

/* ------------------------------------------------------------------ page */

function MobileBar({ onAdd, canAdd }: { onAdd: () => void; canAdd: boolean }) {
  const t = useTranslations("records.note")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={NOTES_HREF} aria-label={t("back")}>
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
        groups={[[canAdd && { key: "dx", icon: "add", label: t("addDiagnosis"), onSelect: onAdd }, { key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
      />
    </div>
  )
}

/** The visit note on the API: the note of `?id=`, or its loading, not found, error and restricted states. */
export function LiveVisitNotePage() {
  const t = useTranslations("records.note")
  const raw = useSearchParams().get("id") ?? ""
  const id = /^\d{1,12}$/.test(raw) ? Number(raw) : null
  const { state, replace, reload } = useNotePage(id)
  const back = (
    <Button variant="outline" asChild>
      <Link href={NOTES_HREF}>
        <Icon name="arrow-left" size={16} />
        {t("backToList")}
      </Link>
    </Button>
  )
  if (state.kind === "notFound")
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="note-2" title={t("notFound")} description={t("notFoundText")} className="py-16" actions={back} />
        </div>
      </PageContainer>
    )
  if (state.kind === "error")
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="note-2"
            title={t("live.loadFailed")}
            description={t("live.loadFailedText")}
            className="py-16"
            actions={
              <>
                {back}
                <Button onClick={reload}>{t("live.retry")}</Button>
              </>
            }
          />
        </div>
      </PageContainer>
    )
  if (state.kind === "loading")
    return (
      <PageContainer>
        <div aria-busy aria-live="polite" className="flex flex-col gap-4">
          <SkeletonCard className="h-24" />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px]">
            <div className="flex flex-col gap-4">
              <SkeletonCard className="h-32" />
              <SkeletonCard className="h-40" />
              <SkeletonCard className="h-48" />
              <SkeletonCard className="h-64" />
            </div>
            <div className="flex flex-col gap-4">
              <SkeletonCard className="h-48" />
              <SkeletonCard className="h-40" />
            </div>
          </div>
        </div>
      </PageContainer>
    )
  if (state.note.restricted) return <RestrictedState note={state.note} onGranted={reload} back={back} />
  return <NoteBody key={state.note.id} note={state.note} replace={replace} />
}

function RestrictedState({ note, onGranted, back }: { note: Restricted; onGranted: () => void; back: React.ReactNode }) {
  const t = useTranslations("records.note")
  const locale = useLocale()
  const [unlocking, setUnlocking] = React.useState(false)
  const name = locale === "ar" ? note.patient.name_ar : note.patient.name_en
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="lock"
          title={t("restrictedTitle")}
          description={t("restrictedText", { name })}
          className="py-16"
          actions={
            <>
              {back}
              <Button onClick={() => setUnlocking(true)}>{t("restrictedOpen")}</Button>
            </>
          }
        />
      </div>
      {unlocking && <RestrictedFileDialog patient="" live={{ patientId: note.patient.id, name, vip: true }} onOpenChange={setUnlocking} onGranted={onGranted} />}
    </PageContainer>
  )
}

function NoteBody({ note: n, replace }: { note: Open; replace: (n: ApiNote) => void }) {
  const t = useTranslations("records.note")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const locale = useLocale()
  const dates = useDates()
  const router = useRouter()
  const [form, setForm] = React.useState<Form>(() => formOf(n))
  const [saving, setSaving] = React.useState(false)
  const [signing, setSigning] = React.useState(false)
  const [adding, setAdding] = React.useState(false)
  const [addendum, setAddendum] = React.useState(false)
  const base = formOf(n)
  // A box with only spaces is saved as empty, so it is not an edit of an empty box.
  const edited = (Object.keys(form) as (keyof Form)[]).filter((k) => (textOrNull(form[k]) ?? "") !== base[k]).length
  const dirty = edited > 0
  const guard = useLeaveGuard(dirty)
  const editable = n.can.edit
  const name = locale === "ar" ? n.patient.name_ar : n.patient.name_en
  const signer = n.signed_by ? (locale === "ar" ? n.signed_by.name_ar : n.signed_by.name_en) : ""

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  /** Swap in the server's copy of the note (diagnoses, signature, addenda). */
  const take = (next: ApiNoteOpen) => replace(next)

  /** Saves what changed. Returns whether the draft is now on the server. */
  const save = async (quiet = false): Promise<boolean> => {
    if (saving) return false
    const body = changes(n, form)
    if (Object.keys(body).length === 0) return true
    setSaving(true)
    try {
      await saveNoteDraft(n.id, body)
      replace({ ...n, subjective: textOrNull(form.subjective), objective: textOrNull(form.objective), advice: textOrNull(form.advice), follow_up: form.followUp || null, outcome: form.outcome || null })
      if (!quiet) toast.success(t("savedToast"), { description: t("savedToastText") })
      return true
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        toast.error(t("live.saveFailed"), { description: e instanceof ApiError && e.status === 409 ? t("live.alreadySigned") : t("live.saveFailedText"), retry: () => void save(quiet) })
      return false
    } finally {
      setSaving(false)
    }
  }
  /** Unsaved edits are signed too, so they are saved first. */
  const openSign = async () => {
    if (await save(true)) setSigning(true)
  }
  /** The prescription is another page: unsaved edits are saved first, and a failed save keeps the user here with the error. */
  const leave: Leave = (e, href) => {
    if (!editable || !dirty) return
    e.preventDefault()
    void save(true).then((saved) => {
      if (saved) router.push(href)
    })
  }

  const actions = (
    <>
      {editable && (
        <Button variant="outline" onClick={() => void save()} disabled={saving}>
          {t("save")}
        </Button>
      )}
      {n.can.sign && (
        <Button data-flow="rc-n-sign" onClick={() => void openSign()} disabled={saving}>
          <Icon name="edit-2" size={20} />
          {t("sign")}
        </Button>
      )}
      {n.can.addendum && (
        <Button onClick={() => setAddendum(true)}>
          <Icon name="add" size={20} />
          {t("addAddendum")}
        </Button>
      )}
    </>
  )
  const hasActions = editable || n.can.sign || n.can.addendum

  return (
    <>
      <PageTitle
        title={t("title", { name })}
        crumbs={[
          { label: tn("records"), href: "/records" },
          { label: tt("notes"), href: NOTES_HREF },
        ]}
        back={NOTES_HREF}
      />
      <MobileBar onAdd={() => setAdding(true)} canAdd={editable} />
      <PageContainer className={cn("@container/np", hasActions && "pb-28 md:pb-6")}>
        <PageHeader actions={<div className="hidden gap-2 md:flex">{actions}</div>} />
        <Banner patient={n.patient} />
        {n.signed_at && (
          <Strip tone="success" icon="lock" flow="rc-n-signed">
            {t("signedStrip", { name: signer, date: dates.dayMonth(n.signed_at), time: hm(n.signed_at) })}
            {n.status === "addendum" && <> · {t("withAddenda", { n: n.addenda.length })}</>}
          </Strip>
        )}
        {!n.signed_at && n.status === "overdue" && (
          <Strip tone="destructive" icon="timer-1">
            {t("overdueStrip")}
          </Strip>
        )}
        <div className="grid gap-4 @[66rem]/np:grid-cols-[minmax(0,1fr)_336px] @[66rem]/np:items-start @[66rem]/np:gap-6">
          <div className="flex min-w-0 flex-col gap-4">
            <Vitals v={n.vitals} />
            <TextBlock id="rec-subj" flow="rc-n-complaint" title={t("says")} label={t("complaint")} value={form.subjective} onChange={(v) => set({ subjective: v })} editable={editable} />
            <TextBlock id="rec-obj" title={t("exam")} label={t("findings")} value={form.objective} onChange={(v) => set({ objective: v })} editable={editable} />
            <Diagnoses n={n} editable={editable} onAdd={() => setAdding(true)} onChange={take} />
            <Plan n={n} form={form} set={set} editable={editable} onLeave={leave} />
            <Addenda n={n} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {(editable || n.can.addendum) && <CreateCard n={n} onLeave={leave} />}
            <Side n={n} />
          </div>
        </div>
        <span className="sr-only" aria-live="polite">
          {dirty ? t("unsaved") : ""}
        </span>
      </PageContainer>
      {hasActions && <MobileActionBar>{actions}</MobileActionBar>}
      <UnsavedDialog guard={guard} count={edited} />
      {signing && <LiveSignDialog note={n} onOpenChange={setSigning} onDone={take} />}
      {adding && <LiveAddDiagnosisDialog note={n} onOpenChange={setAdding} onDone={take} />}
      {addendum && <LiveAddendumDialog note={n} onOpenChange={setAddendum} onDone={take} />}
    </>
  )
}

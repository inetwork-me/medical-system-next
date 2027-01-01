"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, createPhysioPlan, type ApiDiagnosis, type ApiPhysioPlanArea, type ApiPhysioPlanInput, type ApiPhysioPlanPatient } from "@/lib/api"
import { moduleById } from "@/config/modules"
import { moduleHome } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { usePlanDiagnoses, usePlanOptions, usePlanPatients, usePlanQuote, type LookupState } from "./new-plan-source"
import { KvRow, Notice, PtCard, ltrRun } from "./parts"

const WEEKS = 4
/** The first visit: its own price, so the price per session counts for the other sessions. */
const ASSESSMENT = "PT-ASSESS"
/** The server takes 20 treatments in one plan. */
const MAX_TREATMENTS = 20
const HOME = "home"
/** The chips in the screen's order: the message key of each area of the API. */
const AREAS = [
  ["ankle", "ankle"],
  ["back_neck", "back"],
  ["shoulder", "shoulder"],
  ["knee", "knee"],
  ["hip", "hip"],
  ["neuro", "neuro"],
  ["pediatric", "peds"],
  ["womens_health", "women"],
] as const satisfies readonly (readonly [ApiPhysioPlanArea, string])[]

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)
/** Whole riyals as they are, anything else with two decimals. */
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** A v4 key; `randomUUID` exists on https and localhost only. */
function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function NewPlanLive() {
  return holdsPermission("physiotherapy.plans.create") ? <Form /> : <NoAccess />
}

function NoAccess() {
  const t = useTranslations("physiotherapy.newPlan")
  const ts = useTranslations("shell")
  const home = moduleHome(moduleById("physiotherapy"))
  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: ts("nav.physiotherapy"), href: home }]} back={home} />
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="lock"
            title={ts("noAccess.actionTitle", { module: ts("nav.physiotherapy"), action: "create" })}
            description={ts("noAccess.text")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={home}>{ts("nav.physiotherapy")}</Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    </>
  )
}

/**
 * Physiotherapy · New plan of care on the real API: the same form as the sample page, opened empty. Patients and diagnoses are searched on the server;
 * treatments and therapists (with their first free time) load once; price and insurer's part come from one quote per change. Create plan saves the plan
 * and books the first two sessions in one go. Home visits stay on the screen, switched off (D49).
 */
function Form() {
  const t = useTranslations("physiotherapy.newPlan")
  const tn = useTranslations("shell.nav")
  const ta = useTranslations("physiotherapy.age")
  const na = useTranslations("common.availability")("notAvailable")
  const locale = useLocale()
  const dates = useDates()
  const router = useRouter()
  const home = moduleHome(moduleById("physiotherapy"))

  const [patient, setPatient] = React.useState<ApiPhysioPlanPatient | null>(null)
  const [area, setArea] = React.useState<ApiPhysioPlanArea>("ankle")
  /** The area's starter treatments show by themselves; these are the changes made by hand. */
  const [added, setAdded] = React.useState<number[]>([])
  const [removed, setRemoved] = React.useState<number[]>([])
  const [perWeek, setPerWeek] = React.useState<"2" | "3">("2")
  const [diagnosis, setDiagnosis] = React.useState<ApiDiagnosis | null>(null)
  const [sport, setSport] = React.useState(false)
  const [goals, setGoals] = React.useState("")
  const [surgery, setSurgery] = React.useState("")
  const [surgeryDate, setSurgeryDate] = React.useState<Date | undefined>()
  const [note, setNote] = React.useState("")
  const [therapist, setTherapist] = React.useState("")
  const [today] = React.useState(() => riyadhToday())
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  /** The key of the last try and what it was sent with: the same plan again keeps its key, a changed one gets a new key. */
  const sent = React.useRef<{ of: string; key: string } | null>(null)

  const [pq, setPq] = React.useState("")
  const [dq, setDq] = React.useState("")
  const patientsFound = usePlanPatients(pq)
  const diagnosesFound = usePlanDiagnoses(dq)
  const options = usePlanOptions()

  const treatments = options.data?.treatments ?? []
  const items = [...treatments.filter((x) => x.is_starter && x.areas.includes(area) && !removed.includes(x.id) && !added.includes(x.id)), ...added.flatMap((id) => treatments.filter((x) => x.id === id))]
  const choices = treatments.filter((x) => x.areas.includes(area) && !items.includes(x))
  const week = perWeek === "3" ? 3 : 2
  const sessions = week * WEEKS
  const perSession = items.some((x) => x.code === ASSESSMENT) ? sessions - 1 : sessions
  const sessionLine = items.some((x) => x.per === "session")
  /** A session treatment of the branch for this area, for the hint that none is picked. */
  const sessionChoice = choices.find((x) => x.per === "session")

  const quote = usePlanQuote(patient?.id ?? null, items.map((x) => x.id), week)
  const sums = quote.quote?.money ?? null
  const payer = quote.known?.payer ?? patient?.payer ?? null
  const conditions = quote.known?.conditions ?? []

  const slots = options.data?.therapists ?? []
  const slot = slots.find((x) => String(x.id) === therapist) ?? slots[0]
  const notDoctor = options.data?.is_doctor === false
  const areaKey = AREAS.find(([a]) => a === area)?.[1] ?? "ankle"
  const samePlan = diagnosis ? patient?.open_plans.find((p) => p.diagnosis_icd10 === diagnosis.code) : undefined

  const errors = { patient: !patient, items: items.length === 0, session: items.length > 0 && !sessionLine, diagnosis: !diagnosis, surgery: !!surgeryDate && !surgery.trim() }
  const valid = !Object.values(errors).some(Boolean)

  const pickArea = (a: ApiPhysioPlanArea) => {
    // Keep what was added by hand; swap the area's starter treatments.
    setArea(a)
    setRemoved([])
  }
  const addItem = (v: string) => {
    const id = Number(v)
    if (items.length >= MAX_TREATMENTS || items.some((x) => x.id === id)) return
    setAdded((s) => [...s, id])
  }
  const removeItem = (id: number) => {
    setAdded((s) => s.filter((x) => x !== id))
    setRemoved((s) => [...s, id])
  }

  const create = () => {
    setTried(true)
    if (!valid || !patient || !diagnosis || !slot || saving) return
    const body: Omit<ApiPhysioPlanInput, "request_key"> = {
      patient_id: patient.id,
      area,
      service_ids: items.map((x) => x.id),
      per_week: week,
      diagnosis_icd10: diagnosis.code,
      is_sport: sport,
      goals: goals.trim() || null,
      surgery: surgery.trim() || null,
      surgery_date: surgeryDate ? isoDay(surgeryDate) : null,
      note: note.trim() || null,
      therapist_id: slot.id,
      date: slot.date,
      start: slot.start,
    }
    const of = JSON.stringify(body)
    if (sent.current?.of !== of) sent.current = { of, key: newKey() }
    setSaving(true)
    createPhysioPlan({ request_key: sent.current.key, ...body }).then(
      (res) => {
        toast.success(t("created"), {
          description: <bdi>{t("createdText", { no: ltrRun(res.data.no), name: named(res.data.therapist, locale), day: `${dates.weekdayShort(slot.date)} ${ltrRun(slot.start)}` })}</bdi>,
        })
        router.push(home)
      },
      (e: unknown) => {
        setSaving(false)
        const code = e instanceof ApiError ? e.code : "server"
        if (code === "slot_taken") {
          if (e instanceof ApiError && e.therapists) options.setTherapists(e.therapists)
          else options.retry()
          toast.warning(t("slotTaken"))
          return
        }
        const text =
          code === "doctor_required"
            ? t("doctorRequired")
            : code === "no_second_time"
              ? t("noSecondTime", { name: named(slot, locale) })
              : code === "not_available"
                ? t("notAvailable")
                : code === "session_line_required"
                  ? t("needSession")
                  : code === "forbidden"
                    ? t("errForbidden")
                    : code === "validation" || code === "not_found"
                      ? t("errCheck")
                      : t("errGeneric")
        if (code === "not_available") options.retry()
        toast.error(t("errTitle"), { description: text, retry: create })
      }
    )
  }

  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link href={home}>{t("cancel")}</Link>
      </Button>
      <Button onClick={create} disabled={saving || !slot || notDoctor}>
        <Icon name="tick-circle" size={24} />
        {t("create")}
      </Button>
    </>
  )

  const ageText = patient?.age_months == null ? null : patient.age_months < 24 ? ta("months", { n: patient.age_months }) : ta("years", { n: Math.floor(patient.age_months / 12) })
  const patientLine = patient
    ? [ageText, patient.mrn, payer ? named(payer, locale) : null, quote.known ? (conditions.length ? conditions.join(locale === "ar" ? "، " : ", ") : t("noConditions")) : null].filter(Boolean).join(" · ")
    : ""

  const emptyFor = (state: LookupState, empty: string) => (state === "loading" ? t("loading") : state === "error" ? t("loadFailed") : empty)
  const retryBtn = (failed: boolean, retry: () => void) =>
    failed ? (
      <Button variant="outline" size="sm" onClick={retry} className="self-start">
        {t("retry")}
      </Button>
    ) : null
  const sar = (n: number | null) => (n === null ? "—" : t("sar", { n: money(n) }))

  const diagnosisRows = diagnosesFound.res?.data ?? []
  const diagnosisList = diagnosis && !diagnosisRows.some((x) => x.code === diagnosis.code) ? [diagnosis, ...diagnosisRows] : diagnosisRows

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("physiotherapy"), href: home }]} back={home} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={home} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
      </div>
      <PageContainer className="max-md:pb-24">
        <ButtonGroup end className="hidden md:flex">
          {actions}
        </ButtonGroup>
        {notDoctor && <Notice tone="warning">{t("doctorRequired")}</Notice>}

        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="xl:order-2">
            <PtCard title={t("summary")} text={t("summaryText", { n: sessions, perWeek: week, weeks: WEEKS })}>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">{t("bring")}</span>
                <ul className="flex flex-col gap-1.5">
                  {[
                    { dot: "bg-amber-400", text: t(sport ? "bringSport" : "bringLoose") },
                    { dot: "bg-violet-400", text: t("bringScans", { area: t(`areaOf.${areaKey}`) }) },
                    { dot: "bg-amber-200", text: t("bringFood") },
                  ].map((x) => (
                    <li key={x.text} className="flex items-start gap-2 text-xs text-foreground">
                      <span aria-hidden className={cn("mt-1 size-2.5 shrink-0 rounded-full", x.dot)} />
                      {x.text}
                    </li>
                  ))}
                </ul>
              </div>
              {sums && items.length > 0 && (
                <dl className="flex flex-col border-t pt-3">
                  <KvRow label={t("program")}>{sar(sums.total_sar)}</KvRow>
                  {payer && sums.covers_sar !== null && <KvRow label={t("covers", { payer: named(payer, locale) })}>{sar(sums.covers_sar)}</KvRow>}
                  <KvRow label={t("pays")}>
                    <span className="font-semibold">{sar(sums.pays_sar)}</span>
                  </KvRow>
                </dl>
              )}
              {quote.failed && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-muted-foreground">{t("loadFailed")}</p>
                  {retryBtn(true, quote.retry)}
                </div>
              )}
              {quote.known?.needs_approval && payer && <Notice tone="warning">{t("needsApproval", { payer: named(payer, locale) })}</Notice>}
              <Notice tone="info">{t("info")}</Notice>
            </PtCard>
          </div>

          <div className="flex min-w-0 flex-col gap-4 md:gap-6 xl:order-1">
            <PtCard title={t("patient")} text={t("patientText")} className="md:p-6">
              {patient ? (
                <div className="flex items-center gap-3 rounded-lg border border-primary bg-accent p-3">
                  <Avatar>
                    <AvatarFallback>{patient.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">{named(patient, locale)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{patientLine}</bdi>
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => {
                      setPatient(null)
                      setPq("")
                    }}
                    aria-label={t("change")}
                  >
                    <Icon name="close-circle" size={24} />
                  </Button>
                </div>
              ) : (
                <>
                  <Field label={t("patient")} required error={tried && errors.patient ? t("needPatient") : undefined} className="*:first:sr-only">
                    {(p) => (
                      <Combobox
                        {...p}
                        options={(patientsFound.res?.data ?? []).map((x) => ({ value: String(x.id), label: `${named(x, locale)} · ${x.mrn}` }))}
                        value=""
                        onChange={(id) => setPatient(patientsFound.res?.data.find((x) => String(x.id) === id) ?? null)}
                        onSearch={setPq}
                        placeholder={t("patientPick")}
                        searchPlaceholder={t("patientSearch")}
                        emptyText={emptyFor(patientsFound.state, t("patientEmpty"))}
                        aria-invalid={(tried && errors.patient) || undefined}
                      />
                    )}
                  </Field>
                  {retryBtn(patientsFound.state === "error", patientsFound.retry)}
                </>
              )}
            </PtCard>

            <PtCard title={t("programTitle")} text={t("programText")} className="md:p-6">
              <Combobox
                options={choices.map((x) => ({ value: String(x.id), label: named(x, locale) }))}
                value=""
                onChange={addItem}
                placeholder={t("search")}
                searchPlaceholder={t("search")}
                emptyText={emptyFor(options.state, t(treatments.length ? "searchEmpty" : "noTreatments"))}
                aria-invalid={(tried && errors.items) || undefined}
              />
              <div className="flex flex-col gap-1.5">
                <span id="pt-area" className="text-xs font-medium text-foreground">
                  {t("areaLabel")}
                </span>
                <div role="group" aria-labelledby="pt-area" className="flex flex-wrap gap-1.5">
                  {AREAS.map(([a, key]) => {
                    const on = a === area
                    return (
                      <button
                        key={a}
                        type="button"
                        aria-pressed={on}
                        onClick={() => pickArea(a)}
                        className={cn(
                          "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {t(`area.${key}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
              {options.state !== "ready" ? (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  {t(options.state === "loading" ? "loading" : "loadFailed")}
                  {options.state === "error" && (
                    <Button variant="outline" size="sm" onClick={options.retry}>
                      {t("retry")}
                    </Button>
                  )}
                </div>
              ) : items.length === 0 ? (
                <p className={cn("rounded-lg border border-dashed p-4 text-center text-xs", tried ? "border-destructive text-destructive" : "text-muted-foreground")}>
                  {t(treatments.length === 0 ? "noTreatments" : tried ? "needItems" : "noItems")}
                </p>
              ) : (
                <ul className="flex flex-col overflow-hidden rounded-lg border">
                  {items.map((x) => (
                    <li key={x.id} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", x.code === ASSESSMENT ? "bg-violet-400" : "bg-amber-400")} />
                      <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                        {named(x, locale)}
                        {x.per === "session" && <span className="ms-1.5 text-xs font-normal text-muted-foreground">{t("perSession", { n: perSession })}</span>}
                      </span>
                      {x.price_sar !== null && <span className="text-xs text-muted-foreground tabular-nums">{t("sar", { n: money(x.price_sar) })}</span>}
                      <Button variant="ghost" size="icon-sm" onClick={() => removeItem(x.id)} aria-label={t("remove", { name: named(x, locale) })}>
                        <Icon name="trash" size={22} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {errors.session && <Notice tone="warning">{sessionChoice ? t("noSessionsName", { name: named(sessionChoice, locale) }) : t("noSessions")}</Notice>}
            </PtCard>

            <PtCard title={t("goalsTitle")} text={t("goalsText")} className="md:p-6">
              <div className="flex flex-col gap-1.5">
                <span id="pt-week" className="text-xs font-medium text-foreground">
                  {t("sessions")}
                </span>
                <Segmented
                  aria-labelledby="pt-week"
                  value={perWeek}
                  onValueChange={setPerWeek}
                  options={[
                    { value: "2", label: t("perWeek", { n: 2 }) },
                    { value: "3", label: t("perWeek", { n: 3 }) },
                  ]}
                />
              </div>
              <Field label={t("diagnosis")} required error={tried && errors.diagnosis ? t("needDiagnosis") : undefined}>
                {(p) => (
                  <Combobox
                    {...p}
                    options={diagnosisList.map((x) => ({ value: x.code, label: `${x.code} · ${named(x, locale)}` }))}
                    value={diagnosis?.code ?? ""}
                    onChange={(code) => setDiagnosis(diagnosisList.find((x) => x.code === code) ?? null)}
                    onSearch={setDq}
                    placeholder={t("diagnosisPick")}
                    searchPlaceholder={t("diagnosisSearch")}
                    emptyText={emptyFor(diagnosesFound.state, t("diagnosisEmpty"))}
                    aria-invalid={(tried && errors.diagnosis) || undefined}
                  />
                )}
              </Field>
              {retryBtn(diagnosesFound.state === "error", diagnosesFound.retry)}
              {samePlan && <Notice tone="warning">{t("samePlan", { no: ltrRun(samePlan.no) })}</Notice>}
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium">{t(sport ? "sportLabel" : "sportOff")}</span>
                  <span className="text-xs text-muted-foreground">{sport ? surgery.trim() || t("sportText") : t("sportOffText")}</span>
                </span>
                <Switch checked={sport} onCheckedChange={setSport} aria-label={t("sportLabel")} />
              </label>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label={t("surgery")} error={tried && errors.surgery ? t("needSurgery") : undefined}>
                  {(p) => <Input {...p} value={surgery} maxLength={160} onChange={(e) => setSurgery(e.target.value)} />}
                </Field>
                <Field label={t("surgeryDate")}>
                  {(p) => <DatePicker {...p} value={surgeryDate} onChange={setSurgeryDate} placeholder={t("surgeryDatePick")} max={new Date(`${today}T00:00:00`)} />}
                </Field>
              </div>
              <Field label={t("goals")}>{(p) => <Textarea {...p} rows={3} maxLength={2000} value={goals} onChange={(e) => setGoals(e.target.value)} />}</Field>
              <Field label={t("note")}>{(p) => <Textarea {...p} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            </PtCard>

            <PtCard title={t("therapist")} text={t("therapistText")} className="md:p-6">
              <div className="-mx-1 overflow-x-auto px-1">
                <Segmented
                  aria-label={t("therapist")}
                  value={slot ? String(slot.id) : ""}
                  onValueChange={setTherapist}
                  className="w-max *:whitespace-nowrap"
                  options={[
                    ...slots.map((x) => ({ value: String(x.id), label: t("free", { name: named(x, locale), day: x.date === today ? t("today") : dates.weekdayShort(x.date), time: ltrRun(x.start) }) })),
                    { value: HOME, label: t("home"), disabled: true, title: na },
                  ]}
                />
              </div>
              <p className="text-xs text-muted-foreground">{`${t("home")} · ${na}`}</p>
              {options.state === "ready" && !slots.length && <Notice tone="warning">{t("noTherapist")}</Notice>}
            </PtCard>
          </div>
        </div>
        <MobileActionBar>{actions}</MobileActionBar>
      </PageContainer>
    </>
  )
}

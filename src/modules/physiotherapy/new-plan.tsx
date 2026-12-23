"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { useHomeVisits } from "@/lib/home-visits"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { allPatients } from "@/modules/patients/data"
import { AREAS, B, PAYER_SHARE, PT_ICD10, PT_NOW, PT_PATIENTS, PT_TODAY, TREATMENTS, addDays, timeOf, type PlanArea } from "./data"
import { PHYSIO_HREF, planHref } from "./href"
import { firstSessions } from "./machine"
import { KvRow, Notice, PtCard, ltrRun } from "./parts"
import { ptCan } from "./roles"
import { addPlan, nextPlanNo, usePlans } from "./store"
import { usePtText } from "./text"
import type { PlanOfCare, PtPatient } from "./types"

/** The referring doctor: the signed-in user (design: Dr. Khaled Mansour). */
const REFERRING_DOCTOR = "mansour"
const WEEKS = 4
/** Each therapist's next free slot (design: Turki · free Sun 10:00, Nora · free Mon 09:00); home visits start Tue 16:00. */
const FREE: { key: string; at: string; home?: boolean }[] = [
  { key: "turki", at: "2026-11-22T10:00" },
  { key: "nora", at: "2026-11-23T09:00" },
  { key: "sami", at: "2026-11-24T16:00", home: true },
]
/** Treatments a new plan starts with, per area (the design's ankle sample: assessment, sessions, balance, taping). */
const STARTER: Record<PlanArea, string[]> = {
  ankle: ["physio-assess", "physio-session", "physio-balance", "physio-taping"],
  back: ["physio-assess", "physio-session", "physio-tens"],
  shoulder: ["physio-assess", "physio-session", "physio-taping"],
  knee: ["physio-assess", "physio-session", "physio-balance"],
  hip: ["physio-assess", "physio-session", "physio-gait"],
  neuro: ["physio-assess", "physio-session", "physio-gait"],
  peds: ["physio-assess", "physio-session", "physio-peds"],
  women: ["physio-assess", "physio-session", "physio-pelvic"],
}
const AREA_ICD: Record<PlanArea, string> = { ankle: "S93.4", back: "M54.5", shoulder: "M75.0", knee: "M17.1", hip: "Z47.89", neuro: "I69.351", peds: "Q68.0", women: "M54.5" }
/** The area as a plan chip (both languages, so the chip follows the language switch). */
const AREA_CHIP: Record<PlanArea, [string, string]> = {
  ankle: ["Ankle & foot", "الكاحل والقدم"],
  back: ["Back & neck", "الظهر والرقبة"],
  shoulder: ["Shoulder", "الكتف"],
  knee: ["Knee", "الركبة"],
  hip: ["Hip", "الورك"],
  neuro: ["Neuro", "الأعصاب"],
  peds: ["Pediatric", "الأطفال"],
  women: ["Women's health", "صحة المرأة"],
}
const fmt = (n: number) => n.toLocaleString("en-US")

type PatientOption = { value: string; label: string; patient: PtPatient; conditions?: string }

/** Patients for a new plan: physiotherapy's own (earlier plans) first, then the core patient files. */
function usePatientOptions(): PatientOption[] {
  const { b } = usePtText()
  const plans = usePlans()
  return React.useMemo(() => {
    const own = new Map<string, PtPatient>()
    for (const p of [...Object.values(PT_PATIENTS), ...plans.map((x) => x.patient)]) if (!own.has(p.mrn)) own.set(p.mrn, p)
    const mine: PatientOption[] = [...own.values()].map((p) => ({ value: `pt:${p.mrn}`, label: `${b(p.name)} · ${p.mrn}`, patient: p }))
    const core: PatientOption[] = allPatients()
      .filter((p) => !own.has(p.mrn))
      .map((p) => ({
        value: `core:${p.id}`,
        label: `${b(p.name)} · ${p.mrn}`,
        patient: { patientId: p.id, initials: p.initials, name: p.name, mrn: p.mrn, sex: p.gender === "female" ? "female" : "male", ageMonths: p.age * 12 },
      }))
    return [...mine, ...core]
  }, [plans, b])
}

/**
 * Physiotherapy · New plan of care: Patient (selected card with ✕, else a search), Program (search treatments, area
 * chips, the picked treatments with price and remove), Goals and details (sessions a week, ICD-10 diagnosis — required,
 * sports injury, goals shown to the patient), Therapist (next free slot, or Home visits while the branch offers them).
 * The summary lists what to bring, the price, the insurer share and what the patient pays — without prices when Billing
 * is off. Create plan books the first 2 sessions and opens the plan ("plan-created" toast).
 */
export function NewPlan() {
  const t = useTranslations("physiotherapy.newPlan")
  const tn = useTranslations("shell.nav")
  const { b, age, staffName } = usePtText()
  const dates = useDates()
  const router = useRouter()
  const patients = usePatientOptions()
  const billing = isModuleEnabled("billing")
  const home = useHomeVisits().enabled

  const [patientKey, setPatientKey] = React.useState(`pt:${PT_PATIENTS.khalid.mrn}`)
  const [area, setArea] = React.useState<PlanArea>("ankle")
  const [codes, setCodes] = React.useState<string[]>(STARTER.ankle)
  const [perWeek, setPerWeek] = React.useState<"2" | "3">("2")
  const [diagnosis, setDiagnosis] = React.useState("S93.4")
  const [sport, setSport] = React.useState(true)
  const [goals, setGoals] = React.useState(() => t("goalsSample"))
  const [therapist, setTherapist] = React.useState("turki")
  const [tried, setTried] = React.useState(false)

  const picked = patients.find((p) => p.value === patientKey)
  const payer = picked?.patient.payer
  const items = codes.map((c) => TREATMENTS.find((x) => x.code === c)!).filter(Boolean)
  const sessions = Number(perWeek) * WEEKS
  const sessionLine = items.find((x) => x.per === "session")
  // The assessment is the first visit; the session price covers the rest. Other treatments are charged once.
  const total = items.reduce((s, x) => s + (x.per === "session" ? x.price * Math.max(0, sessions - 1) : x.price), 0)
  const covers = payer ? Math.round(total * PAYER_SHARE) : 0
  const slots = FREE.filter((x) => !x.home || home)
  const slot = slots.find((x) => x.key === therapist) ?? slots[0]
  const errors = { patient: !picked, items: items.length === 0, diagnosis: !diagnosis }
  const valid = !errors.patient && !errors.items && !errors.diagnosis

  const pickArea = (a: PlanArea) => {
    setArea(a)
    // Keep what was added by hand; swap the area's starter treatments.
    setCodes((s) => [...new Set([...STARTER[a], ...s.filter((c) => !Object.values(STARTER).flat().includes(c))])])
    setDiagnosis(AREA_ICD[a])
  }
  const options = TREATMENTS.filter((x) => (x.area.includes("*") || x.area.includes(area)) && !codes.includes(x.code)).map((x) => ({ value: x.code, label: b(x.name) }))

  const create = () => {
    setTried(true)
    if (!valid || !picked || !slot) return
    const id = nextPlanNo()
    const icd = PT_ICD10.find((x) => x.code === diagnosis)
    const goalList = goals
      .split(/(?<=\.)\s+/)
      .map((g) => g.trim())
      .filter(Boolean)
      .map((g) => B(g, g))
    const plan: PlanOfCare = {
      id,
      patient: picked.patient,
      referral: { doctorId: REFERRING_DOCTOR, clinic: B("Physiotherapy", "العلاج الطبيعي"), diagnosis: icd?.name ?? B(diagnosis, diagnosis), icd: diagnosis },
      therapistId: slot.key,
      type: "clinic",
      program: [icd?.name ?? B(diagnosis, diagnosis), B(...AREA_CHIP[area]), ...(sport ? [B("Sports injury", "إصابة رياضية")] : [])],
      goals: goalList,
      sessionsPlanned: sessions,
      sessionsUsed: 0,
      frequencyPerWeek: Number(perWeek),
      startDate: slot.at.slice(0, 10),
      endDate: addDays(slot.at, WEEKS * 7).slice(0, 10),
      status: "assessment",
      insurer: payer,
      approvedSessions: payer ? sessions : undefined,
      reportEvery: 6,
      lastReportAt: 0,
      progress: "normal",
      nextSession: slot.at,
      createdAt: PT_NOW,
    }
    addPlan(plan, firstSessions(id, slot.key, slot.at, Number(perWeek)))
    toast.success(t("created"), { description: <bdi>{t("createdText", { no: ltrRun(id), name: staffName(slot.key), day: `${dates.weekdayShort(slot.at)} ${timeOf(slot.at)}` })}</bdi> })
    router.push(planHref(id))
  }

  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link href={PHYSIO_HREF}>{t("cancel")}</Link>
      </Button>
      <Button onClick={create} disabled={!ptCan("create")} data-flow="py-np-create">
        <Icon name="tick-circle" size={24} />
        {t("create")}
      </Button>
    </>
  )

  const patientLine = picked ? [age(picked.patient), picked.patient.mrn, payer ? b(payer) : null, picked.conditions ?? t("noConditions")].filter(Boolean).join(" · ") : ""

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} back={PHYSIO_HREF} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={PHYSIO_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
      </div>
      <PageContainer className="max-md:pb-24">
        <ButtonGroup end className="hidden md:flex">
          {actions}
        </ButtonGroup>

        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="xl:order-2">
            <PtCard flow="py-np-summary" title={t("summary")} text={t("summaryText", { n: sessions, perWeek: Number(perWeek), weeks: WEEKS })}>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">{t("bring")}</span>
                <ul className="flex flex-col gap-1.5">
                  {[
                    { dot: "bg-amber-400", text: t(sport ? "bringSport" : "bringLoose") },
                    { dot: "bg-violet-400", text: t("bringScans", { area: t(`areaOf.${area}`) }) },
                    { dot: "bg-amber-200", text: t("bringFood") },
                  ].map((x) => (
                    <li key={x.text} className="flex items-start gap-2 text-xs text-foreground">
                      <span aria-hidden className={cn("mt-1 size-2.5 shrink-0 rounded-full", x.dot)} />
                      {x.text}
                    </li>
                  ))}
                </ul>
              </div>
              {billing && items.length > 0 && (
                <dl className="flex flex-col border-t pt-3">
                  <KvRow label={t("program")}>{t("sar", { n: fmt(total) })}</KvRow>
                  {payer && <KvRow label={t("covers", { payer: b(payer) })}>{t("sar", { n: fmt(covers) })}</KvRow>}
                  <KvRow label={t("pays")}>
                    <span className="font-semibold">{t("sar", { n: fmt(total - covers) })}</span>
                  </KvRow>
                </dl>
              )}
              <Notice tone="info">{t("info")}</Notice>
            </PtCard>
          </div>

          <div className="flex min-w-0 flex-col gap-4 md:gap-6 xl:order-1">
            <PtCard title={t("patient")} text={t("patientText")} className="md:p-6">
              {picked ? (
                <div data-flow="py-np-patient" className="flex items-center gap-3 rounded-lg border border-primary bg-accent p-3">
                  <Avatar>
                    <AvatarFallback>{picked.patient.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">{b(picked.patient.name)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{patientLine}</bdi>
                    </span>
                  </div>
                  <Button variant="ghost" size="icon-sm" onClick={() => setPatientKey("")} aria-label={t("change")}>
                    <Icon name="close-circle" size={24} />
                  </Button>
                </div>
              ) : (
                <Field label={t("patient")} required error={tried && errors.patient ? t("needPatient") : undefined} className="*:first:sr-only">
                  {(p) => (
                    <Combobox
                      {...p}
                      flow="py-np-patient-pick"
                      options={patients.map((x) => ({ value: x.value, label: x.label }))}
                      value={patientKey}
                      onChange={setPatientKey}
                      placeholder={t("patientPick")}
                      searchPlaceholder={t("patientSearch")}
                      emptyText={t("patientEmpty")}
                      aria-invalid={(tried && errors.patient) || undefined}
                    />
                  )}
                </Field>
              )}
            </PtCard>

            <PtCard title={t("programTitle")} text={t("programText")} className="md:p-6">
              <Combobox
                options={options}
                value=""
                onChange={(c) => setCodes((s) => (s.includes(c) ? s : [...s, c]))}
                placeholder={t("search")}
                searchPlaceholder={t("search")}
                emptyText={t("searchEmpty")}
                aria-invalid={(tried && errors.items) || undefined}
              />
              <div className="flex flex-col gap-1.5">
                <span id="pt-area" className="text-xs font-medium text-foreground">
                  {t("areaLabel")}
                </span>
                <div role="group" aria-labelledby="pt-area" data-flow="py-np-area" className="flex flex-wrap gap-1.5">
                  {AREAS.map((a) => {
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
                        {t(`area.${a}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
              {items.length === 0 ? (
                <p className={cn("rounded-lg border border-dashed p-4 text-center text-xs", tried ? "border-destructive text-destructive" : "text-muted-foreground")}>{tried ? t("needItems") : t("noItems")}</p>
              ) : (
                <ul className="flex flex-col overflow-hidden rounded-lg border">
                  {items.map((x) => (
                    <li key={x.code} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", x.code === "physio-assess" ? "bg-violet-400" : "bg-amber-400")} />
                      <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                        {b(x.name)}
                        {x.per === "session" && <span className="ms-1.5 text-xs font-normal text-muted-foreground">{t("perSession", { n: Math.max(0, sessions - 1) })}</span>}
                      </span>
                      {billing && <span className="text-xs text-muted-foreground tabular-nums">{t("sar", { n: fmt(x.price) })}</span>}
                      <Button variant="ghost" size="icon-sm" onClick={() => setCodes((s) => s.filter((c) => c !== x.code))} aria-label={t("remove", { name: b(x.name) })}>
                        <Icon name="trash" size={22} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {!sessionLine && items.length > 0 && <Notice tone="warning">{t("noSessions")}</Notice>}
            </PtCard>

            <PtCard title={t("goalsTitle")} text={t("goalsText")} className="md:p-6">
              <div data-flow="py-np-week" className="flex flex-col gap-1.5">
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
                    flow="py-np-diagnosis"
                    options={PT_ICD10.map((x) => ({ value: x.code, label: `${x.code} · ${b(x.name)}` }))}
                    value={diagnosis}
                    onChange={setDiagnosis}
                    placeholder={t("diagnosisPick")}
                    searchPlaceholder={t("diagnosisSearch")}
                    emptyText={t("diagnosisEmpty")}
                    aria-invalid={(tried && errors.diagnosis) || undefined}
                  />
                )}
              </Field>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium">{t(sport ? "sport" : "sportOff")}</span>
                  <span className="text-xs text-muted-foreground">{t(sport ? "sportText" : "sportOffText")}</span>
                </span>
                <Switch checked={sport} onCheckedChange={setSport} aria-label={t("sportLabel")} />
              </label>
              <Field label={t("goals")}>{(p) => <Textarea {...p} data-flow="py-np-goals" rows={3} value={goals} onChange={(e) => setGoals(e.target.value)} />}</Field>
            </PtCard>

            <PtCard title={t("therapist")} text={t("therapistText")} className="md:p-6">
              <div data-flow="py-np-therapist" className="-mx-1 overflow-x-auto px-1">
                <Segmented
                  aria-label={t("therapist")}
                  value={slot?.key ?? ""}
                  onValueChange={setTherapist}
                  className="w-max *:whitespace-nowrap"
                  options={slots.map((x) => ({
                    value: x.key,
                    label: x.home ? t("home") : t("free", { name: staffName(x.key), day: x.at.slice(0, 10) === PT_TODAY ? t("today") : dates.weekdayShort(x.at), time: timeOf(x.at) }),
                  }))}
                />
              </div>
              {slot?.home && <Notice tone="info">{t("homeNote", { name: staffName(slot.key) })}</Notice>}
            </PtCard>
          </div>
        </div>
        <MobileActionBar>{actions}</MobileActionBar>
      </PageContainer>
    </>
  )
}

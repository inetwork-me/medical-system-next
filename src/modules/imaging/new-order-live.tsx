"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  createImagingOrder,
  searchImagingDiagnoses,
  type ApiDiagnosis,
  type ApiImagingModality,
  type ApiImagingOrderExam,
  type ApiImagingOrderInput,
  type ApiImagingOrderMoney,
  type ApiImagingOrderPatient,
  type ApiImagingOrderWarning,
  type ApiImagingSide,
} from "@/lib/api"
import { moduleById } from "@/config/modules"
import { bi } from "@/lib/mock/bi"
import { isModuleEnabled, moduleHome } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { MODALITY } from "./data"
import { useDiagnosisLookup, useExamLookup, useOrderCheck, usePatientLookup } from "./new-order-source"
import { ImgCard, KvRow, Notice, ltrRun } from "./parts"

const TYPES: ApiImagingModality[] = ["ct", "mr", "xr", "us", "mg", "dx", "fl", "nm"]
const PARTNER = "partner"
/** The server takes 20 rows in one order. */
const MAX_EXAMS = 20

type Line = { key: string; exam: ApiImagingOrderExam; side: ApiImagingSide | null }

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)
/** Whole riyals as they are, anything else with two decimals. */
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })

/** Whether one of the exam's groups takes this age and sex. The server checks it again. */
function fits(exam: ApiImagingOrderExam, patient: ApiImagingOrderPatient) {
  const years = patient.age_months === null ? null : Math.floor(patient.age_months / 12)
  return !exam.groups.length || exam.groups.some((g) => (g.sex === null || g.sex === patient.sex) && (years === null || (years >= g.from_years && (g.to_years === null || years <= g.to_years))))
}

/** A v4 key; `randomUUID` exists on https and localhost only. */
function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function NewScanOrderLive() {
  return holdsPermission("imaging.orders.create") ? <Form /> : <NoAccess />
}

function NoAccess() {
  const t = useTranslations("imaging.newOrder")
  const ts = useTranslations("shell")
  const home = moduleHome(moduleById("imaging"))
  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: ts("nav.imaging"), href: home }]} back={home} />
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="lock"
            title={ts("noAccess.actionTitle", { module: ts("nav.imaging"), action: "create" })}
            description={ts("noAccess.text")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={home}>{ts("nav.imaging")}</Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    </>
  )
}

/**
 * Imaging · New scan order on the real API: patient, exam and diagnosis pickers search the server (20 rows at most). The limits, the insurer's part and
 * the price come from one check per change of patient or exams. Contrast follows the catalog; the scanners show without free times, because the machines
 * are not connected. Create order saves the order for the signed-in doctor.
 */
function Form() {
  const t = useTranslations("imaging.newOrder")
  const tn = useTranslations("shell.nav")
  const ta = useTranslations("imaging.age")
  const locale = useLocale()
  const router = useRouter()
  const home = moduleHome(moduleById("imaging"))

  const [patient, setPatient] = React.useState<ApiImagingOrderPatient | null>(null)
  const [type, setType] = React.useState<ApiImagingModality>("ct")
  const [lines, setLines] = React.useState<Line[]>([])
  const [priority, setPriority] = React.useState<"routine" | "stat">("routine")
  const [diagnosis, setDiagnosis] = React.useState<ApiDiagnosis | null>(null)
  const [note, setNote] = React.useState("")
  const [scanner, setScanner] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  /** The key of the last try and what it was sent with: the same order again keeps its key, a changed one gets a new key. */
  const sent = React.useRef<{ of: string; key: string } | null>(null)

  const [pq, setPq] = React.useState("")
  const [eq, setEq] = React.useState("")
  const [dq, setDq] = React.useState("")
  const patientsFound = usePatientLookup(pq)
  const examsFound = useExamLookup(type, eq)
  const diagnosesFound = useDiagnosisLookup(dq)
  const notDoctor = diagnosesFound.res?.meta?.is_doctor === false
  const order = useOrderCheck(patient?.id ?? null, lines.map((x) => x.exam.id))

  const billing = examsFound.res?.meta.billing ?? isModuleEnabled("billing")
  const checked = new Map((order.check?.exams ?? []).map((x) => [x.exam_id, x]))
  const isFit = (x: ApiImagingOrderExam) => !patient || (checked.get(x.id)?.fits ?? fits(x, patient))

  // The scanners that can do the first exam, else those of the picked type; the partner centre when it takes one of the exams.
  const scanners = examsFound.res?.meta.scanners ?? []
  const first = lines[0]?.exam
  const own = scanners.filter((s) => !s.partner && (first ? first.scanner_ids.includes(s.id) : s.modality === type))
  const partner = scanners.find((s) => s.partner)
  const partnerOn = !!partner && (!lines.length || lines.some((x) => x.exam.to_partner))
  const scannerOptions = [...own.map((s) => ({ value: String(s.id), label: ltrRun(s.code) as React.ReactNode, disabled: false })), { value: PARTNER, label: t("partner"), disabled: !partnerOn }]
  const usable = scannerOptions.filter((o) => !o.disabled)
  const room = usable.some((o) => o.value === scanner) ? scanner : (usable[0]?.value ?? "")
  const roomCode = own.find((s) => String(s.id) === room)?.code ?? null

  const anyContrast = lines.some((x) => x.exam.contrast)
  const needSide = lines.filter((x) => x.exam.has_side && !x.side)
  const unfit = lines.filter((x) => !isFit(x.exam))
  const errors = { patient: !patient, exams: lines.length === 0, diagnosis: !diagnosis }
  const valid = !errors.patient && !errors.exams && !errors.diagnosis && !needSide.length && !unfit.length

  const pickPatient = (id: string) => {
    const p = patientsFound.res?.data.find((x) => String(x.id) === id)
    if (!p) return
    setPatient(p)
    if (p.last_diagnosis && !diagnosis) {
      const code = p.last_diagnosis
      searchImagingDiagnoses(code).then(
        (res) => {
          const hit = res.data.find((d) => d.code === code)
          if (hit) setDiagnosis((cur) => cur ?? hit)
        },
        () => undefined
      )
    }
  }

  /** An exam is added once, or twice when left and right are ordered apart. */
  const canAdd = (x: ApiImagingOrderExam) => {
    const same = lines.filter((l) => l.exam.id === x.id)
    return !same.length || (same.length === 1 && x.has_side && (same[0].side === "left" || same[0].side === "right"))
  }
  const addExam = (id: string) => {
    const x = examsFound.res?.data.find((r) => String(r.id) === id)
    if (!x || !canAdd(x) || lines.length >= MAX_EXAMS) return
    if (patient && !fits(x, patient)) {
      toast.warning(t("notForPatient", { exam: named(x, locale) }))
      return
    }
    const other = lines.find((l) => l.exam.id === x.id)
    setLines([...lines, { key: `${x.id}-${other ? `${other.key}+` : "1"}`, exam: x, side: other ? (other.side === "left" ? "right" : "left") : null }])
  }
  /** Of two rows of one exam, one is left and the other right: changing one changes the other. */
  const setSide = (key: string, side: ApiImagingSide) =>
    setLines((s) => {
      const id = s.find((l) => l.key === key)?.exam.id
      return s.map((l) => (l.key === key ? { ...l, side } : l.exam.id === id ? { ...l, side: side === "left" ? "right" : "left" } : l))
    })

  const create = () => {
    setTried(true)
    if (!valid || !patient || !diagnosis || saving) return
    const body: Omit<ApiImagingOrderInput, "request_key"> = {
      patient_id: patient.id,
      exams: lines.map((x) => ({ exam_id: x.exam.id, side: x.side })),
      priority,
      diagnosis_icd10: diagnosis.code,
      note: note.trim() ? note : null,
      scanner_id: room === PARTNER ? (partner?.id ?? null) : room ? Number(room) : null,
    }
    const of = JSON.stringify(body)
    if (sent.current?.of !== of) sent.current = { of, key: newKey() }
    setSaving(true)
    createImagingOrder({ request_key: sent.current.key, ...body }).then(
      (res) => {
        const o = res.data
        const toPartner = o.exams.every((x) => x.partner)
        const rooms = [...new Set(o.exams.map((x) => (x.partner ? t("partner") : x.scanner ? ltrRun(x.scanner) : null)).filter((x): x is string => x !== null))].join(" · ")
        toast.success(t("created"), { description: <bdi>{t(toPartner ? "createdPartner" : "createdText", { no: ltrRun(o.no), n: o.exams.length, room: rooms })}</bdi> })
        router.push(home)
      },
      (e: unknown) => {
        setSaving(false)
        const code = e instanceof ApiError ? e.code : "server"
        if (code === "doctor_required") {
          // Trying again cannot help, so this one offers no Try again.
          toast.warning(t("errTitle"), { description: t("doctorRequired") })
          return
        }
        const text = code === "forbidden" ? t("errForbidden") : code === "validation" || code === "not_found" ? t("errCheck") : t("errGeneric")
        toast.error(t("errTitle"), { description: text, retry: create })
      }
    )
  }

  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link href={home}>{t("cancel")}</Link>
      </Button>
      <Button onClick={create} disabled={saving || notDoctor}>
        <Icon name="tick-circle" size={24} />
        {t("create")}
      </Button>
    </>
  )

  const ageText = patient?.age_months == null ? null : patient.age_months < 24 ? ta("months", { n: patient.age_months }) : ta("years", { n: Math.floor(patient.age_months / 12) })
  const patientLine = patient ? [ageText, patient.mrn, patient.payer ? named(patient.payer, locale) : null, order.conditions.length ? order.conditions.join(locale === "ar" ? "، " : ", ") : null].filter(Boolean).join(" · ") : ""

  const emptyFor = (state: "loading" | "ready" | "error", empty: string) => (state === "loading" ? t("loading") : state === "error" ? t("loadFailed") : empty)
  const retryBtn = (failed: boolean, retry: () => void) =>
    failed ? (
      <Button variant="outline" size="sm" onClick={retry} className="self-start">
        {t("retry")}
      </Button>
    ) : null
  const warningText = (w: ApiImagingOrderWarning) => (w.kind === "weight" ? t("weightWarn", { n: w.limit_kg }) : w.kind === "repeat" ? t("repeatWarn", { n: w.days_ago, m: w.limit_days }) : t("sedationWarn", { n: w.under_years }))

  const diagnosisRows = diagnosesFound.res?.data ?? []
  const diagnosisList = diagnosis && !diagnosisRows.some((x) => x.code === diagnosis.code) ? [diagnosis, ...diagnosisRows] : diagnosisRows
  const typeName = bi(MODALITY[type].type, locale)

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: home }]} back={home} />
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
            <Summary
              exams={lines.map((x) => x.exam)}
              priority={priority}
              billing={billing}
              money={order.check?.money ?? null}
              contrast={anyContrast}
              child={patient?.age_months != null && patient.age_months < 18 * 12}
              room={room === PARTNER ? PARTNER : roomCode}
              failed={order.failed ? order.retry : null}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-4 md:gap-6 xl:order-1">
            <ImgCard title={t("patient")} text={t("patientText")} className="md:p-6">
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
                  <Button variant="ghost" size="icon-sm" onClick={() => setPatient(null)} aria-label={t("change")}>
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
                        onChange={pickPatient}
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
            </ImgCard>

            <ImgCard title={t("exams")} text={t("examsText")} className="md:p-6">
              <div className="flex flex-col gap-1.5">
                <span id="img-type" className="text-xs font-medium text-foreground">
                  {t("type")}
                </span>
                <div role="group" aria-labelledby="img-type" className="flex flex-wrap gap-1.5">
                  {TYPES.map((m) => {
                    const on = m === type
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setType(m)
                          setEq("")
                        }}
                        className={cn(
                          "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {bi(MODALITY[m].type, locale)}
                      </button>
                    )
                  })}
                </div>
              </div>
              <Combobox
                options={(examsFound.res?.data ?? []).filter((x) => x.modality === type && canAdd(x)).map((x) => ({ value: String(x.id), label: `${named(x, locale)} · ${x.code}` }))}
                value=""
                onChange={addExam}
                onSearch={setEq}
                placeholder={t("examSearch", { type: typeName })}
                searchPlaceholder={t("examSearch", { type: typeName })}
                emptyText={emptyFor(examsFound.state, t("examEmpty"))}
                aria-invalid={(tried && errors.exams) || undefined}
              />
              {retryBtn(examsFound.state === "error", examsFound.retry)}
              {lines.length === 0 ? (
                <p className={cn("rounded-lg border border-dashed p-4 text-center text-xs", tried ? "border-destructive text-destructive" : "text-muted-foreground")}>{tried ? t("needExams") : t("noExams")}</p>
              ) : (
                <ul className="flex flex-col overflow-hidden rounded-lg border">
                  {lines.map((x) => {
                    const name = named(x.exam, locale)
                    const twice = lines.some((y) => y.key !== x.key && y.exam.id === x.exam.id)
                    return (
                      <li key={x.key} className="flex flex-col gap-2 border-b px-3 py-2.5 last:border-b-0">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                            <Icon name="scan" size={18} />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="text-sm font-medium text-foreground">{name}</span>
                            <span className="text-xs text-muted-foreground">
                              <bdi>{`${bi(MODALITY[x.exam.modality].type, locale)} · ${ltrRun(x.exam.code)}`}</bdi>
                            </span>
                          </span>
                          {billing && <span className="text-xs text-muted-foreground tabular-nums">{x.exam.price_sar === null ? "—" : t("sar", { n: money(x.exam.price_sar) })}</span>}
                          <Button variant="ghost" size="icon-sm" onClick={() => setLines((s) => s.filter((l) => l.key !== x.key))} aria-label={t("remove", { exam: name })}>
                            <Icon name="trash" size={22} />
                          </Button>
                        </div>
                        {x.exam.has_side && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span id={`img-side-${x.key}`} className="text-xs font-medium text-foreground">
                              {t("side")}
                            </span>
                            <Segmented
                              size="sm"
                              aria-labelledby={`img-side-${x.key}`}
                              value={x.side ?? ("" as ApiImagingSide)}
                              onValueChange={(side) => setSide(x.key, side)}
                              options={(["left", "right", "both"] as const).map((s) => ({ value: s, label: t(`sideOpt.${s}`), disabled: s === "both" && twice }))}
                            />
                          </div>
                        )}
                        {tried && x.exam.has_side && !x.side && <p className="text-xs text-destructive">{t("needSide", { exam: name })}</p>}
                        {!isFit(x.exam) && <p className="text-xs text-destructive">{t("notForPatient", { exam: name })}</p>}
                        {checked.get(x.exam.id)?.warnings.map((w) => (
                          <p key={w.kind} className="flex items-start gap-1.5 text-xs text-warning-soft-foreground">
                            <Icon name="warning-2" size={16} className="mt-px shrink-0" />
                            {warningText(w)}
                          </p>
                        ))}
                      </li>
                    )
                  })}
                </ul>
              )}
            </ImgCard>

            <ImgCard title={t("clinical")} text={t("clinicalText")} className="md:p-6">
              <div className="flex flex-col gap-1.5">
                <span id="img-priority" className="text-xs font-medium text-foreground">
                  {t("priority")}
                </span>
                <Segmented
                  aria-labelledby="img-priority"
                  value={priority}
                  onValueChange={setPriority}
                  options={[
                    { value: "routine", label: t("routine") },
                    { value: "stat", label: t("stat") },
                  ]}
                />
              </div>
              <Field label={t("diagnosis")} required error={tried && errors.diagnosis ? t("needDiagnosis") : undefined}>
                {(p) => (
                  <Combobox
                    {...p}
                    options={diagnosisList.map((x) => ({ value: x.code, label: `${x.code} · ${named(x, locale)}` }))}
                    value={diagnosis?.code ?? ""}
                    onChange={(code) => setDiagnosis(diagnosisRows.find((x) => x.code === code) ?? diagnosis)}
                    onSearch={setDq}
                    placeholder={t("diagnosisPick")}
                    searchPlaceholder={t("diagnosisSearch")}
                    emptyText={emptyFor(diagnosesFound.state, t("diagnosisEmpty"))}
                    aria-invalid={(tried && errors.diagnosis) || undefined}
                  />
                )}
              </Field>
              {retryBtn(diagnosesFound.state === "error", diagnosesFound.retry)}
              <label className="flex items-center gap-3 rounded-lg border p-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium">{anyContrast ? t("contrastOn") : t("contrastOff")}</span>
                  <span className="text-xs text-muted-foreground">{anyContrast ? t("contrastOnHint") : t("contrastOffHint")}</span>
                </span>
                <Switch checked={anyContrast} disabled aria-label={t("contrastLabel")} />
              </label>
              <Field label={t("note")}>{(p) => <Textarea {...p} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            </ImgCard>

            <ImgCard title={t("scanner")} text={t("scannerText")} className="md:p-6">
              <div className="-mx-1 overflow-x-auto px-1">
                <Segmented aria-label={t("scanner")} value={room} onValueChange={setScanner} options={scannerOptions} className="w-max *:whitespace-nowrap" />
              </div>
              {room === PARTNER && <Notice tone="info">{t("partnerNote")}</Notice>}
            </ImgCard>
          </div>
        </div>
        <MobileActionBar>{actions}</MobileActionBar>
      </PageContainer>
    </>
  )
}

/** Widget / New Scan Order Summary: n exams · priority, prep, price, insurer share, patient pays, info note. The amounts are the server's; "—" until they are known. */
function Summary({
  exams,
  priority,
  billing,
  money: sums,
  contrast,
  child,
  room,
  failed,
}: {
  exams: ApiImagingOrderExam[]
  priority: "routine" | "stat"
  billing: boolean
  money: ApiImagingOrderMoney | null
  contrast: boolean
  child: boolean
  /** Scanner code, the partner centre, or null when nothing can be picked. */
  room: string | null
  failed: (() => void) | null
}) {
  const t = useTranslations("imaging.newOrder")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const prepOf = (x: ApiImagingOrderExam) => (x.prep_tone === "none" ? null : locale === "ar" ? x.prep_ar || x.prep_en : x.prep_en || x.prep_ar)
  const prep = [
    ...new Set([
      contrast ? t("prepContrast") : t("prepPlain"),
      ...exams.map(prepOf).filter((p): p is string => !!p),
      ...(exams.some((x) => x.needs_safety_form) ? [t("prepSafety")] : []),
      ...(child ? [t("prepChild")] : []),
    ]),
  ]
  const sar = (n: number | null | undefined) => (n == null ? "—" : t("sar", { n: money(n) }))
  const payer = sums?.payer ? named(sums.payer, locale) : null
  return (
    <ImgCard title={t("summary")} text={exams.length ? t("summaryText", { n: exams.length, priority: t(priority === "stat" ? "statShort" : "routine") }) : t("summaryEmpty")}>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-foreground">{t("prep")}</span>
        <ul className="flex flex-col gap-1">
          {prep.map((p) => (
            <li key={p} className="flex items-start gap-2 text-xs text-muted-foreground">
              <Icon name="tick-circle" size={16} className="mt-px shrink-0 text-success" />
              {p}
            </li>
          ))}
        </ul>
      </div>
      {billing && exams.length > 0 && (
        <dl className="flex flex-col border-t pt-3">
          <KvRow label={t("price")}>{sar(sums?.total_sar)}</KvRow>
          {payer && <KvRow label={t("covers", { payer })}>{sar(sums?.covers_sar)}</KvRow>}
          <KvRow label={t("pays")}>
            <span className="font-semibold">{sar(sums?.pays_sar)}</span>
          </KvRow>
        </dl>
      )}
      {failed && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{t("loadFailed")}</span>
          <Button variant="outline" size="sm" onClick={failed}>
            {t("retry")}
          </Button>
        </div>
      )}
      {payer && exams.length > 0 && sums?.needs_approval && <Notice tone="warning">{t("needsApproval", { payer })}</Notice>}
      {room !== null && (
        <Notice tone="info">
          {room === PARTNER ? (
            t("infoPartner")
          ) : (
            <span className="flex flex-col gap-0.5">
              <bdi>{t("info", { room: ltrRun(room) })}</bdi>
              <span className="font-medium">{tc("thirdParty")}</span>
            </span>
          )}
        </Notice>
      )}
    </ImgCard>
  )
}

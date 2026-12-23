"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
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
import { allPatients, patientDetails } from "@/modules/patients/data"
import { B, ICD10, IMG_NOW, MODALITY, SCANNER_TODAY, SCANNERS, addMins, scannersFor, timeOf } from "./data"
import { IMAGING_HREF } from "./href"
import { ImgCard, KvRow, Notice, ltrRun } from "./parts"
import { imgCan } from "./roles"
import { addOrder, nextOrderNo, useImagingCatalog, useImagingOrders } from "./store"
import { useImgText } from "./text"
import { MODALITIES, type ImagingExam, type ImagingOrder, type ImgPatient, type Modality, type Priority } from "./types"

/** The ordering doctor: the signed-in user (design sample: Dr. Ahmed Zaki). */
const ORDERING_DOCTOR = "zaki"
/** Insurer share when the patient has a payer (design sample: Bupa covers SAR 1,720 of 2,150). */
const PAYER_SHARE = 0.8
const PARTNER = "PARTNER"

type PatientOption = { value: string; label: string; patient: ImgPatient; diagnosis?: string }

/** Patients to order for: imaging's own (earlier orders) first, then the core patient files. */
function usePatientOptions(): PatientOption[] {
  const { b } = useImgText()
  const orders = useImagingOrders()
  return React.useMemo(() => {
    const seen = new Set<string>()
    const own: PatientOption[] = []
    for (const o of orders) {
      if (seen.has(o.patient.mrn)) continue
      seen.add(o.patient.mrn)
      own.push({ value: `img:${o.patient.mrn}`, label: `${b(o.patient.name)} · ${o.patient.mrn}`, patient: o.patient, diagnosis: o.diagnosisIcd10 })
    }
    const core: PatientOption[] = allPatients()
      .filter((p) => !own.some((x) => x.patient.patientId === p.id || x.patient.mrn === p.mrn))
      .map((p) => ({
        value: `core:${p.id}`,
        label: `${b(p.name)} · ${p.mrn}`,
        patient: { patientId: p.id, initials: p.initials, name: p.name, mrn: p.mrn, sex: p.gender === "female" ? "female" : "male", ageMonths: p.age * 12 },
      }))
    return [...own, ...core]
  }, [orders, b])
}

/**
 * Imaging · New scan order: Patient (selected card with ✕, else a search), Exams (type chips for the 8 modalities,
 * search, the picked exams with price and remove), Clinical details (Routine / STAT · within 1 h, ICD-10 diagnosis —
 * required, plain scan or contrast, note to the radiologist), Scanner (the type's rooms with their next free time, or
 * Partner centre). The summary adds prep, price, insurer share and what the patient pays — without prices when
 * Billing is off for the branch. Create order puts it on the worklist ("order-created" toast).
 */
export function NewScanOrder() {
  const t = useTranslations("imaging.newOrder")
  const tn = useTranslations("shell.nav")
  const { b, age, ar } = useImgText()
  const router = useRouter()
  const patients = usePatientOptions()
  const catalog = useImagingCatalog()
  const billing = isModuleEnabled("billing")

  const [patientKey, setPatientKey] = React.useState("")
  const [type, setType] = React.useState<Modality>("ct")
  const [codes, setCodes] = React.useState<string[]>([])
  const [priority, setPriority] = React.useState<Priority>("routine")
  const [diagnosis, setDiagnosis] = React.useState("")
  const [contrast, setContrast] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [scanner, setScanner] = React.useState("")
  const [tried, setTried] = React.useState(false)

  const picked = patients.find((p) => p.value === patientKey)
  const payer = React.useMemo(() => {
    if (!picked) return undefined
    if (picked.patient.payer) return picked.patient.payer
    const pid = picked.patient.patientId
    const core = pid ? allPatients().find((p) => p.id === pid) : undefined
    const ins = core ? patientDetails(core).insurance : null
    return ins ? { en: ins.en.split(" · ")[0], ar: ins.ar.split(" · ")[0] } : undefined
  }, [picked])

  const exams = codes.map((c) => catalog.find((x) => x.code === c)!).filter(Boolean)
  const firstType = exams[0]?.modality ?? type
  const rooms = scannersFor(firstType)
  const scannerOptions = [...rooms.map((s) => ({ value: s.id, label: t("free", { room: ltrRun(s.id), time: timeOf(SCANNER_TODAY[s.id]?.ends ?? SCANNER_TODAY[s.id]?.next ?? addMins(IMG_NOW, 10)) }) })), { value: PARTNER, label: t("partner") }]
  const room = scannerOptions.some((s) => s.value === scanner) ? scanner : (scannerOptions[0]?.value ?? PARTNER)
  const total = exams.reduce((s, x) => s + x.price, 0)
  const covers = payer ? Math.round(total * PAYER_SHARE) : 0
  const anyContrast = contrast || exams.some((x) => x.contrast)
  const errors = { patient: !picked, exams: exams.length === 0, diagnosis: !diagnosis }
  const valid = !errors.patient && !errors.exams && !errors.diagnosis

  const pickPatient = (v: string) => {
    setPatientKey(v)
    const p = patients.find((x) => x.value === v)
    if (p?.diagnosis && !diagnosis) setDiagnosis(p.diagnosis)
  }
  const addExam = (code: string) => setCodes((s) => (s.includes(code) ? s : [...s, code]))

  const create = () => {
    setTried(true)
    if (!valid || !picked) return
    const id = nextOrderNo()
    const icd = ICD10.find((x) => x.code === diagnosis)
    const examsOut: ImagingExam[] = exams.map((c, i) => {
      // Each exam goes to the picked room when it's the same type, else the first room of its own type (or the partner).
      const own = scannersFor(c.modality)
      const sid = room === PARTNER ? PARTNER : SCANNERS.find((s) => s.id === room)?.modality === c.modality ? room : (own[0]?.id ?? PARTNER)
      return {
        id: `${id}-${String(i + 1).padStart(2, "0")}`,
        catalogId: c.code,
        modality: c.modality,
        bodyPart: c.bodyPart,
        contrast: c.contrast || contrast,
        scannerId: sid,
        status: "ordered",
        dueAt: addMins(IMG_NOW, (priority === "stat" ? c.statReportH : c.routineReportH) * 60),
        series: [],
      }
    })
    const order: ImagingOrder = {
      id,
      patient: { ...picked.patient, payer: payer ?? picked.patient.payer },
      patientId: picked.patient.patientId,
      orderedBy: ORDERING_DOCTOR,
      clinicId: "peds",
      priority,
      exams: examsOut,
      createdAt: IMG_NOW,
      diagnosisIcd10: diagnosis,
      diagnosis: icd?.name,
      note: note.trim() ? B(note.trim(), note.trim()) : undefined,
      events: [{ at: IMG_NOW, kind: "ordered", by: ORDERING_DOCTOR }],
      verifyCode: Math.random().toString(36).slice(2, 8).toUpperCase().replace(/(...)(...)/, "$1-$2"),
    }
    addOrder(order)
    toast.success(t("created"), { description: <bdi>{t(room === PARTNER ? "createdPartner" : "createdText", { no: ltrRun(id), n: exams.length, room: ltrRun(room) })}</bdi> })
    router.push(IMAGING_HREF)
  }

  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link href={IMAGING_HREF}>{t("cancel")}</Link>
      </Button>
      <Button data-flow="im-no-create" onClick={create} disabled={!imgCan("order")}>
        <Icon name="tick-circle" size={24} />
        {t("create")}
      </Button>
    </>
  )

  const patientLine = picked
    ? [age(picked.patient), picked.patient.mrn, payer ? b(payer) : null, picked.patient.conditions ? b(picked.patient.conditions) : null].filter(Boolean).join(" · ")
    : ""
  const typeOptions = catalog.filter((x) => x.active && x.modality === type && !codes.includes(x.code))

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} back={IMAGING_HREF} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={IMAGING_HREF} aria-label={t("back")}>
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
            <Summary exams={exams.map((x) => ({ code: x.code, name: ar ? x.nameAr : x.nameEn, price: x.price, prep: x.prep ? b(x.prep) : null, safety: x.needsSafetyForm }))} priority={priority} total={total} covers={covers} payer={payer ? b(payer) : null} billing={billing} contrast={anyContrast} child={(picked?.patient.ageMonths ?? 240) < 18 * 12} room={room} />
          </div>

          <div className="flex min-w-0 flex-col gap-4 md:gap-6 xl:order-1">
            <ImgCard flow="im-no-patient" title={t("patient")} text={t("patientText")} className="md:p-6">
              {picked ? (
                <div data-flow="im-no-patient-picked" className="flex items-center gap-3 rounded-lg border border-primary bg-accent p-3">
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
                      flow="im-no-patient-pick"
                      options={patients.map((x) => ({ value: x.value, label: x.label }))}
                      value={patientKey}
                      onChange={pickPatient}
                      placeholder={t("patientPick")}
                      searchPlaceholder={t("patientSearch")}
                      emptyText={t("patientEmpty")}
                      aria-invalid={(tried && errors.patient) || undefined}
                    />
                  )}
                </Field>
              )}
            </ImgCard>

            <ImgCard flow="im-no-exams" title={t("exams")} text={t("examsText")} className="md:p-6">
              <div className="flex flex-col gap-1.5">
                <span id="img-type" className="text-xs font-medium text-foreground">
                  {t("type")}
                </span>
                <div role="group" aria-labelledby="img-type" className="flex flex-wrap gap-1.5">
                  {MODALITIES.map((m) => {
                    const on = m === type
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setType(m)}
                        className={cn(
                          "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {b(MODALITY[m].type)}
                      </button>
                    )
                  })}
                </div>
              </div>
              <Combobox
                flow="im-no-exam"
                options={typeOptions.map((x) => ({ value: x.code, label: `${ar ? x.nameAr : x.nameEn} · ${x.code}` }))}
                value=""
                onChange={addExam}
                placeholder={t("examSearch", { type: b(MODALITY[type].type) })}
                searchPlaceholder={t("examSearch", { type: b(MODALITY[type].type) })}
                emptyText={t("examEmpty")}
                aria-invalid={(tried && errors.exams) || undefined}
              />
              {exams.length === 0 ? (
                <p className={cn("rounded-lg border border-dashed p-4 text-center text-xs", tried ? "border-destructive text-destructive" : "text-muted-foreground")}>{tried ? t("needExams") : t("noExams")}</p>
              ) : (
                <ul data-flow="im-no-picked" className="flex flex-col overflow-hidden rounded-lg border">
                  {exams.map((x) => (
                    <li key={x.code} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                        <Icon name="scan" size={18} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-medium text-foreground">{ar ? x.nameAr : x.nameEn}</span>
                        <span className="text-xs text-muted-foreground">
                          <bdi>{`${b(MODALITY[x.modality].type)} · ${ltrRun(x.code)}`}</bdi>
                        </span>
                      </span>
                      {billing && <span className="text-xs text-muted-foreground tabular-nums">{t("sar", { n: x.price })}</span>}
                      <Button variant="ghost" size="icon-sm" onClick={() => setCodes((s) => s.filter((c) => c !== x.code))} aria-label={t("remove", { exam: ar ? x.nameAr : x.nameEn })}>
                        <Icon name="trash" size={22} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </ImgCard>

            <ImgCard title={t("clinical")} text={t("clinicalText")} className="md:p-6">
              <div data-flow="im-no-priority" className="flex flex-col gap-1.5">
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
                    flow="im-no-diagnosis"
                    options={ICD10.map((x) => ({ value: x.code, label: `${x.code} · ${b(x.name)}` }))}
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
                  <span className="text-sm font-medium">{anyContrast ? t("contrastOn") : t("contrastOff")}</span>
                  <span className="text-xs text-muted-foreground">{anyContrast ? t("contrastOnHint") : t("contrastOffHint")}</span>
                </span>
                <Switch checked={anyContrast} onCheckedChange={setContrast} disabled={exams.some((x) => x.contrast)} aria-label={t("contrastLabel")} />
              </label>
              <Field label={t("note")}>{(p) => <Textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            </ImgCard>

            <ImgCard title={t("scanner")} text={t("scannerText")} className="md:p-6">
              <div data-flow="im-no-scanner" className="-mx-1 overflow-x-auto px-1">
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

/** Widget / New Scan Order Summary: n exams · priority, prep, price, insurer share, patient pays, info note. */
function Summary({
  exams,
  priority,
  total,
  covers,
  payer,
  billing,
  contrast,
  child,
  room,
}: {
  exams: { code: string; name: string; price: number; prep: string | null; safety: boolean }[]
  priority: Priority
  total: number
  covers: number
  payer: string | null
  billing: boolean
  contrast: boolean
  child: boolean
  room: string
}) {
  const t = useTranslations("imaging.newOrder")
  const prep = [
    contrast ? t("prepContrast") : t("prepPlain"),
    ...new Set(exams.map((x) => x.prep).filter((p): p is string => !!p && p !== t("prepNone"))),
    ...(exams.some((x) => x.safety) ? [t("prepSafety")] : []),
    ...(child ? [t("prepChild")] : []),
  ]
  return (
    <ImgCard flow="im-no-summary" title={t("summary")} text={exams.length ? t("summaryText", { n: exams.length, priority: t(priority === "stat" ? "statShort" : "routine") }) : t("summaryEmpty")}>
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
          <KvRow label={t("price")}>{t("sar", { n: total })}</KvRow>
          {payer && <KvRow label={t("covers", { payer })}>{t("sar", { n: covers })}</KvRow>}
          <KvRow label={t("pays")}>
            <span className="font-semibold">{t("sar", { n: total - covers })}</span>
          </KvRow>
        </dl>
      )}
      <Notice tone="info">{room === PARTNER ? t("infoPartner") : <bdi>{t("info", { room: ltrRun(room) })}</bdi>}</Notice>
    </ImgCard>
  )
}

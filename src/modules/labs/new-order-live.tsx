"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, createLabOrder, searchDiagnoses, type ApiDiagnosis, type ApiLabOrderPatient, type ApiLabOrderTest, type NewLabOrderInput } from "@/lib/api"
import { Link, useRouter } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Notice } from "@/modules/imaging/parts"
import { TUBES, type CollectionPlace, type Priority } from "./data"
import { MobileBar, Summary, SwitchCard } from "./new-order"
import { totalsOf, tubesOf } from "./new-order-sum"
import { useDiagnosisLookup, useLabPanels, usePatientLookup, useTestLookup } from "./new-order-source"
import { TubeDot, ltrRun, useSoon } from "./parts"
import { LabCard } from "./samples"

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)

/**
 * Lab · New lab order on the real API: patient, test and diagnosis pickers search the server as you type (20 rows at most),
 * the ready panels load once, the summary adds up from the picked tests, Create order saves the order for the signed-in doctor.
 */
export function NewLabOrderLive() {
  const t = useTranslations("labs.newOrder")
  const tn = useTranslations("shell.nav")
  const ta = useTranslations("labs.age")
  const locale = useLocale()
  const router = useRouter()
  const soon = useSoon()
  const canOrder = holdsPermission("lab.orders.create")

  const [patient, setPatient] = React.useState<ApiLabOrderPatient | null>(null)
  const [tests, setTests] = React.useState<ApiLabOrderTest[]>([])
  const [priority, setPriority] = React.useState<Priority>("routine")
  const [diagnosis, setDiagnosis] = React.useState<ApiDiagnosis | null>(null)
  const [fasting, setFasting] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [place, setPlace] = React.useState<CollectionPlace>("room")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  const [pq, setPq] = React.useState("")
  const [tq, setTq] = React.useState("")
  const [dq, setDq] = React.useState("")
  const patientsFound = usePatientLookup(pq)
  const testsFound = useTestLookup(tq)
  const diagnosesFound = useDiagnosisLookup(dq)
  const panels = useLabPanels()
  const notDoctor = panels.isDoctor === false

  const picked = new Set(tests.map((x) => x.id))
  const tubes = React.useMemo(() => tubesOf(tests), [tests])
  const payer = patient?.payer ? named(patient.payer, locale) : null
  const { total, covers } = totalsOf(tests, payer !== null)
  const errors = { patient: !patient, tests: tests.length === 0, diagnosis: !diagnosis }
  const valid = !errors.patient && !errors.tests && !errors.diagnosis

  const pickPatient = (id: string) => {
    const p = patientsFound.rows.find((x) => String(x.id) === id)
    if (!p) return
    setPatient(p)
    if (p.last_diagnosis && !diagnosis) {
      const code = p.last_diagnosis
      searchDiagnoses(code).then(
        (res) => {
          const hit = res.data.find((d) => d.code === code)
          if (hit) setDiagnosis((cur) => cur ?? hit)
        },
        () => undefined
      )
    }
  }
  const addTest = (id: string) => {
    const x = testsFound.rows.find((r) => String(r.id) === id)
    if (x) setTests((s) => (s.some((y) => y.id === x.id) ? s : [...s, x]))
  }
  const removeTest = (id: number) => setTests((s) => s.filter((x) => x.id !== id))
  const togglePanel = (key: string) => {
    const p = panels.panels.find((x) => x.key === key)
    if (!p) return
    if (!p.tests.length) return soon()
    const all = p.tests.every((x) => picked.has(x.id))
    setTests((s) => (all ? s.filter((x) => !p.tests.some((y) => y.id === x.id)) : [...s, ...p.tests.filter((x) => !s.some((y) => y.id === x.id))]))
  }

  const create = () => {
    setTried(true)
    if (!valid || !patient || !diagnosis || saving) return
    const body: NewLabOrderInput = {
      patient_id: patient.id,
      test_ids: tests.map((x) => x.id),
      priority,
      diagnosis_icd10: diagnosis.code,
      fasting,
      note: note.trim() ? note.trim() : null,
      place,
    }
    setSaving(true)
    createLabOrder(body).then(
      (res) => {
        toast.success(t("created"), { description: <bdi>{t(place === "room" ? "createdText" : "createdTextOther", { no: ltrRun(res.data.no), n: res.data.tests_count })}</bdi> })
        router.push("/lab")
      },
      (e: unknown) => {
        setSaving(false)
        const code = e instanceof ApiError ? e.code : "server"
        if (code === "doctor_required") {
          // Trying again cannot help, so this one offers no Try again.
          toast.warning(t("errTitle"), { description: t("errDoctor") })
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
        <Link href="/lab">{t("cancel")}</Link>
      </Button>
      <Button onClick={create} disabled={!canOrder || saving || notDoctor} title={canOrder ? undefined : t("errForbidden")}>
        <Icon name="tick-circle" size={24} />
        {t("create")}
      </Button>
    </>
  )

  const ageText = patient?.age_months == null ? null : patient.age_months < 24 ? ta("months", { n: patient.age_months }) : ta("years", { n: Math.floor(patient.age_months / 12) })
  const patientLine = patient ? [ageText, patient.mrn, payer].filter(Boolean).join(" · ") : ""

  const emptyFor = (state: "loading" | "ready" | "error", empty: string) => (state === "loading" ? t("loading") : state === "error" ? t("loadFailed") : empty)
  const retryBtn = (state: string, retry: () => void) =>
    state === "error" ? (
      <Button variant="outline" size="sm" onClick={retry} className="self-start">
        {t("retry")}
      </Button>
    ) : null

  const diagnosisOptions = React.useMemo(() => {
    const rows = diagnosesFound.rows.map((x) => ({ value: x.code, label: `${x.code} · ${named(x, locale)}` }))
    return diagnosis && !rows.some((r) => r.value === diagnosis.code) ? [{ value: diagnosis.code, label: `${diagnosis.code} · ${named(diagnosis, locale)}` }, ...rows] : rows
  }, [diagnosesFound.rows, diagnosis, locale])

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("lab"), href: "/lab" }]} back="/lab" />
      <MobileBar title={t("title")} />
      <PageContainer className="max-md:pb-24">
        <div className="hidden justify-end gap-2 md:flex">{actions}</div>
        {notDoctor && <Notice tone="warning">{t("errDoctor")}</Notice>}

        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="xl:order-2">
            <Summary tests={tests.map((x) => String(x.id))} tubes={tubes} priority={priority} total={total} covers={covers} payer={payer} place={place} />
          </div>

          <div className="flex min-w-0 flex-col gap-4 md:gap-6 xl:order-1">
            <LabCard title={t("patient")} text={t("patientText")} className="md:p-6">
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
                        options={patientsFound.rows.map((x) => ({ value: String(x.id), label: `${named(x, locale)} · ${x.mrn}` }))}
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
                  {retryBtn(patientsFound.state, patientsFound.retry)}
                </>
              )}
            </LabCard>

            <LabCard title={t("tests")} text={t("testsText")} className="md:p-6">
              <Combobox
                options={testsFound.rows.filter((x) => !picked.has(x.id)).map((x) => ({ value: String(x.id), label: `${named(x, locale)} · ${x.code}` }))}
                value=""
                onChange={addTest}
                onSearch={setTq}
                placeholder={t("testSearch")}
                searchPlaceholder={t("testSearch")}
                emptyText={emptyFor(testsFound.state, t("testEmpty"))}
                aria-invalid={(tried && errors.tests) || undefined}
              />
              {retryBtn(testsFound.state, testsFound.retry)}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">{t("panels")}</span>
                {panels.state === "loading" ? (
                  <span className="text-xs text-muted-foreground">{t("loading")}</span>
                ) : panels.state === "error" ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{t("loadFailed")}</span>
                    <Button variant="outline" size="sm" onClick={panels.retry}>
                      {t("retry")}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {panels.panels.map((p) => {
                      const on = p.tests.length > 0 && p.tests.every((x) => picked.has(x.id))
                      return (
                        <button
                          key={p.key}
                          type="button"
                          aria-pressed={on}
                          onClick={() => togglePanel(p.key)}
                          className={cn(
                            "inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                            on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
                          )}
                        >
                          {named(p, locale)}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              {tests.length === 0 ? (
                <p className={cn("rounded-lg border border-dashed p-4 text-center text-xs", tried ? "border-destructive text-destructive" : "text-muted-foreground")}>
                  {tried ? t("needTests") : t("noTests")}
                </p>
              ) : (
                <ul className="flex flex-col overflow-hidden rounded-lg border">
                  {tests.map((x) => (
                    <li key={x.id} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                      <TubeDot tube={x.tube} size={14} />
                      <span className="sr-only">{TUBES[x.tube].name[locale === "ar" ? "ar" : "en"]}</span>
                      <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{named(x, locale)}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{x.price_sar ? t("sar", { n: x.price_sar }) : t("noPrice")}</span>
                      <Button variant="ghost" size="icon-sm" onClick={() => removeTest(x.id)} aria-label={t("remove", { test: named(x, locale) })}>
                        <Icon name="trash" size={22} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </LabCard>

            <LabCard title={t("clinical")} text={t("clinicalText")} className="md:p-6">
              <div className="flex flex-col gap-1.5">
                <span id="lab-priority" className="text-xs font-medium text-foreground">
                  {t("priority")}
                </span>
                <Segmented
                  aria-labelledby="lab-priority"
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
                    options={diagnosisOptions}
                    value={diagnosis?.code ?? ""}
                    onChange={(code) => setDiagnosis(diagnosesFound.rows.find((x) => x.code === code) ?? diagnosis)}
                    onSearch={setDq}
                    placeholder={t("diagnosisPick")}
                    searchPlaceholder={t("diagnosisSearch")}
                    emptyText={emptyFor(diagnosesFound.state, t("diagnosisEmpty"))}
                    aria-invalid={(tried && errors.diagnosis) || undefined}
                  />
                )}
              </Field>
              {retryBtn(diagnosesFound.state, diagnosesFound.retry)}
              <SwitchCard label={t("fasting")} checked={fasting} onCheckedChange={setFasting} />
              <Field label={t("note")}>{(p) => <Textarea {...p} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            </LabCard>

            <LabCard title={t("collection")} text={t("collectionText")} className="md:p-6">
              <Segmented
                aria-label={t("collection")}
                value={place}
                onValueChange={setPlace}
                options={(["room", "clinic", "home"] as CollectionPlace[]).map((p) => ({ value: p, label: t(`place.${p}`) }))}
              />
            </LabCard>
          </div>
        </div>
        <MobileActionBar>{actions}</MobileActionBar>
      </PageContainer>
    </>
  )
}

"use client"

import * as React from "react"
import { notFound } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, getEyeSummary, type ApiEyeExamRow, type ApiEyeSummary } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useFile } from "../profile/live"
import { specialtyHref, type EyeExam } from "./data"
import { ExamHistory, LatestFindings, MuscleSummary, NineGaze, SimulatorCard, type HistoryRow } from "./eyes-tab"

/**
 * Patients > Patient file > Eyes on the real session (PAT-08): GET /api/patients/{id}/eye-exams, one request for the whole tab.
 * The same cards as the sample tab. The exam workspace is on the API, so the simulator button, the rotate tool and the history eye
 * open it, and Compare opens its page; Patient view, the live 3D view and pictures of the patient's own eyes are not, so they stay visible, switched off and labelled (D49).
 * The history shows Draft or Signed: the exam holds no "improving" or "baseline" mark.
 */
type Got = { key: string; status: "ready" | "forbidden" | "missing" | "error"; res: ApiEyeSummary | null }

function useEyeSummary(id: string, on: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  const key = `${id}|${attempt}`

  React.useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    getEyeSummary(id, ctl.signal).then(
      (res) => setGot({ key, status: "ready", res }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        const code = e instanceof ApiError ? e.status : 0
        setGot({ key, status: code === 403 ? "forbidden" : code === 404 ? "missing" : "error", res: null })
      },
    )
    return () => ctl.abort()
  }, [id, key, on])

  const current = got?.key === key ? got : null
  return { status: current?.status ?? "loading", res: current?.res ?? null, reload: () => setAttempt((n) => n + 1) }
}

/** The caption of an exam: today's exam says so, an older one says first exam or follow-up. */
const kindOf = (e: Pick<ApiEyeExamRow, "date" | "kind">, today: string): EyeExam["kind"] => (e.date === today ? "today" : e.kind)

const doctorOf = (d: ApiEyeExamRow["doctor"]) => ({ en: d.name_en ?? d.name_ar ?? "—", ar: d.name_ar ?? d.name_en ?? "—" })

function toExam(e: NonNullable<ApiEyeSummary["data"]["latest"]>, today: string): EyeExam {
  return {
    id: String(e.id),
    date: e.date,
    doctor: doctorOf(e.doctor),
    status: e.status,
    kind: kindOf(e, today),
    trend: "draft",
    grades: e.grades,
    icd10: e.icd10,
    coverTest: e.cover_test,
    deviation: { near: e.deviation_near, far: e.deviation_far },
    diplopia: e.diplopia,
    headPosture: { kind: e.head_posture_kind, deg: e.head_posture_deg },
    nystagmus: e.nystagmus,
    acuity: { OD: e.visual_acuity_od || "—", OS: e.visual_acuity_os || "—" },
    limited: e.limited_gazes,
    notes: { en: "", ar: "" },
  }
}

const toRow = (e: ApiEyeExamRow, today: string): HistoryRow => ({
  id: String(e.id),
  date: e.date,
  doctor: doctorOf(e.doctor),
  status: e.status,
  kind: kindOf(e, today),
  trend: "draft",
  coverTest: e.cover_test,
  deviation: { near: e.deviation_near },
  worst: e.worst && { key: e.worst.muscle, g: e.worst.grade },
})

export function LiveEyesTab() {
  const file = useFile()
  const t = useTranslations("specialties.eyes")
  const tp = useTranslations("patients.page")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const id = String(file.id)
  const shown = file.specialty_tabs.eyes
  const eyes = useEyeSummary(id, shown)

  if (!shown || eyes.status === "missing") notFound()
  if (eyes.status === "loading") {
    return (
      <div className="flex flex-col gap-4 md:gap-6" role="status" aria-busy="true">
        <Skeleton className="h-72 w-full rounded-xl @min-[45rem]/tab:h-96" />
        <div className="grid gap-4 @min-[45rem]/tab:grid-cols-2 @min-[45rem]/tab:gap-6">
          <Skeleton className="h-72 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }
  if (!eyes.res) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">{eyes.status === "forbidden" ? tp("medical.noAccess") : t("ews.live.loadFailed")}</p>
        {eyes.status !== "forbidden" && (
          <Button variant="outline" size="sm" onClick={eyes.reload}>
            {tryAgain}
          </Button>
        )}
      </div>
    )
  }

  const { data, meta } = eyes.res
  if (!data.latest) {
    return (
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="eye"
          title={t("empty.title")}
          description={t("empty.text")}
          className="py-16"
          actions={
            meta.can.edit && (
              <Button asChild className="max-md:hidden">
                <Link href={specialtyHref.eyeExam(id)}>
                  <Icon name="3d-rotate" size={20} />
                  {t("empty.start")}
                </Link>
              </Button>
            )
          }
        />
      </div>
    )
  }

  const latest = toExam(data.latest, meta.today)
  const name = data.latest.icd10_name
  return (
    <>
      <SimulatorCard id={id} exam={latest} live />
      <div className="grid gap-4 @min-[45rem]/tab:grid-cols-2 @min-[45rem]/tab:gap-6">
        <LatestFindings exam={latest} diagnosis={name ? { en: name.name_en, ar: name.name_ar } : undefined} />
        <MuscleSummary exam={latest} />
      </div>
      <NineGaze exam={latest} live />
      <ExamHistory id={id} exams={data.history.map((e) => toRow(e, meta.today))} total={meta.total} live />
    </>
  )
}

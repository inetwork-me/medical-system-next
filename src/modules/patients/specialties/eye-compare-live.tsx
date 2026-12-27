"use client"

import * as React from "react"
import { notFound } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, getEyeCompare, signEyeExam, type ApiEyeCompare, type ApiEyeCompareExam } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { useIsMobile } from "@/hooks/use-media-query"
import { EmptyState } from "@/components/ds/states"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePatientId } from "../href"
import { isPatientId, pickName, usePatientFile } from "../profile/file-source"
import { specialtyHref } from "./data"
import { LiveEyeActions, OFF_MODES, useHolds, type FinishSource } from "./eye-exam-live"
import { DEFAULT_VIEW, type EyeView } from "./eye-store"
import { EyeCompareBody, EyeCompareWorkspace, NoExams, type CompareExam } from "./eye-ws"
import { WorkspaceNotFound, WorkspaceShell, type WorkspacePatient } from "./workspace"

/**
 * Patients > Eyes > Compare (PWS-07): on the API when the app is signed in for real, on the sample store in the sample build. Two requests
 * per view: the patient file for the bar and the two signed exams. The page saves nothing; Finish exam signs the open draft, as on the
 * Exam page. The view of the 3D pictures is kept on the page only.
 */
export function EyeCompareRoute() {
  const id = usePatientId()
  return useAuthMode() === "api" ? <LiveEyeCompare key={id} id={id} /> : <EyeCompareWorkspace />
}

type Got = { state: "ready" | "forbidden" | "notfound" | "error"; page: ApiEyeCompare | null }

function useEyeCompare(patient: string, allowed: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)

  React.useEffect(() => {
    if (!allowed || !isPatientId(patient)) return
    const ctl = new AbortController()
    getEyeCompare(patient, ctl.signal).then(
      (page) => setGot({ state: "ready", page }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        const status = e instanceof ApiError ? e.status : 0
        setGot({ state: status === 403 ? "forbidden" : status === 404 ? "notfound" : "error", page: null })
      },
    )
    return () => ctl.abort()
  }, [patient, allowed, attempt])

  /** Read again; what is on the screen stays until the answer. */
  const refresh = React.useCallback(() => setAttempt((n) => n + 1), [])
  const reload = React.useCallback(() => {
    setGot(null)
    refresh()
  }, [refresh])

  return { state: !allowed ? ("forbidden" as const) : (got?.state ?? ("loading" as const)), page: got?.page ?? null, reload, refresh }
}

const toExam = (e: ApiEyeCompareExam): CompareExam => ({
  date: e.date,
  grades: e.grades,
  limited: [],
  coverTest: e.cover_test,
  deviation: { near: e.deviation_near },
  diplopia: e.diplopia,
  headPosture: { kind: e.head_posture_kind, deg: e.head_posture_deg },
})

function LiveEyeCompare({ id }: { id: string }) {
  const t = useTranslations("specialties.eyes.ews.live")
  const tl = useTranslations("patients.page.live")
  const tp = useTranslations("patients.page")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const mobile = useIsMobile()
  const allowed = useHolds("records.record.view")
  const { state, file, reload } = usePatientFile(id)
  const compare = useEyeCompare(id, allowed)
  const [view, setView] = React.useState<EyeView>(DEFAULT_VIEW)

  if (!isTabEnabled("patients", "eyes") || (state === "ready" && compare.state === "notfound")) notFound()
  if (state === "notfound" || (state === "ready" && !file)) return <WorkspaceNotFound />

  const patient: WorkspacePatient | null = file && {
    id: String(file.id),
    name: pickName(locale, file.name_en, file.name_ar),
    initials: file.initials,
    age: file.age,
    mrn: file.mrn,
    insurance: file.insurance ? pickName(locale, file.insurance.name_en, file.insurance.name_ar) : null,
  }
  const page = compare.page
  const draft = page?.meta.draft ?? null
  const signedAt = draft ? null : (page?.meta.signed_today_at ?? null)
  const finish: FinishSource | null = page && {
    exam: draft && { icd10: draft.icd10.code, grades: draft.grades },
    signedAt,
    // Finish signs the open draft. With no draft and nothing signed today there is no exam to finish here.
    canSign: page.meta.can.sign && !mobile && (draft !== null || signedAt !== null),
    pinRequired: page.meta.pin_required,
    diagnoses: draft ? [draft.icd10] : [],
    sign: async (pin) => {
      if (!draft) throw new Error("No draft to sign")
      const res = await signEyeExam(id, draft.id, pin)
      compare.refresh()
      return res.data
    },
    reload: compare.reload,
  }

  const message = (title: string, text?: string, onRetry?: () => void) => (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="danger"
        title={title}
        description={text}
        className="py-16"
        actions={
          onRetry && (
            <Button variant="outline" onClick={onRetry}>
              {tryAgain}
            </Button>
          )
        }
      />
    </div>
  )

  return (
    <WorkspaceShell
      kind="eye"
      mode="compare"
      patient={patient}
      back={specialtyHref.eyes(id)}
      offModes={OFF_MODES}
      actions={finish && patient && <LiveEyeActions ws={finish} patientName={patient.name} />}
    >
      {state === "error" || compare.state === "error" ? (
        message(state === "error" ? tl("loadFailedTitle") : t("loadFailed"), tl("loadFailedText"), () => {
          if (state === "error") reload()
          if (compare.state === "error") compare.reload()
        })
      ) : compare.state === "forbidden" ? (
        message(tp("medical.noAccess"))
      ) : !page || !patient ? (
        <Loading />
      ) : !page.data ? (
        <NoExams />
      ) : (
        <EyeCompareBody base={toExam(page.data.baseline)} latest={toExam(page.data.latest)} view={view} setView={(p) => setView((v) => ({ ...v, ...p }))} live />
      )}
    </WorkspaceShell>
  )
}

function Loading() {
  return (
    <div role="status" aria-busy="true" className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="grid gap-4 xl:grid-cols-2">
          <Skeleton className="h-[390px] rounded-[14px] xl:h-[450px]" />
          <Skeleton className="h-[390px] rounded-[14px] xl:h-[450px]" />
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Skeleton className="h-[480px] rounded-xl max-xl:hidden" />
    </div>
  )
}

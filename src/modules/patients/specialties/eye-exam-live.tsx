"use client"

import * as React from "react"
import { notFound, useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, type ApiEyeDiagnosis, type ApiEyeExam, type ApiEyeExamPage } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { PIN_LENGTH, validPinShape } from "@/modules/records/pin"
import { usePatientId } from "../href"
import { pickName, usePatientFile } from "../profile/file-source"
import { MUSCLES, specialtyHref, type EyeExam } from "./data"
import { useEyeExam } from "./eye-exam-source"
import { FinishExamDialog } from "./eye-parts"
import type { EyeView } from "./eye-store"
import { EyeAnatomyBody, EyeAnatomyWorkspace, EyeExamBody, EyeExamWorkspace, NoExams } from "./eye-ws"
import { WorkspaceNotFound, WorkspaceShell, WorkspaceUnavailable, type WorkspacePatient } from "./workspace"

/**
 * Patients > Eyes > Eye movement exam (PWS-05) and Anatomy (PWS-06), two pages on the same exam: on the API when the app is signed in for real, on the sample store in the sample build.
 * Two requests per view: the patient file for the bar and the exams. Patient view is a page of its own that is
 * not on the API yet, so it stays visible, switched off and labelled (D49); the back button goes to the
 * Eyes tab. The API checks every permission again (D2).
 */
export function EyeExamRoute() {
  const id = usePatientId()
  const examId = useSearchParams().get("exam") ?? undefined
  // Another patient or another exam starts from nothing: no change can land on the wrong exam.
  return useAuthMode() === "api" ? <LiveEyeExam key={`${id}:${examId ?? ""}`} id={id} examId={examId} mode="exam" /> : <EyeExamWorkspace />
}

/**
 * Anatomy works on today's exam. The chosen muscle and eye are saved with the exam's next save (D10); they are also in the address, so a
 * reload shows the same muscle when nothing was saved or the exam is signed.
 */
export function EyeAnatomyRoute() {
  const id = usePatientId()
  const params = useSearchParams()
  const muscle = MUSCLES.find((m) => m.key === params.get("muscle"))?.key
  const side = params.get("eye")
  const startView: Partial<EyeView> = { ...(muscle && { muscle }), ...((side === "OD" || side === "OS") && { muscleEye: side }) }
  return useAuthMode() === "api" ? <LiveEyeExam key={id} id={id} mode="anatomy" startView={startView} /> : <EyeAnatomyWorkspace />
}

/** Put the chosen muscle in the address without a request or a new history entry. */
function keepInAddress(view: EyeView) {
  const url = new URL(window.location.href)
  if (view.muscle) url.searchParams.set("muscle", view.muscle)
  url.searchParams.set("eye", view.muscleEye)
  window.history.replaceState(null, "", url)
}

export const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false,
  )

function LiveEyeExam({ id, examId, mode, startView }: { id: string; examId?: string; mode: ApiEyeExamPage; startView?: Partial<EyeView> }) {
  const t = useTranslations("specialties.eyes.ews.live")
  const tl = useTranslations("patients.page.live")
  const tp = useTranslations("patients.page")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const mobile = useIsMobile()
  const allowed = useHolds("records.record.view")
  const { state, file, reload } = usePatientFile(id)

  const onSaveError = React.useCallback(
    (e: unknown, retry: () => void) => {
      const signed = e instanceof ApiError && e.status === 409
      toast.error(t(signed ? "signedElsewhere" : "saveFailed"), { id: "eye-exam-save", description: t(signed ? "signedElsewhereText" : "saveFailedText"), retry })
    },
    [t],
  )
  const ws = useEyeExam({ patient: id, examId, page: mode, startView, mobile, allowed, onSaveError })

  if (!isTabEnabled("patients", "eyes")) notFound()
  if (state === "notfound" || (state === "ready" && !file)) return <WorkspaceNotFound />

  const patient: WorkspacePatient | null = file && {
    id: String(file.id),
    name: pickName(locale, file.name_en, file.name_ar),
    initials: file.initials,
    age: file.age,
    mrn: file.mrn,
    insurance: file.insurance ? pickName(locale, file.insurance.name_en, file.insurance.name_ar) : null,
  }
  const failed = state === "error" || ws.state === "error"
  // Anatomy studies an exam of the file; the first exam is started on the Exam page.
  const exam = mode === "anatomy" && !ws.hasExams ? null : ws.exam
  const message = (title: string, text: string | undefined, onRetry?: () => void) => (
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
    <WorkspaceShell kind="eye" mode={mode} patient={patient} back={specialtyHref.eyes(id)} actions={exam && patient && <LiveEyeActions ws={ws} patientName={patient.name} />}>
      {failed ? (
        message(state === "error" ? tl("loadFailedTitle") : t("loadFailed"), tl("loadFailedText"), () => {
          if (state === "error") reload()
          if (ws.state === "error") ws.reload()
        })
      ) : ws.state === "forbidden" ? (
        message(tp("medical.noAccess"), undefined)
      ) : ws.state === "notfound" ? (
        message(t("examNotFound"), t("examNotFoundText"))
      ) : ws.state === "loading" || !patient ? (
        <Loading mode={mode} />
      ) : !exam ? (
        <NoExams />
      ) : mode === "anatomy" ? (
        <EyeAnatomyBody
          id={id}
          exam={exam}
          patch={ws.patch}
          view={ws.view}
          setView={(p) => {
            ws.setView(p)
            keepInAddress({ ...ws.view, ...p })
          }}
          mobile={mobile}
          readOnly={ws.readOnly}
          live
        />
      ) : (
        <EyeExamBody
          exam={exam}
          patch={ws.patch}
          view={ws.view}
          setView={ws.setView}
          mobile={mobile}
          readOnly={ws.readOnly}
          diagnoses={ws.diagnoses.map((d) => ({ code: d.code, name: { en: d.name_en, ar: d.name_ar } }))}
        />
      )}
    </WorkspaceShell>
  )
}

function Loading({ mode }: { mode: ApiEyeExamPage }) {
  if (mode === "anatomy")
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-4 xl:grid xl:h-[calc(100svh-6rem)] xl:min-h-[640px] xl:grid-cols-[360px_minmax(0,1fr)_340px]">
        <Skeleton className="h-[300px] rounded-[14px] md:h-[420px] xl:order-2 xl:h-full" />
        <div className="grid items-start gap-4 md:grid-cols-2 xl:contents">
          <Skeleton className="h-80 rounded-xl xl:order-3" />
          <Skeleton className="h-[480px] rounded-xl xl:order-1" />
        </div>
      </div>
    )
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4 xl:grid xl:h-[calc(100svh-6rem)] xl:min-h-[640px] xl:grid-cols-[300px_minmax(0,1fr)_360px]">
      <Skeleton className="order-2 h-80 rounded-xl xl:order-1 xl:h-full" />
      <Skeleton className="order-1 h-[300px] rounded-[14px] md:h-[420px] xl:order-2 xl:h-full" />
      <Skeleton className="order-3 h-80 rounded-xl xl:h-full" />
    </div>
  )
}

/** The exam that Finish signs. */
export type FinishSource = {
  exam: Pick<EyeExam, "icd10" | "grades"> | null
  signedAt: string | null
  canSign: boolean
  pinRequired: boolean
  diagnoses: ApiEyeDiagnosis[]
  sign: (pin?: string) => Promise<ApiEyeExam>
  reload: () => void
}

/** Patient view (not connected yet) and Finish exam, or "Signed" once the exam is signed. Finish shows to a signer only. */
export function LiveEyeActions({ ws, patientName }: { ws: FinishSource; patientName: string }) {
  const t = useTranslations("specialties.eyes.ews")
  const ta = useTranslations("common.availability")
  const dates = useDates()
  const [open, setOpen] = React.useState(false)
  const signedAt = ws.signedAt
  return (
    <>
      <WorkspaceUnavailable className="flex-col items-center gap-0.5">
        <Button variant="outline" size="icon" disabled aria-label={t("patientView")} className="xl:hidden">
          <Icon name="presention-chart" size={20} />
        </Button>
        <Button variant="outline" disabled className="max-xl:hidden">
          <Icon name="presention-chart" size={20} />
          {t("patientView")}
        </Button>
        <span className="text-xs leading-none whitespace-nowrap text-muted-foreground max-md:sr-only">{ta("notAvailable")}</span>
      </WorkspaceUnavailable>
      {ws.canSign && (
        <Button onClick={() => setOpen(true)} disabled={!!signedAt} title={signedAt ? t("dlg.signed", { date: dates.short(signedAt) }) : undefined}>
          <Icon name="tick-circle" size={20} />
          <span className="xl:hidden">{signedAt ? t("dlg.signed", { date: "" }).trim() : t("finishShort")}</span>
          <span className="max-xl:hidden">{signedAt ? t("dlg.signed", { date: dates.short(signedAt) }) : t("finish")}</span>
        </Button>
      )}
      {open && <LiveFinishDialog ws={ws} patientName={patientName} onClose={() => setOpen(false)} />}
    </>
  )
}

function LiveFinishDialog({ ws, patientName, onClose }: { ws: FinishSource; patientName: string; onClose: () => void }) {
  const t = useTranslations("specialties.eyes.ews")
  const ts = useTranslations("records.sign")
  const locale = useLocale()
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [wrong, setWrong] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const exam = ws.exam
  if (!exam) return null

  const diagnosis = ws.diagnoses.find((d) => d.code === exam.icd10)
  const pinError = tried && !validPinShape(pin) ? ts("pinError") : wrong ? ts("pinWrong") : undefined

  const confirm = async () => {
    setTried(true)
    setWrong(false)
    if (busy || (ws.pinRequired && !validPinShape(pin))) return
    setBusy(true)
    try {
      const signed = await ws.sign(ws.pinRequired ? pin : undefined)
      onClose()
      toast.success(t("dlg.savedTitle"), { description: signed.visit_id === null ? t("live.savedNoVisit") : t("dlg.savedText") })
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.pin) {
        setWrong(true)
        setPin("")
        setTried(false)
      } else if (e instanceof ApiError && e.status === 409) {
        onClose()
        toast.error(t("live.signedElsewhere"), { id: "eye-exam-save", description: t("live.signedElsewhereText"), retry: ws.reload })
      } else {
        toast.error(t("live.signFailed"), { id: "eye-exam-save", description: t("live.signFailedText"), retry: () => void confirm() })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <FinishExamDialog
      exam={exam}
      patientName={patientName}
      diagnosis={diagnosis ? pickName(locale, diagnosis.name_en, diagnosis.name_ar) : ""}
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose()
      }}
      onConfirm={() => void confirm()}
      busy={busy}
    >
      <p className="text-xs text-muted-foreground">{t("live.claimOff")}</p>
      {ws.pinRequired && (
        <Field label={ts("pin")} required helper={ts("pinHint", { n: PIN_LENGTH })} error={pinError}>
          <Input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            maxLength={PIN_LENGTH}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
            onKeyDown={(e) => e.key === "Enter" && void confirm()}
            startIcon={<Icon name="lock" size={20} className="text-muted-foreground" />}
            className="tracking-[0.3em]"
          />
        </Field>
      )}
    </FinishExamDialog>
  )
}

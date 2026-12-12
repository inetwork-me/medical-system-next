"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, mergePatients, previewPatientMerge, undoPatientMerge, type ApiMergeFile, type ApiMergePreview } from "@/lib/api"
import { can } from "@/lib/permissions"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import type { Tag } from "../data"
import { toIntl, type EditForm } from "../edit/form"
import { notifyPatientsChanged } from "../list/source"
import { EmptyPair, MergeSkeleton, MergeTitle, MergeView, type Commit, type Facts } from "./merge-view"

/**
 * Patients · Merge two patient files on the real session (PAT-12). One request gives both files and the counts from the server
 * (GET /api/patients/merge-preview); Merge posts the value chosen on each row that differs (POST /api/patients/merge) and the toast
 * undoes it (POST /api/patients/merge/{id}/undo, 24 hours). Invoices and files have no source yet: they say "Not available yet".
 */
type State = { status: "loading" } | { status: "empty"; same: boolean } | { status: "error" } | { status: "ready"; preview: ApiMergePreview }

const isId = (v: string | undefined): v is string => !!v && /^\d{1,12}$/.test(v)

function usePreview(a: string | undefined, b: string | undefined) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; state: State } | null>(null)
  const key = `${a ?? ""}|${b ?? ""}|${attempt}`
  const valid = isId(a) && isId(b) && a !== b

  React.useEffect(() => {
    if (!valid) return
    const ctl = new AbortController()
    previewPatientMerge(Number(a), Number(b), ctl.signal).then(
      (res) => setGot({ key, state: { status: "ready", preview: res.data } }),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        // A file that is missing, outside the user's reach or merged already is an invalid pair: the empty state.
        setGot({ key, state: e instanceof ApiError && (e.status === 422 || e.status === 404) ? { status: "empty", same: false } : { status: "error" } })
      }
    )
    return () => ctl.abort()
  }, [valid, a, b, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  if (!valid) return { state: { status: "empty", same: isId(a) && a === b } as State, reload }
  if (!got || got.key !== key) return { state: { status: "loading" } as State, reload }
  return { state: got.state, reload }
}

const TAGS: Tag[] = ["vip", "incomplete", "duplicate", "banned"]

/** One file of the answer as the page's compare rows read it. */
function toFacts(f: ApiMergeFile): Facts {
  const form: EditForm = {
    nameEn: f.name_en,
    nameAr: f.name_ar,
    gender: f.gender,
    birthDate: f.birth_date ?? "",
    birthHijri: "",
    birthEstimated: false,
    nationality: f.nationality ?? "",
    classification: "",
    mobile: toIntl(f.mobile),
    whatsapp: toIntl(f.whatsapp ?? f.mobile),
    sameWhatsapp: !f.whatsapp || f.whatsapp === f.mobile,
    email: "",
    language: "",
    smsReminders: true,
    whatsappMessages: true,
    idType: f.id_type ?? "",
    idNumber: f.id_number ?? "",
    city: f.city ?? "",
    district: f.district ?? "",
    street: f.street ?? "",
    postal: f.postal_code ?? "",
    insurer: f.insurance?.insurer ?? "",
    insuranceClass: f.insurance?.class ?? "",
    policy: f.insurance?.policy_no ?? "",
    expiry: f.insurance?.expiry ?? "",
    selfPay: f.payment_type === "self_pay",
    guardianName: f.guardian?.name ?? "",
    guardianRelation: f.guardian?.relation ?? "",
    guardianMobile: f.guardian?.mobile ? toIntl(f.guardian.mobile) : "",
    guardianId: f.guardian?.id_number ?? "",
    bloodType: "",
    clinic: "",
    allergies: [],
    conditions: [],
    notes: "",
  }
  return {
    patient: {
      id: String(f.id),
      mrn: f.mrn,
      name: { en: f.name_en, ar: f.name_ar },
      // A file with no birth date counts as an adult: the guardian row shows only for a minor.
      age: f.age ?? 99,
      visits: f.visits,
      tags: f.tags.filter((x): x is Tag => (TAGS as string[]).includes(x)),
      banned: f.banned,
      archived: f.archived,
    },
    form,
    invoices: f.invoices,
    files: f.files,
  }
}

export function LiveMerge({ a, b }: { a?: string; b?: string }) {
  const { state, reload } = usePreview(a, b)

  if (!can("patients", "approve")) return <NoAccess />
  if (state.status === "loading") return <MergeSkeleton />
  if (state.status === "empty") return <EmptyPair same={state.same} />
  if (state.status === "error") return <LoadFailed onRetry={reload} />

  const keep = toFacts(state.preview.kept)
  const drop = toFacts(state.preview.closed)
  const commit: Commit = async ({ picks, acknowledged }) => {
    try {
      const res = await mergePatients({ a: Number(a), b: Number(b), picks, acknowledge: acknowledged })
      notifyPatientsChanged()
      return {
        undo: async () => {
          try {
            await undoPatientMerge(res.data.id)
            notifyPatientsChanged()
            return true
          } catch {
            return false
          }
        },
      }
    } catch {
      return null
    }
  }
  return <MergeView key={`${keep.patient.id}-${drop.patient.id}`} keep={keep} drop={drop} commit={commit} live />
}

/** Not allowed to merge: the page says so instead of the compare table. */
function NoAccess() {
  const t = useTranslations("patients.merge.live")
  return (
    <PageContainer className="gap-4 md:gap-6">
      <MergeTitle />
      <section role="alert" className="flex flex-col gap-1.5 rounded-xl border bg-card p-6">
        <h2 className="text-lg font-semibold">{t("noAccess")}</h2>
        <p className="text-sm text-muted-foreground">{t("noAccessText")}</p>
      </section>
    </PageContainer>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("patients.merge.live")
  const tc = useTranslations("common.actions")
  return (
    <PageContainer className="gap-4 md:gap-6">
      <MergeTitle />
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="danger"
          title={t("loadFailed")}
          description={t("loadFailedText")}
          className="py-16"
          actions={
            <Button variant="outline" onClick={onRetry}>
              {tc("tryAgain")}
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

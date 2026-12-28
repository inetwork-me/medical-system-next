"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, listVisitNotes, type ApiNoteRowKind, type ApiNoteRow } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { useRouter } from "@/i18n/navigation"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { RecordsFrame } from "./frame"
import { prescriptionHref } from "./href"
import { LiveDocumentsList } from "./live-documents"
import { useB } from "./parts"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

const KIND_KEY: Record<ApiNoteRowKind, "followUp" | "newPatient" | "echo" | "physio" | "homeVisit"> = { follow_up: "followUp", new_patient: "newPatient", echo_review: "echo", physio_session: "physio", home_visit: "homeVisit" }

type Picks = { state: "loading" } | { state: "failed" } | { state: "ready"; rows: ApiNoteRow[] }

/**
 * New prescription (Documents header, needs records.document.create): a prescription belongs to a visit, so the menu lists the doctor's
 * notes of today and the ones not signed yet (the "Mine" filter of Visit notes), newest first, and opens the prescription page for the visit
 * picked. The notes are read once when the page opens.
 */
function LiveNewPrescriptionButton() {
  const t = useTranslations("records.actions")
  const tp = useTranslations("records.docs.pick")
  const tk = useTranslations("records.newNote.kinds")
  const tc = useTranslations("common.actions")
  const b = useB()
  const router = useRouter()
  const [picks, setPicks] = React.useState<Picks>({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listVisitNotes({ filter: "mine", q: "" }, 1, 50, ctl.signal)
      .then((res) => setPicks({ state: "ready", rows: res.data }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setPicks({ state: "failed" })
      })
    return () => ctl.abort()
  }, [attempt])

  let items: ActionItem[]
  if (picks.state === "loading") {
    items = [{ key: "loading", icon: "clock", label: tp("loading"), disabled: true }]
  } else if (picks.state === "failed") {
    items = [
      { key: "failed", icon: "danger", label: tp("failed"), disabled: true },
      {
        key: "retry",
        icon: "refresh",
        label: tc("tryAgain"),
        onSelect: () => {
          setPicks({ state: "loading" })
          setAttempt((n) => n + 1)
        },
      },
    ]
  } else {
    const visits = picks.rows.filter((n): n is ApiNoteRow & { visit_number: string } => n.visit_number !== null && n.physio === null).sort((x, y) => y.created_at.localeCompare(x.created_at))
    items =
      visits.length === 0
        ? [{ key: "empty", icon: "user", label: tp("empty"), disabled: true }]
        : visits.map((n) => ({
            key: String(n.id),
            icon: "user" as const,
            label: `${n.patient ? b({ en: n.patient.name_en, ar: n.patient.name_ar }) : ""} · ${tk(KIND_KEY[n.kind])}`,
            onSelect: () => router.push(prescriptionHref(n.visit_number)),
          }))
  }

  return (
    <ActionMenu
      title={t("pickVisit")}
      description={t("pickVisitText")}
      width="w-72"
      trigger={
        <Button>
          <Icon name="add" size={18} />
          {t("newPrescription")}
        </Button>
      }
      groups={[items]}
    />
  )
}

/** Documents on the API (REC-09): header "Medical records / Documents"; New prescription (needs records.document.create); the list. */
export function LiveDocumentsTab() {
  const canPrescribe = useHolds("records.document.create")
  return (
    <RecordsFrame tab="documents" actions={canPrescribe && <LiveNewPrescriptionButton />}>
      <LiveDocumentsList />
    </RecordsFrame>
  )
}

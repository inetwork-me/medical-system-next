"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { AFFECTED_MANY, type AffectedDecisions, type AffectedPlan, type ApiAffected, type ApiCandidate } from "@/lib/api"
import { ReassignBookings, isOpen, type ReassignCandidate, type ReassignChoice } from "@/components/ds/reassign-bookings"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Spinner } from "@/components/ds/spinner"
import { Button } from "@/components/ui/button"
import { AffectedBookings, useAffectedState, type LoadSlots } from "./affected-bookings"
import { useDoctorText } from "./text"

/**
 * The block for a long list of affected bookings (D27, D57): more than 5 bookings are not kept or moved one by one. The shared
 * `ReassignBookings` block takes one choice for all of them: move to a colleague (the candidates come from the API with how many
 * of the bookings each can take at the same date and time), spread over this doctor's other free times, or cancel. Up to 5 bookings
 * keep the per-booking list. One hook and one section for every change that lists affected bookings: hours, day switch and
 * booking settings (DOC-07), leave (DOC-04) and time off (APT-04).
 */

const initialsOf = (name: string) =>
  name
    .replace(/^(dr\.?|د\.?)\s*/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase()

/** The plan the person picked, and whether it can be sent. */
export type PlanState = {
  choice: ReassignChoice
  setChoice: (c: ReassignChoice) => void
  picked: string | undefined
  setPicked: (k: string) => void
  rows: ReassignCandidate[]
  plan: AffectedPlan | null
}

function usePlan(candidates: ApiCandidate[] | null | undefined): PlanState {
  const { b, dates } = useDoctorText()
  const [choice, setChoice] = React.useState<ReassignChoice>("doctor")
  const [pickedKey, setPicked] = React.useState<string>()
  const rows = React.useMemo<ReassignCandidate[]>(
    () =>
      (candidates ?? []).map((c) => {
        const name = b({ en: c.doctor.name_en, ar: c.doctor.name_ar })
        return {
          key: String(c.doctor.id),
          name,
          sub: c.doctor.title_en ? b({ en: c.doctor.title_en, ar: c.doctor.title_ar ?? c.doctor.title_en }) : "",
          initials: initialsOf(name),
          coverage:
            c.state === "leave"
              ? { state: "leave", until: c.until ? dates.dayMonth(c.until) : "" }
              : c.state === "unavailable"
                ? { state: "unavailable" }
                : { state: c.state, covered: c.covered, total: c.total },
        }
      }),
    [candidates, b, dates]
  )
  // Best cover first, so the first open row is the one to preselect.
  const picked = pickedKey && rows.some((r) => r.key === pickedKey && isOpen(r.coverage)) ? pickedKey : rows.find((r) => isOpen(r.coverage))?.key
  const plan: AffectedPlan | null = choice === "spread" ? { mode: "spread" } : choice === "cancel" ? { mode: "cancel" } : choice === "doctor" && picked ? { mode: "doctor", doctor_id: Number(picked) } : null
  return { choice, setChoice, picked, setPicked, rows, plan }
}

/** The decisions for one list, either one by one (up to 5) or as a plan (more). Pass `null` while there is nothing to decide. */
export function useAffectedDecisions(list: ApiAffected | null, candidates: ApiCandidate[] | null | undefined) {
  const state = useAffectedState(list)
  const plan = usePlan(candidates)
  const many = !!list && list.total > AFFECTED_MANY
  const ready = many ? plan.plan !== null : state.complete
  const decisions: AffectedDecisions = many && plan.plan ? { plan: plan.plan } : state.decisions
  return { many, state, plan, ready, decisions }
}

export type Decided = ReturnType<typeof useAffectedDecisions>

/** The list for up to 5 bookings, the block for more. `candidates` is null while they load. */
export function AffectedSection({
  list,
  candidates,
  clinic,
  decided,
  loadSlots,
}: {
  list: ApiAffected
  candidates: ApiCandidate[] | null | undefined
  clinic: string
  decided: Decided
  loadSlots: LoadSlots
}) {
  const t = useTranslations("common.affectedBookings")
  if (!decided.many) return <AffectedBookings list={list} state={decided.state} loadSlots={loadSlots} />
  const { plan } = decided
  return (
    <div className="flex flex-col gap-3">
      {list.truncated && <p className="text-xs text-muted-foreground tabular-nums">{t("planTruncated", { shown: list.shown, total: list.total })}</p>}
      {candidates === null || candidates === undefined ? (
        <span className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Spinner size="sm" />
          {t("planLoading")}
        </span>
      ) : (
        <ReassignBookings
          target="doctor"
          count={list.total}
          department={{ name: clinic, short: clinic }}
          value={plan.choice}
          onValueChange={plan.setChoice}
          picked={plan.picked}
          onPick={plan.setPicked}
          candidates={plan.rows}
          notConnected
        />
      )}
    </div>
  )
}

/** The list in a dialog, for changes that have no form of their own (day switch, booking settings). */
export function AffectedBookingsDialog({
  list,
  candidates,
  clinic,
  title,
  description,
  busy,
  error,
  loadSlots,
  onConfirm,
  onCancel,
}: {
  list: ApiAffected
  /** The colleagues who could take a long list (sent with the list). */
  candidates: ApiCandidate[] | null
  /** The clinic's name, for the block's texts. */
  clinic: string
  title: React.ReactNode
  description?: React.ReactNode
  busy: boolean
  /** A refusal of the last try (a slot taken meanwhile, a booking changed). */
  error: string | null
  loadSlots: LoadSlots
  onConfirm: (d: AffectedDecisions) => void
  onCancel: () => void
}) {
  const t = useTranslations("common.affectedBookings")
  const decided = useAffectedDecisions(list, candidates)
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !busy && onCancel()}
      title={title}
      description={description}
      icon="warning-2"
      width="sm:max-w-170 max-h-[calc(100dvh-2rem)] overflow-y-auto"
      secondary={
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => onConfirm(decided.decisions)} disabled={busy || !decided.ready}>
          {busy && <Spinner size="sm" tone="inverse" />}
          {t("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <AffectedSection list={list} candidates={candidates} clinic={clinic} decided={decided} loadSlots={loadSlots} />
        {error && (
          <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </ResponsiveDialog>
  )
}

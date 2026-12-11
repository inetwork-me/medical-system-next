"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  deactivateDoctor,
  previewDeactivation,
  type ApiDeactivated,
  type ApiDeactivationPreview,
  type ApiDeactivationReason,
  type ApiDoctorProfile,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Spinner } from "@/components/ds/spinner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AffectedSection, useAffectedDecisions, type Decided } from "./affected-plan"
import { DEACTIVATE_REASONS } from "./data"
import { todayIso, useWriteError } from "./schedule-shared"
import { useDoctorText } from "./text"

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const fromIso = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
/** Default last working day: the end of next month. */
const endOfNextMonth = (iso: string) => isoOf(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) + 1, 0))

type Preview = { state: "idle" | "loading" | "error" | "ready"; data: ApiDeactivationPreview | null; retry: () => void; replace: (d: ApiDeactivationPreview) => void }

/** The counts and the bookings after a last working day, asked again when the day changes (after a short pause). */
function usePreview(id: number, iso: string, valid: boolean): Preview {
  const [attempt, setAttempt] = React.useState(0)
  const [state, setState] = React.useState<{ key: string; status: "loading" | "error" | "ready"; data: ApiDeactivationPreview | null }>({ key: "", status: "loading", data: null })
  const key = `${iso}#${attempt}`
  React.useEffect(() => {
    if (!valid) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      previewDeactivation(id, iso, ctl.signal).then(
        (r) => setState({ key, status: "ready", data: r.data }),
        (e) => {
          if (e instanceof DOMException && e.name === "AbortError") return
          setState({ key, status: "error", data: null })
        }
      )
    }, 250)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [id, iso, valid, key])
  const retry = React.useCallback(() => {
    setState((s) => ({ ...s, status: "loading", data: null }))
    setAttempt((n) => n + 1)
  }, [])
  const replace = React.useCallback((data: ApiDeactivationPreview) => setState((s) => ({ ...s, status: "ready", data })), [])
  if (!valid) return { state: "idle", data: null, retry, replace }
  // An answer for an earlier day is not shown for this one.
  return state.key === key ? { state: state.status, data: state.data, retry, replace } : { state: "loading", data: null, retry, replace }
}

/**
 * Overlay · Deactivate doctor on the real session (DOC-11, D27): the counts, the last working day and reason, the plan for the bookings
 * after that day, and the 30 days of read-only access. A doctor with bookings after the last day is not deactivated until a person
 * picks one plan for all of them (move to a colleague, spread across the clinic's colleagues, or cancel). Open referrals and unsigned
 * notes come from Records, which is not built: they say so. The saved answer is handed to `onDone`.
 */
export function DeactivateLive({ profile, onOpenChange, onDone }: { profile: ApiDoctorProfile; onOpenChange: (o: boolean) => void; onDone: (r: ApiDeactivated) => void }) {
  const t = useTranslations("doctors.deactivate")
  const tav = useTranslations("common.availability")
  const writeError = useWriteError()
  const { b } = useDoctorText()
  const name = b({ en: profile.name_en, ar: profile.name_ar })
  const today = todayIso()
  const [lastDay, setLastDay] = React.useState<Date | undefined>(() => fromIso(endOfNextMonth(today)))
  const [reason, setReason] = React.useState<ApiDeactivationReason>("contract")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)
  const iso = lastDay ? isoOf(lastDay) : ""
  const valid = !!iso && iso >= today
  const preview = usePreview(profile.id, iso, valid)
  const data = preview.data
  const list = data?.affected ?? null
  const base = useAffectedDecisions(list, data?.candidates)
  // A leaving doctor's bookings are never kept or moved one by one: the plan block is used whatever their number.
  const decided: Decided = { ...base, many: true, ready: base.plan.plan !== null, decisions: base.plan.plan ? { plan: base.plan.plan } : {} }
  const error = tried && !iso ? t("required") : iso && iso < today ? t("past") : undefined
  const planPending = !!list && list.total > 0 && !decided.ready
  const canConfirm = valid && preview.state === "ready" && !busy && !planPending

  const confirm = async () => {
    setTried(true)
    if (!canConfirm) return
    setBusy(true)
    setFailure(null)
    try {
      const res = await deactivateDoctor(profile.id, {
        last_working_day: iso,
        reason,
        ...(list && list.total > 0 && decided.plan.plan ? { plan: decided.plan.plan } : {}),
      })
      onOpenChange(false)
      onDone(res.data)
    } catch (e) {
      if (e instanceof ApiError && e.code === "affected_bookings" && e.affected) {
        // Bookings were made since the list was read: show the new list and ask again.
        preview.replace({ last_working_day: iso, future_bookings: e.affected.total, open_referrals: null, unsigned_notes: null, affected: e.affected, candidates: e.candidates ?? null })
        setFailure(t("noPlan"))
      } else if (e instanceof ApiError && e.code === "already_deactivated") {
        setFailure(t("already"))
      } else {
        setFailure(e instanceof ApiError ? writeError(e) : t("failed"))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title", { name })}
      description={t("text", { female: String(profile.female) })}
      icon="user-remove"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void confirm()} disabled={!canConfirm} aria-busy={busy || undefined}>
          {busy && <Spinner size="sm" tone="inverse" />}
          {t("confirm")}
        </Button>
      }
    >
      <p className="flex items-center gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground tabular-nums">
        <Icon name="danger" size={16} className="shrink-0" />
        {preview.state === "ready" && data ? (
          <span>{t("openLive", { n: data.future_bookings, na: tav("notAvailable") })}</span>
        ) : preview.state === "error" ? (
          <span className="flex flex-wrap items-center gap-2">
            {t("previewFailed")}
            <Button type="button" variant="outline" size="sm" onClick={preview.retry}>
              {t("retry")}
            </Button>
          </span>
        ) : (
          <span className="flex items-center gap-2" role="status">
            {valid && <Spinner size="sm" />}
            {valid ? t("previewLoading") : iso ? t("past") : t("required")}
          </span>
        )}
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("lastDay")} required error={error}>
          {(p) => <DatePicker {...p} value={lastDay} onChange={setLastDay} placeholder="dd/mm/yyyy" />}
        </Field>
        <Field label={t("reason")}>
          {(p) => (
            <Select value={reason} onValueChange={(v) => setReason(v as ApiDeactivationReason)}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEACTIVATE_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`reasons.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {list && list.total > 0 && (
        <AffectedSection
          list={list}
          candidates={data?.candidates}
          clinic={profile.clinic ? b({ en: profile.clinic.name_en, ar: profile.clinic.name_ar }) : ""}
          decided={decided}
          loadSlots={async () => []}
        />
      )}
      {failure && (
        <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
          {failure}
        </p>
      )}
      {/* Read-only access after the last day needs a read-only role, which does not exist yet (D49). */}
      <label className="flex cursor-not-allowed items-center gap-2 text-sm text-muted-foreground">
        <Checkbox checked={false} disabled />
        <span>{t("keep", { female: String(profile.female) })}</span>
        <span className="text-xs">{tav("notAvailable")}</span>
      </label>
    </ResponsiveDialog>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, reviewAccessEvent, type ApiAccessCounts, type ApiAccessEvent, type ApiAccessOutcome } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useAccessText, riyadhParts } from "./live-access"
import { KvBox, Strip } from "./parts"

const OUTCOMES: ApiAccessOutcome[] = ["justified", "askWhy", "breach"]

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/** The first name of a staff member, without the title, for the toast ("Majed was asked to explain"). */
const firstName = (name: string) => name.replace(/^Dr\.?\s+|^د\.\s*/i, "").split(/\s+/)[0] ?? name

/**
 * Review this access on the API (REC-14). Who, patient, what, why flagged; Outcome (Justified / Ask him why / Report a breach, required);
 * note. Save review stores the review beside the event (the event never changes). "Ask why" sends a staff chat message to the person;
 * "Report a breach" is written to the audit log and alerts the records officers in chat (D127). The toast says when no message could be
 * sent. Without records.access.approve the Save button is off and a strip says why.
 */
export function LiveReviewAccessDialog({
  row,
  onOpenChange,
  onSaved,
}: {
  row: ApiAccessEvent
  onOpenChange: (open: boolean) => void
  onSaved: (event: ApiAccessEvent, counts: ApiAccessCounts) => void
}) {
  const t = useTranslations("records.review")
  const tl = useTranslations("records.review.live")
  const did = useTranslations("records.did")
  const ta = useTranslations("common.availability")
  const x = useAccessText()
  const allowed = useHolds("records.access.approve")
  const [outcome, setOutcome] = React.useState<ApiAccessOutcome | "">("")
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState<"done" | null>(null)
  const id = React.useId()
  const p = row.patient

  const save = async () => {
    setTried(true)
    if (!allowed || !outcome || busy) return
    setBusy(true)
    try {
      const res = await reviewAccessEvent(row.id, { outcome, note: note.trim() || undefined })
      onSaved(res.data, res.meta.counts)
      onOpenChange(false)
      const sent = res.meta.notified > 0
      if (outcome === "justified") toast.success(t("toast"), { description: t("toastText.justified") })
      else if (!sent) toast.warning(t("toast"), { description: tl(outcome === "askWhy" ? "notSentAsk" : "notSentBreach") })
      else toast.success(t("toast"), { description: t(`toastText.${outcome}`, { name: firstName(x.name(row)), female: "no" }) })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return
      if (e instanceof ApiError && e.status === 409) return setRefused("done")
      if (e instanceof ApiError && e.status === 403) return toast.error(t("notAllowed"), { retry: () => void save() })
      toast.error(tl("failed"), { description: tl("failedText"), retry: () => void save() })
    } finally {
      setBusy(false)
    }
  }

  const minutes = row.minutes ?? 1
  const when = riyadhParts(row.at).time
  const what = row.action === "open" ? t(p?.gender === "female" ? "openedHer" : "openedHis", { time: when, min: minutes }) : `${row.action === "print" && row.pages ? did("printPages", { n: row.pages }) : did(row.action)} · ${when}`
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title")}
      description={t(`subtitle.${row.flag === "breakGlass" ? "breakGlass" : "unusual"}`)}
      icon="search-zoom-in"
      tone="warning"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!allowed || busy || refused !== null}>
          {busy ? tl("saving") : t("save")}
        </Button>
      }
    >
      <KvBox
        rows={[
          [t("who"), `${x.name(row)} · ${x.role(row).toLocaleLowerCase()}`],
          [t("patient"), p ? x.patient({ ...row, patient: { ...p, vip: false } }) : ""],
          [t("what"), what],
          [
            t("whyFlagged"),
            <span key="w" className={row.flag === "breakGlass" ? "text-destructive" : "text-warning-soft-foreground"}>
              {x.why(row)}
            </span>,
          ],
        ]}
      />
      {!allowed && (
        <Strip tone="warning" icon="warning-2">
          {t("notAllowed")}
        </Strip>
      )}
      {refused && (
        <Strip tone="warning" icon="warning-2">
          {tl("alreadyReviewed")}
        </Strip>
      )}
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-o`} className="text-xs font-medium text-foreground">
          {t("outcome")}
          <span aria-hidden className="text-destructive">
            *
          </span>
        </span>
        <Segmented
          value={outcome as ApiAccessOutcome}
          onValueChange={setOutcome}
          aria-labelledby={`${id}-o`}
          options={OUTCOMES.map((o) => ({ value: o, label: o === "askWhy" ? t("outcomes.askHim") : t(`outcomes.${o}`) }))}
        />
        {tried && !outcome && <p className="text-xs text-destructive">{t("outcomeError")}</p>}
      </div>
      <Field label={t("note")}>
        <Textarea rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} />
      </Field>
      {outcome === "breach" && (
        <Strip tone="destructive" icon="danger">
          {t("breachNote")} · {ta("notAvailable")}
        </Strip>
      )}
    </ResponsiveDialog>
  )
}

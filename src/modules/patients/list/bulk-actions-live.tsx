"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { bi } from "@/lib/mock/bi"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { getBulkArchiveCheck, startPatientBulk, undoPatientBulk, type ApiPatientBulkRun, type BanReason, type PatientBulkBody } from "@/lib/api/patients-list"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Spinner } from "@/components/ds/spinner"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import type { Tag } from "../data"
import { BulkArchiveDialog, BulkBanDialog, type ArchiveSummary } from "./bulk-actions"
import { runBulk, useBulkWorking } from "./bulk-run"
import { ExportDialog } from "./export-dialog"

/*
 * Patients list · bulk actions on the real session (PAT-16). The same bar as the sample build; it works with the ids, because a ticked
 * patient may be on a page that is not loaded. Each action asks for the permission of the single action (D109) and the API checks it again.
 * Sending a message waits for an outside service and printing cards is not designed yet, so both are switched off and say so (D49, D271).
 */
export function BulkActionsLive({
  ids,
  onDone,
  onView,
  layout,
}: {
  ids: number[]
  /** Clears the selection; `navigating` = the action opens another page (Merge). */
  onDone: (navigating?: boolean) => void
  /** Toast "View": show the list filtered to the tag the action set. */
  onView: (chip: Tag) => void
  layout: "bar" | "mobile"
}) {
  const t = useTranslations("patients.bulk")
  const tp = useTranslations("patients")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const router = useRouter()
  const working = useBulkWorking()
  const [dialog, setDialog] = React.useState<null | "export" | "archive" | "ban">(null)
  const n = ids.length

  const failed = (retry: () => void) => toast.error(tp("actionFailed"), { description: tp("actionFailedText"), retry })

  /** The result may land when the person is on another page: View then opens the list itself. */
  const view = (chip: Tag) => {
    if (/\/patients\/?$/.test(window.location.pathname)) onView(chip)
    else router.push(`/patients?chip=${chip}`)
  }

  const undo = (run: ApiPatientBulkRun) => {
    runBulk(
      run.done,
      () => undoPatientBulk(run.id),
      (r) => {
        const notes = [r.left > 0 && t("undoPartly", { done: r.undone, left: r.left }), r.visits_not_restored > 0 && t("visitsNotRestored", { n: r.visits_not_restored })].filter(Boolean)
        if (notes.length === 0) toast.info(t("undone"), { description: t("undoneText") })
        else toast.warning(t("undone"), { description: notes.join(" ") })
      },
      () => failed(() => undo(run))
    )
  }

  /** The message at the end of a run: what changed, what did not and why, with Undo and View. */
  const report = (run: ApiPatientBulkRun, sent: number) => {
    const already = run.action === "vip" ? run.unchanged : 0
    const notChanged = Math.max(0, sent - run.done - already)
    const alreadyText = () => {
      if (run.done === 0) return t("vip.textAll")
      if (run.unchanged === 0) return t("vip.textNone", { changed: run.done })
      const one = run.unchanged_patient
      if (one) {
        const name = bi({ en: one.name_en, ar: one.name_ar }, locale).split(" ")[0]
        return t("vip.textOne", { name, g: one.gender === "female" ? "female" : "male", changed: run.done })
      }
      return t("vip.textMany", { already: run.unchanged, changed: run.done })
    }
    const text =
      run.action === "vip"
        ? run.done + run.unchanged > 0 && alreadyText()
        : run.action === "ban"
          ? run.done > 0 && t("ban.doneTextQuiet")
          : run.has_visits > 0
            ? [run.visits_cancelled > 0 && t("archive.doneText", { n: run.visits_cancelled }), t("hasVisits", { n: run.has_visits })].filter(Boolean).join(" ")
            : run.done > 0 && t("archive.doneText", { n: run.visits_cancelled })
    const chip: Tag | null = run.action === "vip" ? "vip" : run.action === "ban" ? "banned" : null
    const options = {
      description: text || undefined,
      action: run.done > 0 ? { label: t("undo"), onClick: () => undo(run) } : undefined,
      secondaryAction: chip && run.done + already > 0 ? { label: t("view"), onClick: () => view(chip) } : undefined,
    }
    if (notChanged > 0) toast.warning(t("partly", { done: run.done, failed: notChanged }), options)
    else toast.success(t(`${run.action}.done`, { n: run.done + already }), options)
  }

  const start = (body: PatientBulkBody) => {
    setDialog(null)
    runBulk(
      body.ids.length,
      () => startPatientBulk(body),
      (run) => {
        report(run, body.ids.length)
        onDone()
      },
      () => failed(() => start(body))
    )
  }

  if (working !== null)
    return (
      <p role="status" className={layout === "bar" ? "flex items-center gap-2 px-2 text-sm text-foreground tabular-nums" : "flex h-10 flex-1 items-center justify-center gap-2 text-sm text-foreground tabular-nums"}>
        <Spinner size="sm" />
        {t("working", { n: working })}
      </p>
    )

  const canMessage = isModuleEnabled("messages")
  const canExport = can("patients", "export")
  const canEdit = can("patients", "edit")
  const canMerge = can("patients", "approve")

  return (
    <>
      {canMessage &&
        (layout === "bar" ? (
          <UnavailableTip reason="thirdParty">
            <Button data-flow="pt-b-message" variant="outline" size="sm" disabled>
              <Icon name="sms" size={18} />
              {t("sendMessage")}
            </Button>
          </UnavailableTip>
        ) : (
          // A touch screen has no hover, so the reason is under the button.
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Button data-flow="pt-b-message" className="h-10 w-full" disabled aria-describedby="bulk-message-off">
              <Icon name="sms" size={20} />
              {t("message")}
            </Button>
            <span id="bulk-message-off" className="text-center text-xs text-muted-foreground">
              {ta("thirdParty")}
            </span>
          </div>
        ))}
      {canExport && (
        <Button data-flow="pt-b-export" variant="outline" size={layout === "bar" ? "sm" : undefined} className={layout === "mobile" ? "flex-1" : undefined} onClick={() => setDialog("export")}>
          <Icon name="export" size={layout === "bar" ? 18 : 20} />
          {t("export")}
        </Button>
      )}
      <ActionMenu
        title={t("selected", { n })}
        width="w-64"
        trigger={
          <Button variant="outline" size={layout === "bar" ? "icon-sm" : "icon"} aria-label={t("more")} className={layout === "mobile" ? "size-10 shrink-0" : undefined}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            canEdit && { key: "vip", icon: "star-1", label: t("menu.vip"), onSelect: () => start({ action: "vip", ids }) },
            {
              key: "print",
              icon: "printer",
              disabled: true,
              label: (
                <span className="flex flex-col items-start">
                  {t("menu.print")}
                  <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span>
                </span>
              ),
            },
            canMerge && {
              key: "merge",
              icon: "people",
              label: n === 2 ? t("menu.merge") : t("menu.mergeHint"),
              disabled: n !== 2,
              onSelect: () => {
                onDone(true)
                router.push(`/patients/merge?a=${ids[0]}&b=${ids[1]}`)
              },
            },
          ],
          [
            canEdit && { key: "archive", icon: "trash", label: t("menu.archive", { n }), destructive: true, onSelect: () => setDialog("archive") },
            canEdit && { key: "ban", icon: "lock", label: t("menu.ban", { n }), destructive: true, onSelect: () => setDialog("ban") },
          ],
        ]}
      />

      {dialog === "export" && <ExportDialog open onOpenChange={(o) => !o && setDialog(null)} rows={[]} ids={ids} selected onExported={() => onDone()} />}
      {dialog === "archive" && <LiveArchiveDialog ids={ids} onOpenChange={(o) => !o && setDialog(null)} onConfirm={() => start({ action: "archive", ids, acknowledge: true })} />}
      {dialog === "ban" && <BulkBanDialog n={n} live onOpenChange={(o) => !o && setDialog(null)} onBanned={(reason) => start({ action: "ban", ids, reason: REASONS[reason] })} />}
    </>
  )
}

const REASONS: Record<"noShows" | "unpaid" | "abusive" | "other", BanReason> = { noShows: "no_shows", unpaid: "unpaid", abusive: "abusive", other: "other" }

/** The Archive dialog with the numbers of the API: names, visits that will be cancelled, balance due. */
function LiveArchiveDialog({ ids, onOpenChange, onConfirm }: { ids: number[]; onOpenChange: (o: boolean) => void; onConfirm: () => void }) {
  const locale = useLocale()
  const [summary, setSummary] = React.useState<ArchiveSummary | "loading" | "error">("loading")
  const [attempt, setAttempt] = React.useState(0)
  const key = ids.join(",")

  React.useEffect(() => {
    const ctl = new AbortController()
    getBulkArchiveCheck(key.split(",").map(Number), ctl.signal).then(
      ({ data }) =>
        setSummary({
          // Each name with the visits it has, so nobody's visit is cancelled unseen (D27, D269).
          names: data.patients.map((p) => bi({ en: p.name_en, ar: p.name_ar }, locale) + (p.upcoming_visits > 0 ? ` (${p.upcoming_visits})` : "")),
          visits: data.upcoming_visits,
          hasVisits: data.has_visits,
          balance: data.balance,
        }),
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setSummary("error")
      }
    )
    return () => ctl.abort()
  }, [key, locale, attempt])

  return (
    <BulkArchiveDialog
      n={ids.length}
      summary={summary}
      onRetry={() => {
        setSummary("loading")
        setAttempt((a) => a + 1)
      }}
      onOpenChange={onOpenChange}
      onArchived={onConfirm}
    />
  )
}

"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, exportPatientActivity, type ApiActivityKind, type ApiPatientActivity } from "@/lib/api"
import { csvBlob, saveBlob, stamp } from "@/lib/export/files"
import { useDates } from "@/i18n/dates"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { FilterChip } from "@/components/ds/module-controls"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePatientActivity } from "./activity-source"
import { pickName } from "./file-source"
import { LivePersonalInfo, LiveProfileCard, useFile } from "./live"
import { PCard } from "./side"

/**
 * Patients > Patient file > Activity on the real session (PAT-11). A filtered view of the audit log (D23): who added, edited or
 * flagged this file and when, grouped by day, newest first. The staff select and the kind chips filter on the server; Export
 * CSV needs the export permission and exports the filtered entries. The actors are the real users of each entry.
 */

const TONE: Record<ApiActivityKind, StatusTone> = { added: "success", edited: "info", flagged: "warning" }
const KINDS = ["all", "added", "edited", "flagged"] as const

const riyadh = (locale: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { numberingSystem: "latn", timeZone: "Asia/Riyadh", ...o })

/** The tab pages of the real session: the profile card and personal info beside the content, as in the sample build. */
export function LiveTabLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid items-start gap-4 md:gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
      <div className="hidden gap-4 md:grid md:grid-cols-2 xl:flex xl:flex-col xl:gap-6">
        <LiveProfileCard />
        <LivePersonalInfo />
      </div>
      <div className="@container/tab flex min-w-0 flex-col gap-4 md:gap-6">{children}</div>
    </div>
  )
}

/** The text of one entry, in the page language. Never holds a name, a number or a note text: the API sends none. */
function useEntryText() {
  const t = useTranslations("patients.page.activity.events")
  const tBan = useTranslations("patients.ban")
  const tNote = useTranslations("patients.ov.note.types")
  return (a: ApiPatientActivity): string => {
    switch (a.event) {
      case "vip_changed":
        return t(a.detail.vip ? "vipOn" : "vipOff")
      case "banned":
        return a.detail.reason ? t("bannedWhy", { reason: tBan(a.detail.reason === "no_shows" ? "noShows" : a.detail.reason) }) : t("banned")
      case "note_added":
        return a.detail.type ? t("noteAddedType", { type: tNote(a.detail.type) }) : t("note_added")
      default:
        return t(a.event)
    }
  }
}

export function LiveActivityTab() {
  const file = useFile()
  const t = useTranslations("patients.page")
  const ta = useTranslations("patients.page.activity")
  const tp = useTranslations("patients.page.pdf")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const entryText = useEntryText()
  const [kind, setKind] = React.useState<"all" | ApiActivityKind>("all")
  const [staff, setStaff] = React.useState("all")
  const [busy, setBusy] = React.useState(false)
  const id = String(file.id)
  const filter = React.useMemo(() => ({ staff: staff === "all" ? null : Number(staff), kind }), [staff, kind])
  const act = usePatientActivity(id, filter)

  // The day key is YYYY-MM-DD in Riyadh time, whatever the page locale.
  const day = (iso: string) => {
    const p = Object.fromEntries(
      riyadh("en", { year: "numeric", month: "2-digit", day: "2-digit" })
        .formatToParts(new Date(iso))
        .map((x) => [x.type, x.value])
    )
    return `${p.year}-${p.month}-${p.day}`
  }
  const time = (iso: string) => riyadh(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso))
  const actorName = (a: ApiPatientActivity) => a.actor?.name ?? ta("system")

  const exportCsv = async () => {
    setBusy(true)
    const name = `activity-${file.mrn}-${stamp()}.csv`
    try {
      const res = await exportPatientActivity(id, filter)
      const rows = res.data.map((a) => [day(a.at), time(a.at), actorName(a), t(`status.${a.kind}`), entryText(a)])
      saveBlob(csvBlob([tp("date"), tp("time"), tp("by"), tp("type"), tp("details")], rows), name)
      toast.success(tp("ready"), { description: tp("readyText", { name }) })
    } catch (e) {
      const big = e instanceof ApiError && e.code === "export_too_large"
      toast.error(tp("failed"), { description: big ? ta("exportTooBig") : tp("failedText"), retry: () => void exportCsv() })
    } finally {
      setBusy(false)
    }
  }

  const days = [...new Set(act.entries.map((a) => day(a.at)))]
  const counts = act.counts

  return (
    <PCard
      className="@min-[45rem]/tab:p-6"
      title={ta("title")}
      description={ta("description", { name: pickName(locale, file.name_en, file.name_ar).split(" ")[0] })}
      action={
        can("patients", "export") ? (
          <Button variant="ghost" size="sm" loading={busy} disabled={act.status !== "ready" || act.total === 0} onClick={() => void exportCsv()}>
            {!busy && <Icon name="export" size={16} />}
            {ta("export")}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 @min-[45rem]/tab:flex-row @min-[45rem]/tab:flex-wrap @min-[45rem]/tab:items-center">
        <Select value={staff} onValueChange={setStaff}>
          <SelectTrigger className="w-full @min-[45rem]/tab:w-50" aria-label={ta("allStaff")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{ta("filter")}</SelectItem>
            {act.staff.map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <FilterChip key={k} selected={kind === k} count={counts ? counts[k] : undefined} onClick={() => setKind(k)}>
              {k === "all" ? ta("all") : t(`status.${k}`)}
            </FilterChip>
          ))}
        </div>
      </div>

      {act.status === "loading" ? (
        <div className="flex flex-col gap-2" role="status" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : act.status === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{ta("loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={act.reload}>
            {tryAgain}
          </Button>
        </div>
      ) : act.entries.length === 0 ? (
        <EmptyState icon="clock" title={ta("empty")} description={ta("emptyText")} className="py-10" />
      ) : (
        <>
          {days.map((d) => (
            <section key={d} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground tabular-nums">{dates.short(d)}</h3>
              <ul className="overflow-hidden rounded-xl border">
                {act.entries
                  .filter((a) => day(a.at) === d)
                  .map((a) => (
                    <li key={a.id} className="flex items-start gap-3 border-b px-4 py-3 last:border-0">
                      <Avatar size="sm">
                        <AvatarFallback>{a.actor?.initials ?? "SY"}</AvatarFallback>
                      </Avatar>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{actorName(a)}</span>
                          <StatusBadge tone={TONE[a.kind]}>{t(`status.${a.kind}`)}</StatusBadge>
                        </div>
                        <p className="text-xs">{entryText(a)}</p>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums">{time(a.at)}</span>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
          {act.hasMore && (
            <div className="flex items-center gap-3">
              <p className="flex-1 text-xs text-muted-foreground tabular-nums">{ta("showing", { shown: act.entries.length, total: act.total })}</p>
              {act.moreFailed && <p className="text-xs text-destructive">{ta("moreFailed")}</p>}
              <Button variant="outline" size="sm" loading={act.loadingMore} onClick={act.more}>
                {ta("showMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </PCard>
  )
}

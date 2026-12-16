"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { FilterChip } from "@/components/ds/module-controls"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { IfCan } from "@/components/shell/permissions"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-media-query"
import { DOCTORS_TODAY, STAFF_ROLES, type StaffRole } from "../data"
import { DoctorsFrame } from "../frame"
import { useDoctorText } from "../text"
import { DoctorCard } from "./doctor-card"
import { useClinicOptions, useDoctorActions, useDoctorsSource, type CardDoctor, type Chip } from "./source"

const CHIPS: Chip[] = ["all", "in", "later", "away"]
/** Mobile shows the first 5 cards, then "Show n more doctors". */
const MOBILE_FIRST = 5

/**
 * Doctors · Doctors (module tab 1): 4 KPI cards (2 per row on mobile); search · clinic · status chips (mobile: search,
 * then chips); doctor cards 3 / 2 / 1 per row; "Showing n of N" + Show more (9 a page, on the server). Actions: Export, Add doctor.
 * On the real session the doctor count, the credential figures, the clinic and room and the credential alerts come from the API;
 * every figure that has no source yet (status, today's patients, next free, rating, month visits, on duty, booked, away) says
 * "Not available yet" instead of showing a number, and the three status chips are switched off (D49).
 */
export function DoctorsList() {
  const { t, b, locale, dates, nextFreeText } = useDoctorText()
  const tn = useTranslations("shell.nav")
  const na = useTranslations("common.availability")("notAvailable")
  const tr = useTranslations("common.actions")("tryAgain")
  const mobile = useIsMobile()
  const [query, setQuery] = React.useState("")
  const [chip, setChip] = React.useState<Chip>("all")
  const [clinic, setClinic] = React.useState("all")
  // v13.2: nurses and therapists share the roster; filter by role (sample build only: the API has no staff roles yet).
  const [role, setRole] = React.useState<"all" | StaffRole>("all")
  const [expanded, setExpanded] = React.useState(false)

  const src = useDoctorsSource(query, chip, clinic, role)
  const act = useDoctorActions(query, clinic)
  const clinics = useClinicOptions()
  const live = src.live
  const k = src.kpi
  const rows = src.cards
  const shown = mobile && !expanded ? rows.slice(0, MOBILE_FIRST) : rows

  // A new search, clinic or chip closes the phone's expanded list again.
  const filterKey = `${query.trim()}|${chip}|${clinic}`
  const [seenKey, setSeenKey] = React.useState(filterKey)
  if (seenKey !== filterKey) {
    setSeenKey(filterKey)
    setExpanded(false)
  }

  const clear = () => {
    setQuery("")
    setChip("all")
    setClinic("all")
    setRole("all")
  }

  const exportList = async () => {
    const file = `doctors-${stamp()}.xlsx`
    if (live) {
      const ok = await act.exportXlsx()
      if (ok) toast.success(t("exported"), { description: t("exportedText", { file }) })
      else toast.error(t("exportFailed"), { description: t("loadFailedText"), retry: () => void exportList() })
      return
    }
    const head = (["doctor", "title", "clinic", "room", "status", "seen", "booked", "nextFree", "rating", "month"] as const).map((c) => t(`col.${c}`))
    const body = src.allCards.map((d: CardDoctor) => [
      b(d.name),
      b(d.title),
      d.clinic ? b(d.clinic) : "",
      d.room ?? "",
      d.statusLabel ? b(d.statusLabel) : na,
      d.today ? String(d.today.seen) : na,
      d.today ? String(d.today.booked) : na,
      d.nextFree === null ? na : nextFreeText(d.nextFree),
      d.rating ?? na,
      d.visits === null ? na : String(d.visits),
    ])
    saveBlob(xlsxBlob(head, body, { sheet: tn("doctors"), rtl: locale === "ar" }), file)
    toast.success(t("exported"), { description: t("exportedText", { file }) })
  }

  // A figure with no source yet: the dash and the common label in the badge place (D49).
  const dash = "—"
  const loadingValue = <Skeleton className="h-8 w-12" />

  const exportButton = (
    <Button variant="outline" onClick={exportList}>
      <Icon name="export" size={24} />
      {t("export")}
    </Button>
  )
  // Add doctor is its own page (DOC-02) on the sample and the real session; the permission decides who sees the button.
  const addButton = (
    <Button asChild>
      <Link href="/doctors/new">
        <Icon name="add" size={24} />
        {t("addDoctor")}
      </Link>
    </Button>
  )

  const remaining = src.total - shown.length

  return (
    <DoctorsFrame
      actions={
        <>
          {live ? act.canExport && exportButton : <IfCan module="doctors" action="export">{exportButton}</IfCan>}
          {live ? act.canCreate && addButton : <IfCan module="doctors" action="create">{addButton}</IfCan>}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard
          icon="people"
          tile="accent"
          label={t("kpi.doctors")}
          value={k ? k.doctors : loadingValue}
          delta={!k ? undefined : k.onDuty === null ? na : t("kpi.onDuty", { n: k.onDuty })}
          deltaTone={k && k.onDuty === null ? "neutral" : "success"}
          caption={t("kpi.today")}
          className="max-md:p-4"
        />
        <StatCard
          icon="calendar-2"
          tile="info"
          label={t("kpi.booked")}
          value={!k ? loadingValue : (k.booked ?? dash)}
          delta={!k ? undefined : k.booked === null || k.bookedDelta === null ? na : `+${k.bookedDelta}%`}
          deltaTone={k && (k.booked === null || k.bookedDelta === null) ? "neutral" : "info"}
          caption={t("kpi.vsLast", { day: dates.weekdayShort(live ? new Date() : DOCTORS_TODAY) })}
          className="max-md:p-4"
        />
        <StatCard
          icon="clock"
          tile="warning"
          label={t("kpi.away")}
          value={!k ? loadingValue : (k.away ?? dash)}
          delta={!k ? undefined : k.away === null ? na : t("kpi.onLeave", { n: k.onLeave ?? 0 })}
          deltaTone={k && k.away === null ? "neutral" : "warning"}
          caption={k && k.away !== null ? t("kpi.offToday", { n: k.offToday ?? 0 }) : undefined}
          className="max-md:p-4"
        />
        <StatCard
          icon="shield-tick"
          tile="destructive"
          label={t("kpi.due")}
          value={k ? k.due : loadingValue}
          delta={k && k.expired ? t("kpi.expired", { n: k.expired }) : undefined}
          deltaTone="destructive"
          caption={t("kpi.next60")}
          className="max-md:p-4"
        />
      </div>

      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("filters.search")}
          aria-label={t("filters.search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="md:w-70"
        />
        <Select value={clinic} onValueChange={setClinic}>
          <SelectTrigger className="hidden w-50 md:flex" aria-label={t("filters.clinic")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("filters.allClinics")}</SelectItem>
            {clinics.map((c) => (
              <SelectItem key={c.key} value={c.key}>
                {b(c.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={role} onValueChange={(v) => setRole(v as "all" | StaffRole)} disabled={live}>
          <SelectTrigger className="hidden w-40 md:flex" aria-label={t("filters.role")} title={live ? na : undefined}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("filters.allRoles")}</SelectItem>
            {STAFF_ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {t(`filters.roles.${r}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filters.status")}>
          {CHIPS.map((c) => {
            // In clinic, Later today and Away need check-in, hours and leave: switched off on the real session (D49).
            const off = live && c !== "all"
            return (
              <FilterChip
                key={c}
                selected={chip === c}
                count={src.counts?.[c] ?? undefined}
                onClick={() => setChip(c)}
                disabled={off}
                title={off ? na : undefined}
                className={off ? "cursor-not-allowed opacity-60" : undefined}
              >
                {t(`filters.${c}`)}
              </FilterChip>
            )
          })}
        </div>
      </div>

      {src.state === "loading" ? (
        <div className="@container" role="status" aria-label={t("loading")}>
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @5xl:grid-cols-3 @5xl:gap-6">
            {Array.from({ length: mobile ? 2 : 9 }, (_, i) => (
              <Skeleton key={i} className="h-72 w-full rounded-xl" />
            ))}
          </div>
        </div>
      ) : src.state === "error" ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={src.reload}>
                {tr}
              </Button>
            }
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="people"
            title={t("empty")}
            description={t("emptyText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={clear}>
                {t("clearFilters")}
              </Button>
            }
          />
        </div>
      ) : (
        <div className="@container">
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @5xl:grid-cols-3 @5xl:gap-6" aria-busy={src.busy}>
            {shown.map((d: CardDoctor) => (
              <DoctorCard key={d.key} doctor={d} />
            ))}
          </div>
        </div>
      )}

      {src.state === "ready" &&
        remaining > 0 &&
        (mobile ? (
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            disabled={src.loadingMore}
            onClick={() => {
              setExpanded(true)
              if (src.hasMore) src.showAll()
            }}
          >
            {t("showMoreN", { n: remaining })}
          </Button>
        ) : (
          <div className="flex items-center gap-3">
            <p className="flex-1 text-xs text-muted-foreground tabular-nums">{t("showing", { shown: shown.length, total: src.total })}</p>
            <Button variant="outline" disabled={src.loadingMore} onClick={src.showMore}>
              {t("showMore")}
            </Button>
          </div>
        ))}
    </DoctorsFrame>
  )
}

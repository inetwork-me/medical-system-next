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
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-media-query"
import { BRANCHES, CLINICS_TODAY } from "../data"
import { ClinicsFrame } from "../frame"
import { useClinicText } from "../text"
import { ClinicCard } from "./clinic-card"
import { useClinicActions, useClinicsSource, type CardClinic, type Chip } from "./source"

const CHIPS: Chip[] = ["all", "open", "busy", "paused"]
/** Mobile shows the first 5 clinics, then "Show 28 more clinics" (counted). */
const MOBILE_FIRST = 5

/**
 * Clinics · Clinics (module tab 1): 4 KPI cards (2 per row on mobile); search · branch · status chips (mobile: search,
 * then chips); clinic cards 3 / 2 / 1 per row. Actions: Export, Add clinic.
 * On the real session the clinic count, the open count, the status and the place come from the API; every figure that has no
 * source yet (doctors, today's visits, waits, rooms, head of clinic) says "Not available yet" instead of showing a number (D49).
 * The server pages at 50; the screen has no pager yet (UI request), so page 1 shows.
 */
export function ClinicsList() {
  const { t, b, locale, cardStatus, place, dates } = useClinicText()
  const tn = useTranslations("shell.nav")
  const na = useTranslations("common.availability")("notAvailable")
  const tr = useTranslations("common.actions")("tryAgain")
  const mobile = useIsMobile()
  const [query, setQuery] = React.useState("")
  const [chip, setChip] = React.useState<Chip>("all")
  const [branch, setBranch] = React.useState(BRANCHES[0].key)
  const [expanded, setExpanded] = React.useState(false)

  const src = useClinicsSource(query, chip)
  const act = useClinicActions(query, chip)
  const live = src.live
  const k = src.kpi
  const rows = src.cards
  const shown = mobile && !expanded ? rows.slice(0, MOBILE_FIRST) : rows
  const clear = () => {
    setQuery("")
    setChip("all")
  }

  const exportList = async () => {
    const file = `clinics-${stamp()}.xlsx`
    if (live) {
      const ok = await act.exportXlsx()
      if (ok) toast.success(t("exported"), { description: t("exportedText", { file }) })
      else toast.error(t("exportFailed"), { description: t("loadFailedText"), retry: () => void exportList() })
      return
    }
    const head = (["clinic", "status", "place", "head", "doctors", "rooms", "seen", "booked", "waiting", "avgWait"] as const).map((c) => t(`col.${c}`))
    const num = (v: number | undefined) => (v === undefined ? na : String(v))
    const body = rows.map((c: CardClinic) => [
      b(c.name),
      cardStatus(c),
      place(c),
      c.head ? b(c.head.name) : na,
      num(c.doctorCount ?? undefined),
      num(c.roomCount ?? undefined),
      num(c.today?.seen),
      num(c.today?.booked),
      num(c.today?.waiting),
      num(c.today?.avgWait),
    ])
    saveBlob(xlsxBlob(head, body, { sheet: tn("clinics"), rtl: locale === "ar" }), file)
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
  // Add clinic (CLN-02) is not on the API yet: on the real session the button stays, switched off and labelled (D49).
  const addButton = live ? (
    <UnavailableTip>
      <Button disabled>
        <Icon name="add" size={24} />
        {t("addClinic")}
      </Button>
    </UnavailableTip>
  ) : (
    <Button asChild>
      <Link data-flow="cl-add" href="/clinics/new">
        <Icon name="add" size={24} />
        {t("addClinic")}
      </Link>
    </Button>
  )

  return (
    <ClinicsFrame
      actions={
        <>
          {live ? act.canExport && exportButton : <IfCan module="clinics" action="export">{exportButton}</IfCan>}
          {live ? act.canCreate && addButton : <IfCan module="clinics" action="create">{addButton}</IfCan>}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <StatCard
          icon="hospital"
          tile="accent"
          label={t("kpi.clinics")}
          value={k ? k.clinics : loadingValue}
          delta={k ? t("kpi.open", { n: k.open }) : undefined}
          caption={t("kpi.rightNow")}
          className="max-md:p-4"
        />
        <StatCard
          icon="people"
          tile="info"
          label={t("kpi.onDuty")}
          value={!k ? loadingValue : k.onDuty ?? dash}
          delta={!k ? undefined : k.onDuty === null ? na : t("kpi.of", { n: k.doctors ?? 0 })}
          deltaTone={k && k.onDuty === null ? "neutral" : "info"}
          caption={t("kpi.today")}
          className="max-md:p-4"
        />
        <StatCard
          icon="profile-2user"
          tile="success"
          label={t("kpi.patients")}
          value={!k ? loadingValue : k.seen ?? dash}
          delta={!k ? undefined : k.seen === null || k.seenDelta === null ? na : `${k.seenDelta >= 0 ? "+" : "−"}${Math.abs(k.seenDelta)}%`}
          deltaTone={k && (k.seen === null || k.seenDelta === null) ? "neutral" : "success"}
          caption={t("kpi.vsLast", { day: dates.weekdayShort(live ? new Date() : CLINICS_TODAY) })}
          className="max-md:p-4"
        />
        <StatCard
          icon="clock"
          tile="warning"
          label={t("kpi.avgWait")}
          value={!k ? loadingValue : k.avgWait === null ? dash : t("kpi.minutes", { n: k.avgWait })}
          delta={!k ? undefined : k.avgWait === null ? na : k.longest ? t("kpi.longestValue", { clinic: b(k.longest.name), n: k.longest.avgWait }) : undefined}
          deltaTone={k && k.avgWait === null ? "neutral" : "warning"}
          caption={t("kpi.longest")}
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
          // Doctor and head-of-clinic names have no source yet, so the box does not search them on the real session (D49).
          title={live ? t("filters.searchNote", { reason: na }) : undefined}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="md:w-70"
        />
        <Select value={branch} onValueChange={setBranch}>
          <SelectTrigger className="hidden w-50 md:flex" aria-label={t("filters.branch")}>
            <SelectValue>{live ? b(src.branch) : undefined}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {live ? (
              <SelectItem value={branch}>{b(src.branch)}</SelectItem>
            ) : (
              BRANCHES.map((br) => (
                <SelectItem key={br.key} value={br.key}>
                  {b(br.name)}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filters.status")}>
          {CHIPS.map((c) => (
            <FilterChip key={c} selected={chip === c} count={src.counts?.[c]} onClick={() => setChip(c)}>
              {c === "all" ? t("filters.all") : t(`statusShort.${c}`)}
            </FilterChip>
          ))}
        </div>
      </div>

      {src.state === "loading" ? (
        <div className="@container" role="status" aria-label={t("loading")}>
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @5xl:grid-cols-3 @5xl:gap-6">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-64 w-full rounded-xl" />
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
            icon="hospital"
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
            {shown.map((c: CardClinic) => (
              <ClinicCard key={c.key} clinic={c} />
            ))}
          </div>
        </div>
      )}
      {src.state === "ready" && shown.length < rows.length && (
        <Button variant="outline" size="lg" className="w-full" onClick={() => setExpanded(true)}>
          {t("showMore", { n: rows.length - shown.length })}
        </Button>
      )}
    </ClinicsFrame>
  )
}

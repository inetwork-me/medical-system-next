"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { getTreasuryLookups, type ApiTreasuryLookups, type ApiTreasuryName, type ApiTreasuryPerson, type ApiTreasuryRow, type ApiTreasuryShiftRow } from "@/lib/api"
import { moduleById } from "@/config/modules"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { NoAccessCard } from "@/components/shell/permissions"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { moduleHome } from "@/lib/modules"
import { sessionStore } from "./kit"
import { useTreasuryText } from "./parts"

/* Treasury on the real API: the pieces every live tab shares. The API counts in halalas; the screens print riyals. */

export const riyals = (halalas: number) => halalas / 100
export const clock = (iso: string) => iso.slice(11, 16)
/** Where the breadcrumb "Treasury" goes: the first tab that is on the API. */
export const treasuryHome = () => moduleHome(moduleById("treasury"))

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" })
/** "2026-12-02": today in Riyadh. */
export const riyadhToday = () => DAY.format(new Date())

/** Halalas typed as riyals ("1,250.50" is 125050); null when it is not an amount. */
export function halalasOf(text: string): number | null {
  const s = text.replace(/,/g, "").trim()
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null
}

/** A version 4 UUID; `crypto.randomUUID` is missing when the clinic opens the page without https. */
function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** One key per save: pressing Save again with the same fields sends the same key, so a lost answer never saves twice. */
export function useSaveKey() {
  const last = React.useRef<{ fields: string; key: string } | null>(null)
  return (fields: string) => {
    if (last.current?.fields !== fields) last.current = { fields, key: newKey() }
    return last.current.key
  }
}

/** Names and money of the API's rows in the page's language. */
export function useLiveText() {
  const locale = useLocale()
  const t = useTranslations("treasury")
  const text = useTreasuryText()
  const named = (x: ApiTreasuryName) => (locale === "ar" ? x.name_ar || x.name_en : x.name_en)
  return {
    ...text,
    locale: locale === "ar" ? ("ar" as const) : ("en" as const),
    named,
    who: (p: ApiTreasuryPerson | null) => (p ? named(p) : "—"),
    firstOf: (p: ApiTreasuryPerson | null) => (p ? named(p).split(" ")[0] : "—"),
    /** "SAR 500" from halalas; halalas stay when there are any. */
    sar: (halalas: number) => text.money(riyals(halalas), { whole: true }),
    /** "Counter 1" / "Counter 1 night". */
    place: (s: ApiTreasuryName & { night: boolean }) => (s.night ? t("night", { name: named(s) }) : named(s)),
  }
}

export const placeOf = (s: ApiTreasuryShiftRow) => ({ ...s.treasury, night: s.night })

/** No treasury.view: the module's own words on the real session, the shared card in the sample build. */
export function TreasuryDenied() {
  const t = useTranslations("treasury.live")
  const live = useAuthMode() === "api"
  return (
    <PageContainer>
      {live ? (
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={t("deniedTitle")} description={t("deniedText")} className="py-16" />
        </div>
      ) : (
        <NoAccessCard module="treasury" />
      )}
    </PageContainer>
  )
}

/**
 * The treasuries, bank accounts and tab numbers of the branch, and the lists its dialogs pick from. The list of a tab says when the server can't be
 * reached; without the lookups the picker offers All treasuries only.
 */
export function useTreasuryLookups() {
  const [lookups, setLookups] = React.useState<ApiTreasuryLookups | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const ctl = new AbortController()
    getTreasuryLookups(ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setLookups(res.data)
      },
      () => undefined
    )
    return () => ctl.abort()
  }, [tick])
  return { lookups, reloadLookups: () => setTick((n) => n + 1) }
}

const pickerStore = sessionStore<{ treasury: number | null }>("ms.treasury.live.picker", { treasury: null })
/** The picked treasury (null = all), kept while the person moves between the tabs. One of another branch counts as all. */
export function useLivePicker(lookups: ApiTreasuryLookups | null) {
  const stored = pickerStore.useSlice((s) => s.treasury)
  const known = stored === null || lookups === null || lookups.treasuries.some((x) => x.id === stored)
  return [known ? stored : null, (treasury: number | null) => pickerStore.commit({ treasury })] as const
}

/** The module frame: the tabs that are on the API with their counts, and the tab's actions. */
export function TreasuryFrameLive({ tabs, actions, children }: { tabs?: ApiTreasuryLookups["tabs"]; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="treasury" always counts={Object.fromEntries(Object.entries(tabs ?? {}).filter(([, n]) => n > 0))} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/** The treasury picker with the branch's own treasuries, and the day as text (the list is always today's). */
export function ToolbarLive({ treasuries, value, onChange }: { treasuries: ApiTreasuryRow[]; value: number | null; onChange: (v: number | null) => void }) {
  const t = useTranslations("treasury")
  const { named } = useLiveText()
  const dates = useDates()
  const today = riyadhToday()
  const options = [{ value: "all", label: t("allTreasuries") }, ...treasuries.map((x) => ({ value: String(x.id), label: named(x) }))]
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <Segmented size="sm" value={value === null ? "all" : String(value)} onValueChange={(v) => onChange(v === "all" ? null : Number(v))} options={options} aria-label={t("pickerLabel")} className="w-max" />
      </div>
      <span className="hidden flex-1 md:block" />
      <span className="inline-flex h-9 w-fit shrink-0 items-center gap-2 rounded-md border bg-card px-3 text-sm text-foreground">
        <Icon name="calendar" size={18} />
        {t("today", { day: `${dates.weekdayShort(today)} ${dates.dayMonth(today)}` })}
      </span>
    </div>
  )
}

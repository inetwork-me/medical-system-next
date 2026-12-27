"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { dateFormatter } from "@/i18n/dates"
import { Link, usePathname } from "@/i18n/navigation"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { useSampleData } from "@/components/shell/session"
import { readOrgBranding } from "@/lib/org"
import { can } from "@/lib/permissions"
import { HELP_TODAY, OWNERS, type ChangeKind, type GuideStatus, type Priority, type ReqStatus, type RoadmapStatus } from "./data"
import { useRequests } from "./store"
import { useOpenSupportRequests } from "./support-badge"

export { Card, IconTile, KvRows, Latin, MiniStat, MobileList, MobileRow, Note, StatGrid, Table, TD, TH, ltr } from "@/modules/stock/parts"
export { MobilePageBar } from "@/modules/stock/frame"
export { num } from "@/modules/billing/money"

export const HELP_HREF = "/help"
export const GUIDES_HREF = "/help/guides"
export const NEWS_HREF = "/help/whats-new"
export const STATUS_HREF = "/help/status"
export const REQUESTS_HREF = "/help/requests"
export const NEW_REQUEST_HREF = "/help/requests/new"
export const topicHref = (id: string) => `/help/topics?topic=${id}`
export const articleHref = (slug: string) => `/help/articles?slug=${slug}`
export const searchHref = (q: string) => `/help/search?q=${encodeURIComponent(q)}`
export const guideHref = (id: string) => `/help/guides/guide?id=${encodeURIComponent(id)}`
export const editHref = (id: string) => `/help/guides/edit?id=${encodeURIComponent(id)}`
export const requestHref = (id: string) => `/help/requests/request?id=${encodeURIComponent(id)}`
export const askHref = (area?: string, type?: string) => `${NEW_REQUEST_HREF}${area || type ? "?" : ""}${[area && `area=${area}`, type && `type=${type}`].filter(Boolean).join("&")}`

/** Who may write Al Noor guides: "Help guides: edit" is on for admins (Settings › edit). */
export const canEditGuides = () => can("settings", "edit")

const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]

export function useHelpText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const t = useTranslations("help")
  const b = (v: Bi) => bi(v, locale)
  const parse = (iso: string) => new Date(Date.parse(iso.slice(0, 10) + "T00:00:00Z"))
  // v13.5: dates follow the main calendar ("8 Jumada II" by default, "2 Dec" when it's Gregorian).
  const f = dateFormatter(locale)
  const date = (iso: string, year?: boolean) => `${f.dayMonth(iso)}${year ? ` ${f.year(iso)}` : ""}`
  return {
    ar,
    locale,
    b,
    date,
    owner: (id: string) => (OWNERS[id] ? b(OWNERS[id]) : id),
    /** "Sun 22 Nov 09:12" / "Today 09:30". */
    stamp: (at: string) => (at.slice(0, 10) === HELP_TODAY ? t("todayAt", { time: at.slice(11, 16) }) : `${(ar ? DAYS_AR : DAYS_EN)[parse(at).getUTCDay()]} ${date(at)} ${at.slice(11, 16)}`),
    /** List dates: "Today 09:30" · "Yesterday" · "12 Nov". */
    when: (at: string) => {
      const d = at.slice(0, 10)
      if (d === HELP_TODAY) return at.length > 10 ? t("todayAt", { time: at.slice(11, 16) }) : t("today")
      if (Math.round((Date.parse(HELP_TODAY) - Date.parse(d)) / 86_400_000) === 1) return t("yesterday")
      return date(d)
    },
    monthYear: (iso: string) => f.monthYear(`${iso.slice(0, 7)}-15`),
  }
}

/* ------------------------------------------------------------------ badges */

const GUIDE_TONE: Record<GuideStatus, StatusTone> = { published: "success", draft: "neutral", reviewDue: "warning" }
export function GuideBadge({ status, className }: { status: GuideStatus; className?: string }) {
  const t = useTranslations("help.status.guide")
  return (
    <StatusBadge tone={GUIDE_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}
const REQ_TONE: Record<ReqStatus, StatusTone> = { waiting: "warning", inProgress: "info", planned: "info", solved: "success" }
export function ReqBadge({ status, className }: { status: ReqStatus; className?: string }) {
  const t = useTranslations("help.status.req")
  return (
    <StatusBadge tone={REQ_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}
const CHANGE_TONE: Record<ChangeKind, StatusTone> = { new: "info", improved: "success", changed: "warning", fixed: "neutral" }
export function ChangeChip({ kind, className }: { kind: ChangeKind; className?: string }) {
  const t = useTranslations("help.status.change")
  return <Chip tone={CHANGE_TONE[kind]} className={className}>{t(kind)}</Chip>
}
const ROAD_TONE: Record<RoadmapStatus, StatusTone> = { planned: "info", testing: "warning", exploring: "neutral", later: "neutral" }
export function RoadBadge({ status }: { status: RoadmapStatus }) {
  const t = useTranslations("help.status.road")
  return <StatusBadge tone={ROAD_TONE[status]}>{t(status)}</StatusBadge>
}
export function PriorityText({ p }: { p: Priority }) {
  const t = useTranslations("help.priority")
  return <span className={cn(p === "high" || p === "urgent" ? "text-destructive" : "text-foreground")}>{t(p)}</span>
}

const CHIP = {
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
  neutral: "bg-secondary text-muted-foreground",
  accent: "bg-accent text-primary",
} as const
export function Chip({ tone = "neutral", icon, className, children }: { tone?: keyof typeof CHIP; icon?: IconName; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-sm px-2 text-xs font-medium whitespace-nowrap", CHIP[tone], className)}>
      {icon && <Icon name={icon} size={12} />}
      <bdi>{children}</bdi>
    </span>
  )
}

/** Row with an icon tile, title, sub and chevron (most read, guides, related, panel lists). */
export function LinkRow({ href, icon, title, sub, onClick, tone = "accent" }: { href?: string; icon?: IconName; title: React.ReactNode; sub?: React.ReactNode; onClick?: () => void; tone?: "accent" | "muted" }) {
  const inner = (
    <>
      {icon && (
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", tone === "accent" ? "bg-accent text-primary" : "bg-muted text-foreground")}>
          <Icon name={icon} size={16} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm text-foreground">{title}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </span>
      <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground" />
    </>
  )
  const cls = "flex w-full items-center gap-3 rounded-sm py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
  return (
    <li className="border-b last:border-b-0">
      {href ? (
        <Link href={href} className={cls}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={cls}>
          {inner}
        </button>
      )}
    </li>
  )
}

/* ------------------------------------------------------------------ frame */

const TABS = [
  { key: "home", href: HELP_HREF },
  { key: "guides", href: GUIDES_HREF },
  { key: "news", href: NEWS_HREF },
  { key: "status", href: STATUS_HREF },
  { key: "requests", href: REQUESTS_HREF },
] as const

/**
 * Help & support tabs (top-level screens only): Home · guides of the group · What's new · System status · Support requests. The sample build shows the
 * design's group and its 3 open requests; a real session names its own group and counts its own requests (HLP-08); the home and the list bring that number themselves.
 */
function HelpTabs() {
  const t = useTranslations("help.tabs")
  const pathname = usePathname()
  const sample = useSampleData()
  const sampleOpen = useRequests().filter((r) => r.status !== "solved").length
  const liveOpen = useOpenSupportRequests(!sample && pathname !== REQUESTS_HREF && pathname !== HELP_HREF)
  const open = sample ? sampleOpen : liveOpen
  const { b } = useHelpText()
  const brand = readOrgBranding()
  const group = brand ? b(brand.short) : ""
  const label = (key: (typeof TABS)[number]["key"]) => (key !== "guides" || sample ? t(key) : group ? t("guidesOf", { name: group }) : t("guidesPlain"))
  const navRef = React.useRef<HTMLElement>(null)
  const current = [...TABS].reverse().find((x) => pathname === x.href || (x.href !== HELP_HREF && pathname.startsWith(x.href)))?.key ?? "home"
  React.useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>("[aria-current=page]")
    const nav = navRef.current
    if (!el || !nav || nav.scrollWidth <= nav.clientWidth) return
    const n = nav.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    if (r.left < n.left) nav.scrollLeft -= n.left - r.left + 16
    else if (r.right > n.right) nav.scrollLeft += r.right - n.right + 16
  }, [current])
  return (
    <nav ref={navRef} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-1">
        {TABS.map((tab) => {
          const on = current === tab.key
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              data-state={on ? "active" : "inactive"}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs md:px-3.5"
            >
              {label(tab.key)}
              {tab.key === "requests" && open > 0 && (
                <span className={cn("hidden h-5 items-center rounded-full px-1.5 text-xs font-medium tabular-nums md:inline-flex", on ? "bg-accent text-accent-foreground" : "bg-card text-muted-foreground")}>{open}</span>
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

export function HelpFrame({ actions, children }: { actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<HelpTabs />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/* ------------------------------------------------------------------ toasts used across pages */

export function useHelpToasts() {
  const t = useTranslations("help.toast")
  const { b } = useHelpText()
  return {
    linkCopied: () => {
      try {
        void navigator.clipboard?.writeText(window.location.href)
      } catch {}
      toast.info(t("linkCopied"), { description: t("linkCopiedText", { name: b({ en: "Al Noor", ar: "مجمع النور" }) }) })
    },
    pdf: (file: string) => toast.info(t("pdf"), { description: file }),
  }
}

/** Was this helpful? Yes → thanks toast · No → "What was missing?" dialog (opened by the caller). */
export function Helpful({ onNo, onYes, label, answer, className }: { onNo: () => void; onYes: () => void; label?: string; /** What the reader answered before; it may be changed. */ answer?: boolean; className?: string }) {
  const t = useTranslations("help.helpful")
  const picked = "border-primary text-primary"
  return (
    <div className={cn("flex items-center gap-3 rounded-[10px] border p-3 ps-4", className)}>
      <span className="flex-1 text-sm text-foreground">{label ?? t("question")}</span>
      <Button variant="outline" size="sm" aria-pressed={answer === undefined ? undefined : answer} className={cn(answer === true && picked)} onClick={onYes}>
        {t("yes")}
      </Button>
      <Button variant="outline" size="sm" aria-pressed={answer === undefined ? undefined : !answer} className={cn(answer === false && picked)} onClick={onNo}>
        {t("no")}
      </Button>
    </div>
  )
}

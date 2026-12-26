"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getSettingsOverview, type ApiSettingsAttention, type ApiSettingsOverview, type ApiSettingsSections } from "@/lib/api"
import { canOpenSection } from "./access"
import { useAuthMode } from "@/components/shell/session"
import { attentionDots, attentionItems, sectionFacts, type Attention } from "./checks"
import { TWO_STEP_FROM } from "./data"
import { SettingsFrame, useAllowedSections, useDayMonth, useSetText } from "./frame"
import { SECTION_GROUPS, sectionById, type SectionDef, type SectionId } from "./sections"
import { useBranches, usePlan, useQuiet, useRoles, useRules, useSecurity, useUsers, useZatcaUnits } from "./store"

type Dots = Partial<Record<SectionId, boolean>>
type AttentionRow = Pick<Attention, "kind" | "href" | "icon" | "tone"> & { title: string; detail: string; button: string }

/** One-line status under each section (Overview cards and the mobile list), sample build. */
function useSampleStatus() {
  const { t, b, n, l } = useSetText()
  const day = useDayMonth()
  const f = sectionFacts(useUsers(), useBranches(), useZatcaUnits())
  const roleCount = useRoles().length
  const twoStepRoles = useSecurity().twoStepRoles.length
  const rules = useRules().length
  const plan = usePlan()
  const quiet = useQuiet()
  return (id: SectionId): string => {
    switch (id) {
      case "branches":
        return t("status.branches", { count: f.branches, drafts: f.drafts })
      case "plan":
        return t("status.plan", { plan: b(plan.def.name), date: day(plan.renews) })
      case "users":
        return t("status.users", { active: n(f.active), invited: n(f.invited) })
      case "roles":
        return t("status.roles", { count: roleCount })
      case "modules":
        return t("status.modules", { count: f.modules })
      case "integrations":
        return t("status.integrations", { count: f.integrations, warnings: f.warnings })
      case "security":
        return t("status.security", { count: twoStepRoles })
      case "notifications":
        return quiet.on ? t("status.notifications", { count: rules, from: l(quiet.from), to: l(quiet.to) }) : t("status.notificationsNoQuiet", { count: rules })
      case "overview":
        return ""
      default:
        return t(`status.${id}`)
    }
  }
}

const TONE: Record<Attention["tone"], string> = {
  destructive: "bg-destructive-soft text-destructive",
  warning: "bg-warning-soft text-warning-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
}

/** Icon tile for section cards and rows (36, accent tint, primary icon). */
function Tile({ s }: { s: SectionDef }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
      <Icon name={s.icon} size={20} />
    </span>
  )
}

/** The attention rows of the sample build. */
function useSampleAttention(): AttentionRow[] {
  const { t, b, n } = useSetText()
  const day = useDayMonth()
  const items = attentionItems(useUsers(), useZatcaUnits(), usePlan().sms).filter((a) => canOpenSection(a.section))
  const branches = useBranches()
  const text = (a: Attention) => {
    switch (a.kind) {
      case "zatca": {
        const branch = branches.find((x) => x.key === a.values.branch)!
        return { title: t("attention.zatca", { days: a.values.days }), detail: t("attention.zatcaDetail", { branch: b(branch.name) }), button: t("attention.renew") }
      }
      case "twoStep":
        return { title: t("attention.twoStep", { count: a.values.count }), detail: t("attention.twoStepDetail", { date: day(TWO_STEP_FROM) }), button: t("attention.view") }
      case "invites":
        return { title: t("attention.invites", { count: a.values.count }), detail: t("attention.invitesDetail", { soon: a.values.soon }), button: t("attention.view") }
      case "sms":
        return {
          title: t("attention.sms", { pct: a.values.pct }),
          detail: t("attention.smsDetail", { used: n(Number(a.values.used)), quota: n(Number(a.values.quota)) }),
          button: t("attention.plan"),
        }
    }
  }
  return items.map((a) => ({ kind: a.kind, href: a.href, icon: a.icon, tone: a.tone, ...text(a) }))
}

/**
 * Needs your attention (Widget / Set Attention): ZATCA certificate (red, Renew), users without 2-step (View), invites not
 * accepted (View), SMS usage (Plan). Rows for sections the user can't open are left out; the card hides when none are left.
 */
function AttentionCard({ rows }: { rows: AttentionRow[] }) {
  const { t } = useSetText()
  if (!rows.length) return null
  return (
    <section className="flex flex-col gap-2 rounded-xl border bg-card p-4 md:px-5 md:py-6">
      <header className="flex flex-col gap-1 pb-2">
        <h2 className="text-lg font-semibold text-foreground">{t("attention.title")}</h2>
        <p className="text-xs text-muted-foreground">{t("attention.sub")}</p>
      </header>
      <ul className="flex flex-col divide-y">
        {rows.map((a) => (
          <li key={a.kind} className="flex items-center gap-3 py-3">
            <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", TONE[a.tone])}>
              <Icon name={a.icon} size={20} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-sm font-medium text-foreground">{a.title}</p>
              <p className="text-xs text-muted-foreground">{a.detail}</p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href={a.href}>{a.button}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Section cards, grouped (Widget / Set Sections): desktop = cards, 3 per row (tile, name, status, amber dot); tablet and
 * mobile = one list card per group (tile, name, status, dot, chevron).
 */
function SectionCards({ status, dots }: { status: (id: SectionId) => React.ReactNode; dots: Dots }) {
  const { t } = useSetText()
  const allowed = useAllowedSections()
  return (
    <div className="flex flex-col gap-6">
      {SECTION_GROUPS.map((g) => {
        const items = allowed.filter((s) => s.group === g)
        if (!items.length) return null
        return (
          <section key={g} className="flex flex-col gap-2.5">
            <h2 className="text-xs text-muted-foreground">{t(`groups.${g}`)}</h2>
            {/* Desktop cards */}
            <div className="hidden grid-cols-3 gap-3 xl:grid">
              {items.map((s) => (
                <Link
                  key={s.id}
                  href={s.href}
                  className="flex flex-col gap-3 rounded-xl border bg-card p-4 outline-none transition-colors hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="flex items-start justify-between gap-2">
                    <Tile s={s} />
                    {dots[s.id] && <span aria-label={t("menu.needsAttention")} role="img" className="mt-1 size-2 rounded-full bg-warning" />}
                  </span>
                  <span className="flex flex-col gap-1.5 pt-1">
                    <span className="text-sm font-medium text-foreground">{t(`sections.${s.id}`)}</span>
                    <span className="truncate text-xs text-muted-foreground">{status(s.id)}</span>
                  </span>
                </Link>
              ))}
            </div>
            {/* Tablet / mobile list */}
            <ul className="flex flex-col divide-y rounded-xl border bg-card px-4 xl:hidden">
              {items.map((s) => (
                <li key={s.id}>
                  <Link href={s.href} className="flex items-center gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <Tile s={s} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">{t(`sections.${s.id}`)}</span>
                      <span className="truncate text-xs text-muted-foreground">{status(s.id)}</span>
                    </span>
                    {dots[s.id] && <span aria-label={t("menu.needsAttention")} role="img" className="size-2 shrink-0 rounded-full bg-warning" />}
                    <Icon name="arrow-right-1" size={20} className="shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/**
 * Settings · Overview (the Settings home on mobile): Needs your attention, then the grouped section cards. Header: Audit log
 * (when the user can open it).
 */
export function SettingsOverview() {
  return useAuthMode() === "api" ? <LiveOverview /> : <SampleOverview />
}

function OverviewFrame({ dots, children }: { dots?: Dots; children: React.ReactNode }) {
  const { t } = useSetText()
  const audit = sectionById("audit")
  return (
    <SettingsFrame
      section="overview"
      dots={dots}
      actions={
        canOpenSection("audit") ? (
          <Button variant="outline" asChild>
            <Link href={audit.href}>
              <Icon name="document-text" size={20} />
              {t("actions.auditLog")}
            </Link>
          </Button>
        ) : undefined
      }
    >
      {children}
    </SettingsFrame>
  )
}

function SampleOverview() {
  const status = useSampleStatus()
  const rows = useSampleAttention()
  const dots = attentionDots(useUsers(), useZatcaUnits())
  return (
    <OverviewFrame>
      <AttentionCard rows={rows} />
      <SectionCards status={status} dots={dots} />
    </OverviewFrame>
  )
}

/** Sections with a fixed line: nothing to load for them. */
const FIXED: SectionId[] = ["general", "audit", "numbering", "account"]
/** Sections an attention row can belong to: without one of them the card never shows, so nothing is held open for it. */
const WATCHED: SectionId[] = ["integrations", "users", "plan"]

/**
 * The page on the real session: one GET for the attention rows, the status lines and the dots. The cards are links from the start;
 * their lines fill in when the answer is there. The API leaves out what the reader may not open.
 */
function LiveOverview() {
  const { t } = useSetText()
  const tc = useTranslations("common")
  const [page, setPage] = React.useState<ApiSettingsOverview | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const line = useLiveStatus(page)
  const text = useLiveAttention()

  React.useEffect(() => {
    const ctl = new AbortController()
    getSettingsOverview(ctl.signal).then(
      (res) => setPage(res.data),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [attempt])

  const loading = !page && !failed
  const dots: Dots = Object.fromEntries((page?.dots ?? []).map((id) => [id, true]))
  const status = (id: SectionId) => (loading && !FIXED.includes(id) ? <Skeleton className="my-0.5 inline-block h-3 w-24 align-middle" /> : line(id))
  return (
    <OverviewFrame dots={dots}>
      {failed ? (
        <section className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={t("attention.loadError")}
            actions={
              <Button
                onClick={() => {
                  setFailed(false)
                  setAttempt((k) => k + 1)
                }}
              >
                {tc("actions.tryAgain")}
              </Button>
            }
          />
        </section>
      ) : page ? (
        <AttentionCard rows={page.attention.map(text)} />
      ) : WATCHED.some(canOpenSection) ? (
        <div role="status" aria-busy="true" aria-label={t("attention.loading")}>
          <SkeletonCard />
        </div>
      ) : null}
      <SectionCards status={status} dots={dots} />
    </OverviewFrame>
  )
}

/** The status lines from the API's answer; empty for a section that is not in it. */
function useLiveStatus(page: ApiSettingsOverview | null) {
  const { t, b, n, l } = useSetText()
  const day = useDayMonth()
  const s: ApiSettingsSections = page?.sections ?? {}
  return (id: SectionId): string => {
    switch (id) {
      case "overview":
        return ""
      case "branches":
        return s.branches ? t("status.branches", { count: s.branches.open, drafts: s.branches.draft }) : ""
      case "plan":
        return s.plan ? t("status.plan", { plan: b({ en: s.plan.name_en, ar: s.plan.name_ar }), date: day(s.plan.renews_on) }) : ""
      case "users":
        return s.users ? t("status.users", { active: n(s.users.active), invited: n(s.users.invited) }) : ""
      case "roles":
        return s.roles ? t("status.roles", { count: s.roles.count }) : ""
      case "modules":
        return s.modules ? t("status.modules", { count: s.modules.count }) : ""
      case "integrations":
        return s.integrations ? t("status.integrations", { count: s.integrations.connected, warnings: s.integrations.warnings }) : ""
      case "security":
        return s.security ? t("status.security", { count: s.security.two_step_roles }) : ""
      case "notifications": {
        const x = s.notifications
        if (!x) return ""
        return x.quiet ? t("status.notifications", { count: x.rules, from: l(x.quiet.from), to: l(x.quiet.to) }) : t("status.notificationsNoQuiet", { count: x.rules })
      }
      default:
        return t(`status.${id}`)
    }
  }
}

/**
 * One attention row from the API's answer. Two details speak of a thing that is not running yet, so they keep the design's words and
 * say so (D49): ZATCA is not connected, and 2-step is stored but not enforced.
 */
function useLiveAttention() {
  const { t, b, n } = useSetText()
  const ta = useTranslations("common.availability")
  const day = useDayMonth()
  return (a: ApiSettingsAttention): AttentionRow => {
    switch (a.kind) {
      case "zatca":
        return {
          kind: "zatca",
          href: "/settings/integrations/zatca",
          icon: "danger",
          tone: "destructive",
          title: a.days_left < 0 ? t("attention.zatcaEnded") : t("attention.zatca", { days: a.days_left }),
          detail: `${t("attention.zatcaDetail", { branch: b({ en: a.branch_en, ar: a.branch_ar }) })} · ${ta("thirdParty")}`,
          button: t("attention.renew"),
        }
      case "two_step":
        return {
          kind: "twoStep",
          href: "/settings/users?filter=no2fa",
          icon: "security-user",
          tone: "warning",
          title: t("attention.twoStep", { count: a.count }),
          detail: `${a.required_from ? t("attention.twoStepDetail", { date: day(a.required_from) }) : t("attention.twoStepNoDate")} · ${ta("notAvailable")}`,
          button: t("attention.view"),
        }
      case "invites":
        return {
          kind: "invites",
          href: "/settings/users?filter=invited",
          icon: "user-add",
          tone: "info",
          title: t("attention.invites", { count: a.count }),
          detail: t("attention.invitesDetail", { soon: a.soon }),
          button: t("attention.view"),
        }
      case "sms":
        return {
          kind: "sms",
          href: "/settings/plan",
          icon: "sms",
          tone: "warning",
          title: t("attention.sms", { pct: a.percent }),
          detail: t("attention.smsDetail", { used: n(a.used), quota: n(a.quota) }),
          button: t("attention.plan"),
        }
    }
  }
}

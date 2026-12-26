"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import type { DocKind, DocStatus, InsurerStatus } from "./data"
import { INSURERS_HREF } from "./href"
import { preauthText } from "./insurer-rules"
import { FactRow } from "./insurers"
import { formatMoney, num, useMoney } from "./money"
import { DocStatusBadge, InitialsTile, InsurerStatusBadge, Latin, ltrRun } from "./parts"
import { useBillText } from "./text"

/** One paper as the page draws it, its words already in the language on the screen. Days are YYYY-MM-DD or a full time. */
export type PaperModel = {
  id: string
  kind: DocKind
  title: string
  format: string
  pages?: number
  detail?: string
  validTo?: string
  signedAt?: string
  /** The signing day is only a stored day: Nafath is not connected, and the row says so. */
  signedUnconnected?: boolean
  status: DocStatus
  uploadedAt?: string
}

/** What the insurer page draws, from the sample data or the API. A missing figure shows "—", never a zero. */
export type InsurerModel = {
  name: string
  short: string
  initials: string
  agreementNo: string
  status: InsurerStatus
  daysLeft?: number
  /** First and last day; missing when the agreement is not signed. */
  since?: string
  validTo?: string
  classes: string[]
  allBranches: boolean
  terms: {
    discountPct: number
    copay: { pct: number; cap?: number | null; classes: string[] } | null
    preauth: { above?: number | null; imaging?: boolean; dental?: boolean }
    claimDeadlineDays: number
    paymentDays: number
    noticeDays: number | null
  }
  stats: {
    owed: { amount: number; overdueClaims: number } | null
    claimsThisMonth: number
    claimsThisMonthAmount: number
    approvedPct?: number | null
    targetPct?: number | null
    paysInDays?: number | null
    /** Six months, SAR thousands, under an axis that ends at `top`. */
    months: { label: string; value: number }[]
    top: number
    split: { approved: number; part: number; rejected: number } | null
  }
  documents: PaperModel[]
  documentsTotal: number
  contacts: { role: string; name?: string; phone?: string; email?: string }[]
}

const pct = (n: number) => ltrRun(`${n}%`)

/** "VIP, A, B, C" / "B and C" — "VIP و A و B و C" / "B و C". */
function useClassList() {
  const locale = useLocale()
  return (xs: string[], and = false) => {
    if (locale === "ar") return xs.map(ltrRun).join(" و ")
    if (!and || xs.length < 2) return xs.join(", ")
    return `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`
  }
}

function Card({ title, description, action, children, className }: { title: string; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4 @3xl/ins:p-5", className)}>
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub: React.ReactNode; tone?: "warning" | "success" | "destructive" }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[10px] bg-muted p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold text-foreground tabular-nums">{value}</span>
      <span className={cn("text-xs", tone === "warning" ? "text-warning-soft-foreground" : tone === "success" ? "text-success" : tone === "destructive" ? "text-destructive" : "text-muted-foreground")}>{sub}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ header */

/**
 * Widget / Bill Insurer Header: initials tile, name, agreement no. + since, classes · branches, tags (status, Until …);
 * tiles: owed to us (+ claims over the payment days), claims this month, approved % vs target, pay days vs agreement.
 */
export function InsurerHeaderView({ ins }: { ins: InsurerModel }) {
  const t = useTranslations("billing.insurer")
  const { date } = useBillText()
  const third = useTranslations("common.availability")("thirdParty")
  const money = useMoney()
  const classes = useClassList()
  const s = ins.stats
  const list = ins.classes.length ? classes(ins.classes) : t("noData")
  const tags = (
    <div className="flex flex-wrap items-center gap-2">
      <InsurerStatusBadge status={ins.status} days={ins.daysLeft} />
      {ins.validTo && (
        <span className="inline-flex h-5 items-center gap-1.5 rounded-sm bg-secondary px-2 text-xs font-medium text-muted-foreground">
          <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground" />
          {t("until", { date: date(ins.validTo) })}
        </span>
      )}
    </div>
  )
  return (
    <section className="@container/ih flex flex-col gap-4 rounded-xl border bg-card p-4 @3xl/ih:p-5">
      <div className="flex items-start gap-4">
        <InitialsTile initials={ins.initials} size={56} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-xl font-semibold text-foreground">{ins.name}</h2>
          <p className="text-sm text-muted-foreground">
            <bdi>
              {ins.since
                ? t("agreement", { no: ltrRun(ins.agreementNo), date: date(ins.since) })
                : t("agreementUnsigned", { no: ltrRun(ins.agreementNo) })}
            </bdi>
          </p>
          <p className="text-xs text-muted-foreground">
            <bdi>{ins.allBranches ? t("classes", { list, branches: t("allBranches") }) : t("classesOnly", { list })}</bdi>
          </p>
          <div className="pt-1 @3xl/ih:hidden">{tags}</div>
        </div>
        <div className="hidden shrink-0 @3xl/ih:block">{tags}</div>
      </div>
      <div className="grid grid-cols-2 gap-3 @3xl/ih:grid-cols-4">
        <Tile
          label={t("tile.owed")}
          value={s.owed ? money(s.owed.amount, { whole: true }) : t("noData")}
          sub={!s.owed ? third : s.owed.overdueClaims ? t("tile.owedText", { n: s.owed.overdueClaims, days: ins.terms.paymentDays }) : t("tile.owedNone")}
          tone={s.owed?.overdueClaims ? "warning" : undefined}
        />
        <Tile label={t("tile.claims")} value={s.claimsThisMonth ? num(s.claimsThisMonth) : t("noData")} sub={s.claimsThisMonthAmount ? money(s.claimsThisMonthAmount, { whole: true }) : t("noData")} />
        <Tile
          label={t("tile.approved")}
          value={s.approvedPct != null ? <bdi>{pct(s.approvedPct)}</bdi> : t("noData")}
          sub={s.targetPct != null ? <bdi>{t("tile.target", { pct: pct(s.targetPct) })}</bdi> : t("noData")}
          tone={s.approvedPct != null && s.targetPct != null ? (s.approvedPct >= s.targetPct ? "success" : "destructive") : undefined}
        />
        <Tile
          label={t("tile.payIn")}
          value={s.paysInDays != null ? t("tile.payInValue", { n: s.paysInDays }) : t("noData")}
          sub={t("tile.agreementSays", { n: ins.terms.paymentDays })}
          tone={s.paysInDays != null ? (s.paysInDays <= ins.terms.paymentDays ? "success" : "destructive") : undefined}
        />
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ terms + papers */

/** Widget / Bill Insurer Terms: Agreement terms (6 rows) and Papers (status, download, Upload). */
export function InsurerTermsView({ ins, onUpload, uploading, onDownload, busyPaper }: { ins: InsurerModel; onUpload?: () => void; uploading?: boolean; onDownload: (d: PaperModel) => void; busyPaper?: string | null }) {
  const t = useTranslations("billing.insurer")
  const { locale, date } = useBillText()
  const third = useTranslations("common.availability")("thirdParty")
  const dates = useDates()
  const classes = useClassList()
  const sar = (n: number) => formatMoney(n, locale, { whole: true })
  const c = ins.terms.copay
  const copayClasses = c?.classes.length ? classes(c.classes, true) : t("noData")
  const r = ins.terms.preauth
  const preauth = t(`terms.${preauthText(r)}`, { amount: r.above != null ? sar(r.above) : "" })

  const meta = (d: PaperModel) => {
    const parts: string[] = [d.format]
    if (d.pages) parts.push(t("papers.pages", { n: d.pages }))
    if (d.detail) parts.push(d.detail)
    if (d.signedAt) parts.push(t("papers.signed", { date: date(d.signedAt) }), ...(d.signedUnconnected ? [third] : []))
    else if (d.validTo) parts.push(t("papers.ends", { date: date(d.validTo) }))
    if (d.uploadedAt && d.status === "checking") parts.push(t("papers.uploadedBy", { date: dates.dayMonth(d.uploadedAt) }))
    return parts.join(" · ")
  }

  return (
    <div className="flex flex-col gap-4 @3xl/ins:gap-6">
      <Card title={t("terms.title")} description={t("terms.text", { insurer: ins.short })}>
        <div className="flex flex-col">
          <FactRow label={t("terms.discount")}>
            <bdi>{pct(ins.terms.discountPct)}</bdi>
          </FactRow>
          <FactRow label={t("terms.copay")}>
            <bdi>
              {!c
                ? t("noData")
                : c.cap != null
                  ? t("terms.copayValue", { pct: pct(c.pct), cap: sar(c.cap), classes: copayClasses })
                  : t("terms.copayNoCap", { pct: pct(c.pct), classes: copayClasses })}
            </bdi>
          </FactRow>
          <FactRow label={t("terms.preauth")}>{preauth}</FactRow>
          <FactRow label={t("terms.deadline")}>{t("terms.deadlineValue", { n: ins.terms.claimDeadlineDays })}</FactRow>
          <FactRow label={t("terms.payment")}>{t("terms.paymentValue", { n: ins.terms.paymentDays })}</FactRow>
          <FactRow label={t("terms.notice")} last>
            {ins.terms.noticeDays != null ? t("terms.noticeValue", { n: ins.terms.noticeDays }) : t("noData")}
          </FactRow>
        </div>
      </Card>

      <Card
        title={t("papers.title")}
        description={t("papers.text", { n: ins.documentsTotal })}
        action={
          onUpload ? (
            <Button variant="outline" size="sm" onClick={onUpload} disabled={uploading} aria-busy={uploading}>
              <Icon name="document-upload" size={24} />
              {t("papers.upload")}
            </Button>
          ) : undefined
        }
      >
        {ins.documents.length === 0 ? (
          <EmptyState icon="document-text" title={t("papers.empty")} description={t("papers.emptyText")} className="py-8" />
        ) : (
          <ul className="flex flex-col">
            {ins.documents.map((d) => (
              <li key={d.id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon name="document-text" size={20} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{d.title}</span>
                  <span className="text-xs text-muted-foreground">{meta(d)}</span>
                </div>
                <DocStatusBadge status={d.status} kind={d.kind} validTo={d.validTo} />
                <Button variant="ghost" size="icon-sm" onClick={() => onDownload(d)} disabled={busyPaper === d.id} aria-busy={busyPaper === d.id} aria-label={t("papers.download", { name: d.title })}>
                  <Icon name="document-download" size={24} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ side */

/** Widget / Bill Insurer Side: claims bars for the last 6 months (this month highlighted), the split, View claims; Who to call. */
export function InsurerSideView({ ins, claims }: { ins: InsurerModel; /** Where "View claims" goes; no button without it. */ claims?: string }) {
  const t = useTranslations("billing.insurer")
  const s = ins.stats
  const max = s.top
  const hasClaims = s.months.some((m) => m.value > 0)
  return (
    <div className="flex flex-col gap-4 @3xl/ins:gap-6">
      <Card title={t("chart.title")} description={t("chart.text")}>
        {hasClaims ? (
          <div className="flex gap-3">
            <div className="flex h-30 w-7 flex-col justify-between text-xs text-muted-foreground tabular-nums">
              {[3, 2, 1, 0].map((n) => (
                <span key={n} className="leading-4">
                  {num((max * n) / 3, 4)}
                </span>
              ))}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="relative flex h-30 items-end">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} aria-hidden className="absolute inset-x-0 h-px bg-border" style={{ bottom: `${(i * 100) / 4}%` }} />
                ))}
                {s.months.map(({ label, value }, i) => (
                  <div key={i} className="relative flex h-full flex-1 items-end justify-center">
                    <span
                      className={cn("w-[18px] rounded-t-[4px]", i === 5 ? "bg-primary" : "bg-blue-200 dark:bg-blue-900")}
                      style={{ height: `${Math.min(100, (value / max) * 100)}%` }}
                      title={`${label} · ${num(value, 2)}`}
                    />
                  </div>
                ))}
              </div>
              <div className="flex text-xs text-muted-foreground">
                {s.months.map((m, i) => (
                  <span key={i} className="flex-1 text-center">
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("chart.empty")}</p>
        )}
        <div className="flex flex-col">
          <FactRow label={t("chart.approved")} tone="success">
            <bdi>{s.split ? pct(s.split.approved) : t("noData")}</bdi>
          </FactRow>
          <FactRow label={t("chart.part")}>
            <bdi>{s.split ? pct(s.split.part) : t("noData")}</bdi>
          </FactRow>
          <FactRow label={t("chart.rejected")} tone="destructive" last>
            <bdi>{s.split ? pct(s.split.rejected) : t("noData")}</bdi>
          </FactRow>
        </div>
        {claims && (
          <Button variant="outline" size="sm" className="w-full" asChild>
            <Link href={claims}>{t("chart.view", { insurer: ins.short })}</Link>
          </Button>
        )}
      </Card>

      {ins.contacts.length > 0 && (
        <Card title={t("contacts.title")}>
          <ul className="flex flex-col">
            {ins.contacts.map((c, i) => (
              <li key={i} className="flex flex-col gap-0.5 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                <span className="text-xs text-muted-foreground">{c.role}</span>
                {c.name && <span className="text-sm text-foreground">{c.name}</span>}
                {c.phone && (
                  <a href={`tel:${c.phone.replace(/\s/g, "")}`} className={cn("w-fit hover:underline", c.name ? "text-xs text-muted-foreground" : "text-sm text-foreground")}>
                    <Latin>{c.phone}</Latin>
                  </a>
                )}
                {c.email && (
                  <a href={`mailto:${c.email}`} className="w-fit text-sm text-foreground hover:underline">
                    <Latin>{c.email}</Latin>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ page */

/** Mobile bar: Back · name · ⋯. Without `onDownload` the agreement cannot be downloaded yet, and the menu says so. */
export function InsurerMobileBar({ name, onUpload, uploading, onDownload }: { name: string; onUpload?: () => void; uploading?: boolean; onDownload?: () => void }) {
  const t = useTranslations("billing.insurer")
  const na = useTranslations("common.availability")("notAvailable")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={INSURERS_HREF} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{name}</h1>
      <ActionMenu
        title={name}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            {
              key: "download",
              icon: "document-download",
              label: onDownload ? (
                t("download")
              ) : (
                <span className="flex flex-col items-start">
                  <span>{t("download")}</span>
                  <span className="text-xs">{na}</span>
                </span>
              ),
              disabled: !onDownload,
              onSelect: () => onDownload?.(),
            },
            ...(onUpload ? [{ key: "upload", icon: "document-upload" as const, label: t("upload"), disabled: uploading, onSelect: onUpload }] : []),
          ],
        ]}
      />
    </div>
  )
}

/** No such insurer (also one of another group). */
export function InsurerNotFound() {
  const t = useTranslations("billing.insurer")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="shield-tick"
          title={t("notFound")}
          description={t("notFoundText")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={INSURERS_HREF}>
                <Icon name="arrow-left" size={16} />
                {t("backToList")}
              </Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

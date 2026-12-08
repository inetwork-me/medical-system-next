"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { primaryFirst } from "@/lib/button-order"
import { bi, type Bi } from "@/lib/mock/bi"
import { useDates } from "@/i18n/dates"
import { Icon, type IconName } from "@/components/ds/icon"
import { FieldLines, fieldInput, fieldShell, maskDate, parseTyped, dateOfYmd } from "@/components/ds/date-field"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Calendar } from "@/components/ui/calendar"
import { Button } from "@/components/ui/button"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { formatMoney, num } from "@/modules/billing/money"
import { BRANCH_NAME, type BranchId, type Product } from "@/modules/stock/data"
import { useSuppliers } from "@/modules/stock/store"
import { PHARMACY_TODAY } from "./data"
import { daysUntil, expiryBucket, type ExpiryBucket } from "./rules"

/* Shared Pharmacy atoms: text helpers, chips, cards, tiles, table cells and the pack-expiry date field. */

export { num }

/** A Latin run inside a translated string: Unicode LTR isolate, so phone numbers and codes never reorder in Arabic. */
export const ltrRun = (s: string) => `⁦${s}⁩`
/** Left-to-right mark: negative amounts in Arabic start with it, so the minus stays on the left of the number. */
const LRM = "‎"

/** Latin text (batch, SKU, GTIN, invoice numbers) kept LTR inside Arabic. */
export function Latin({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  )
}

/** Locale helpers: names, money, signed P&L, percentages, dates (Hijri main), pack expiry (Gregorian, as printed). */
export function usePharmacyText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const dates = useDates()
  const suppliers = useSuppliers()
  const b = (v: Bi) => bi(v, locale)
  const fixed2 = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n))
  return {
    ar,
    locale,
    b,
    dates,
    /** "SAR 18.50"; negative "−SAR 67.00" (Arabic: LRM + "−67.00 ر.س"). */
    money: (n: number, opts?: { whole?: boolean }) => (n < 0 ? (ar ? `${LRM}−${formatMoney(-n, locale, opts)}` : `−${formatMoney(-n, locale, opts)}`) : formatMoney(n, locale, opts)),
    /** "18.50" — table figures (2 decimals, no unit). */
    n2: (n: number) => (n < 0 ? `${ar ? LRM : ""}−${fixed2(n)}` : fixed2(n)),
    /** "+1,134.00" / "−270.00" (LRM first in Arabic). */
    signed: (n: number) => (n < 0 ? `${ar ? LRM : ""}−${fixed2(n)}` : `+${fixed2(n)}`),
    /** "35.2%" / "−12.7%" from a fraction. */
    pct: (f: number) => `${f < 0 ? `${ar ? LRM : ""}−` : ""}${(Math.round(Math.abs(f) * 1000 + 1e-6) / 10).toFixed(1)}%`,
    branch: (id: BranchId) => b(BRANCH_NAME[id]),
    supplier: (id?: string) => {
      const s = suppliers.find((x) => x.id === id)
      return s ? (ar ? (s.nameAr ?? s.name) : s.name) : (id ?? "—")
    },
    /** Pack expiry as printed: "28/02/2027" (Gregorian, Latin digits in both languages). */
    pack: (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`,
    /** "02/2027". */
    packMonth: (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`,
    /** A date on screen in the main calendar ("26/08/1447 AH" Hijri by default). */
    day: (iso: string) => `${dates.numeric(iso.slice(0, 10))}${dates.calendar === "hijri" ? (ar ? " هـ" : " AH") : ""}`,
    /** "Today · 27 Jumada II 1448". */
    longDay: (iso: string) => `${dates.dayMonth(iso.slice(0, 10))} ${dates.year(iso.slice(0, 10))}`,
    days: (iso: string) => daysUntil(iso, PHARMACY_TODAY),
  }
}

/** Product name helpers. */
export const productName = (p: Product | undefined, locale: string, id = "") => (p ? bi(p.name, locale) : id)

/* ------------------------------------------------------------------ chips and badges */

const CHIP = {
  info: "bg-info-soft text-info-soft-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  neutral: "bg-secondary text-muted-foreground",
} as const
export type ChipTone = keyof typeof CHIP

/** Pill chip (DS chip, small): 12 Medium, optional 12px icon or a dot. */
export function Chip({ tone = "neutral", icon, dot, className, children }: { tone?: ChipTone; icon?: IconName; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", CHIP[tone], className)}>
      {icon && <Icon name={icon} size={12} />}
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
      <bdi>{children}</bdi>
    </span>
  )
}

/** Tone for a batch by how soon it expires: expired / within 30 days = red, within 90 = amber, later = green. */
export const expiryTone = (b: ExpiryBucket): StatusTone => (b === "expired" || b === "in30" ? "destructive" : b === "in90" ? "warning" : "success")

/** "in 82 days" chip under a pack expiry; "expired" in red. Later than 90 days = neutral. */
export function DaysChip({ expiry, className }: { expiry: string; className?: string }) {
  const t = useTranslations("pharmacy.expiry")
  const bucket = expiryBucket({ expiry }, PHARMACY_TODAY)
  const d = daysUntil(expiry, PHARMACY_TODAY)
  if (bucket === "expired") return <StatusBadge tone="destructive" className={className}>{t("expired")}</StatusBadge>
  if (bucket === "later") return <Chip className={cn("rounded-sm", className)}>{t("inDays", { n: d })}</Chip>
  return (
    <StatusBadge tone={expiryTone(bucket)} className={className}>
      {t("inDays", { n: d })}
    </StatusBadge>
  )
}

/** Green / red signed P&L with its margin (or a note) under it. */
export function PnlCell({ value, note, className }: { value: number; note?: React.ReactNode; className?: string }) {
  const { signed } = usePharmacyText()
  return (
    <div className={cn("flex flex-col items-end gap-0.5", className)}>
      <span className={cn("text-sm font-semibold tabular-nums", value < 0 ? "text-destructive" : "text-success")}>
        <bdi>{signed(value)}</bdi>
      </span>
      {note && <span className="text-xs whitespace-nowrap text-muted-foreground">{note}</span>}
    </div>
  )
}

/* ------------------------------------------------------------------ cards */

/** Card section (Widget look): title 18 SemiBold, description 12 muted, optional action at the end. */
export function Card({ title, description, action, className, children, id }: { title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string; children?: React.ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className={cn("@container/card flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
      {(title || action) && (
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {title && (
              <h2 id={id} className="text-lg font-semibold text-foreground">
                {title}
              </h2>
            )}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2 ltr:flex-row-reverse rtl:flex-row">{primaryFirst(action)}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

/** KPI caption in the meaning's colour (StatCard captions are muted by default). */
export function Cap({ tone, children }: { tone?: "success" | "warning" | "destructive"; children: React.ReactNode }) {
  return <span className={cn(tone === "success" && "text-success", tone === "warning" && "text-warning", tone === "destructive" && "text-destructive")}>{children}</span>
}

/** KPI row: 2 columns, 4 from xl; every tile the same height (auto-rows-fr). */
export function KpiGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid auto-rows-fr grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4 xl:gap-6 *:h-full", className)}>{children}</div>
}

/** Muted figure tile (head card, P&L · all batches): 12 muted label, 18 SemiBold value, coloured caption. */
export function MiniStat({ label, value, caption, tone, className }: { label: React.ReactNode; value: React.ReactNode; caption?: React.ReactNode; tone?: "success" | "warning" | "destructive"; className?: string }) {
  return (
    <div className={cn("flex h-full min-w-0 flex-col gap-1 rounded-lg bg-muted p-3", className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums text-foreground">
        <bdi>{value}</bdi>
      </span>
      {caption && <span className={cn("text-xs", tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : tone === "destructive" ? "text-destructive" : "text-muted-foreground")}>{caption}</span>}
    </div>
  )
}

/** Label / value rows (Reorder · Storage …, Payment). */
export function KvRows({ rows, className }: { rows: [React.ReactNode, React.ReactNode, ("success" | "warning")?][]; className?: string }) {
  return (
    <div className={className}>
      {rows.map(([k, v, tone], i) => (
        <div key={i} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
          <span className="shrink-0 text-sm text-muted-foreground">{k}</span>
          <span className={cn("min-w-0 flex-1 text-end text-sm font-medium tabular-nums", tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-foreground")}>{v}</span>
        </div>
      ))}
    </div>
  )
}

/** Note strip (info by default). */
export function Note({ tone = "info", icon, children, className }: { tone?: "info" | "warning" | "destructive"; icon?: IconName; children: React.ReactNode; className?: string }) {
  const ic: IconName = icon ?? (tone === "warning" ? "warning-2" : tone === "destructive" ? "danger" : "info-circle")
  return (
    <p
      role={tone === "info" ? undefined : "alert"}
      className={cn(
        "flex items-start gap-2 rounded-[10px] p-3 text-xs leading-relaxed",
        tone === "info" && "bg-info-soft text-info-soft-foreground",
        tone === "warning" && "bg-warning-soft text-warning-soft-foreground",
        tone === "destructive" && "bg-destructive-soft text-destructive-soft-foreground",
        className
      )}
    >
      <Icon name={ic} size={16} className="mt-px shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  )
}

/** 36px icon tile (product rows). */
export function IconTile({ icon, tone = "accent", className }: { icon: IconName; tone?: "accent" | "warning" | "destructive"; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg",
        tone === "accent" && "bg-accent text-primary",
        tone === "warning" && "bg-warning-soft text-warning-soft-foreground",
        tone === "destructive" && "bg-destructive-soft text-destructive-soft-foreground",
        className
      )}
    >
      <Icon name={icon} size={18} />
    </span>
  )
}

/* ------------------------------------------------------------------ table */

export const TH = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
export const TD = "px-2 py-3 align-middle first:ps-4 last:pe-4"
export const NUM = "text-end tabular-nums"

/** Cells that only show on desktop (the tablet table drops them, as drawn). */
export const XL = "hidden xl:table-cell"

/**
 * Wide table: from xl (tablet and mobile show list rows), or from md with `from="md"`, where a column whose `cols` entry has
 * "xl" (and its cells, with `XL`) shows on desktop only.
 */
export function Table({ head, cols, children, className, foot, from = "xl" }: { head: React.ReactNode[]; cols?: (string | undefined)[]; children: React.ReactNode; className?: string; foot?: React.ReactNode; from?: "md" | "xl" }) {
  const xlOnly = (i: number) => !!cols?.[i]?.split(" ").includes("xl")
  return (
    <div className={cn("hidden overflow-hidden rounded-lg border", from === "md" ? "md:block" : "xl:block", className)}>
      <table className="w-full table-fixed border-collapse text-sm">
        {cols && (
          <colgroup>
            {cols.map((c, i) => (
              <col key={i} className={cn(c?.split(" ").filter((x) => x !== "xl").join(" "), xlOnly(i) && "hidden xl:table-column")} />
            ))}
          </colgroup>
        )}
        <thead className="bg-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={cn(TH, cols?.[i]?.includes("num") && "text-end", xlOnly(i) && XL)}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t">{children}</tbody>
        {foot && <tfoot className="border-t bg-muted font-semibold">{foot}</tfoot>}
      </table>
    </div>
  )
}

export function MobileList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("flex flex-col overflow-hidden rounded-lg border xl:hidden", className)}>{children}</ul>
}

/* ------------------------------------------------------------------ pack expiry field */

/**
 * Pack expiry (Receive batch, Add product): the system date field look (typed dd/mm/yyyy + calendar button and popover),
 * locked to the Gregorian calendar because that's what's printed on the pack. Under it: "Gregorian, as printed on the pack".
 * The value is an ISO day ("2027-11-30").
 */
export function PackExpiryField({
  value,
  onChange,
  id,
  invalid,
  describedBy,
  hint,
}: {
  value?: string
  onChange: (iso: string | undefined) => void
  id?: string
  invalid?: boolean
  describedBy?: string
  hint: string
}) {
  const tf = useTranslations("common.dateField")
  const ta = useTranslations("common.actions")
  const shown = value ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : ""
  const [text, setText] = React.useState(shown)
  const [bad, setBad] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<Date | undefined>(value ? new Date(`${value}T00:00:00`) : undefined)
  const focused = React.useRef(false)
  const ids = { hint: React.useId(), err: React.useId() }
  React.useEffect(() => {
    if (!focused.current) setText(shown)
  }, [shown])
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  const commit = () => {
    if (!text) {
      setBad(false)
      onChange(undefined)
      return
    }
    const g = parseTyped(text, "gregory")
    if (!g) return setBad(true)
    setBad(false)
    onChange(iso(dateOfYmd(g)))
  }
  return (
    <div className="flex w-full flex-col gap-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div className={fieldShell}>
            <button
              type="button"
              aria-label={tf("choose")}
              onClick={() => {
                setDraft(value ? new Date(`${value}T00:00:00`) : undefined)
                setOpen(true)
              }}
              className="-ms-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Icon name="calendar-2" size={16} />
            </button>
            <input
              id={id}
              value={text}
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              placeholder={tf("mask")}
              aria-invalid={invalid || bad || undefined}
              aria-describedby={[describedBy, ids.hint, bad && ids.err].filter(Boolean).join(" ") || undefined}
              className={fieldInput}
              onFocus={() => {
                focused.current = true
              }}
              onChange={(e) => {
                setText(maskDate(e.target.value))
                setBad(false)
              }}
              onBlur={() => {
                focused.current = false
                commit()
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  commit()
                }
              }}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent align="start" className="w-76 gap-3 shadow-md" onOpenAutoFocus={(e) => e.preventDefault()}>
          <Calendar mode="single" selected={draft} onSelect={setDraft} defaultMonth={draft ?? new Date(`${PHARMACY_TODAY}T00:00:00`)} />
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">{draft ? `${String(draft.getDate()).padStart(2, "0")}/${String(draft.getMonth() + 1).padStart(2, "0")}/${draft.getFullYear()}` : ""}</span>
            <Button
              size="sm"
              onClick={() => {
                if (draft) {
                  onChange(iso(draft))
                  setText(`${String(draft.getDate()).padStart(2, "0")}/${String(draft.getMonth() + 1).padStart(2, "0")}/${draft.getFullYear()}`)
                }
                setOpen(false)
              }}
            >
              {ta("apply")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <FieldLines hint={hint} hintId={ids.hint} error={bad ? tf("invalid") : null} errorId={ids.err} />
    </div>
  )
}

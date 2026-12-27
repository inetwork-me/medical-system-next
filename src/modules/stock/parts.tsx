"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { primaryFirst } from "@/lib/button-order"
import { bi, type Bi } from "@/lib/mock/bi"
import { Link } from "@/i18n/navigation"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { formatMoney, num, type MoneyOpts } from "@/modules/billing/money"
import { BRANCH_NAME, COUNTERS, type BranchId, type POStatus, type Product, type PurchaseOrder, type TransferStatus } from "./data"
import { expiryState, monthsLeft, type ExpiryState, type ProductStatus } from "./rules"
import { useProducts, useSuppliers } from "./store"

/* Shared Stock atoms (Widgets page "Stock widgets · components"): text helpers, status badges, tiles, rows. */

export { num }

/** Bilingual helpers for the current locale: names, branches, money, expiry month. */
export function useStockText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const products = useProducts()
  const suppliers = useSuppliers()
  const b = (v: Bi) => bi(v, locale)
  const product = (id: string) => products.find((p) => p.id === id)
  return {
    ar,
    locale,
    b,
    branch: (id: BranchId) => b(BRANCH_NAME[id]),
    money: (n: number, opts?: MoneyOpts) => formatMoney(n, locale, opts),
    product,
    productName: (id: string) => {
      const p = product(id)
      return p ? b(p.name) : id
    },
    supplierName: (id: string) => suppliers.find((s) => s.id === id)?.name ?? id,
    counter: (id: string) => (COUNTERS[id] ? b(COUNTERS[id]) : id),
    /** Expiry as the design prints it: "08/2027" (Latin digits in both languages). */
    month: (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`,
    /** A purchase order line's name: its product, or the named line. */
    lineName: (l: { productId?: string; name?: Bi }) => (l.productId ? (product(l.productId) ? b(product(l.productId)!.name) : l.productId) : l.name ? b(l.name) : ""),
  }
}

/** "Nora and Majed" / "نورة وماجد". */
export function useNames() {
  const t = useTranslations("stock")
  const { counter, ar } = useStockText()
  return (ids: string[]) => {
    const names = ids.map(counter)
    if (names.length < 2) return names[0] ?? ""
    return t("and", { a: names.slice(0, -1).join(ar ? "، " : ", "), b: names.at(-1)! })
  }
}

/** Latin text (SKU, SFDA, GTIN, batch, PO / TR numbers, CR, VAT, emails) kept LTR inside Arabic. */
export function Latin({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  )
}
/**
 * A Latin code inside a table cell (v13.3): reads left-to-right ("PV-2612-014", an IBAN) but sits at the cell's start
 * edge, so it lines up with the header and the line under it (right in Arabic). `self-start` keeps the isolate from
 * stretching across a flex-col cell, where dir="ltr" would turn text-start into left. Not for inputs.
 */
export function CellCode({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cn("max-w-full self-start truncate", className)}>
      {children}
    </bdi>
  )
}
/** A Latin run inside a translated string (Unicode LTR isolate). */
export const ltr = (s: string) => `⁦${s}⁩`
/** The number of a purchase order: a draft has none until a person sends it (STK-07). */
export const orderNo = (o: { number: string | null }) => o.number ?? "—"

/* ------------------------------------------------------------------ badges */

const PO_TONE: Record<POStatus, StatusTone> = { draft: "neutral", awaitingApproval: "warning", sent: "info", partlyReceived: "warning", received: "success" }
export function PoStatusBadge({ po, className }: { po: Pick<PurchaseOrder, "status" | "suggested">; className?: string }) {
  const t = useTranslations("stock.status.po")
  return (
    <StatusBadge tone={PO_TONE[po.status]} className={className}>
      {po.status === "draft" && po.suggested ? t("suggested") : t(po.status)}
    </StatusBadge>
  )
}

export function ProductStatusBadge({ status, className }: { status: ProductStatus; className?: string }) {
  const t = useTranslations("stock.status.product")
  const { branch } = useStockText()
  const tone: StatusTone = status.kind === "out" ? "destructive" : status.kind === "low" ? "warning" : "success"
  return (
    <StatusBadge tone={tone} className={className}>
      {status.kind === "ok" ? t("ok") : t(status.kind, { branch: branch(status.branch!) })}
    </StatusBadge>
  )
}

/** Batches and expiry list: Within 30 days (warning) · Within 90 days (info) · Expired · blocked (destructive). */
export const EXPIRY_TONE: Record<ExpiryState, StatusTone> = { expired: "destructive", in30: "warning", in90: "info", ok: "success" }
export function ExpiryBadge({ expiry, className }: { expiry: string; className?: string }) {
  const t = useTranslations("stock.status.batch")
  const s = expiryState({ expiry })
  return (
    <StatusBadge tone={EXPIRY_TONE[s]} className={className}>
      {t(s)}
    </StatusBadge>
  )
}
/** Product page (Stock by batch): OK · Sell first · N months (90 days or less) · Expired · blocked. */
export function BatchBadge({ expiry, className }: { expiry: string; className?: string }) {
  const t = useTranslations("stock.status.batch")
  const s = expiryState({ expiry })
  if (s === "expired") return <StatusBadge tone="destructive" className={className}>{t("expired")}</StatusBadge>
  if (s === "ok") return <StatusBadge tone="success" className={className}>{t("ok")}</StatusBadge>
  return (
    <StatusBadge tone="warning" className={className}>
      {t("sellFirst", { n: monthsLeft({ expiry }) })}
    </StatusBadge>
  )
}

const TR_TONE: Record<TransferStatus, StatusTone> = { requested: "warning", onTheWay: "info", received: "success" }
export function TransferBadge({ status, className }: { status: TransferStatus; className?: string }) {
  const t = useTranslations("stock.status.transfer")
  return (
    <StatusBadge tone={TR_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

/* ------------------------------------------------------------------ tiles and rows */

const TILE = {
  accent: "bg-accent text-primary",
  muted: "bg-muted text-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
} as const
/** 36px icon tile (Needs attention, list rows on mobile). */
export function IconTile({ icon, tone = "accent", size = 36, className }: { icon: IconName; tone?: keyof typeof TILE; size?: 36 | 40; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-lg", size === 40 ? "size-10" : "size-9", TILE[tone], className)}>
      <Icon name={icon} size={18} />
    </span>
  )
}

/**
 * Row of MiniStat tiles (v11.2 rule: tiles side by side are always the same height). 2 columns, 4 at xl when `wide`.
 * auto-rows-fr gives every row the tallest tile's height, so a 2×2 wrap shares one height too; tiles fill their cell and
 * a tile without a caption keeps the space empty at the bottom. A plain block in the card's stack, so nothing overlaps.
 */
export function StatGrid({ wide, className, children }: { wide?: boolean; className?: string; children: React.ReactNode }) {
  return <div className={cn("grid auto-rows-fr grid-cols-2 gap-3", wide && "xl:grid-cols-4", className)}>{children}</div>
}

/** Muted figure tile (Prices, Sold, Differences, Batches tiles): 12 muted label, 18 SemiBold value, optional coloured caption. */
export function MiniStat({
  label,
  value,
  caption,
  tone,
  className,
}: {
  label: React.ReactNode
  value: React.ReactNode
  caption?: React.ReactNode
  tone?: "success" | "warning" | "destructive"
  className?: string
}) {
  return (
    <div className={cn("flex h-full min-w-0 flex-col gap-1 rounded-lg bg-muted p-3", className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums text-foreground">
        <bdi>{value}</bdi>
      </span>
      {caption && (
        <span
          className={cn(
            "text-xs",
            tone === "success" && "text-success",
            tone === "warning" && "text-warning",
            tone === "destructive" && "text-destructive",
            !tone && "text-muted-foreground"
          )}
        >
          {caption}
        </span>
      )}
    </div>
  )
}

/** Label / value rows (Reorder, This delivery, dialog summaries); boxed = bordered card. */
export function KvRows({ rows, boxed, className, flow }: { rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][]; boxed?: boolean; className?: string; /** Guided-workflow hook (`data-flow`). */ flow?: string }) {
  return (
    <div data-flow={flow} className={cn(boxed && "rounded-[10px] border px-3", className)}>
      {rows.map(([k, v, tone], i) => (
        <div key={i} className={cn("flex items-center gap-3 border-b last:border-b-0", boxed ? "py-2.5" : "py-3")}>
          <span className={cn("shrink-0 text-xs text-muted-foreground", boxed ? "w-[140px]" : "flex-1")}>{k}</span>
          <span
            className={cn(
              "min-w-0 text-sm tabular-nums",
              boxed ? "flex-1" : "text-end",
              tone === "warning" ? "text-warning" : tone === "success" ? "text-success" : "text-foreground"
            )}
          >
            {v}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Note strip (info by default; destructive = the form's error summary, never a toast). */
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
      <Icon name={ic} size={18} className="shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  )
}

/** Card section (Widget look): title 18 SemiBold, description 12 muted, optional action at the end. */
export function Card({ title, description, action, className, children, id, flow }: { title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string; children?: React.ReactNode; id?: string; /** Guided-workflow hook (`data-flow`). */ flow?: string }) {
  return (
    <section aria-labelledby={id} data-flow={flow} className={cn("@container/card flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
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

/* ------------------------------------------------------------------ table + mobile rows */

export const TH = "h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
export const TD = "px-1.5 py-3 align-middle first:ps-4 last:pe-4"

/** Wide table (desktop, xl and up); tablet and mobile show MobileList rows, as drawn. */
export function Table({ head, cols, children, className }: { head: React.ReactNode[]; cols?: (string | undefined)[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("hidden overflow-hidden rounded-lg border xl:block", className)}>
      <table className="w-full table-fixed border-collapse text-sm">
        {cols && (
          <colgroup>
            {cols.map((c, i) => (
              <col key={i} className={c} />
            ))}
          </colgroup>
        )}
        <thead className="bg-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={TH}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t">{children}</tbody>
      </table>
    </div>
  )
}

/** Mobile list row: icon tile · title / sub / badge · chevron. A link when `href` is given, a button with `onClick`. */
export function MobileRow({
  icon,
  tone = "accent",
  title,
  sub,
  badge,
  href,
  onClick,
  label,
  end,
  flow,
}: {
  icon: IconName
  tone?: keyof typeof TILE
  title: React.ReactNode
  sub?: React.ReactNode
  badge?: React.ReactNode
  href?: string
  onClick?: () => void
  label?: string
  end?: React.ReactNode
  /** Guided-workflow hook (`data-flow`) on the row. */
  flow?: string
}) {
  const inner = (
    <>
      <IconTile icon={icon} tone={tone} className="self-start" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="max-w-full truncate text-sm text-foreground">{title}</span>
        {sub && <span className="max-w-full truncate text-xs text-muted-foreground tabular-nums">{sub}</span>}
        {badge}
      </div>
      {end ??
        ((href || onClick) && (
          <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center text-foreground">
            <Icon name="arrow-right-1" size={24} />
          </span>
        ))}
    </>
  )
  const cls = "flex w-full items-center gap-2.5 rounded-sm py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
  return (
    <li data-flow={flow} className="border-b last:border-b-0">
      {href ? (
        <Link href={href} aria-label={label} className={cls}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} aria-label={label} className={cls}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  )
}
export function MobileList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("flex flex-col xl:hidden", className)}>{children}</ul>
}

/** Product name + SKU / SFDA line (table cell). */
export function ProductCell({ p }: { p: Product }) {
  const t = useTranslations("stock.products")
  const { b, ar } = useStockText()
  const tags = [t("sku", { sku: p.sku }), p.sfdaCode && t("sfda", { code: p.sfdaCode })].filter(Boolean).join(" · ")
  const extra = [p.coldChain && t("cold"), p.controlled && t("controlled")].filter(Boolean).join(" · ")
  // "SKU 100877 · cold" in English; in Arabic the codes go last ("مبرّد · SKU 100877").
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-sm text-foreground">{b(p.name)}</span>
      <span className="truncate text-xs text-muted-foreground">
        {!extra ? (
          <Latin>{tags}</Latin>
        ) : ar ? (
          <>
            {extra} · <Latin>{tags}</Latin>
          </>
        ) : (
          <>
            <Latin>{tags}</Latin> · {extra}
          </>
        )}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ show more */

export const SHOW_MORE_STEP = 20
/** Show more: the next rows go under the ones shown and the more-loaded toast says how many. Resets with the filter. */
export function useShowMore(reset: string) {
  const t = useTranslations("stock.toast")
  const [extra, setExtra] = React.useState(0)
  const [key, setKey] = React.useState(reset)
  if (key !== reset) {
    setKey(reset)
    setExtra(0)
  }
  const more = (left: number) => {
    const n = Math.min(SHOW_MORE_STEP, left)
    if (n <= 0) return
    setExtra((e) => e + SHOW_MORE_STEP)
    toast.info(t("moreLoaded", { n }), { description: t("moreLoadedText") })
  }
  return { extra, more }
}

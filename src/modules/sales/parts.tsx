"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { formatMoney, num, type MoneyOpts } from "@/modules/billing/money"
import { BRANCH_NAME, type BranchId } from "@/modules/stock/data"
import { useProducts } from "@/modules/stock/store"
import type { AccountState } from "./rules"
import { SALES_TODAY, type Channel, type Customer, type OfferState, type OrderStatus, type QuoteStatus, type RxStatus, type SubStatus } from "./data"
import { useCustomers } from "./store"

/* Shared Sales atoms (Widgets page "Sales widgets · components"). Cards, notes, tables and rows come from Stock's atoms. */

export { Card, IconTile, KvRows, Latin, MiniStat, MobileList, MobileRow, Note, StatGrid, Table, TD, TH, ltr } from "@/modules/stock/parts"
export { num }

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]

/** Bilingual helpers for the current locale: names, branches, money, dates as the design prints them. */
export function useSalesText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const t = useTranslations("sales")
  const products = useProducts()
  const customers = useCustomers()
  const b = (v: Bi) => bi(v, locale)
  const months = ar ? MONTHS_AR : MONTHS_EN
  const parse = (iso: string) => new Date(Date.parse(iso.slice(0, 10) + "T00:00:00Z"))
  /** "2 Dec" / "14 Mar 2027" (year only when it isn't this year). */
  const date = (iso: string, withYear?: boolean) => {
    const d = parse(iso)
    const y = d.getUTCFullYear()
    const show = withYear ?? y !== Number(SALES_TODAY.slice(0, 4))
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]}${show ? ` ${y}` : ""}`
  }
  return {
    ar,
    locale,
    b,
    branch: (id: BranchId) => b(BRANCH_NAME[id]),
    money: (n: number, opts?: MoneyOpts) => formatMoney(n, locale, opts),
    product: (id: string) => products.find((p) => p.id === id),
    productName: (id: string) => {
      const p = products.find((x) => x.id === id)
      return p ? b(p.name) : id
    },
    /** Medicine name as a prescription line reads ("Amlodipine 5 mg tablets"). */
    medName: (id: string) => {
      const p = products.find((x) => x.id === id)
      return p ? b(p.fullName ?? p.name) : id
    },
    shortName: (id: string) => {
      const p = products.find((x) => x.id === id)
      return p ? b(p.short) : id
    },
    customer: (id?: string | null): Customer | undefined => (id ? customers.find((c) => c.id === id) : undefined),
    date,
    /** "Wed 2 Dec". */
    weekday: (iso: string) => `${(ar ? DAYS_AR : DAYS_EN)[parse(iso).getUTCDay()]} ${date(iso)}`,
    month: (iso: string) => months[parse(iso).getUTCMonth()],
    /** "Mar 2026" for a YYYY-MM. */
    monthYear: (ym: string) => `${months[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`,
    /** "Today 08:12" · "Yesterday" · "7 Nov". */
    when: (at: string) => {
      const d = at.slice(0, 10)
      if (d === SALES_TODAY) return t("todayAt", { time: at.slice(11, 16) })
      const diff = Math.round((Date.parse(SALES_TODAY) - Date.parse(d)) / 86_400_000)
      if (diff === 1) return t("yesterday")
      return date(d)
    },
    /** "Today" / "Tomorrow" / "2 Dec". */
    relDay: (iso: string) => (iso === SALES_TODAY ? t("today") : date(iso)),
  }
}

/* ------------------------------------------------------------------ badges */

const RX_TONE: Record<RxStatus, StatusTone> = { new: "info", preparing: "warning", check: "warning", ready: "success", handedOver: "neutral" }
export function RxStatusBadge({ status, className }: { status: RxStatus; className?: string }) {
  const t = useTranslations("sales.status.rx")
  return (
    <StatusBadge tone={RX_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

const ORDER_TONE: Record<OrderStatus, StatusTone> = {
  toPack: "warning",
  packed: "info",
  outForDelivery: "info",
  delivered: "success",
  readyForPickup: "success",
  pickedUp: "neutral",
  invoiced: "info",
  paid: "success",
  paymentFailed: "destructive",
  overdue: "destructive",
  cancelled: "neutral",
}
export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = useTranslations("sales.status.order")
  return (
    <StatusBadge tone={ORDER_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

const CHANNEL_TONE: Record<Channel, StatusTone> = { counter: "neutral", online: "info", business: "warning", subscription: "success" }
export function ChannelBadge({ channel, className }: { channel: Channel; className?: string }) {
  const t = useTranslations("sales.status.channel")
  return (
    <StatusBadge tone={CHANNEL_TONE[channel]} className={className}>
      {t(channel)}
    </StatusBadge>
  )
}

const SUB_TONE: Record<SubStatus, StatusTone> = { active: "success", paused: "neutral", paymentFailed: "destructive", ended: "neutral" }
export function SubStatusBadge({ status, className }: { status: SubStatus; className?: string }) {
  const t = useTranslations("sales.status.sub")
  return (
    <StatusBadge tone={SUB_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

const ACCOUNT_TONE: Record<AccountState, StatusTone> = { good: "success", near: "warning", overdue: "destructive", inactive: "neutral" }
export function AccountBadge({ state, className }: { state: AccountState; className?: string }) {
  const t = useTranslations("sales.status.account")
  return (
    <StatusBadge tone={ACCOUNT_TONE[state]} className={className}>
      {t(state)}
    </StatusBadge>
  )
}

const QUOTE_TONE: Record<QuoteStatus, StatusTone> = { draft: "neutral", waiting: "warning", approval: "warning", accepted: "success", declined: "destructive", expired: "neutral", cancelled: "neutral" }
export function QuoteBadge({ status, className }: { status: QuoteStatus; className?: string }) {
  const t = useTranslations("sales.status.quote")
  return (
    <StatusBadge tone={QUOTE_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

const OFFER_TONE: Record<OfferState, StatusTone> = { running: "success", scheduled: "info", ended: "neutral" }
export function OfferBadge({ state, className }: { state: OfferState; className?: string }) {
  const t = useTranslations("sales.status.offer")
  return (
    <StatusBadge tone={OFFER_TONE[state]} className={className}>
      {t(state)}
    </StatusBadge>
  )
}

/* ------------------------------------------------------------------ small pieces */

const CHIP = {
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
  neutral: "bg-secondary text-muted-foreground",
} as const
/** Chip without a dot (Rx · Low on product tiles, insurer cover and offer on cart lines, "412 active" on plans). */
export function Chip({ tone = "neutral", className, children }: { tone?: StatusTone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 w-fit shrink-0 items-center rounded-sm px-2 text-xs font-medium whitespace-nowrap", CHIP[tone], className)}>
      <bdi>{children}</bdi>
    </span>
  )
}

/** "SO-2611-0412 · Today 08:12" in English; in Arabic the code goes last ("اليوم 08:12 · SO-2611-0412"). */
export function CodeLine({ code, children }: { code: string; children: React.ReactNode }) {
  const ar = useLocale() === "ar"
  return ar ? (
    <>
      {children} · <bdi dir="ltr">{code}</bdi>
    </>
  ) : (
    <>
      <bdi dir="ltr">{code}</bdi> · {children}
    </>
  )
}

/** Totals box (cart, order): label at the start, amount at the end; savings in success. */
export function Totals({ rows }: { rows: [React.ReactNode, React.ReactNode, ("success" | undefined)?][] }) {
  return (
    <dl className="flex flex-col gap-2.5 rounded-[10px] border p-3 text-sm">
      {rows.map(([k, v, tone], i) => (
        <div key={i} className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className={cn("tabular-nums", tone === "success" ? "text-success" : "text-foreground")}>
            <bdi>{v}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Initials avatar (customer on the counter, contacts). */
export function Initials({ text, className }: { text: string; className?: string }) {
  return (
    <span dir="ltr" className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-primary", className)}>
      {text}
    </span>
  )
}

/** Progress bar (credit used, tiers, serials). */
export function Bar({ value, tone = "primary", className, label }: { value: number; tone?: "primary" | "warning" | "destructive" | "success"; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn(
          "h-full rounded-full",
          tone === "primary" && "bg-primary",
          tone === "warning" && "bg-warning",
          tone === "destructive" && "bg-destructive",
          tone === "success" && "bg-success"
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

/** Exported toast (orders, register): Info tone, as drawn. */
export function useExported() {
  const t = useTranslations("sales.toast")
  return () => toast.info(t("exported"), { description: t("exportedText") })
}

/** Downloads a CSV (Excel opens it) — the export the toast reports. */
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

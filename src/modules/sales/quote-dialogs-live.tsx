"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { clinicTodayDate } from "@/lib/calendar"

import { ApiError, acceptAccountQuote, cancelAccountQuote, saveAccountPrices, type ApiAccountPrice, type ApiAccountPrices, type ApiAccountQuoteRow, type ApiSalesAccountPage } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { WIDTH, parseMoney, useDialogActions, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { Note, ltr } from "./parts"

/* The other dialogs of one business account: cancel a quote, the company accepted it, and their prices. A failed save keeps the dialog open with everything typed. */

type Of = Open & { account: ApiSalesAccountPage; quote: ApiAccountQuoteRow }

/** It stays in the list, marked Cancelled. */
export function CancelQuoteLive({ onOpenChange, account, quote, onSaved }: Of & { onSaved: (quote: ApiAccountQuoteRow) => void }) {
  const t = useTranslations("sales.biz.cancelQ")
  const tt = useTranslations("sales.biz.quoteToast")
  const tb = useTranslations("sales.biz.builder")
  const tl = useTranslations("sales.counter.live")
  const { named, money } = useSalesLive()
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"closed" | "save" | null>(null)
  const err = !reason.trim() ? t("errReason") : undefined
  const go = () => {
    setTried(true)
    if (err || saving) return
    setFailed(null)
    setSaving(true)
    cancelAccountQuote(quote.no, reason.trim()).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("cancelled", { id: ltr(quote.no) }), { description: tt("cancelledText") })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        setFailed(codeOf(e) === "quote_closed" ? "closed" : "save")
      }
    )
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="close-circle"
      tone="destructive"
      title={<bdi>{t("title", { id: ltr(quote.no) })}</bdi>}
      description={t("sub", { name: quote.name, total: money(quote.total, { whole: true }) })}
      width={WIDTH}
      primary={
        <Button variant="destructive" onClick={go} loading={saving}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {t("keep")}
        </Button>
      }
    >
      <Field label={t("reason")} required error={tried ? err : undefined}>
        <Textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} />
      </Field>
      <Note>{t("note", { name: named(account) })}</Note>
      {tried && err ? <Note tone="destructive">{err}</Note> : failed && <Note tone="destructive">{failed === "closed" ? tb("closed") : tl("nothingSaved")}</Note>}
    </ResponsiveDialog>
  )
}

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Makes the order at the branch of the session, at the prices of the version on the screen. */
export function AcceptQuoteLive({ onOpenChange, account, quote, onSaved }: Of & { onSaved: (quote: ApiAccountQuoteRow, order: string) => void }) {
  const t = useTranslations("sales.biz.accept")
  const tt = useTranslations("sales.biz.quoteToast")
  const tb = useTranslations("sales.biz.builder")
  const te = useTranslations("sales.biz.edit")
  const tl = useTranslations("sales.counter.live")
  const { named, money } = useSalesLive()
  const [address, setAddress] = React.useState("")
  const [date, setDate] = React.useState<Date | undefined>()
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const [today] = React.useState(clinicTodayDate)
  const blocked = account.blocked !== null || refused === "credit_blocked"
  const go = () => {
    if (saving) return
    setRefused(null)
    setSaving(true)
    acceptAccountQuote(quote.no, { version: quote.version, address: address.trim() || null, date: date ? isoOf(date) : null }).then(
      (res) => {
        onSaved(res.data.quote, res.data.order)
        toast.success(tt("accepted", { id: ltr(res.data.order) }), { description: tt("acceptedText") })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        setRefused(e instanceof ApiError ? (codeOf(e) ?? "save") : "save")
      }
    )
  }
  const why = () => {
    if (refused === "quote_changed") return tb("changed")
    if (refused === "quote_not_waiting" || refused === "quote_closed") return tb("moment")
    if (refused === "account_inactive") return tb("blocked", { name: named(account) })
    return tl("nothingSaved")
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("submit"), saving, disabled: blocked })
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="tick-circle"
      title={<bdi>{t("title", { id: ltr(quote.no) })}</bdi>}
      description={`${quote.name} · ${money(quote.total, { whole: true })}`}
      width={WIDTH}
      {...a}
    >
      <Field label={t("address")}>
        <Input maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      <Field label={t("date")}>{(fp) => <DatePicker {...fp} value={date} onChange={setDate} min={today} placeholder={te("contractPh")} className="w-full" />}</Field>
      {blocked ? <Note tone="destructive">{t("blocked", { name: named(account) })}</Note> : refused ? <Note tone="destructive">{why()}</Note> : <Note>{t("note")}</Note>}
    </ResponsiveDialog>
  )
}

/** Their prices, the ones that are on the page: above 0 and not above the list. `onSaved` gets what was typed and the first page with the new average. */
export function PricesLive({ onOpenChange, account, rows, more, onSaved }: Open & { account: ApiSalesAccountPage; rows: ApiAccountPrice[]; more: React.ReactNode; onSaved: (typed: Record<string, number>, first: ApiAccountPrices) => void }) {
  const t = useTranslations("sales.dialog.prices")
  const tt = useTranslations("sales.toast")
  const tl = useTranslations("sales.counter.live")
  const { named, money } = useSalesLive()
  /** Only what was changed here, by item. */
  const [vals, setVals] = React.useState<Record<string, string>>({})
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const errOf = (p: ApiAccountPrice) => {
    if (vals[p.key] === undefined) return undefined
    const v = parseMoney(vals[p.key])
    return v > 0 && v <= p.list ? undefined : t("errPrice")
  }
  const invalid = rows.some((p) => errOf(p))
  const save = () => {
    setTried(true)
    if (invalid || saving) return
    const changed = rows.filter((p) => vals[p.key] !== undefined && parseMoney(vals[p.key]) !== p.theirs).map((p) => ({ key: p.key, price: parseMoney(vals[p.key]) }))
    if (changed.length === 0) return onOpenChange(false)
    setFailed(false)
    setSaving(true)
    saveAccountPrices(account.id, changed).then(
      (res) => {
        onSaved(Object.fromEntries(changed.map((c) => [c.key, c.price])), res.data)
        toast.success(tt("pricesSaved"), { description: tt("pricesSavedText") })
        onOpenChange(false)
      },
      () => {
        setSaving(false)
        setFailed(true)
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save"), saving })
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="receipt-2"
      title={t("title")}
      description={account.price_list ? t("sub", { name: named(account), list: named(account.price_list) }) : named(account)}
      width={WIDTH}
      {...a}
    >
      {rows.map((p) => {
        const err = tried ? errOf(p) : undefined
        return (
          <Field key={p.key} label={t("theirs", { name: named(p) })} helper={err ? undefined : t("listHint", { amount: money(p.list) })} error={err}>
            <Input inputMode="decimal" dir="ltr" value={vals[p.key] ?? p.theirs.toFixed(2)} onChange={(e) => setVals((v) => ({ ...v, [p.key]: e.target.value }))} />
          </Field>
        )
      })}
      {more}
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : failed && <Note tone="destructive">{tl("nothingSaved")}</Note>}
    </ResponsiveDialog>
  )
}

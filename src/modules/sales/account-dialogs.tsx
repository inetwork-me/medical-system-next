"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { Bi } from "@/lib/mock/bi"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PRICE_LISTS, SALES_TODAY, type Account, type Quote } from "./data"
import { deleteAccount, hasHistory, setAccountStatus, updateAccount, useAccounts, useOrders } from "./store"
import { CheckRow } from "./dialogs"
import { KvRows, Note, ltr, useSalesText } from "./parts"

/**
 * v12.4 · Manage business accounts: Edit account (the Add account form filled in + Pays by + Contract until),
 * Deactivate account (no new quotes or orders; statements continue; Turn back on later), Delete account (only with
 * no quotes, no orders and a zero balance).
 */

type Open = { onOpenChange: (open: boolean) => void }
const W = "sm:max-w-140"
const PAY_IN = [30, 60, 90]
type PaysBy = "bank" | "card" | "cheque"
const PAYS_BY: Record<PaysBy, Bi> = {
  bank: { en: "by bank transfer", ar: "تحويل بنكي" },
  card: { en: "by card", ar: "بطاقة" },
  cheque: { en: "by cheque", ar: "شيك" },
}
const paysByKey = (b: Bi): PaysBy => (/card/i.test(b.en) ? "card" : /cheque/i.test(b.en) ? "cheque" : "bank")
const parseMoney = (s: string) => Number(s.replace(/[^\d.]/g, ""))
/** "2027-12" (month only) reads as the month's last day; a full date as itself. */
const toDate = (s: string) => (s.length === 7 ? new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)), 0, 12) : new Date(`${s}T12:00`))
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
export const isOpenQuote = (q: Quote) => q.status === "draft" || q.status === "waiting" || q.status === "approval"

function useButtons({ onCancel, onSubmit, label, destructive }: { onCancel: () => void; onSubmit: () => void; label: string; destructive?: boolean }) {
  const ta = useTranslations("sales.actions")
  return {
    primary: (
      <Button variant={destructive ? "destructive" : "default"} onClick={onSubmit}>
        {label}
      </Button>
    ),
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {ta("cancel")}
      </Button>
    ),
  }
}

/* ------------------------------------------------------------------ Edit account */

export function EditAccountDialog({ onOpenChange, account }: Open & { account: Account }) {
  const t = useTranslations("sales.dialog.account")
  const te = useTranslations("sales.biz.edit")
  const tt = useTranslations("sales.biz.acctToast")
  const { b, monthYear, ar } = useSalesText()
  const accounts = useAccounts()
  const listIdx = PRICE_LISTS.findIndex((l) => l.en === account.priceList.en)
  const [f, setF] = React.useState({
    name: b(account.name),
    cr: account.cr,
    vat: account.vat,
    list: listIdx >= 0 ? String(listIdx) : "own",
    limit: new Intl.NumberFormat("en-US").format(account.creditLimit),
    pay: String(account.payDays),
    by: paysByKey(account.payBy),
    until: account.contractUntil,
  })
  const [tried, setTried] = React.useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const name = f.name.trim()
  const taken = accounts.find((a) => a.id !== account.id && (a.name.en.toLowerCase() === name.toLowerCase() || a.name.ar === name || a.cr === f.cr.trim()))
  const limit = parseMoney(f.limit)
  const errs = {
    name: !name ? t("errName") : taken ? t("errTaken", { name: b(taken.name) }) : undefined,
    cr: !/^\d{10}$/.test(f.cr.trim()) ? t("errCr") : undefined,
    vat: !/^3\d{13}3$/.test(f.vat.trim()) ? t("errVat") : undefined,
    limit: !(limit > 0) ? t("errLimit") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const save = () => {
    setTried(true)
    if (invalid) return
    updateAccount(account.id, {
      // A name typed in one language replaces only what changed.
      name: name === b(account.name) ? account.name : { en: name, ar: name },
      short: name === b(account.name) ? account.short : { en: name, ar: name },
      cr: f.cr.trim(),
      vat: f.vat.trim(),
      priceList: f.list === "own" ? account.priceList : PRICE_LISTS[Number(f.list)],
      creditLimit: limit,
      payDays: Number(f.pay),
      payBy: PAYS_BY[f.by],
      contractUntil: f.until,
    })
    toast.success(tt("updated"), { description: tt("updatedText") })
    onOpenChange(false)
  }
  const a = useButtons({ onCancel: () => onOpenChange(false), onSubmit: save, label: te("save") })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="edit-2"
      title={te("title")}
      description={account.since ? te("sub", { name: ar ? b(account.short) : b(account.name), since: monthYear(account.since) }) : te("subNew", { name: b(account.name) })}
      width={W}
      {...a}
    >
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("cr")} required error={tried ? errs.cr : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.cr} onChange={(e) => set({ cr: e.target.value })} />
        </Field>
        <Field label={t("vat")} required error={tried ? errs.vat : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.vat} onChange={(e) => set({ vat: e.target.value })} />
        </Field>
        <Field label={t("priceList")}>
          {(c) => (
            <Select value={f.list} onValueChange={(v) => set({ list: v })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {listIdx < 0 && <SelectItem value="own">{b(account.priceList)}</SelectItem>}
                {PRICE_LISTS.map((l, i) => (
                  <SelectItem key={i} value={String(i)}>
                    {b(l)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("limit")} required error={tried ? errs.limit : undefined}>
          <Input inputMode="decimal" dir="ltr" value={f.limit} onChange={(e) => set({ limit: e.target.value })} />
        </Field>
        <Field label={t("payIn")}>
          {(c) => (
            <Select value={f.pay} onValueChange={(v) => set({ pay: v })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[...new Set([...PAY_IN, account.payDays])].map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {t("days", { n: d })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={te("paysBy")}>
          {(c) => (
            <Select value={f.by} onValueChange={(v) => set({ by: v as PaysBy })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["bank", "card", "cheque"] as PaysBy[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {te(`paysByOpts.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={te("contract")} className="sm:col-span-2">
          {(fp) => <DatePicker {...fp} value={toDate(f.until)} onChange={(d) => d && set({ until: isoOf(d) })} placeholder={te("contractPh")} className="w-full" />}
        </Field>
      </div>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : <Note>{te("note")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Deactivate account */

export function DeactivateAccountDialog({ onOpenChange, account }: Open & { account: Account }) {
  const t = useTranslations("sales.biz.deact")
  const tt = useTranslations("sales.biz.acctToast")
  const { b, money, ar } = useSalesText()
  const open = account.quotes.filter(isOpenQuote)
  const orders = account.contacts.find((c) => c.kind === "orders")
  const contact = orders ? (ar ? orders.nameAr : orders.name).split(" ")[0] : undefined
  const [cancelOpen, setCancelOpen] = React.useState(true)
  const go = () => {
    setAccountStatus(account.id, "inactive", open.length > 0 && cancelOpen)
    toast.success(tt("deactivated"), { description: tt("deactivatedText", { name: b(account.short) }) })
    onOpenChange(false)
  }
  const a = useButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("submit"), destructive: true })
  const owed = account.balance ? t("owedValue", { amount: money(account.balance, { whole: true }), due: account.lateDays ? t("late", { n: account.lateDays }) : t("notDue") }) : t("nothing")
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="pause-circle"
      tone="destructive"
      title={t("title", { name: b(account.short) })}
      description={t("sub", { amount: money(account.balance, { whole: true }), n: open.length })}
      width={W}
      {...a}
    >
      <KvRows
        boxed
        rows={[
          [t("owed"), owed],
          [t("open"), open.length ? <bdi key="o">{`${open.length} · ${open.map((q) => ltr(q.id)).join(" · ")}`}</bdi> : t("none")],
        ]}
      />
      {open.length > 0 && (
        <CheckRow checked={cancelOpen} onChange={setCancelOpen}>
          {contact ? t("cancelOpen", { name: contact }) : t("cancelOpenNoContact")}
        </CheckRow>
      )}
      <Note>{t("note")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Delete account */

export function DeleteAccountDialog({ onOpenChange, account }: Open & { account: Account }) {
  const t = useTranslations("sales.biz.del")
  const tt = useTranslations("sales.biz.acctToast")
  const { b, money, date } = useSalesText()
  const orders = useOrders()
  const [refused, setRefused] = React.useState(false)
  const go = () => {
    if (hasHistory(account, orders) || !deleteAccount(account.id)) return setRefused(true)
    toast.success(tt("deleted"), { description: tt("deletedText", { name: b(account.name) }) })
    onOpenChange(false)
  }
  const a = useButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("submit"), destructive: true })
  const since = account.since ?? SALES_TODAY.slice(0, 7)
  const added = !account.since || since === SALES_TODAY.slice(0, 7) ? t("addedToday") : t("addedOn", { date: date(`${since}-01`) })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="trash" tone="destructive" title={t("title")} description={t("sub", { name: b(account.name), added })} width={W} {...a}>
      <KvRows
        boxed
        rows={[
          [t("history"), t("none")],
          [t("balance"), money(account.balance, { whole: true })],
        ]}
      />
      <Note tone={refused ? "destructive" : "warning"}>{refused ? t("refused") : t("warn")}</Note>
    </ResponsiveDialog>
  )
}

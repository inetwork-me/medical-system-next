"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { clinicToday } from "@/lib/calendar"

import {
  ApiError,
  addSalesAccount,
  deactivateSalesAccount,
  deleteSalesAccount,
  updateSalesAccount,
  type ApiSalesAccount,
  type ApiSalesAccountLookups,
  type ApiSalesPaysBy,
} from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { WIDTH, parseMoney, useDialogActions, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { KvRows, Latin, Note } from "./parts"

/* The dialogs of Business accounts on the API. The server checks everything again; a failed save keeps the dialog open with everything typed. */

const PAY_DAYS = [30, 60, 90]
const PAYS_BY: ApiSalesPaysBy[] = ["bank", "card", "cheque"]
const toDate = (day: string) => new Date(`${day}T12:00`)
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/* ------------------------------------------------------------------ Add account, Edit account */

/** What the form chooses from, asked once a page view; `fresh` asks again. */
export type AccountLookups = (fresh?: boolean) => Promise<ApiSalesAccountLookups>

type Refused = { name?: string; cr?: string; vat?: string; limit?: string }

/** Add account; with `account` the same form filled in, plus Pays by and Contract until. */
export function SaveAccountLive({ account, lookups, onOpenChange, onSaved }: Open & { account?: ApiSalesAccount; lookups: AccountLookups; onSaved: (a: ApiSalesAccount) => void }) {
  const t = useTranslations("sales.dialog.account")
  const te = useTranslations("sales.biz.edit")
  const tl = useTranslations("sales.accounts")
  const tc = useTranslations("sales.counter.live")
  const tt = useTranslations("sales.toast")
  const tb = useTranslations("sales.biz.acctToast")
  const tv = useTranslations("common.availability")
  const { named, dates } = useSalesLive()
  const keyFor = useRequestKey()
  const [data, setData] = React.useState<ApiSalesAccountLookups | null>(null)
  const [f, setF] = React.useState({
    name: account ? named(account) : "",
    cr: account?.cr_number ?? "",
    vat: account?.vat_number ?? "",
    list: account?.price_list ? String(account.price_list.id) : "",
    limit: account ? new Intl.NumberFormat("en-US").format(account.credit_limit) : "",
    pay: account?.pay_days ?? 30,
    by: account?.pays_by ?? ("bank" as ApiSalesPaysBy),
    until: account?.contract_until ?? null,
  })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"load" | "save" | "gone" | null>(null)
  /** Who has the name or the registration, for the value the server refused: the message goes when it changes. */
  const [taken, setTaken] = React.useState<{ field: "name" | "cr"; value: string; by: string } | null>(null)
  const [refused, setRefused] = React.useState<Refused>({})
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  React.useEffect(() => {
    let on = true
    lookups().then(
      (d) => {
        if (!on) return
        setData(d)
        // A new account starts with the first list, as drawn.
        setF((x) => (x.list || !d.price_lists[0] || account ? x : { ...x, list: String(d.price_lists[0].id) }))
      },
      () => on && setFailed("load")
    )
    return () => {
      on = false
    }
  }, [account, lookups])

  const lists = data?.price_lists ?? []
  // The list the account has stays in the choice, also when it is not used any more.
  const options = account?.price_list && !lists.some((l) => l.id === account.price_list?.id) ? [account.price_list, ...lists] : lists
  const noLists = data !== null && options.length === 0

  const name = f.name.trim()
  const cr = f.cr.trim()
  const vat = f.vat.trim()
  const limit = parseMoney(f.limit)
  const errs = {
    name: !name || refused.name === name ? t("errName") : taken?.field === "name" && taken.value === name ? t("errTaken", { name: taken.by }) : undefined,
    cr: !/^\d{10}$/.test(cr) || refused.cr === cr ? t("errCr") : taken?.field === "cr" && taken.value === cr ? tl("errCrTaken", { name: taken.by }) : undefined,
    vat: vat && (!/^3\d{13}3$/.test(vat) || refused.vat === vat) ? t("errVat") : undefined,
    limit: !(limit >= 0) || limit > 9999999 || refused.limit === f.limit ? t("errLimit") : undefined,
    list: !f.list ? tl(noLists ? "noLists" : "errList") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  const save = () => {
    setTried(true)
    if (invalid || saving) return
    setFailed(null)
    setSaving(true)
    const body = { name, cr_number: cr, vat_number: vat || null, price_list_id: Number(f.list), credit_limit: limit, pay_days: f.pay }
    ;(account ? updateSalesAccount(account.id, { ...body, pays_by: f.by, contract_until: f.until }) : addSalesAccount({ ...body, request_key: keyFor(body) })).then(
      (res) => {
        onSaved(res.data)
        if (account) toast.success(tb("updated"), { description: tb("updatedText") })
        else toast.success(tt("accountAdded"), { description: tt("accountAddedText") })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.takenBy) {
          const field = codeOf(e) === "cr_taken" ? "cr" : "name"
          return setTaken({ field, value: field === "cr" ? cr : name, by: named(e.takenBy) })
        }
        const bad = e instanceof ApiError ? e.fieldErrors : undefined
        if (bad?.price_list_id) {
          lookups(true).then(setData, () => setFailed("load"))
          return setF((x) => ({ ...x, list: "" }))
        }
        if (bad?.name || bad?.cr_number || bad?.vat_number || bad?.credit_limit)
          return setRefused({ name: bad.name && name, cr: bad.cr_number && cr, vat: bad.vat_number && vat, limit: bad.credit_limit && f.limit })
        setFailed(e instanceof ApiError && e.status === 404 ? "gone" : "save")
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: save, label: account ? te("save") : t("add"), saving })
  const failure = failed === "load" ? tl("listsFailed") : failed === "gone" ? tl("gone") : tc("nothingSaved")

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon={account ? "edit-2" : "buildings"}
      title={account ? te("title") : t("title")}
      description={
        account ? (
          account.customer_since ? te("sub", { name: named(account), since: dates.monthYear(account.customer_since) }) : te("subNew", { name: named(account) })
        ) : (
          <>
            {t("sub")}
            <span className="block text-xs">{tv("thirdParty")}</span>
          </>
        )
      }
      width={WIDTH}
      {...a}
    >
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("cr")} required error={tried ? errs.cr : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.cr} onChange={(e) => set({ cr: e.target.value })} />
        </Field>
        <Field label={t("vat")} error={tried ? errs.vat : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.vat} onChange={(e) => set({ vat: e.target.value })} />
        </Field>
        <Field label={t("priceList")} required error={(tried && data) || noLists ? errs.list : undefined}>
          {(c) => (
            <Select value={f.list} onValueChange={(v) => set({ list: v })} disabled={options.length === 0}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((l) => (
                  <SelectItem key={l.id} value={String(l.id)}>
                    {named(l)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("limit")} required error={tried ? errs.limit : undefined}>
          <Input inputMode="decimal" dir="ltr" value={f.limit} onChange={(e) => set({ limit: e.target.value })} placeholder={account ? undefined : "50,000"} />
        </Field>
        <Field label={t("payIn")}>
          {(c) => (
            <Select value={String(f.pay)} onValueChange={(v) => set({ pay: Number(v) })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[...new Set([...PAY_DAYS, ...(account ? [account.pay_days] : [])])].map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {t("days", { n: d })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        {account && (
          <>
            <Field label={te("paysBy")}>
              {(c) => (
                <Select value={f.by} onValueChange={(v) => set({ by: PAYS_BY.find((k) => k === v) ?? "bank" })}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYS_BY.map((k) => (
                      <SelectItem key={k} value={k}>
                        {te(`paysByOpts.${k}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={te("contract")} className="sm:col-span-2">
              {(fp) => <DatePicker {...fp} value={f.until ? toDate(f.until) : undefined} onChange={(d) => set({ until: d ? isoOf(d) : null })} placeholder={te("contractPh")} className="w-full" />}
            </Field>
          </>
        )}
      </div>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : failed ? <Note tone="destructive">{failure}</Note> : account && <Note>{te("note")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Deactivate account */

/** A red confirm button that waits for the answer, with Cancel. */
function useConfirm({ onCancel, onSubmit, label, saving, disabled }: { onCancel: () => void; onSubmit: () => void; label: string; saving: boolean; disabled?: boolean }) {
  const ta = useTranslations("sales.actions")
  return {
    primary: (
      <Button variant="destructive" onClick={onSubmit} loading={saving} disabled={disabled}>
        {label}
      </Button>
    ),
    secondary: (
      <Button variant="outline" onClick={onCancel} disabled={saving}>
        {ta("cancel")}
      </Button>
    ),
  }
}

/** Stops new invoices on the account. What it owes stays, and its open quotes are cancelled with it when asked. */
export function DeactivateAccountLive({ account, onOpenChange, onSaved }: Open & { account: ApiSalesAccount; onSaved: (a: ApiSalesAccount) => void }) {
  const t = useTranslations("sales.biz.deact")
  const tt = useTranslations("sales.biz.acctToast")
  const tl = useTranslations("sales.accounts")
  const tc = useTranslations("sales.counter.live")
  const tv = useTranslations("common.availability")
  const { money, named } = useSalesLive()
  const quotes = account.open_quotes
  const [cancelQuotes, setCancelQuotes] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"gone" | "save" | null>(null)
  const go = () => {
    setFailed(null)
    setSaving(true)
    deactivateSalesAccount(account.id, quotes.length > 0 && cancelQuotes).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("deactivated"), { description: tt("deactivatedText", { name: named(account) }) })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        setFailed(e instanceof ApiError && e.status === 404 ? "gone" : "save")
      }
    )
  }
  const a = useConfirm({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("submit"), saving })
  const owed = account.owed ? t("owedValue", { amount: money(account.owed, { whole: true }), due: account.late ? t("late", { n: account.late.days }) : t("notDue") }) : t("nothing")
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="pause-circle" tone="destructive" title={t("title", { name: named(account) })} description={t("sub", { amount: money(account.owed, { whole: true }), n: quotes.length })} width={WIDTH} {...a}>
      <KvRows
        boxed
        rows={[
          [t("owed"), owed],
          [t("open"), quotes.length ? <Latin key="q">{`${quotes.length} · ${quotes.join(" · ")}`}</Latin> : t("none")],
        ]}
      />
      {quotes.length > 0 && (
        <label className="flex items-start gap-2.5 text-sm text-foreground">
          <Checkbox checked={cancelQuotes} onCheckedChange={(v) => setCancelQuotes(v === true)} disabled={saving} className="mt-0.5" />
          <span className="flex flex-col">
            {t("cancelOpen", { name: named(account) })}
            <span className="text-xs text-muted-foreground">{tv("thirdParty")}</span>
          </span>
        </label>
      )}
      {failed ? <Note tone="destructive">{failed === "gone" ? tl("gone") : tc("nothingSaved")}</Note> : <Note>{t("note")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Delete account */

/** Only for an account that was never used: the server looks again when Delete is pressed. */
export function DeleteAccountLive({ account, onOpenChange, onDeleted }: Open & { account: ApiSalesAccount; onDeleted: (id: number) => void }) {
  const t = useTranslations("sales.biz.del")
  const tt = useTranslations("sales.biz.acctToast")
  const tc = useTranslations("sales.counter.live")
  const { money, named, dates } = useSalesLive()
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"used" | "save" | null>(null)
  const go = () => {
    setFailed(null)
    setSaving(true)
    const done = () => {
      onDeleted(account.id)
      toast.success(tt("deleted"), { description: tt("deletedText", { name: named(account) }) })
      onOpenChange(false)
    }
    deleteSalesAccount(account.id).then(done, (e: unknown) => {
      // Somebody else deleted it meanwhile: it is gone either way.
      if (e instanceof ApiError && e.status === 404) return done()
      setSaving(false)
      setFailed(codeOf(e) === "account_used" ? "used" : "save")
    })
  }
  const a = useConfirm({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("submit"), saving, disabled: failed === "used" })
  const today = clinicToday()
  const added = account.customer_since && account.customer_since !== today ? t("addedOn", { date: dates.dayMonth(account.customer_since) }) : t("addedToday")
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="trash"
      tone="destructive"
      title={t("title")}
      description={account.customer_since ? t("sub", { name: named(account), added }) : named(account)}
      width={WIDTH}
      {...a}
    >
      <KvRows
        boxed
        rows={[
          [t("history"), t("none")],
          [t("balance"), money(account.owed, { whole: true })],
        ]}
      />
      <Note tone={failed ? "destructive" : "warning"}>{failed === "used" ? t("refused") : failed ? tc("nothingSaved") : t("warn")}</Note>
    </ResponsiveDialog>
  )
}

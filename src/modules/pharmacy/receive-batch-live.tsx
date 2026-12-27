"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, pickPharmacyProducts, receivePharmacyBatch, type ApiPharmacyBatchSaved, type ApiPharmacyLookups, type ApiPharmacyPick } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MoneyInput, PacksInput, SupplierSelect, fixed, newRequestKey, parseNum } from "./dialog-fields"
import { Note, PackExpiryField, usePharmacyText } from "./parts"
import { daysUntil, marginOf } from "./rules"

type Batch = ApiPharmacyPick["batches"][number]

/** The batch numbers sold before and after a new batch at its branch: nearest expiry first, then the day received, then the batch number. */
function around(batches: Batch[], draft: Batch) {
  const day = (b: Batch) => b.received_at?.slice(0, 10) ?? "9999-12-31"
  const before = batches.filter((b) => b.expires_on < draft.expires_on || (b.expires_on === draft.expires_on && (day(b) < day(draft) || (day(b) === day(draft) && b.batch_no < draft.batch_no))))
  return { before, after: batches.filter((b) => !before.includes(b)) }
}

/**
 * Receive a batch on the API. The product is searched on the server; picking one fills its supplier, last cost and price. The server checks the batch
 * number and the SFDA maximum again. A failed save keeps the form open with what was typed.
 */
export function ReceiveBatchLive({ lookups, productId, onOpenChange, onSaved }: { lookups: ApiPharmacyLookups; productId?: number; onOpenChange: (open: boolean) => void; onSaved: (batch: ApiPharmacyBatchSaved) => void }) {
  const t = useTranslations("pharmacy.receive")
  const tl = useTranslations("pharmacy.products.live")
  const tt = useTranslations("pharmacy.toast")
  const ta = useTranslations("pharmacy.actions")
  const locale = useLocale()
  const { b, money, pct, packMonth, longDay } = usePharmacyText()
  const side = (v: { name_en: string; name_ar: string }) => (locale === "ar" ? v.name_ar : v.name_en)
  const branches = lookups.receive_branches

  const [q, setQ] = React.useState("")
  const [found, setFound] = React.useState<ApiPharmacyPick[]>([])
  const [searching, setSearching] = React.useState<"loading" | "ready" | "error">("loading")
  const [p, setP] = React.useState<ApiPharmacyPick | null>(null)
  const [supplierId, setSupplierId] = React.useState("")
  const [invoice, setInvoice] = React.useState("")
  const [batchNo, setBatchNo] = React.useState("")
  const [expiry, setExpiry] = React.useState<string | undefined>()
  const [qty, setQty] = React.useState("")
  const [br, setBr] = React.useState(() => String((branches.find((x) => x.id === lookups.session_branch_id) ?? branches[0])?.id ?? ""))
  const [cost, setCost] = React.useState("")
  const [price, setPrice] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"saveFailed" | "alreadySaved" | null>(null)
  /** What the server refused, for the values it refused: the message goes as soon as a value changes. */
  const [refused, setRefused] = React.useState<{ batch?: string; price?: string }>({})
  const [requestKey] = React.useState(newRequestKey)

  const take = React.useCallback((np: ApiPharmacyPick) => {
    setP(np)
    setSupplierId(np.supplier_id === null ? "" : String(np.supplier_id))
    setCost(fixed(np.last_cost ?? np.supplier_cost))
    setPrice(fixed(np.price))
  }, [])

  // The choices: the first ones by name, then the answer to what is typed.
  React.useEffect(() => {
    const c = new AbortController()
    const timer = window.setTimeout(
      () => {
        setSearching("loading")
        pickPharmacyProducts({ q: q.trim() }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setFound(res.data)
            setSearching("ready")
          },
          () => {
            if (!c.signal.aborted) setSearching("error")
          }
        )
      },
      q ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [q])

  // A product just added on this page: the dialog opens on it.
  React.useEffect(() => {
    if (!productId) return
    const c = new AbortController()
    pickPharmacyProducts({ id: productId }, c.signal).then(
      (res) => {
        if (!c.signal.aborted && res.data[0]) take(res.data[0])
      },
      () => {}
    )
    return () => c.abort()
  }, [productId, take])

  const n = parseNum(qty)
  const c = parseNum(cost)
  const s = parseNum(price)
  const no = batchNo.trim().toUpperCase()
  const batchKey = `${p?.id}:${br}:${no}`
  const max = p?.sfda_max_price ?? null
  const errs = {
    product: !p ? t("errors.required") : undefined,
    supplier: !supplierId ? t("errors.required") : undefined,
    batchNo: !no ? t("errors.required") : refused.batch === batchKey ? t("errors.duplicate", { batch: no }) : undefined,
    expiry: !expiry ? t("errors.required") : daysUntil(expiry, lookups.today) < 0 ? t("errors.expired") : undefined,
    qty: !(n > 0) || !Number.isInteger(n) ? t("errors.qty") : undefined,
    cost: !(c > 0) ? t("errors.money") : undefined,
    price: !(s > 0) ? t("errors.money") : s < c ? t("errors.belowCost") : max !== null && s > max ? t("errors.aboveSfda", { max: money(max) }) : refused.price === price ? t("errors.money") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  // Where it lands in the selling order of its branch (live, as the expiry is typed).
  const mine = (p?.batches ?? []).filter((x) => String(x.branch_id) === br)
  const order = p && no && expiry ? around(mine, { branch_id: Number(br), batch_no: no, expires_on: expiry, received_at: lookups.today }) : null
  const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ${b({ en: "and", ar: "و" })} ${xs.at(-1)}`)
  const orderNote = !order
    ? null
    : mine.length === 0
      ? t("orderOnly", { batch: no })
      : order.before.length === 0
        ? t("orderFirst", { batch: no, before: order.after[0].batch_no })
        : order.after.length === 0
          ? t("orderAfter", { batch: no, after: list(order.before.map((x) => x.batch_no)) })
          : t("orderBetween", { batch: no, after: order.before.at(-1)!.batch_no, before: order.after[0].batch_no })

  const save = () => {
    setTried(true)
    setFailed(null)
    if (invalid || saving || !p || !expiry) return
    setSaving(true)
    receivePharmacyBatch({ request_key: requestKey, product_id: p.id, supplier_id: Number(supplierId), branch_id: Number(br), invoice_no: invoice.trim() || null, batch_no: no, expires_on: expiry, qty: n, cost: c, price: s }).then(
      ({ data }) => {
        const at = branches.find((x) => x.id === data.branch_id)
        const where = { branch: at ? side(at) : "", month: packMonth(data.expires_on) }
        toast.success(tt("received", { batch: data.batch_no, qty: data.qty }), { description: data.sells_after ? tt("receivedText", { ...where, after: data.sells_after }) : tt("receivedFirst", where) })
        onSaved(data)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError) {
          if (e.reason === "batch_exists") return setRefused({ batch: batchKey })
          if (e.fieldErrors?.price) return setRefused({ price })
          if (e.status === 409) return setFailed("alreadySaved")
        }
        setFailed("saveFailed")
      }
    )
  }

  const label = (x: ApiPharmacyPick) => t("productOpt", { name: side(x), sku: x.sku })
  // The picked product stays a choice while nothing is typed, so its name shows on the closed field.
  const choices = p && !q.trim() && !found.some((x) => x.id === p.id) ? [p, ...found] : found
  const e = (k: keyof typeof errs) => (tried ? errs[k] : undefined)
  const branch = branches.find((x) => String(x.id) === br)
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="box-add"
      title={t("title")}
      description={t("text")}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={saving}>
          <Icon name="box-add" size={16} />
          {t("submit")}
        </Button>
      }
    >
      <Field label={t("product")} required error={e("product")}>
        {(ctl) => (
          <Combobox
            {...ctl}
            options={choices.map((x) => ({ value: String(x.id), label: label(x) }))}
            value={p ? String(p.id) : ""}
            onChange={(id) => {
              const np = choices.find((x) => String(x.id) === id)
              if (np) take(np)
              setQ("")
            }}
            onSearch={setQ}
            placeholder={p ? label(p) : t("productPh")}
            searchPlaceholder={t("searchProduct")}
            emptyText={searching === "loading" ? tl("searching") : searching === "error" ? tl("searchFailed") : t("noProduct")}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <SupplierSelect suppliers={lookups.suppliers} label={t("supplier")} value={supplierId} onChange={setSupplierId} error={e("supplier")} />
        <Field label={t("invoice")}>
          <Input dir="ltr" maxLength={40} value={invoice} onChange={(ev) => setInvoice(ev.target.value)} />
        </Field>
        <Field label={t("batchNo")} required error={e("batchNo")}>
          <Input dir="ltr" maxLength={40} value={batchNo} onChange={(ev) => setBatchNo(ev.target.value)} startIcon={<Icon name="scan-barcode" size={16} />} />
        </Field>
        <Field label={t("expiry")} required error={e("expiry")}>
          {(ctl) => <PackExpiryField id={ctl.id} invalid={ctl["aria-invalid"]} describedBy={ctl["aria-describedby"]} value={expiry} onChange={setExpiry} hint={t("expiryHint")} />}
        </Field>
        <Field label={t("qty")} required error={e("qty")}>
          <PacksInput value={qty} onChange={setQty} />
        </Field>
        <Field label={t("receivedAt")} required helper={t("today", { date: longDay(lookups.today) })}>
          {(ctl) => (
            <Select value={br} onValueChange={setBr}>
              <SelectTrigger {...ctl} className="w-full">
                <SelectValue>{branch ? t("branchOpt", { branch: side(branch) }) : undefined}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {branches.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {t("branchOpt", { branch: side(x) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("cost")} required error={e("cost")} helper={p && p.last_cost !== null ? t("lastBatch", { cost: money(p.last_cost) }) : undefined}>
          <MoneyInput value={cost} onChange={setCost} />
        </Field>
        <Field
          label={t("price")}
          required
          error={e("price")}
          helper={
            c > 0 && s > 0 ? (
              <span className={s >= c ? "text-success" : "text-destructive"}>{[t("margin", { pct: pct(marginOf(s, c)) }), max !== null && t("sfda", { max: money(max) })].filter(Boolean).join(" · ")}</span>
            ) : undefined
          }
        >
          <MoneyInput value={price} onChange={setPrice} />
        </Field>
      </div>
      {orderNote && <Note>{orderNote}</Note>}
      {tried && invalid ? <Note tone="destructive">{t("errors.summary")}</Note> : failed && <Note tone="destructive">{tl(failed)}</Note>}
    </ResponsiveDialog>
  )
}

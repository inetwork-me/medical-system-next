"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { discountSale, findSalesCustomers, type ApiInvoiceRequestLimit, type ApiSalesCustomer, type ApiSalesDiscounted, type ApiSalesInput, type ApiSalesMethod, type ApiSalesPoints } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { round2 } from "@/modules/billing/money"
import { Radios, Shown, WIDTH, parseMoney, useDialogActions, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { KvRows, Latin, Note, ltr, num } from "./parts"

/* The dialogs of the counter on the API (SAL-01): who buys, the payment and the discount. */

/* ------------------------------------------------------------------ Take payment */

/** The card machine is not connected: every choice that charges a card stays visible, switched off (D49, D562). */
const cardOff: boolean = true

/** Take payment: card, cash, part of each, or the points of the customer with the rest by card. It starts on cash. The card machine, the SMS and the e-invoice service are not connected and say so. */
export function PayLive({
  onOpenChange,
  toPay,
  points,
  customer,
  cashOff,
  ready,
  saving,
  onPay,
}: Open & { toPay: number; /** The points that can be used on this sale. */ points: ApiSalesPoints["use"]; customer: Pick<ApiSalesCustomer, "name_en" | "name_ar" | "mobile"> | null; /** Treasury is on and this person has no open shift. */ cashOff: boolean; ready: boolean; saving: boolean; onPay: (method: ApiSalesMethod, cash: number | null, card: number | null) => void }) {
  const t = useTranslations("sales.dialog.pay")
  const ts = useTranslations("sales")
  const ta = useTranslations("common.availability")
  const noShift = useTranslations("treasury.pay")("noShift")
  const { money, named } = useSalesLive()
  const smsId = React.useId()
  const [picked, setPicked] = React.useState<ApiSalesMethod>(cardOff ? "cash" : "card")
  const [cash, setCash] = React.useState("")
  const [tried, setTried] = React.useState(false)
  // Points that leave something to pay by card wait for the card machine too.
  const pointsOff = !points || (cardOff && points.to_pay > 0)
  const method = cardOff ? (picked === "points" && !pointsOff ? "points" : "cash") : (cashOff && (picked === "cash" || picked === "split")) || (picked === "points" && !points) ? "card" : picked
  const charge = method === "points" && points ? points.to_pay : toPay
  const cashVal = parseMoney(cash)
  const errCash = method === "split" && !(cashVal >= 1 && cashVal < toPay) ? t("errCash", { max: money(toPay) }) : undefined
  const pay = () => {
    setTried(true)
    if (errCash) return
    onPay(method, method === "split" ? cashVal : null, method === "split" ? round2(toPay - cashVal) : null)
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: pay, label: t("charge", { amount: money(charge) }), saving, disabled: !ready || (method === "cash" && cashOff), flow: "sl-charge" })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="card" title={t("title")} description={t("sub", { amount: money(toPay), name: customer ? named(customer) : ts("walkIn") })} width={WIDTH} {...a}>
      <Radios
        flow="sl-pay-method"
        label={t("title")}
        value={method}
        onChange={setPicked}
        options={[
          { value: "card", title: t("card"), description: `${t("cardSub")} · ${ta("thirdParty")}`, disabled: cardOff },
          { value: "cash", title: t("cash"), description: cashOff ? noShift : t("cashSub"), disabled: cashOff },
          { value: "split", title: t("split"), description: cashOff ? noShift : cardOff ? `${t("splitSub")} · ${ta("thirdParty")}` : t("splitSub"), disabled: cashOff || cardOff },
          { value: "points", title: t("points"), description: points ? t("pointsSub", { n: num(points.points), amount: money(points.value) }) + (pointsOff ? ` · ${ta("thirdParty")}` : "") : t("pointsNone"), disabled: pointsOff },
        ]}
      />
      {method === "split" && (
        <Field label={t("cashPart")} required error={tried ? errCash : undefined} helper={!errCash && cashVal ? t("cardRest", { amount: money(round2(toPay - cashVal)) }) : undefined}>
          <Input inputMode="decimal" dir="ltr" value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0.00" />
        </Field>
      )}
      {method === "points" && points && <Note>{t("pointsRest", { points: money(points.value), card: money(points.to_pay) })}</Note>}
      {customer && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Checkbox id={smsId} checked={false} disabled aria-describedby={`${smsId}-later`} />
            <Label htmlFor={smsId} className="text-sm font-normal">
              {t("sms", { mobile: customer.mobile ? ltr(customer.mobile) : "—" })}
            </Label>
          </div>
          <span id={`${smsId}-later`} className="text-xs text-muted-foreground">
            {ta("thirdParty")}
          </span>
        </div>
      )}
      <Note>
        {t("zatca")} <span className="block font-medium">{ta("thirdParty")}</span>
      </Note>
      {tried && errCash && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Pick customer */

const SEARCH_WAIT = 300

/** Who's buying? Finds a file by the whole mobile, ID or MRN. A family may share a mobile: then one of the files is picked. */
export function CustomerLive({ onOpenChange, current, onUse }: Open & { current: ApiSalesCustomer | null; onUse: (c: ApiSalesCustomer | null) => void }) {
  const t = useTranslations("sales.dialog.customer")
  const tt = useTranslations("sales.toast")
  const tier = useTranslations("sales.tier")
  const later = useTranslations("common.availability")("notAvailable")
  const { named } = useSalesLive()
  const [q, setQ] = React.useState(current?.mrn ?? "")
  const [found, setFound] = React.useState<{ q: string; rows: ApiSalesCustomer[] } | null>(current ? { q: current.mrn, rows: [current] } : null)
  const [failed, setFailed] = React.useState("")
  const [pick, setPick] = React.useState<number | null>(null)
  const query = q.trim()
  const long = query.length >= 4
  const known = found?.q === query

  React.useEffect(() => {
    if (!long || known) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      findSalesCustomers(query, c.signal).then(
        ({ data }) => {
          if (c.signal.aborted) return
          setFound({ q: query, rows: data })
          setPick(null)
          setFailed("")
        },
        () => {
          if (!c.signal.aborted) setFailed(query)
        }
      )
    }, SEARCH_WAIT)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [query, long, known])

  const rows = long && known ? (found?.rows ?? []) : []
  const one = rows.length === 1 ? rows[0] : rows.find((r) => r.id === pick)
  const searching = long && !known && failed !== query
  const use = () => {
    onUse(one ?? null)
    if (one) toast.success(tt("customerSet", { name: named(one) }), { description: tt("customerSetCash") })
    else toast.info(tt("walkIn"), { description: tt("walkInText") })
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: use, label: rows.length ? t("use") : t("walkIn"), disabled: searching || (rows.length > 1 && !one) })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="profile-circle" title={t("title")} description={`${t("sub")} · ${t("insurance")}: ${later}`} width={WIDTH} {...a}>
      <Field label={t("search")}>
        <Input type="search" dir="ltr" inputMode="tel" maxLength={50} autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </Field>
      {searching ? (
        <Skeleton className="h-28 rounded-[10px]" />
      ) : failed === query && long && !known ? (
        <Note tone="destructive">{t("searchFailed")}</Note>
      ) : one && rows.length === 1 ? (
        <div className="flex flex-col gap-1 rounded-[10px] border p-3">
          <span className="text-xs text-success">{t("found")}</span>
          <span className="text-sm font-medium text-foreground">
            {named(one)} · <Latin>{one.mrn}</Latin>
          </span>
          <KvRows
            rows={[
              [t("insurance"), one.insurer ? t("insuranceText", { insurer: named(one.insurer), cls: one.insurer.class ?? "—" }) : t("cash")],
              [t("points"), t("pointsText", { n: num(one.points.balance), tier: tier(one.points.tier) })],
            ]}
          />
        </div>
      ) : rows.length > 1 ? (
        <Radios
          cols={1}
          label={t("found")}
          value={pick === null ? "" : String(pick)}
          onChange={(v) => setPick(Number(v))}
          options={rows.map((r) => ({
            value: String(r.id),
            title: (
              <>
                {named(r)} · <Latin>{r.mrn}</Latin>
              </>
            ),
            description: r.insurer ? t("insuranceText", { insurer: named(r.insurer), cls: r.insurer.class ?? "—" }) : t("cash"),
          }))}
        />
      ) : (
        long && <p className="text-sm text-muted-foreground">{t("none", { q: query })}</p>
      )}
      <Note>{t("hint")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Ask for a discount */

type DiscountKind = "10" | "15" | "amount"
const covers = (limit: number | null, pct: number) => limit === null || pct <= limit

/**
 * Ask for a discount: 10%, 15% or an amount off what the customer pays. Within the person's own limit it comes off the sale now; above it the
 * request goes to who can approve it and the sale waits on Hold.
 */
export function DiscountLive({
  onOpenChange,
  body,
  total,
  items,
  customer,
  limit,
  onDone,
  onGone,
  onStale,
}: Open & { body: ApiSalesInput; /** With VAT, before a discount. */ total: number; items: number; customer: ApiSalesCustomer | null; limit: ApiInvoiceRequestLimit; onDone: (d: ApiSalesDiscounted) => void; onGone: () => void; onStale: () => void }) {
  const t = useTranslations("sales.dialog.discount")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const tv = useTranslations("sales.counter.live")
  const tb = useTranslations("billing.req.live")
  const { money, named, ar } = useSalesLive()
  const saveKey = useRequestKey()
  const [kind, setKind] = React.useState<DiscountKind>("10")
  const [amountText, setAmountText] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const amount = kind === "amount" ? parseMoney(amountText) : round2((total * Number(kind)) / 100)
  const valid = amount > 0 && amount <= total
  const pct = kind === "amount" ? (valid ? round2((amount / total) * 100) : 0) : Number(kind)
  const alone = covers(limit.limit, pct)
  const found = limit.approvers.find((a) => covers(a.limit, pct))
  const role = found?.role ?? "admin"
  const own = limit.limit ?? 0
  const pctText = (n: number) => ltr(`${round2(n)}%`)

  const approver = () => {
    if (alone) return limit.limit === null ? tb("approverSelf") : t("approverYou", { pct: own })
    if (found?.role === "treasurer") return found.limit === null ? tb("approverAny", { name: found.name }) : t("approverTreasurer", { name: found.name, pct: found.limit })
    if (found?.role === "branch_manager" && found.limit !== null) return t("approverManager", { pct: found.limit })
    if (found?.role === "finance" && found.limit === null) return t("approverFinance")
    return found && found.limit !== null ? tb("approverRoleUpTo", { role, pct: pctText(found.limit) }) : tb("approverRoleAny", { role })
  }
  const note = alone
    ? limit.limit === null
      ? t("withinAny")
      : t("within", { pct: own })
    : t(role === "treasurer" ? "overTreasurer" : role === "branch_manager" ? "overManager" : role === "finance" ? "overFinance" : "overAdmin", { pct: own })
  const errAmount = !valid ? t("errAmount", { max: money(total) }) : undefined
  const errReason = !alone && !reason.trim() ? t("errReason") : undefined

  const send = () => {
    setTried(true)
    if (errAmount || errReason || saving) return
    const input = { ...body, ...(kind === "amount" ? { amount } : { percent: Number(kind) }), reason: reason.trim() }
    setSaving(true)
    discountSale({ ...input, request_key: saveKey(input) }).then(
      ({ data }) => {
        const id = ltr(data.request_no)
        if (data.state === "approved") toast.success(tt("discountApplied"), { description: tt("discountAppliedText", { amount: money(amount) }) })
        else
          toast.success(tt("discountSent"), {
            description: role === "treasurer" ? tt("discountSentText", { id }) : role === "branch_manager" ? tt("discountSentManager", { id }) : role === "finance" ? tt("discountSentFinance", { id }) : tb("toAdmin", { id }),
          })
        onDone(data)
      },
      (e: unknown) => {
        setSaving(false)
        switch (codeOf(e)) {
          case "sale_gone":
            return onGone()
          case "nothing_left":
            toast.warning(t("nothingLeft"))
            onOpenChange(false)
            return onStale()
          case "over_balance":
            toast.warning(tv("amountChanged"))
            return onStale()
          case "reason_needed":
            return void toast.warning(t("errReason"))
          case "product_gone":
          case "not_sold_here":
          case "rx_only":
          case "not_enough":
          case "no_price":
          case "patient_missing":
            onOpenChange(false)
            return onStale()
        }
        toast.error(t("failed"), { description: tv("retryText"), retry: send })
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: send, label: alone ? ta("applyDiscount") : ta("sendRequest"), saving })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="receipt-discount" title={t("title")} description={t("sub", { name: customer ? named(customer) : t("walkIn") })} width={WIDTH} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("toPay")}>{t("toPayValue", { amount: money(total), n: items })}</Shown>
        <Shown label={t("approver")}>{approver()}</Shown>
      </div>
      <Field label={t("discount")} required>
        {() => (
          <Segmented
            value={kind}
            onValueChange={(v) => {
              setKind(v)
              if (v === "amount" && !amountText) setAmountText(String(round2(total * 0.1)))
            }}
            aria-label={t("discount")}
            className="w-full *:flex-1"
            options={[
              { value: "10", label: pctText(10) },
              { value: "15", label: pctText(15) },
              { value: "amount", label: t("amountOpt") },
            ]}
          />
        )}
      </Field>
      <Field label={t("amount")} error={tried ? errAmount : undefined}>
        {kind === "amount" ? (
          <Input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} startIcon={<span className="text-xs text-muted-foreground">{ar ? "ر.س" : "SAR"}</span>} />
        ) : (
          <Input readOnly value={money(amount)} className="bg-muted" />
        )}
      </Field>
      <Field label={t("reason")} required={!alone} error={tried ? errReason : undefined}>
        <Textarea rows={2} maxLength={200} placeholder={t("reasonPh")} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {tried && (errAmount || errReason) ? <Note tone="destructive">{t("errFix")}</Note> : <Note>{note}</Note>}
    </ResponsiveDialog>
  )
}

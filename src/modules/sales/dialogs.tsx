"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { round2 } from "@/modules/billing/money"
import { CATEGORIES, type Category } from "@/modules/stock/data"
import { useBatches, useProducts } from "@/modules/stock/store"
import { person } from "@/modules/treasury/data"
import { CancelReceiptDialog } from "./request-dialogs"
import { HOME_BRANCH, NURSES_FEE, PAST_RECEIPTS, REGISTER, PRICE_LISTS, QUOTE_VALID_DAYS, SALES_TODAY, type Account, type Customer, type Offer, type Order, type Plan, type Rx, type Subscription } from "./data"
import { addDays, addMonths, dispenseSplit, offerState, orderTotal, pointsUsable, pointsValue, rxMoney, tierOf, creditBlock } from "./rules"
import {
  addAccount,
  addOffer,
  addPlan,
  updatePlan,
  cancelOrder,
  dispenseRx,
  pauseSub,
  refillNow,
  refundReceipt,
  sendQuote,
  setCartCustomer,
  setLoyalty,
  setPrices,
  setSubItems,
  swapGeneric,
  useAccounts,
  useCustomers,
  useLoyalty,
  useOrders,
  useRegister,
} from "./store"
import { KvRows, Latin, Note, ltr, num, useExported, useSalesText } from "./parts"

/* Sales dialogs (FigCraft "Sales · Overlays"): desktop / tablet = centred dialog, mobile = bottom sheet. Every confirm
 * swaps to its toast. Errors show on the fields plus a destructive strip, never as a toast. */

type Open = { onOpenChange: (open: boolean) => void }
type Sex = "m" | "f" | "other"
const sexOf = (c?: Pick<Customer, "sex">): Sex => c?.sex ?? "other"

const parseMoney = (s: string) => {
  const v = s.trim().replace(/,/g, "").replace(/^SAR\s*/i, "")
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}
const parseWhole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN)
/** DD/MM/YYYY → ISO (or "" when it isn't a date). */
function parseDate(s: string) {
  const m = s.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return ""
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  return Number.isNaN(Date.parse(iso)) ? "" : iso
}
const toDmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

function useActions({ onCancel, primary, label, disabled, destructive }: { onCancel: () => void; primary: () => void; label: string; disabled?: boolean; destructive?: boolean }) {
  const t = useTranslations("sales.actions")
  return {
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
    ),
    primary: (
      <Button variant={destructive ? "destructive" : "default"} onClick={primary} disabled={disabled}>
        {label}
      </Button>
    ),
  }
}

export function CheckRow({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}

function Radios<T extends string>({ value, onChange, options, label, cols = 3 }: { value: T; onChange: (v: T) => void; options: { value: T; title: string; description?: string; disabled?: boolean }[]; label: string; cols?: 2 | 3 }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} aria-label={label} className={cols === 2 ? "grid gap-2 sm:grid-cols-2" : "grid gap-2 sm:grid-cols-3"}>
      {options.map((o) => (
        <RadioOption key={o.value} value={o.value} title={o.title} description={o.description} disabled={o.disabled} />
      ))}
    </RadioGroup>
  )
}

/* ------------------------------------------------------------------ Take payment */

export type PayInput = { toPay: number; customer?: Customer }
/** Take payment: mada / card · cash · split (cash part + card) · points; SMS e-receipt; ZATCA simplified invoice. */
export function PayDialog({ onOpenChange, input, onPay }: Open & { input: PayInput; onPay: (method: "card" | "cash" | "split" | "points", usedPoints: number, sms: boolean) => void }) {
  const t = useTranslations("sales.dialog.pay")
  const { money, b } = useSalesText()
  const tw = useTranslations("sales")
  const c = input.customer
  const usable = c ? pointsUsable(c.points, input.toPay) : 0
  const [method, setMethod] = React.useState<"card" | "cash" | "split" | "points">("card")
  const [cash, setCash] = React.useState("")
  const [sms, setSms] = React.useState(!!c)
  const [tried, setTried] = React.useState(false)
  const cashVal = parseMoney(cash)
  const errCash = method === "split" && !(cashVal >= 1 && cashVal < input.toPay) ? t("errCash", { max: money(input.toPay) }) : undefined
  const pay = () => {
    setTried(true)
    if (errCash) return
    onPay(method, method === "points" ? usable : 0, sms && !!c)
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: pay, label: t("charge", { amount: money(input.toPay) }) })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="card" title={t("title")} description={t("sub", { amount: money(input.toPay), name: c ? b(c.name) : tw("walkIn") })} width="sm:max-w-140" {...a}>
      <Radios
        cols={2}
        label={t("title")}
        value={method}
        onChange={setMethod}
        options={[
          { value: "card", title: t("card"), description: t("cardSub") },
          { value: "cash", title: t("cash"), description: t("cashSub") },
          { value: "split", title: t("split"), description: t("splitSub") },
          { value: "points", title: t("points"), description: usable ? t("pointsSub", { n: num(usable), amount: money(pointsValue(usable)) }) : t("pointsNone"), disabled: !usable },
        ]}
      />
      {method === "split" && (
        <Field label={t("cashPart")} required error={tried ? errCash : undefined} helper={!errCash && cashVal ? t("cardRest", { amount: money(round2(input.toPay - cashVal)) }) : undefined}>
          <Input inputMode="decimal" dir="ltr" value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0.00" />
        </Field>
      )}
      {method === "points" && <Note>{t("pointsRest", { points: money(pointsValue(usable)), card: money(round2(input.toPay - pointsValue(usable))) })}</Note>}
      {c && (
        <CheckRow checked={sms} onChange={setSms}>
          {t("sms", { mobile: ltr(c.mobile) })}
        </CheckRow>
      )}
      <Note>{t("zatca")}</Note>
      {tried && errCash && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Pick customer */

const norm = (s: string) => s.replace(/[\s-]/g, "").toLowerCase()
/** Who's buying? Search by mobile, ID or MRN; a patient brings insurance and points. Not found → sell as walk-in. */
export function CustomerDialog({ onOpenChange, current }: Open & { current?: Customer }) {
  const t = useTranslations("sales.dialog.customer")
  const tt = useTranslations("sales.toast")
  const tier = useTranslations("sales.tier")
  const { b } = useSalesText()
  const customers = useCustomers()
  const [q, setQ] = React.useState(current?.mobile ?? "")
  const key = norm(q)
  const found = key.length >= 4 ? customers.find((c) => [c.mobile, c.mrn, c.mrn.replace("MRN-", ""), c.patientId ?? ""].some((v) => v && norm(v) === key)) : undefined
  const use = () => {
    if (found) {
      setCartCustomer(found.id)
      toast.success(tt("customerSet", { name: b(found.name) }), { description: found.insurance ? tt("customerSetText", { insurer: b(found.insurance.insurer) }) : tt("customerSetCash") })
    } else {
      setCartCustomer(null)
      toast.info(tt("walkIn"), { description: tt("walkInText") })
    }
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: use, label: found ? t("use") : t("walkIn") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="profile-circle" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <Field label={t("search")}>
        <Input type="search" dir="ltr" inputMode="tel" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </Field>
      {found ? (
        <div className="flex flex-col gap-1 rounded-[10px] border p-3">
          <span className="text-xs text-success">{t("found")}</span>
          <span className="text-sm font-medium text-foreground">
            {b(found.name)} · <Latin>{found.mrn}</Latin>
          </span>
          <KvRows
            rows={[
              [t("insurance"), found.insurance ? t("insuranceText", { insurer: b(found.insurance.insurer), cls: found.insurance.class }) : t("cash")],
              [t("points"), t("pointsText", { n: num(found.points), tier: tier(tierOf(found.points).tier) })],
            ]}
          />
        </div>
      ) : (
        key.length >= 4 && <p className="text-sm text-muted-foreground">{t("none", { q: q.trim() })}</p>
      )}
      <Note>{t("hint")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Return */

/** Return items: scan the receipt; unopened non-medicines go back on the shelf; refund to cash, points or store credit. */
export function ReturnDialog({ onOpenChange }: Open) {
  const t = useTranslations("sales.dialog.return")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const [cancelling, setCancelling] = React.useState(false)
  const { money, productName, product, b, when } = useSalesText()
  const orders = useOrders()
  const [id, setId] = React.useState(PAST_RECEIPTS[0].id)
  const [to, setTo] = React.useState<"cash" | "points" | "credit">("cash")
  const [tried, setTried] = React.useState(false)
  const key = id.trim().toUpperCase()
  const past = PAST_RECEIPTS.find((r) => r.id === key)
  const session = orders.find((o) => o.id === key && o.channel === "counter" && o.status === "paid")
  const line = past
    ? { productId: past.productId, qty: past.qty, price: past.price, when: b(past.when), how: past.paid === "cash" ? t("cash") : t("card") }
    : session
      ? (() => {
          const l = session.lines.find((x) => x.productId && !product(x.productId)?.rxOnly && product(x.productId)?.category !== "medicines") ?? session.lines.find((x) => x.productId)
          return l?.productId ? { productId: l.productId, qty: l.qty, price: l.price, when: when(session.at), how: b(session.paidWith ?? session.how) } : undefined
        })()
      : undefined
  const p = line && product(line.productId)
  const isMedicine = !!p && (p.rxOnly || p.category === "medicines")
  const errReceipt = !line ? t("errReceipt", { id: ltr(key || "—") }) : isMedicine ? t("errMedicine", { name: productName(line.productId) }) : undefined
  const amount = line ? round2(line.price * line.qty) : 0
  const refund = () => {
    setTried(true)
    if (errReceipt || !line) return
    const cn = refundReceipt(key, line.productId, line.qty, amount)
    toast.success(tt("refunded", { amount: money(amount) }), { description: tt("refundedText", { id: ltr(cn) }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: refund, label: t("refund", { amount: money(amount) }) })
  // v12.1: a receipt entered by mistake isn't returned but cancelled (Treasury decides; it stays in the log).
  if (cancelling && line) {
    const total = session ? (session.total ?? amount) : amount
    const cash = past ? past.paid === "cash" : session?.paidWith?.en === "Cash"
    return (
      <CancelReceiptDialog
        onOpenChange={onOpenChange}
        receipt={key}
        amount={total}
        method={cash ? "cash" : "mada"}
        time={session ? session.at.slice(11, 16) : line.when}
        cashier={session?.cashier ? b(person(session.cashier).name) : b(person("noura").name)}
        customer={session?.customer ?? { en: "Walk-in", ar: "مراجع" }}
      />
    )
  }
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="refresh" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <Field label={t("receipt")} error={tried ? errReceipt : undefined}>
        <Input dir="ltr" value={id} onChange={(e) => setId(e.target.value)} startIcon={<Icon name="scan-barcode" size={16} />} />
      </Field>
      {line && (
        <KvRows
          boxed
          rows={[
            [t("item"), t("unopened", { name: productName(line.productId) })],
            [t("bought"), t("boughtText", { when: line.when, how: line.how })],
          ]}
        />
      )}
      <Field label={t("refundTo")} required>
        {() => (
          <Radios
            label={t("refundTo")}
            value={to}
            onChange={setTo}
            options={[
              { value: "cash", title: t("cash") },
              { value: "points", title: t("points") },
              { value: "credit", title: t("credit") },
            ]}
          />
        )}
      </Field>
      <Note tone="warning">{t("rule")}</Note>
      {tried && errReceipt && <Note tone="destructive">{t("errFix")}</Note>}
      <Button variant="outline" className="w-full" disabled={!line} onClick={() => setCancelling(true)}>
        {ta("askCancel")}
      </Button>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Substitute */

/** Swap for a generic: only when the doctor allowed substitution; the patient has to agree. */
export function SwapDialog({ onOpenChange, rx, productId }: Open & { rx: Rx; productId: string }) {
  const t = useTranslations("sales.dialog.swap")
  const tt = useTranslations("sales.toast")
  const { money, shortName, product } = useSalesText()
  const item = rx.items.find((i) => i.productId === productId)!
  const from = product(productId)
  const to = product(item.generic!)
  const [agreed, setAgreed] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const saves = round2((from?.prices.counter ?? 0) - (to?.prices.counter ?? 0))
  const swap = () => {
    setTried(true)
    if (!agreed) return
    swapGeneric(rx.id, productId)
    toast.success(tt("swapped", { name: shortName(item.generic!) }), { description: tt("swappedText", { amount: money(saves) }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: swap, label: t("swap") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="arrow-swap-horizontal" title={t("title")} description={shortName(productId)} width="sm:max-w-140" {...a}>
      <KvRows
        boxed
        rows={[
          [t("prescribed"), `${shortName(productId)} · ${money(from?.prices.counter ?? 0)}`],
          [t("generic"), `${shortName(item.generic!)} · ${money(to?.prices.counter ?? 0)}`, "success"],
          [t("same"), t("sameText")],
        ]}
      />
      <CheckRow checked={agreed} onChange={setAgreed}>
        {t("agreed")}
      </CheckRow>
      {tried && !agreed && <Note tone="destructive">{t("errAgreed")}</Note>}
      <Note>{t("allowed")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Dispense */

/** Dispense: items now vs later (waiting for the insurer), co-pay, counselled, refill plan offer. Serials must be scanned. */
export function DispenseDialog({ onOpenChange, rx, customer }: Open & { rx: Rx; customer?: Customer }) {
  const t = useTranslations("sales.dialog.dispense")
  const tt = useTranslations("sales.toast")
  const { money, b, shortName } = useSalesText()
  const products = useProducts()
  const { now, later } = dispenseSplit(rx)
  const copay = rxMoney(now, products).copay
  const [counselled, setCounselled] = React.useState(true)
  const [refill, setRefill] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const missing = Math.max(0, now.length - rx.serials.scanned)
  const errs = [!counselled && t("errCounselled"), missing > 0 && t("errSerials", { n: missing })].filter(Boolean) as string[]
  const insurer = customer?.insurance ? b(customer.insurance.insurer).split(" ")[0] : ""
  const go = () => {
    setTried(true)
    if (errs.length) return
    dispenseRx(rx.id, (id) => !!products.find((p) => p.id === id)?.controlled, customer?.name ?? { en: "", ar: "" }, copay)
    toast.success(tt("dispensed", { n: now.length }), {
      description: later.length ? tt("dispensedWaits", { item: shortName(later[0].productId).split(" ")[0], insurer }) : tt("dispensedAll", { name: customer ? b(customer.short) : "" }),
    })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("dispense") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="tick-circle" title={t("title", { name: customer ? b(customer.short) : "" })} description={<Latin>{rx.id}</Latin>} width="sm:max-w-140" {...a}>
      <KvRows
        boxed
        rows={[
          [t("now"), now.map((i) => shortName(i.productId)).join(" · ")],
          ...(later.length ? [[t("later"), t("laterText", { items: later.map((i) => shortName(i.productId).split(" ")[0]).join(" · "), insurer })] as [string, string]] : []),
          [t("pays"), t("copay", { amount: money(copay) })],
        ]}
      />
      <CheckRow checked={counselled} onChange={setCounselled}>
        {t("counselled")}
      </CheckRow>
      <CheckRow checked={refill} onChange={setRefill}>
        {t("refill")}
      </CheckRow>
      {tried && errs.length > 0 && (
        <Note tone="destructive">
          {t("errFix")} {errs.join(" ")}
        </Note>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Controlled drugs register */

/** Controlled drugs register: today's controlled dispenses (ID checked) and the shelf = system balance; export for SFDA. */
export function RegisterDialog({ onOpenChange }: Open) {
  const t = useTranslations("sales.dialog.register")
  const { b, branch, shortName } = useSalesText()
  const exported = useExported()
  const session = useRegister()
  const batches = useBatches()
  const products = useProducts()
  const entries = [...session, ...REGISTER]
  const controlled = products.filter((p) => p.controlled)
  const first = controlled[0]
  const shelf = first ? batches.filter((x) => x.productId === first.id && x.branch === HOME_BRANCH).reduce((n, x) => n + x.qty, 0) : 0
  const a = useActions({
    onCancel: () => onOpenChange(false),
    primary: () => {
      exported()
      onOpenChange(false)
    },
    label: t("export"),
  })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="lock" title={t("title")} description={t("sub", { branch: branch(HOME_BRANCH) })} width="sm:max-w-140" {...a}>
      {entries.length ? (
        <ul className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <li key={i} className="rounded-[10px] border p-3 text-sm text-foreground">
              {t("line", { time: e.at, product: shortName(e.productId), qty: e.qty, patient: b(e.patient), rx: ltr(e.rx) })}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      )}
      {first && <KvRows boxed rows={[[t("balance"), t("balanceText", { product: shortName(first.id).split(" ")[0], n: shelf }), "success"]]} />}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Cancel order */

/** Cancel an online order: refund to the card it was paid with, reason, SMS. */
export function CancelOrderDialog({ onOpenChange, order, customer }: Open & { order: Order; customer?: Customer }) {
  const t = useTranslations("sales.dialog.cancel")
  const tt = useTranslations("sales.toast")
  const { money, b } = useSalesText()
  const sex = sexOf(customer)
  const [reason, setReason] = React.useState<"asked" | "outOfStock" | "other">("asked")
  const [sms, setSms] = React.useState(true)
  const total = orderTotal(order)
  const method = order.paidWith ? b(order.paidWith) : ""
  const go = () => {
    cancelOrder(order.id)
    toast.success(tt("cancelled"), { description: tt("cancelledText", { amount: money(total), method }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("confirm"), destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="trash" tone="destructive" title={t("title")} description={<>{ltr(order.id)} · {b(order.customer)}</>} width="sm:max-w-140" {...a}>
      <KvRows
        boxed
        rows={[
          [t("paid"), `${money(total)} · ${method}`],
          [t("refund"), t("refundText", { sex })],
        ]}
      />
      <Field label={t("reason")} required>
        {() => (
          <Radios
            label={t("reason")}
            value={reason}
            onChange={setReason}
            options={[
              { value: "asked", title: t("asked", { sex }) },
              { value: "outOfStock", title: t("outOfStock") },
              { value: "other", title: t("other") },
            ]}
          />
        )}
      </Field>
      <CheckRow checked={sms} onChange={setSms}>
        {t("sms", { sex })}
      </CheckRow>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Pause subscription */

export function PauseDialog({ onOpenChange, sub, customer, planName, pct }: Open & { sub: Subscription; customer?: Customer; planName: string; pct: number }) {
  const t = useTranslations("sales.dialog.pause")
  const tt = useTranslations("sales.toast")
  const { b, date } = useSalesText()
  const sex = sexOf(customer)
  const [len, setLen] = React.useState<"1" | "2" | "open">("1")
  const restart = len === "open" ? undefined : addMonths(sub.next, Number(len))
  const go = () => {
    pauseSub(sub.id, len === "open" ? null : (Number(len) as 1 | 2))
    toast.success(tt("paused"), { description: restart ? tt("pausedText", { date: date(restart) }) : tt("pausedOpen") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("pause") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="repeat" title={t("title", { name: customer ? b(customer.short) : "" })} description={planName} width="sm:max-w-140" {...a}>
      <Field label={t("for")} required>
        {() => (
          <Radios
            label={t("for")}
            value={len}
            onChange={setLen}
            options={[
              { value: "1", title: t("one") },
              { value: "2", title: t("two") },
              { value: "open", title: t("open") },
            ]}
          />
        )}
      </Field>
      <Note>{restart ? t("note", { sex, pct, date: date(restart) }) : t("noteOpen", { sex, pct })}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ New quote */

export function QuoteDialog({ onOpenChange, account }: Open & { account: Account }) {
  const t = useTranslations("sales.dialog.quote")
  const tt = useTranslations("sales.toast")
  const { money, b, ar } = useSalesText()
  const [itemId, setItemId] = React.useState(account.prices.find((p) => p.id === "flu")?.id ?? account.prices[0]?.id)
  const [qty, setQty] = React.useState("600")
  const [nurses, setNurses] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const item = account.prices.find((p) => p.id === itemId)
  const n = parseWhole(qty)
  const errQty = !(n >= 1) ? t("errQty") : undefined
  const total = round2((item?.theirs ?? 0) * (n || 0) + (nurses ? NURSES_FEE : 0))
  const blocked = creditBlock(account)
  const orders = account.contacts.find((c) => c.kind === "orders")
  const send = () => {
    setTried(true)
    if (errQty || !item) return
    const title = { en: `${b(item.name)} × ${num(n)}`, ar: `${item.name.ar} × ${num(n)}` }
    const id = sendQuote(account.id, { title: { en: title.en, ar: title.ar }, total })
    toast.success(tt("quoteSent", { id: ltr(id ?? "") }), { description: tt("quoteSentText", { name: orders ? (ar ? orders.nameAr : orders.name) : b(account.short) }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: send, label: t("send") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="document-text" title={t("title", { name: b(account.short) })} description={t("sub")} width="sm:max-w-140" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("item")} required>
          {(c) => (
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {account.prices.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {b(p.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("qty")} required error={tried ? errQty : undefined}>
          <Input inputMode="numeric" dir="ltr" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
      </div>
      <KvRows
        boxed
        rows={[
          [t("theirs"), t("theirsText", { price: money(item?.theirs ?? 0), qty: num(n || 0) })],
          [t("total"), t("totalText", { amount: money(total, { whole: true }) })],
          [t("valid"), t("validText", { n: QUOTE_VALID_DAYS })],
        ]}
      />
      <CheckRow checked={nurses} onChange={setNurses}>
        {t("nurses", { amount: money(NURSES_FEE, { whole: true }) })}
      </CheckRow>
      {blocked && <Note tone="warning">{t("blocked", { name: b(account.short) })}</Note>}
      {tried && errQty && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Add account */

const PAY_IN = [30, 60, 90]
export function AddAccountDialog({ onOpenChange }: Open) {
  const t = useTranslations("sales.dialog.account")
  const tt = useTranslations("sales.toast")
  const { b } = useSalesText()
  const accounts = useAccounts()
  const [f, setF] = React.useState({ name: "", cr: "", vat: "", list: "0", limit: "", pay: "30" })
  const [tried, setTried] = React.useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const taken = accounts.find((a) => a.name.en.toLowerCase() === f.name.trim().toLowerCase() || a.name.ar === f.name.trim() || a.cr === f.cr.trim())
  const limit = parseMoney(f.limit)
  const errs = {
    name: !f.name.trim() ? t("errName") : taken ? t("errTaken", { name: b(taken.name) }) : undefined,
    cr: !/^\d{10}$/.test(f.cr.trim()) ? t("errCr") : undefined,
    vat: !/^3\d{13}3$/.test(f.vat.trim()) ? t("errVat") : undefined,
    limit: !(limit > 0) ? t("errLimit") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const add = () => {
    setTried(true)
    if (invalid) return
    const name = f.name.trim()
    addAccount({
      id: `acc-${f.cr.trim()}`,
      name: { en: name, ar: name },
      short: { en: name, ar: name },
      about: { en: "New account", ar: "حساب جديد" },
      cr: f.cr.trim(),
      vat: f.vat.trim(),
      priceList: PRICE_LISTS[Number(f.list)],
      underList: 10,
      creditLimit: limit,
      balance: 0,
      lateDays: 0,
      payDays: Number(f.pay),
      payBy: { en: "by bank transfer", ar: "تحويل بنكي" },
      contractUntil: addMonths(SALES_TODAY, 12).slice(0, 7),
      contacts: [],
      prices: [
        { id: "kit", name: { en: "First-aid kit · workplace", ar: "شنطة إسعافات · مكاتب" }, list: 145, theirs: 130 },
        { id: "flu", name: { en: "Flu vaccine · per person", ar: "لقاح الإنفلونزا · للشخص" }, list: 95, theirs: 85 },
      ],
      quotes: [],
    })
    toast.success(tt("accountAdded"), { description: tt("accountAddedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: add, label: t("add") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="buildings" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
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
          <Input inputMode="decimal" dir="ltr" value={f.limit} onChange={(e) => set({ limit: e.target.value })} placeholder="50,000" />
        </Field>
        <Field label={t("payIn")}>
          {(c) => (
            <Select value={f.pay} onValueChange={(v) => set({ pay: v })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAY_IN.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {t("days", { n: d })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ New offer */

const OFFER_CATS = CATEGORIES.filter((c) => c !== "medicines")
export function OfferDialog({ onOpenChange }: Open) {
  const t = useTranslations("sales.dialog.offer")
  const tt = useTranslations("sales.toast")
  const tc = useTranslations("sales.category")
  const { date } = useSalesText()
  const [f, setF] = React.useState({ name: "", type: "secondHalf" as Offer["type"], cat: "skin" as Category, channels: "both" as Offer["channels"], from: toDmy(addDays(SALES_TODAY, 6)), to: toDmy("2026-12-31") })
  const [tried, setTried] = React.useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const from = parseDate(f.from)
  const to = f.to.trim() ? parseDate(f.to) : ""
  const errs = {
    name: !f.name.trim() ? t("errName") : undefined,
    from: !from ? t("errDate") : undefined,
    to: f.to.trim() && !to ? t("errDate") : to && from && to < from ? t("errEnds") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const save = () => {
    setTried(true)
    if (invalid) return
    const name = f.name.trim()
    const ch = { both: { en: "counter and online", ar: "الكاونتر وأونلاين" }, counter: { en: "counter only", ar: "الكاونتر بس" }, online: { en: "online only", ar: "أونلاين بس" } }[f.channels]
    addOffer({
      id: `offer-${Date.now()}`,
      name: { en: name, ar: name },
      detail: { en: `${tc(f.cat)} · all branches · ${ch.en}`, ar: `${tc(f.cat)} · كل الفروع · ${ch.ar}` },
      type: f.type,
      scope: [f.cat],
      channels: f.channels,
      from,
      to: to || undefined,
      used: null,
      state: offerState(from, to || undefined),
    })
    toast.success(tt("offerSaved"), { description: tt("offerSavedText", { date: date(from), channels: tt(`offerChannels.${f.channels}`) }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save") })
  const sel = <T extends string>(value: T, onChange: (v: T) => void, opts: { value: T; label: string }[]) =>
    function S(c: object) {
      return (
        <Select value={value} onValueChange={(v) => onChange(v as T)}>
          <SelectTrigger {...c} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {opts.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    }
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="ticket-discount" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("name")} required error={tried ? errs.name : undefined}>
          <Input value={f.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label={t("type")} required>
          {sel(f.type, (v) => set({ type: v }), (["secondHalf", "percent", "coupon", "bundle"] as const).map((v) => ({ value: v, label: t(v) })))}
        </Field>
        <Field label={t("appliesTo")}>{sel(f.cat, (v) => set({ cat: v }), OFFER_CATS.map((c) => ({ value: c, label: tc(c) })))}</Field>
        <Field label={t("channels")}>{sel(f.channels, (v) => set({ channels: v }), (["both", "counter", "online"] as const).map((v) => ({ value: v, label: t(v) })))}</Field>
        <Field label={t("starts")} error={tried ? errs.from : undefined}>
          <Input dir="ltr" value={f.from} onChange={(e) => set({ from: e.target.value })} placeholder="DD/MM/YYYY" />
        </Field>
        <Field label={t("ends")} error={tried ? errs.to : undefined}>
          <Input dir="ltr" value={f.to} onChange={(e) => set({ to: e.target.value })} placeholder="DD/MM/YYYY" />
        </Field>
      </div>
      <Note>{t("rule")}</Note>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ New plan */

/** New plan, or Edit plan (v12.3) when `plan` is given: the same form filled in, plus Open for new sign-ups. */
export function PlanDialog({ onOpenChange, plan, subscribers = 0 }: Open & { plan?: Plan; subscribers?: number }) {
  const t = useTranslations("sales.dialog.plan")
  const tt = useTranslations("sales.toast")
  const tm = useTranslations("sales.manage")
  const { b } = useSalesText()
  const editing = !!plan
  const [f, setF] = React.useState(() =>
    plan
      ? { name: b(plan.name), repeats: plan.repeats, price: plan.price === null ? "" : String(plan.price), discount: String(plan.itemDiscount), delivery: plan.freeDelivery, reminder: plan.reminder, open: plan.openForSignups !== false }
      : { name: "", repeats: "month" as "month" | "year", price: "", discount: "10", delivery: true, reminder: true, open: true }
  )
  const [tried, setTried] = React.useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const price = f.price.trim() ? parseMoney(f.price) : null
  const disc = parseWhole(f.discount.replace("%", ""))
  const errs = {
    name: !f.name.trim() ? t("errName") : undefined,
    price: price !== null && !(price > 0) ? t("errPrice") : undefined,
    discount: !(disc >= 0 && disc <= 50) ? t("errDiscount") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const create = () => {
    setTried(true)
    if (invalid) return
    const name = f.name.trim()
    if (plan) {
      // A name typed in one language replaces only that language's name.
      const sameName = name === b(plan.name)
      updatePlan(plan.id, {
        name: sameName ? plan.name : { en: name, ar: name },
        price,
        repeats: f.repeats,
        itemDiscount: disc,
        freeDelivery: f.delivery,
        reminder: f.reminder,
        openForSignups: f.open,
      })
      toast.success(tm("toast.planUpdated"), { description: subscribers ? tm("toast.planUpdatedText") : tm("toast.planUpdatedNow") })
      onOpenChange(false)
      return
    }
    addPlan({
      id: `plan-${Date.now()}`,
      name: { en: name, ar: name },
      about: { en: "New plan", ar: "خطة جديدة" },
      icon: "repeat",
      price,
      repeats: f.repeats,
      itemDiscount: disc,
      freeDelivery: f.delivery,
      reminder: f.reminder,
      active: 0,
      openForSignups: true,
      status: "active",
      createdAt: SALES_TODAY,
    })
    toast.success(tt("planCreated"), { description: tt("planCreatedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: create, label: editing ? tm("edit.save") : t("create") })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon={editing ? "edit-2" : "repeat"}
      title={editing ? tm("edit.title") : t("title")}
      description={plan ? tm("edit.sub", { plan: b(plan.name), n: subscribers }) : t("sub")}
      width="sm:max-w-140"
      {...a}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("name")} required error={tried ? errs.name : undefined}>
          <Input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("name")} />
        </Field>
        <Field label={t("repeats")} required>
          {(c) => (
            <Select value={f.repeats} onValueChange={(v) => set({ repeats: v as "month" | "year" })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="month">{t("month")}</SelectItem>
                <SelectItem value="year">{t("year")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("price")} helper={!(tried && errs.price) ? t("priceHint") : undefined} error={tried ? errs.price : undefined}>
          <Input inputMode="decimal" dir="ltr" value={f.price} onChange={(e) => set({ price: e.target.value })} placeholder="SAR 99" />
        </Field>
        <Field label={t("discount")} error={tried ? errs.discount : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.discount} onChange={(e) => set({ discount: e.target.value })} />
        </Field>
      </div>
      <CheckRow checked={f.delivery} onChange={(v) => set({ delivery: v })}>
        {t("delivery")}
      </CheckRow>
      <CheckRow checked={f.reminder} onChange={(v) => set({ reminder: v })}>
        {t("reminder")}
      </CheckRow>
      {editing && (
        <CheckRow checked={f.open} onChange={(v) => set({ open: v })}>
          {tm("edit.open")}
        </CheckRow>
      )}
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : editing && <Note>{subscribers ? tm("edit.note", { n: num(subscribers) }) : tm("edit.noteNone")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Refill now */

/** Refill now: needs a valid prescription with refills left; when none are left, the doctor is asked instead. */
export function RefillDialog({ onOpenChange, sub, customer }: Open & { sub: Subscription; customer?: Customer }) {
  const t = useTranslations("sales.dialog.refill")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const ts = useTranslations("sales")
  const { money, b, date, branch } = useSalesText()
  const noRefills = !!sub.rx && sub.rx.refillsLeft <= 0
  const nextDate = addMonths(addDays(SALES_TODAY, 1), 1)
  const pickup = sub.how === "pickup"
  const go = () => {
    if (noRefills) {
      toast.success(tt("doctorAsked"), { description: tt("doctorAskedText", { doctor: b(sub.rx!.doctor) }) })
    } else {
      const id = refillNow(sub.id)
      toast.success(tt("refillMade", { id: ltr(id ?? "") }), { description: pickup ? tt("refillPickup", { branch: branch(sub.pickupBranch ?? HOME_BRANCH) }) : tt("refillMadeText") })
    }
    onOpenChange(false)
  }
  const label = noRefills ? ta("askDoctor", { doctor: b(sub.rx!.doctor) }) : t("refill")
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label, disabled: noRefills && !isModuleEnabled("records") })
  const items = sub.rx ? ts("medicines", { n: sub.items.length }) : ts("items", { n: sub.items.length })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="repeat" title={t("title")} description={customer ? b(customer.name) : undefined} width="sm:max-w-140" {...a}>
      <KvRows
        boxed
        rows={[
          [t("items"), sub.rx ? t("itemsRx", { items, rx: ltr(sub.rx.id) }) : items],
          [t("pays"), t("paysText", { amount: money(sub.eachMonth), method: b(sub.paysWith) })],
          pickup ? [t("pickup"), t("pickupText", { branch: branch(sub.pickupBranch ?? HOME_BRANCH) })] : [t("delivery"), t("deliveryText")],
        ]}
      />
      {noRefills ? <Note tone="warning">{t("noRefills", { rx: ltr(sub.rx!.id), doctor: b(sub.rx!.doctor) })}</Note> : <Note>{t("moves", { date: date(nextDate) })}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Change items (gap) */

export function ItemsDialog({ onOpenChange, sub }: Open & { sub: Subscription }) {
  const t = useTranslations("sales.dialog.items")
  const tt = useTranslations("sales.toast")
  const { b, medName } = useSalesText()
  const [keep, setKeep] = React.useState<number[]>(sub.items.map((_, i) => i))
  const [tried, setTried] = React.useState(false)
  const err = keep.length === 0 ? t("errNone") : undefined
  const save = () => {
    setTried(true)
    if (err) return
    setSubItems(sub.id, keep)
    toast.success(tt("itemsSaved"), { description: tt("itemsSavedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="repeat" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <div className="flex flex-col gap-3">
        {sub.items.map((it, i) => (
          <CheckRow key={i} checked={keep.includes(i)} onChange={(v) => setKeep((k) => (v ? [...k, i].sort() : k.filter((x) => x !== i)))}>
            {it.productId ? medName(it.productId) : it.name ? b(it.name) : ""}
          </CheckRow>
        ))}
      </div>
      {sub.rx && <Note>{t("rxNote", { rx: ltr(sub.rx.id) })}</Note>}
      {tried && err && <Note tone="destructive">{err}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Their price list (gap) */

export function PricesDialog({ onOpenChange, account }: Open & { account: Account }) {
  const t = useTranslations("sales.dialog.prices")
  const tt = useTranslations("sales.toast")
  const { b, money } = useSalesText()
  const [vals, setVals] = React.useState(account.prices.map((p) => p.theirs.toFixed(2)))
  const [tried, setTried] = React.useState(false)
  const errs = account.prices.map((p, i) => {
    const v = parseMoney(vals[i])
    return !(v > 0 && v <= p.list) ? t("errPrice") : undefined
  })
  const invalid = errs.some(Boolean)
  const save = () => {
    setTried(true)
    if (invalid) return
    setPrices(
      account.id,
      account.prices.map((p, i) => ({ ...p, theirs: parseMoney(vals[i]) }))
    )
    toast.success(tt("pricesSaved"), { description: tt("pricesSavedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="receipt-2" title={t("title")} description={t("sub", { name: b(account.short), list: b(account.priceList) })} width="sm:max-w-140" {...a}>
      {account.prices.map((p, i) => (
        <Field key={p.id} label={t("theirs", { name: b(p.name) })} helper={!(tried && errs[i]) ? t("listHint", { amount: money(p.list) }) : undefined} error={tried ? errs[i] : undefined}>
          <Input inputMode="decimal" dir="ltr" value={vals[i]} onChange={(e) => setVals((v) => v.map((x, j) => (j === i ? e.target.value : x)))} />
        </Field>
      ))}
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Noor points (gap) */

export function LoyaltyDialog({ onOpenChange }: Open) {
  const t = useTranslations("sales.dialog.loyalty")
  const tt = useTranslations("sales.toast")
  const l = useLoyalty()
  const [earn, setEarn] = React.useState(String(l.earnPerSar))
  const [burn, setBurn] = React.useState(String(l.pointsPerSar))
  const [tried, setTried] = React.useState(false)
  const e = parseWhole(earn)
  const bu = parseWhole(burn)
  const errs = { earn: !(e >= 1 && e <= 5) ? t("errEarn") : undefined, burn: !(bu >= 50 && bu <= 1000) ? t("errBurn") : undefined }
  const invalid = Object.values(errs).some(Boolean)
  const save = () => {
    setTried(true)
    if (invalid) return
    setLoyalty({ earnPerSar: e, pointsPerSar: bu })
    toast.success(tt("loyaltySaved"), { description: tt("loyaltySavedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="ticket-discount" title={t("title")} description={t("sub")} width="sm:max-w-120" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("earn")} required error={tried ? errs.earn : undefined}>
          <Input inputMode="numeric" dir="ltr" value={earn} onChange={(x) => setEarn(x.target.value)} />
        </Field>
        <Field label={t("burn")} required error={tried ? errs.burn : undefined}>
          <Input inputMode="numeric" dir="ltr" value={burn} onChange={(x) => setBurn(x.target.value)} />
        </Field>
      </div>
      <Note>{t("rule")}</Note>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

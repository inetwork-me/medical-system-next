"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { RadioGroup } from "radix-ui"

import { useRouter } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { toLatinDigits } from "@/components/ds/date-field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BRANCHES, type BranchId, type Product } from "@/modules/stock/data"
import { useSuppliers } from "@/modules/stock/store"
import { ADD_CATEGORIES, OVERRIDE_REASONS, PHARMACY_BRANCH, PHARMACY_TODAY, type CartLine } from "./data"
import { openPharmacyExport } from "./export"
import { productHref } from "./href"
import { Chip, Note, PackExpiryField, usePharmacyText } from "./parts"
import { checkBatchPick, daysUntil, expiryBucket, marginOf, recommendedBatch, sellOrder, sellsAfter, type PBatch } from "./rules"
import { addPharmacyProduct, batchExists, closeBatches, receiveBatch, setLineBatch, updatePharmacyProduct, useCounterBatches, usePharmacyBatches, usePharmacyProducts, type NewBatch } from "./store"

/* Pharmacy dialogs (Figma "Overlays"): Receive batch · Add product (and Edit) · Change batch. */

/** Typed money / count: Latin or Arabic-Indic digits, up to 2 decimals. NaN when it isn't a number. */
const parseNum = (v: string) => {
  const s = toLatinDigits(v).trim().replace(/,/g, "")
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN
}
const fixed = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : "")

function useActions({ onCancel, primary, label, icon, flow }: { onCancel: () => void; primary: () => void; label: string; icon?: "box-add" | "add"; flow?: string }) {
  const t = useTranslations("pharmacy.actions")
  return {
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
    ),
    primary: (
      <Button data-flow={flow} onClick={primary}>
        {icon && <Icon name={icon} size={16} />}
        {label}
      </Button>
    ),
  }
}

/** Money input: amount + the currency at the end ("SAR" / «ر.س»). */
function MoneyInput({ value, onChange, ...aria }: { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  const { ar } = usePharmacyText()
  return <Input {...aria} inputMode="decimal" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} end={<span className="text-sm text-muted-foreground">{ar ? "ر.س" : "SAR"}</span>} />
}
function PacksInput({ value, onChange, ...aria }: { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  const t = useTranslations("pharmacy.receive")
  return <Input {...aria} inputMode="numeric" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} end={<span className="text-sm text-muted-foreground">{t("packs")}</span>} />
}

function SupplierSelect({ value, onChange, label, error, flow }: { value: string; onChange: (v: string) => void; label: string; error?: string; flow?: string }) {
  const t = useTranslations("pharmacy.receive")
  const { supplier } = usePharmacyText()
  const suppliers = useSuppliers()
  return (
    <Field label={label} required error={error}>
      {(c) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...c} data-flow={flow} className="w-full">
            <SelectValue placeholder={t("supplierPh")}>{value ? supplier(value) : undefined}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {supplier(s.id)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}

/* ------------------------------------------------------------------ Receive batch */

/**
 * Receive a batch (Figma "Overlay · Receive batch"): product, supplier, supplier invoice, batch number, expiry (Gregorian, as
 * printed), quantity, received at (branch, today), cost and selling price per pack with the live margin, and where the batch
 * lands in the selling order. On save it joins the FEFO→FIFO order; the toast says what it sells after.
 */
export function ReceiveBatchDialog({ productId: initial, onOpenChange }: { productId?: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("pharmacy.receive")
  const tt = useTranslations("pharmacy.toast")
  const ta = useTranslations("pharmacy.actions")
  const router = useRouter()
  const { b, money, pct, branch, packMonth, longDay } = usePharmacyText()
  const products = usePharmacyProducts()
  const batches = usePharmacyBatches()
  const [productId, setProductId] = React.useState(initial ?? products[0]?.id ?? "")
  const p = products.find((x) => x.id === productId)
  const mine = batches.filter((x) => x.productId === productId)
  const last = [...mine].sort((x, y) => (y.receivedAt ?? "").localeCompare(x.receivedAt ?? ""))[0]
  const main = p?.suppliers.find((s) => s.main) ?? p?.suppliers[0]
  const [supplierId, setSupplierId] = React.useState(main?.supplierId ?? "")
  const [invoice, setInvoice] = React.useState("")
  const [batchNo, setBatchNo] = React.useState("")
  const [expiry, setExpiry] = React.useState<string | undefined>()
  const [qty, setQty] = React.useState("")
  const [br, setBr] = React.useState<BranchId>(PHARMACY_BRANCH)
  const [cost, setCost] = React.useState(fixed(last?.unitCost ?? main?.cost ?? NaN))
  // A product added without a price (no first batch) has counter price 0: leave the field empty rather than suggest 0.00.
  const [price, setPrice] = React.useState(fixed(p?.prices.counter || NaN))
  const [tried, setTried] = React.useState(false)
  const pick = (id: string) => {
    setProductId(id)
    const np = products.find((x) => x.id === id)
    const nm = np?.suppliers.find((s) => s.main) ?? np?.suppliers[0]
    const nl = batches.filter((x) => x.productId === id).sort((x, y) => (y.receivedAt ?? "").localeCompare(x.receivedAt ?? ""))[0]
    setSupplierId(nm?.supplierId ?? "")
    setCost(fixed(nl?.unitCost ?? nm?.cost ?? NaN))
    setPrice(fixed(np?.prices.counter || NaN))
  }
  const n = parseNum(qty)
  const c = parseNum(cost)
  const s = parseNum(price)
  const no = batchNo.trim().toUpperCase()
  const errs = {
    product: !p ? t("errors.required") : undefined,
    supplier: !supplierId ? t("errors.required") : undefined,
    batchNo: !no ? t("errors.required") : batchExists(productId, no) ? t("errors.duplicate", { batch: no }) : undefined,
    expiry: !expiry ? t("errors.required") : daysUntil(expiry, PHARMACY_TODAY) < 0 ? t("errors.expired") : undefined,
    qty: !(n > 0) || !Number.isInteger(n) ? t("errors.qty") : undefined,
    cost: !(c > 0) ? t("errors.money") : undefined,
    price: !(s > 0) ? t("errors.money") : s < c ? t("errors.belowCost") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  // Where it lands in the selling order (live, as the expiry is typed).
  const draft: PBatch | undefined =
    expiry && no
      ? { id: `${no}@${br}`, key: `${productId}:${no}`, productId, branch: br, batchNo: no, expiry, qty: n > 0 ? n : 1, receivedAt: `${PHARMACY_TODAY}T23:59`, unitCost: c || 0, sellPrice: s || 0, basePrice: s || 0, onOffer: false, receivedQty: n || 0, closed: false, rows: [] }
      : undefined
  const order = draft ? sellOrder([...mine, draft], productId, PHARMACY_TODAY) : []
  const at = draft ? order.findIndex((x) => x.key === draft.key) : -1
  const others = order.filter((x) => x.key !== draft?.key).map((x) => x.batchNo)
  const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ${b({ en: "and", ar: "و" })} ${xs.at(-1)}`)
  const orderNote = !draft
    ? null
    : others.length === 0
      ? t("orderOnly", { batch: no })
      : at === 0
        ? t("orderFirst", { batch: no, before: others[0] })
        : at === order.length - 1
          ? t("orderAfter", { batch: no, after: list(others) })
          : t("orderBetween", { batch: no, after: order[at - 1].batchNo, before: order[at + 1].batchNo })
  const save = () => {
    setTried(true)
    if (invalid || !p || !expiry) return
    const nb: NewBatch = { productId, supplierId, invoice: invoice.trim() || undefined, batchNo: no, expiry, qty: n, unitCost: c, sellPrice: s, branch: br }
    const after = draft ? sellsAfter(draft, mine, PHARMACY_TODAY) : undefined
    receiveBatch(nb)
    toast.success(tt("received", { batch: no, qty: n }), {
      action: { label: ta("view"), onClick: () => router.push(productHref(productId)) },
      secondaryAction: { label: tt("exportBatch"), onClick: () => openPharmacyExport({ kind: "batches", one: `${productId}:${no}` }) },
      description: after ? tt("receivedText", { branch: branch(br), after: after.batchNo, month: packMonth(expiry) }) : tt("receivedFirst", { branch: branch(br), month: packMonth(expiry) }),
    })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: t("submit"), icon: "box-add", flow: "ph-r-save" })
  const e = (k: keyof typeof errs) => (tried ? errs[k] : undefined)
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="box-add" title={t("title")} description={t("text")} width="sm:max-w-140" {...a}>
      <div data-flow="ph-r-product">
      <Field label={t("product")} required error={e("product")}>
        {(ctl) => (
          <Combobox
            {...ctl}
            options={products.map((x) => ({ value: x.id, label: t("productOpt", { name: b(x.fullName ?? x.name), sku: x.sku }) }))}
            value={productId}
            onChange={pick}
            placeholder={t("productPh")}
            searchPlaceholder={t("searchProduct")}
            emptyText={t("noProduct")}
          />
        )}
      </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SupplierSelect label={t("supplier")} value={supplierId} onChange={setSupplierId} error={e("supplier")} flow="ph-r-supplier" />
        <Field label={t("invoice")}>
          <Input data-flow="ph-r-invoice" dir="ltr" value={invoice} onChange={(ev) => setInvoice(ev.target.value)} />
        </Field>
        <Field label={t("batchNo")} required error={e("batchNo")}>
          <Input data-flow="ph-r-batch" dir="ltr" value={batchNo} onChange={(ev) => setBatchNo(ev.target.value)} startIcon={<Icon name="scan-barcode" size={16} />} />
        </Field>
        <div data-flow="ph-r-expiry">
          <Field label={t("expiry")} required error={e("expiry")}>
            {(ctl) => <PackExpiryField id={ctl.id} invalid={ctl["aria-invalid"]} describedBy={ctl["aria-describedby"]} value={expiry} onChange={setExpiry} hint={t("expiryHint")} />}
          </Field>
        </div>
        <Field label={t("qty")} required error={e("qty")}>
          <PacksInput data-flow="ph-r-qty" value={qty} onChange={setQty} />
        </Field>
        <Field label={t("receivedAt")} required helper={t("today", { date: longDay(PHARMACY_TODAY) })}>
          {(ctl) => (
            <Select value={br} onValueChange={(v) => setBr(v as BranchId)}>
              <SelectTrigger {...ctl} data-flow="ph-r-branch" className="w-full">
                <SelectValue>{t("branchOpt", { branch: branch(br) })}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {BRANCHES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {t("branchOpt", { branch: branch(x) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("cost")} required error={e("cost")} helper={last ? t("lastBatch", { cost: money(last.unitCost) }) : undefined}>
          <MoneyInput data-flow="ph-r-cost" value={cost} onChange={setCost} />
        </Field>
        <Field
          label={t("price")}
          required
          error={e("price")}
          helper={
            c > 0 && s > 0 ? (
              <span className={s >= c ? "text-success" : "text-destructive"}>
                {[t("margin", { pct: pct(marginOf(s, c)) }), p?.sfdaMaxPrice && t("sfda", { max: money(p.sfdaMaxPrice) })].filter(Boolean).join(" · ")}
              </span>
            ) : undefined
          }
        >
          <MoneyInput data-flow="ph-r-price" value={price} onChange={setPrice} />
        </Field>
      </div>
      {orderNote && (
        <div data-flow="ph-r-order">
          <Note>{orderNote}</Note>
        </div>
      )}
      {tried && invalid && <Note tone="destructive">{t("errors.summary")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Add product (and Edit) */

/**
 * Add a product (Figma "Overlay · Add product"): name (with strength and pack, as the placeholder says), category, main
 * supplier, barcode (scan), SFDA registration, VAT, storage (room / fridge), reorder level and quantity (brief v16.0, at the
 * counter branch), needs a prescription, and an optional first batch (number, expiry, quantity, cost, price + margin).
 * The product joins the one catalogue Stock and Sales read. Edit product reuses it without the first batch.
 */
export function AddProductDialog({ edit, onOpenChange, onAdded }: { edit?: Product; onOpenChange: (open: boolean) => void; onAdded?: (id: string) => void }) {
  const t = useTranslations("pharmacy.add")
  const tr = useTranslations("pharmacy.receive")
  const tt = useTranslations("pharmacy.toast")
  const { b, pct, locale } = usePharmacyText()
  const products = usePharmacyProducts()
  const catOf = (p?: Product) => ADD_CATEGORIES.find((c) => c.category === p?.category && (!c.sub || c.sub.en === p?.sub?.en))?.key ?? (p ? ADD_CATEGORIES.find((c) => c.category === p.category)?.key : undefined)
  const [name, setName] = React.useState(edit ? b(edit.name) : "")
  const [cat, setCat] = React.useState(catOf(edit) ?? "stomach")
  const [supplierId, setSupplierId] = React.useState(edit?.suppliers.find((s) => s.main)?.supplierId ?? "najd")
  const [gtin, setGtin] = React.useState(edit?.gtin ?? "")
  const [sfda, setSfda] = React.useState(edit?.sfdaCode ?? "")
  const [vat, setVat] = React.useState<"0" | "15">(edit ? (String(edit.vatRate) as "0" | "15") : "0")
  const [storage, setStorage] = React.useState<"room" | "fridge">(edit?.coldChain ? "fridge" : "room")
  const [rx, setRx] = React.useState(edit ? edit.rxOnly : true)
  const [reorderAt, setReorderAt] = React.useState(String(edit?.reorder[PHARMACY_BRANCH].point ?? 20))
  const [reorderQty, setReorderQty] = React.useState(String(edit?.reorder[PHARMACY_BRANCH].qty ?? 60))
  const [batchNo, setBatchNo] = React.useState("")
  const [expiry, setExpiry] = React.useState<string | undefined>()
  const [qty, setQty] = React.useState("")
  const [cost, setCost] = React.useState("")
  const [price, setPrice] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const rxId = React.useId()
  const n = parseNum(qty)
  const c = parseNum(cost)
  const s = parseNum(price)
  const anyBatch = !edit && !!(batchNo.trim() || expiry || qty || cost || price)
  const batchOk = !anyBatch || (batchNo.trim() && expiry && daysUntil(expiry, PHARMACY_TODAY) >= 0 && n > 0 && c > 0 && s > 0)
  const digits = toLatinDigits(gtin).replace(/\D/g, "")
  const ra = parseNum(reorderAt)
  const rq = parseNum(reorderQty)
  const errs = {
    name: !name.trim() ? t("errors.required") : undefined,
    reorderAt: !Number.isInteger(ra) ? t("errors.whole") : undefined,
    reorderQty: !Number.isInteger(rq) || rq <= 0 ? t("errors.whole") : undefined,
    gtin: digits && digits.length !== 13 ? t("errors.gtin") : undefined,
    batch: !batchOk ? t("errors.batch") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const save = () => {
    setTried(true)
    if (invalid) return
    const ck = ADD_CATEGORIES.find((x) => x.key === cat) ?? ADD_CATEGORIES[0]
    const label = name.trim()
    const short = label.split(" · ")[0]
    const id = edit?.id ?? `${short.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product"}-${products.length + 1}`
    const sku = edit?.sku ?? (digits ? digits.slice(-6) : String(900000 + products.length))
    const mainCost = c > 0 ? c : (edit?.prices.cost ?? 0)
    const p: Product = {
      ...(edit ?? {
        prices: { counter: s || 0, online: s || 0, business: s || 0, cost: mainCost },
        reorder: { olaya: { point: ra, qty: rq }, malaz: { point: ra, qty: rq }, jeddah: { point: ra, qty: rq } },
        sold30: 0,
        controlled: false,
      }),
      ...(edit && { reorder: { ...edit.reorder, [PHARMACY_BRANCH]: { point: ra, qty: rq } } }),
      id,
      sku,
      gtin: digits || undefined,
      sfdaCode: sfda.trim() || undefined,
      // The name is typed in the page language; the other language gets the same text until it's translated.
      name: edit ? { ...edit.name, [locale === "ar" ? "ar" : "en"]: label } : { en: label, ar: label },
      short: edit ? edit.short : { en: short, ar: short },
      category: ck.category,
      sub: ck.sub,
      rxOnly: rx,
      coldChain: storage === "fridge",
      vatRate: vat === "15" ? 15 : 0,
      suppliers: [{ supplierId, cost: mainCost, leadDays: 3, main: true }, ...(edit?.suppliers.filter((x) => x.supplierId !== supplierId).map((x) => ({ ...x, main: false })) ?? [])],
    }
    if (edit) {
      updatePharmacyProduct(p)
      toast.success(tt("productSaved", { name: b(p.short) }))
    } else {
      const first: NewBatch | undefined = anyBatch && expiry ? { productId: id, supplierId, batchNo: batchNo.trim().toUpperCase(), expiry, qty: n, unitCost: c, sellPrice: s, branch: PHARMACY_BRANCH } : undefined
      addPharmacyProduct(p, first)
      onAdded?.(id)
      toast.success(tt("productAdded", { name: b(p.short) }), { description: first ? tt("productAddedBatch", { batch: first.batchNo }) : tt("productAddedText") })
    }
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: edit ? t("save") : t("submit"), icon: edit ? undefined : "add", flow: "ph-p-save" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon={edit ? "edit-2" : "add"} title={edit ? t("editTitle") : t("title")} description={t("text")} width="sm:max-w-140" {...a}>
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input data-flow="ph-p-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePh")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("category")}>
          {(ctl) => (
            <Select value={cat} onValueChange={setCat}>
              <SelectTrigger {...ctl} data-flow="ph-p-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ADD_CATEGORIES.map((x) => (
                  <SelectItem key={x.key} value={x.key}>
                    {t(`cat.${x.key as "stomach"}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <SupplierSelect label={t("supplier")} value={supplierId} onChange={setSupplierId} />
        <Field label={t("barcode")} error={tried ? errs.gtin : undefined}>
          <Input data-flow="ph-p-barcode" dir="ltr" inputMode="numeric" value={gtin} onChange={(e) => setGtin(e.target.value)} startIcon={<Icon name="scan-barcode" size={16} />} />
        </Field>
        <Field label={t("sfda")}>
          <Input dir="ltr" inputMode="numeric" value={sfda} onChange={(e) => setSfda(e.target.value)} />
        </Field>
        <Field label={t("vat")}>
          {(ctl) => (
            <Select value={vat} onValueChange={(v) => setVat(v as "0" | "15")}>
              <SelectTrigger {...ctl} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">{t("vatOpt.0")}</SelectItem>
                <SelectItem value="15">{t("vatOpt.15")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("storage")}>
          {(ctl) => (
            <Select value={storage} onValueChange={(v) => setStorage(v as "room" | "fridge")}>
              <SelectTrigger {...ctl} data-flow="ph-p-storage" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="room">{t("storageOpt.room")}</SelectItem>
                <SelectItem value="fridge">{t("storageOpt.fridge")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("reorderAt")} helper={t("reorderAtHint")} error={tried ? errs.reorderAt : undefined}>
          <PacksInput data-flow="ph-p-reorder" value={reorderAt} onChange={setReorderAt} />
        </Field>
        <Field label={t("reorderQty")} error={tried ? errs.reorderQty : undefined}>
          <PacksInput value={reorderQty} onChange={setReorderQty} />
        </Field>
      </div>
      <div data-flow="ph-p-rx" className="flex items-start gap-2.5">
        <Checkbox id={rxId} checked={rx} onCheckedChange={(v) => setRx(v === true)} className="mt-0.5" />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor={rxId} className="text-sm font-medium">
            {t("rx")}
          </Label>
          <span className="text-xs text-muted-foreground">{t("rxText")}</span>
        </div>
      </div>
      {!edit && (
        <>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold whitespace-nowrap text-foreground">{t("firstBatch")}</span>
            <span aria-hidden className="h-px flex-1 bg-border" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("batchNo")}>
              <Input dir="ltr" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            </Field>
            <Field label={t("expiry")}>
              {(ctl) => <PackExpiryField id={ctl.id} describedBy={ctl["aria-describedby"]} value={expiry} onChange={setExpiry} hint={tr("expiryHint")} />}
            </Field>
            <Field label={t("qty")}>
              <PacksInput value={qty} onChange={setQty} />
            </Field>
            <Field label={t("cost")}>
              <MoneyInput value={cost} onChange={setCost} />
            </Field>
            <Field label={t("price")} className="sm:col-span-2" helper={c > 0 && s > 0 ? <span className={s >= c ? "text-success" : "text-destructive"}>{t("margin", { pct: pct(marginOf(s, c)) })}</span> : undefined}>
              <MoneyInput value={price} onChange={setPrice} />
            </Field>
          </div>
          {tried && errs.batch && <Note tone="destructive">{errs.batch}</Note>}
        </>
      )}
      <Note>{t("note")}</Note>
      {tried && invalid && !errs.batch && <Note tone="destructive">{t("errors.summary")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Change batch */

/**
 * Pick a batch (Figma "Overlay · Change batch"): the product's sellable batches in selling order, the recommended one first
 * with "Sell first". Choosing another one shows why that's unusual and needs a reason (saved in the sale log); the skipped
 * batch stays first in line. Expired batches never show.
 */
export function ChangeBatchDialog({ line, preselect, onOpenChange }: { line: CartLine; preselect?: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("pharmacy.change")
  const tt = useTranslations("pharmacy.toast")
  const { b, supplier, pack, days } = usePharmacyText()
  const products = usePharmacyProducts()
  const batches = useCounterBatches()
  const p = products.find((x) => x.id === line.productId)
  const order = sellOrder(batches, line.productId, PHARMACY_TODAY)
  const rec = recommendedBatch(batches, line.productId, PHARMACY_TODAY)
  const [picked, setPicked] = React.useState(preselect ?? line.batchNo)
  const [reason, setReason] = React.useState<string>("")
  const [tried, setTried] = React.useState(false)
  const chosen = order.find((x) => x.batchNo === picked)
  const skipping = !!rec && !!chosen && chosen.key !== rec.key
  const reasonText = (k: string) => t(`reasons.${k as "packInHand"}`, { batch: picked, skipped: rec?.batchNo ?? "" })
  const check = chosen ? checkBatchPick(chosen, rec, reason ? reasonText(reason) : undefined, PHARMACY_TODAY) : null
  const save = () => {
    setTried(true)
    if (!chosen || !check?.ok) return
    setLineBatch(line.productId, chosen, check.override)
    if (check.override) toast.success(tt("batchChanged", { name: p ? b(p.short) : line.productId, batch: chosen.batchNo }), { description: tt("batchChangedText", { reason: check.override.reason }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: t("submit", { batch: picked }), flow: "ph-batch-save" })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="arrow-swap-horizontal"
      title={t("title")}
      description={t("text", { name: p ? b(p.short) : line.productId, n: line.qty })}
      width="sm:max-w-140"
      {...a}
    >
      <RadioGroup.Root data-flow="ph-batch-options" value={picked} onValueChange={setPicked} className="flex flex-col gap-3" aria-label={t("title")}>
        {order.map((x) => {
          const first = x.key === rec?.key
          return (
            <div key={x.key} className="relative">
              <RadioOption
                value={x.batchNo}
                className={first ? "pe-24" : undefined}
                title={first ? t("recommended", { batch: x.batchNo }) : x.batchNo}
                description={t("line", { date: pack(x.expiry), days: first ? t("days", { n: days(x.expiry) }) : "", supplier: supplier(x.supplierId), left: x.qty })}
              />
              {first && (
                <Chip tone={expiryBucket(x, PHARMACY_TODAY) === "later" ? "success" : "warning"} dot className="pointer-events-none absolute end-3 top-3">
                  {t("sellFirst")}
                </Chip>
              )}
            </div>
          )
        })}
      </RadioGroup.Root>
      {skipping && rec && <Note tone="warning">{t("skipping", { batch: rec.batchNo })}</Note>}
      {skipping && (
        <Field label={t("reason")} required helper={t("reasonHint")} error={tried && !reason ? t("reasonRequired") : undefined}>
          {(ctl) => (
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger {...ctl} data-flow="ph-reason" className="w-full">
                <SelectValue placeholder={t("reasonPh")} />
              </SelectTrigger>
              <SelectContent>
                {OVERRIDE_REASONS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {reasonText(k)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
    </ResponsiveDialog>
  )
}

/**
 * Write off / Return to supplier (Batches & expiry): closing a batch can't be undone, so it's confirmed first with what
 * leaves — how many batches, packs and their cost. A write-off counts against profit at cost; a return gets a credit note.
 * One summary toast for the whole action.
 */
export function CloseBatchesDialog({ batches, kind, onOpenChange }: { batches: PBatch[]; kind: "expired" | "returned"; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("pharmacy.closeDlg")
  const ta = useTranslations("pharmacy.actions")
  const tt = useTranslations("pharmacy.toast")
  const { b, money } = usePharmacyText()
  const products = usePharmacyProducts()
  const packs = batches.reduce((n, x) => n + x.qty, 0)
  const cost = batches.reduce((n, x) => n + x.qty * x.unitCost, 0)
  const ret = kind === "returned"
  const confirm = () => {
    closeBatches(
      batches.map((x) => x.key),
      kind
    )
    if (ret) toast.success(tt("returnedMany", { n: batches.length }), { description: tt("returnedManyText", { n: packs }) })
    else toast.success(tt("writtenOff", { n: batches.length, amount: money(cost) }), { description: tt("writtenOffText") })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon={ret ? "box" : "trash"}
      tone={ret ? undefined : "destructive"}
      title={ret ? t("returnTitle", { n: batches.length }) : t("writeOffTitle", { n: batches.length })}
      description={ret ? t("returnText") : t("writeOffText")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ph-close-confirm" variant={ret ? "default" : "destructive"} onClick={confirm}>
          {!ret && <Icon name="trash" size={16} />}
          {ret ? ta("returnToSupplier") : ta("writeOff")}
        </Button>
      }
    >
      <div data-flow="ph-close-summary" className="grid grid-cols-3 gap-2 rounded-lg border p-3 text-sm">
        {[
          [t("batches"), batches.length],
          [t("packs"), packs],
          [t("cost"), <bdi key="c">{money(cost)}</bdi>],
        ].map(([label, value], i) => (
          <div key={i} className="flex flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className={ret ? "font-semibold text-foreground tabular-nums" : "font-semibold text-destructive tabular-nums"}>{value}</span>
          </div>
        ))}
      </div>
      <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
        {batches.map((x) => (
          <li key={x.key}>{t("line", { name: b(products.find((p) => p.id === x.productId)?.short ?? { en: x.productId, ar: x.productId }), n: x.qty, batch: x.batchNo })}</li>
        ))}
      </ul>
    </ResponsiveDialog>
  )
}

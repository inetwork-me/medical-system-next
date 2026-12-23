"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  AREAS,
  BRANCHES,
  CATEGORIES,
  COUNTERS,
  COUNT_APPROVAL_OVER,
  HOME_BRANCH,
  PO_APPROVAL_OVER,
  STOCK_TODAY,
  type Batch,
  type BranchId,
  type Category,
  type POLine,
  type Product,
  type PurchaseOrder,
  type StockCount,
} from "./data"
import { addDays, backOrder, belowReorder, branchStock, countDiffs, countNeedsApproval, fefo, isBlocked, needsPoApproval, poReceivedUnits, poTotal, poUnits } from "./rules"
import {
  addProduct,
  addSupplier,
  adjustStock,
  confirmReceipt,
  finishCount,
  sendNewTransfer,
  sendPurchaseOrder,
  startCount,
  updateProduct,
  useBatches,
  useCounts,
  useProducts,
  usePurchaseOrders,
  useSuppliers,
  writeOffBatch,
  type AdjustReason,
} from "./store"
import { KvRows, Latin, Note, num, useNames, useStockText } from "./parts"

/* Stock dialogs (FigCraft "Stock · Overlays"): desktop / tablet = centred dialog, mobile = bottom sheet. Every confirm swaps
 * to its toast. Errors show on the fields plus a destructive strip, never as a toast. */

type Open = { onOpenChange: (open: boolean) => void }

/** "−2", "-2", "+3", "3" → number (NaN when it isn't a whole number). */
const parseInt2 = (s: string) => {
  const v = s.trim().replace(/^[−–]/, "-").replace(/^\+/, "")
  return /^-?\d+$/.test(v) ? Number(v) : NaN
}
const parseMoney = (s: string) => {
  const v = s.trim()
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}

function useActions({ onCancel, primary, label, disabled, destructive, flow }: { onCancel: () => void; primary: () => void; label: string; disabled?: boolean; destructive?: boolean; /** Guided-workflow hook on the primary. */ flow?: string }) {
  const t = useTranslations("stock.actions")
  return {
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
    ),
    primary: (
      <Button variant={destructive ? "destructive" : "default"} onClick={primary} disabled={disabled} data-flow={flow}>
        {label}
      </Button>
    ),
  }
}

function CheckRow({ checked, onChange, children, flow }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; flow?: string }) {
  const id = React.useId()
  return (
    <div data-flow={flow} className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}

function BranchSelect({ value, onChange, label, error, stockOf, required = true, flow }: { value: BranchId; onChange: (b: BranchId) => void; label: string; error?: string; stockOf?: (b: BranchId) => number; required?: boolean; flow?: string }) {
  const t = useTranslations("stock.dialog.transfer")
  const { branch } = useStockText()
  const text = (b: BranchId) => (stockOf ? t("inStock", { branch: branch(b), n: stockOf(b) }) : branch(b))
  return (
    <Field label={label} required={required} error={error}>
      {(c) => (
        <Select value={value} onValueChange={(v) => onChange(v as BranchId)}>
          <SelectTrigger {...c} data-flow={flow} className="w-full">
            <SelectValue>{text(value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {BRANCHES.map((b) => (
              <SelectItem key={b} value={b}>
                {text(b)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}

/* ------------------------------------------------------------------ New transfer */

export type TransferInit = { productId?: string; from?: BranchId; to?: BranchId; qty?: number; batchNo?: string }

/** New transfer: from / to with stock shown, quantity, batch (FEFO first), cold box. Stock leaves the sender on Send. */
export function TransferDialog({ onOpenChange, init = {} }: Open & { init?: TransferInit }) {
  const t = useTranslations("stock.dialog.transfer")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const { b, branch, month } = useStockText()
  const products = useProducts()
  const batches = useBatches()
  const [productId, setProductId] = React.useState(init.productId ?? products[0].id)
  const p = products.find((x) => x.id === productId)!
  const stockOf = (br: BranchId) => branchStock(batches, productId, br)
  const firstFrom = init.from ?? [...BRANCHES].sort((x, y) => stockOf(y) - stockOf(x))[0]
  const [from, setFrom] = React.useState<BranchId>(firstFrom)
  const [to, setTo] = React.useState<BranchId>(init.to ?? BRANCHES.find((x) => x !== firstFrom)!)
  const [qty, setQty] = React.useState(init.qty ? String(init.qty) : "")
  const live = batches.filter((x) => x.productId === productId && x.branch === from && !isBlocked(x) && x.qty > 0).sort(fefo)
  const [batchNo, setBatchNo] = React.useState(init.batchNo ?? live[0]?.batchNo ?? "")
  const [cold, setCold] = React.useState(p.coldChain)
  const [tried, setTried] = React.useState(false)
  const batch = live.find((x) => x.batchNo === batchNo) ?? live[0]
  const max = batch?.qty ?? 0
  const n = parseInt2(qty)
  const errs = {
    to: to === from ? t("errSame") : undefined,
    qty: !live.length ? t("errNone", { branch: branch(from) }) : !(n >= 1 && n <= max) ? t("errQty", { max }) : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const pickProduct = (id: string) => {
    setProductId(id)
    const pr = products.find((x) => x.id === id)!
    setCold(pr.coldChain)
    const nb = batches.filter((x) => x.productId === id && x.branch === from && !isBlocked(x) && x.qty > 0).sort(fefo)
    setBatchNo(nb[0]?.batchNo ?? "")
  }
  const pickFrom = (br: BranchId) => {
    setFrom(br)
    const nb = batches.filter((x) => x.productId === productId && x.branch === br && !isBlocked(x) && x.qty > 0).sort(fefo)
    setBatchNo(nb[0]?.batchNo ?? "")
  }
  const send = () => {
    setTried(true)
    if (invalid || !batch) return
    const id = sendNewTransfer({ productId, from, to, qty: n, batchNo: batch.batchNo, coldBox: cold })
    toast.success(tt("transferSent", { id }), { description: tt("transferSentText", { to: branch(to) }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: send, label: ta("send"), flow: "st-tr-send" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="arrow-swap-horizontal" title={t("title")} description={init.productId ? b(p.name) : undefined} width="sm:max-w-140" {...a}>
      {!init.productId && (
        <Field label={t("product")} required>
          {(c) => (
            <Select value={productId} onValueChange={pickProduct}>
              <SelectTrigger {...c} data-flow="st-tr-product" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {products.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {b(x.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <BranchSelect label={t("from")} value={from} onChange={pickFrom} stockOf={stockOf} flow="st-tr-from" />
        <BranchSelect label={t("to")} value={to} onChange={setTo} stockOf={stockOf} error={tried ? errs.to : undefined} flow="st-tr-to" />
        <Field label={t("qty")} required error={tried ? errs.qty : undefined}>
          <Input data-flow="st-tr-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label={t("batch")}>
          {(c) => (
            <Select value={batch?.batchNo ?? ""} onValueChange={setBatchNo} disabled={!live.length}>
              <SelectTrigger {...c} data-flow="st-tr-batch" className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {live.map((x) => (
                  <SelectItem key={x.id} value={x.batchNo}>
                    {t("batchOpt", { batch: x.batchNo, date: month(x.expiry) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <CheckRow checked={cold} onChange={setCold} flow="st-tr-cold">
        {t("coldBox")}
      </CheckRow>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : <Note>{t("note", { from: branch(from), to: branch(to) })}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Adjust stock */

const REASONS: AdjustReason[] = ["damaged", "lost", "found", "sample"]

/** Adjust stock (product page): System · Reason (Damaged / Lost / Found / Sample) · Change ↔ New quantity · Note. */
export function AdjustDialog({ onOpenChange, productId, branch: br = HOME_BRANCH }: Open & { productId: string; branch?: BranchId }) {
  const t = useTranslations("stock.dialog.adjust")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const { b, branch } = useStockText()
  const p = useProducts().find((x) => x.id === productId)!
  const system = branchStock(useBatches(), productId, br)
  const [reason, setReason] = React.useState<AdjustReason>("damaged")
  const [change, setChange] = React.useState("")
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const n = parseInt2(change)
  const after = Number.isNaN(n) ? "" : String(system + n)
  const errChange = Number.isNaN(n) || n === 0
    ? t("errChange")
    : reason === "found"
      ? n < 0
        ? t("errSignUp")
        : undefined
      : n > 0
        ? t("errSign", { reason: t(reason) })
        : system + n < 0
          ? t("errBelow", { branch: branch(br), n: system })
          : undefined
  const save = () => {
    setTried(true)
    if (errChange) return
    adjustStock(productId, br, n, reason, note.trim() || undefined)
    toast.success(tt("stockAdjusted"), { description: tt("stockAdjustedText", { branch: branch(br), n: system + n }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: ta("save"), flow: "st-adj-save" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="box" tone="warning" title={t("title")} description={`${b(p.short)} · ${branch(br)}`} width="sm:max-w-140" {...a}>
      <KvRows boxed flow="st-adj-system" rows={[[t("system"), t("systemAt", { n: system, branch: branch(br) })]]} />
      <Field label={t("reason")} required>
        {() => (
          <div data-flow="st-adj-reason">
            <Segmented value={reason} onValueChange={setReason} aria-label={t("reason")} options={REASONS.map((r) => ({ value: r, label: t(r) }))} />
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("change")} required error={tried ? errChange : undefined}>
          <Input data-flow="st-adj-change" inputMode="numeric" dir="ltr" placeholder={reason === "found" ? "3" : "−2"} value={change} onChange={(e) => setChange(e.target.value)} />
        </Field>
        <Field label={t("newQty")}>
          <Input
            data-flow="st-adj-new"
            inputMode="numeric"
            dir="ltr"
            value={after}
            onChange={(e) => {
              const v = parseInt2(e.target.value)
              setChange(Number.isNaN(v) ? "" : String(v - system).replace(/^-/, "−"))
            }}
          />
        </Field>
      </div>
      <Field label={t("note")}>
        <Textarea data-flow="st-adj-note" rows={3} placeholder={t("notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {tried && errChange && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Write off */

/** Write off expired stock? (Batches and expiry): destructive; optional supplier credit note. */
export function WriteOffDialog({ onOpenChange, batchId }: Open & { batchId: string }) {
  const bt = useBatches().find((x) => x.id === batchId)
  return bt ? <WriteOffBody onOpenChange={onOpenChange} bt={bt} /> : null
}
function WriteOffBody({ onOpenChange, bt }: Open & { bt: Batch }) {
  const batchId = bt.id
  const t = useTranslations("stock.dialog.writeOff")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const { b, branch, money, product } = useStockText()
  const [credit, setCredit] = React.useState(true)
  const p = product(bt.productId)!
  const go = () => {
    writeOffBatch(batchId, credit)
    toast.success(tt("writtenOff"), { description: credit ? tt("writtenOffText") : tt("writtenOffNoCredit") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: ta("writeOff"), destructive: true, flow: "st-wo-confirm" })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="trash"
      tone="destructive"
      title={t("title")}
      description={
        <>
          {b(p.short)} · {branch(bt.branch)} · <Latin>{bt.batchNo}</Latin>
        </>
      }
      width="sm:max-w-140"
      {...a}
    >
      <Note tone="destructive" icon="trash" flow="st-wo-text">
        {t("text", { n: bt.qty, value: money(bt.qty * p.prices.cost, { whole: true }) })}
      </Note>
      <CheckRow checked={credit} onChange={setCredit} flow="st-wo-credit">
        {t("credit")}
      </CheckRow>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ New purchase order */

export type PoInit = { supplierId?: string; branch?: BranchId; draftId?: string }

/** Suggested lines: the open draft for that supplier and branch, else the supplier's products below reorder point there. */
function useSuggested(supplierId: string, br: BranchId) {
  const products = useProducts()
  const batches = useBatches()
  const draft = usePurchaseOrders().find((x) => x.status === "draft" && x.supplierId === supplierId && x.branch === br)
  if (draft) return { lines: draft.lines, draftId: draft.id }
  const lines: POLine[] = products
    .filter((p) => p.suppliers.some((s) => s.supplierId === supplierId && s.main) && belowReorder(p, batches, br))
    .map((p) => ({ productId: p.id, ordered: p.reorder[br].qty, cost: p.suppliers.find((s) => s.supplierId === supplierId)!.cost }))
  return { lines, draftId: undefined }
}

export function PoDialog({ onOpenChange, init = {} }: Open & { init?: PoInit }) {
  const t = useTranslations("stock.dialog.po")
  const tt = useTranslations("stock.toast")
  const ts = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const { branch, money } = useStockText()
  const dates = useDates()
  const suppliers = useSuppliers()
  const [supplierId, setSupplierId] = React.useState(init.supplierId ?? "gulf")
  const [br, setBr] = React.useState<BranchId>(init.branch ?? HOME_BRANCH)
  const sup = suppliers.find((s) => s.id === supplierId)!
  const { lines, draftId } = useSuggested(supplierId, br)
  const total = poTotal({ lines })
  const eta = addDays(STOCK_TODAY, sup.leadDays)
  const etaText = `${dates.weekdayShort(eta)} ${dates.dayMonth(eta)}`
  const approval = needsPoApproval(total)
  const send = () => {
    if (!lines.length) return
    const r = sendPurchaseOrder({ supplierId, branch: br, lines, eta, draftId: draftId ?? init.draftId })
    if (r.approval) toast.success(tt("poApproval", { id: r.id }), { description: tt("poApprovalText") })
    else toast.success(tt("poSent", { supplier: sup.name, id: r.id }), { description: tt("poSentText", { date: etaText }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: send, label: ta("sendPo"), disabled: !lines.length, flow: "st-po-send" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="truck" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("supplier")} required>
          {(c) => (
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger {...c} data-flow="st-po-supplier" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <BranchSelect label={t("deliverTo")} value={br} onChange={setBr} flow="st-po-branch" />
      </div>
      {lines.length ? (
        <>
          <KvRows
            boxed
            flow="st-po-summary"
            rows={[
              [t("suggested"), t("suggestedN", { n: lines.length })],
              [t("total"), money(total, { whole: true })],
              [t("arrives"), t("arrivesOn", { date: etaText, days: ts("days", { n: sup.leadDays }) })],
            ]}
          />
          {approval && (
            <Note tone="warning" flow="st-po-approval">
              {t("approval", { amount: money(PO_APPROVAL_OVER, { whole: true }) })}
            </Note>
          )}
        </>
      ) : (
        <Note>{t("nothing", { supplier: sup.name, branch: branch(br) })}</Note>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Finish count */

export function FinishCountDialog({ onOpenChange, countId }: Open & { countId: string }) {
  const c = useCounts().find((x) => x.id === countId)
  return c ? <FinishCountBody onOpenChange={onOpenChange} c={c} /> : null
}
function FinishCountBody({ onOpenChange, c }: Open & { c: StockCount }) {
  const t = useTranslations("stock.dialog.finish")
  const tt = useTranslations("stock.toast")
  const { branch, money } = useStockText()
  const products = useProducts()
  const [update, setUpdate] = React.useState(true)
  const d = countDiffs(c, products)
  const approval = countNeedsApproval(c, products)
  const left = c.total - c.counted
  const go = () => {
    const status = finishCount(c.id, update)
    if (status === "awaitingApproval") toast.success(tt("countApproval"), { description: tt("countApprovalText") })
    else toast.success(tt("countFinished"), { description: update ? tt("countFinishedText", { n: d.items }) : tt("countFinishedNoUpdate", { n: d.items }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: update ? t("confirm") : t("confirmOnly"), flow: "st-finish-confirm" })
  const diffText = d.items === 0 ? t("diffsNone") : d.value >= 0 ? t("diffsN", { n: d.items, value: money(d.value, { whole: true }) }) : t("diffsExtra", { n: d.items, value: money(-d.value, { whole: true }) })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="clipboard-tick" title={t("title", { branch: branch(c.branch) })} description={<AreaText c={c} />} width="sm:max-w-140" {...a}>
      <KvRows
        boxed
        flow="st-finish-summary"
        rows={[
          [t("counted"), t("countedN", { counted: num(c.counted), total: num(c.total) })],
          [t("diffs"), diffText],
        ]}
      />
      <CheckRow checked={update} onChange={setUpdate} flow="st-finish-update">
        {t("update")}
      </CheckRow>
      {left > 0 && <Note tone="warning">{t("notAll", { n: num(left) })}</Note>}
      {approval ? <Note tone="warning">{t("approval", { amount: money(COUNT_APPROVAL_OVER, { whole: true }) })}</Note> : <Note>{t("note")}</Note>}
    </ResponsiveDialog>
  )
}
function AreaText({ c }: { c: { area: { en: string; ar: string } } }) {
  const { b } = useStockText()
  return <>{b(c.area)}</>
}

/* ------------------------------------------------------------------ Confirm receipt */

export function ReceiptDialog({ onOpenChange, poId }: Open & { poId: string }) {
  const po = usePurchaseOrders().find((x) => x.id === poId)
  return po ? <ReceiptBody onOpenChange={onOpenChange} po={po} /> : null
}
function ReceiptBody({ onOpenChange, po }: Open & { po: PurchaseOrder }) {
  const t = useTranslations("stock.dialog.receipt")
  const tt = useTranslations("stock.toast")
  const { branch, supplierName, lineName } = useStockText()
  const [keepOpen, setKeepOpen] = React.useState(true)
  const back = po.lines.filter((l) => backOrder(l) > 0)
  const received = poReceivedUnits(po)
  const go = () => {
    confirmReceipt(po.id, keepOpen)
    toast.success(tt("received", { branch: branch(po.branch) }), { description: tt("receivedText", { n: num(received) }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("confirm"), flow: "st-receipt-confirm" })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="box-add"
      title={t("title")}
      description={
        <>
          <Latin>{po.id}</Latin> · {supplierName(po.supplierId)}
        </>
      }
      width="sm:max-w-140"
      {...a}
    >
      <KvRows
        boxed
        flow="st-receipt-summary"
        rows={[
          [t("received"), t("receivedN", { received: num(received), ordered: num(poUnits(po)) })],
          [t("backOrder"), back.length ? back.map((l) => t("backOrderN", { n: backOrder(l), product: lineName(l).replace(/ · \d+$/, "").toLowerCase() })).join("، ") : t("none")],
          [
            t("bill"),
            po.supplierBill ? (
              <Latin>{t("billMatches", { no: po.supplierBill.no })}</Latin>
            ) : (
              t("billWaiting")
            ),
          ],
        ]}
      />
      {back.length > 0 && (
        <CheckRow checked={keepOpen} onChange={setKeepOpen} flow="st-receipt-keep">
          {t("keepOpen")}
        </CheckRow>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Add product */

/** SFDA registry lookup (stub): scanning a known barcode fills most of the form. */
const REGISTRY: Record<string, { name: { en: string; ar: string }; sfda?: string; category: Category; rx: boolean; vat: 0 | 15; max?: number }> = {
  "6281234500248": { name: { en: "Amlodipine 10 mg · 30 tablets", ar: "أملوديبين 10 ملغ · 30 حبة" }, sfda: "1405230", category: "medicines", rx: true, vat: 0, max: 32.5 },
  "6281234600519": { name: { en: "Zinc 50 mg · 30 tabs", ar: "زنك 50 ملغ · 30 حبة" }, category: "vitamins", rx: false, vat: 15 },
}

export function AddProductDialog({ onOpenChange }: Open) {
  const t = useTranslations("stock.dialog.product")
  const tc = useTranslations("stock.category")
  const tt = useTranslations("stock.toast")
  const { b, money } = useStockText()
  const products = useProducts()
  const [f, setF] = React.useState({ gtin: "", sfda: "", nameEn: "", nameAr: "", category: "medicines" as Category, price: "", vat: "0" as "0" | "15", rx: false, controlled: false, max: undefined as number | undefined })
  const [tried, setTried] = React.useState(false)
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const onGtin = (v: string) => {
    const r = REGISTRY[v.trim()]
    if (r) set({ gtin: v, sfda: r.sfda ?? "", nameEn: r.name.en, nameAr: r.name.ar, category: r.category, rx: r.rx, vat: String(r.vat) as "0" | "15", max: r.max })
    else set({ gtin: v })
  }
  const taken = products.find((p) => p.gtin === f.gtin.trim())
  const price = parseMoney(f.price)
  const name = b({ en: f.nameEn, ar: f.nameAr }).trim() || f.nameEn.trim() || f.nameAr.trim()
  const errs = {
    gtin: !/^(\d{8}|\d{12,14})$/.test(f.gtin.trim()) ? t("errGtin") : taken ? t("errGtinTaken", { name: b(taken.name) }) : undefined,
    name: !name ? t("errName") : undefined,
    price: !(price > 0) ? t("errPrice") : f.max !== undefined && price > f.max ? t("errMax", { amount: money(f.max) }) : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const add = () => {
    setTried(true)
    if (invalid) return
    const id = `p-${f.gtin.trim()}`
    const nm = { en: f.nameEn.trim() || name, ar: f.nameAr.trim() || name }
    const p: Product = {
      id,
      sku: `9${f.gtin.trim().slice(-5)}`,
      gtin: f.gtin.trim(),
      sfdaCode: f.sfda.trim() || undefined,
      name: nm,
      short: { en: nm.en.split(" · ")[0], ar: nm.ar.split(" · ")[0] },
      category: f.category,
      rxOnly: f.rx,
      controlled: f.controlled,
      coldChain: false,
      vatRate: f.vat === "0" ? 0 : 15,
      prices: { counter: price, online: price, business: Math.round(price * 0.9 * 100) / 100, cost: Math.round(price * 0.6 * 100) / 100 },
      sfdaMaxPrice: f.max,
      reorder: { olaya: { point: 10, qty: 30 }, malaz: { point: 10, qty: 30 }, jeddah: { point: 10, qty: 30 } },
      suppliers: [],
      sold30: 0,
    }
    addProduct(p)
    toast.success(tt("productAdded"), { description: tt("productAddedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: add, label: t("add"), flow: "st-ap-add" })
  const nameKey = b({ en: "nameEn", ar: "nameAr" }) as "nameEn" | "nameAr"
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="box" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("gtin")} required error={tried ? errs.gtin : undefined}>
          <Input data-flow="st-ap-gtin" inputMode="numeric" dir="ltr" value={f.gtin} onChange={(e) => onGtin(e.target.value)} />
        </Field>
        <Field label={t("sfda")}>
          <Input inputMode="numeric" dir="ltr" value={f.sfda} onChange={(e) => set({ sfda: e.target.value })} />
        </Field>
      </div>
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input data-flow="st-ap-name" value={f[nameKey]} onChange={(e) => set({ [nameKey]: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("category")} required>
          {(c) => (
            <Select value={f.category} onValueChange={(v) => set({ category: v as Category, vat: v === "medicines" ? "0" : "15" })}>
              <SelectTrigger {...c} data-flow="st-ap-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {tc(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("price")} required error={tried ? errs.price : undefined} helper={f.max !== undefined ? t("sfdaMax", { amount: money(f.max) }) : undefined}>
          <Input data-flow="st-ap-price" inputMode="decimal" dir="ltr" value={f.price} onChange={(e) => set({ price: e.target.value })} />
        </Field>
        <Field label={t("vat")}>
          {(c) => (
            <Select value={f.vat} onValueChange={(v) => set({ vat: v as "0" | "15" })}>
              <SelectTrigger {...c} data-flow="st-ap-vat" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">{t("vat0")}</SelectItem>
                <SelectItem value="15">{t("vat15")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div data-flow="st-ap-flags" className="flex flex-col gap-2.5">
        <CheckRow checked={f.rx} onChange={(v) => set({ rx: v })}>
          {t("rx")}
        </CheckRow>
        <CheckRow checked={f.controlled} onChange={(v) => set({ controlled: v, rx: v ? true : f.rx })}>
          {t("controlled")}
        </CheckRow>
      </div>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Add supplier */

const PAY_DAYS = [30, 45, 60, 90]

export function AddSupplierDialog({ onOpenChange }: Open) {
  const t = useTranslations("stock.dialog.supplier")
  const tt = useTranslations("stock.toast")
  const suppliers = useSuppliers()
  const [f, setF] = React.useState({ name: "", cr: "", vat: "", pay: "30", email: "" })
  const [tried, setTried] = React.useState(false)
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const taken = suppliers.find((s) => s.name.toLowerCase() === f.name.trim().toLowerCase() || s.cr === f.cr.trim())
  const errs = {
    name: !f.name.trim() ? t("errName") : taken ? t("errTaken", { name: taken.name }) : undefined,
    cr: !/^\d{10}$/.test(f.cr.trim()) ? t("errCr") : undefined,
    vat: !/^3\d{13}3$/.test(f.vat.trim()) ? t("errVat") : undefined,
    email: f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) ? t("errEmail") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const add = () => {
    setTried(true)
    if (invalid) return
    addSupplier({
      id: `s-${f.cr.trim()}`,
      name: f.name.trim(),
      about: { en: "New supplier", ar: "مورد جديد" },
      cr: f.cr.trim(),
      vat: f.vat.trim(),
      ordersEmail: f.email.trim(),
      payDays: Number(f.pay),
      leadDays: 3,
      fillRate90d: 100,
      owed: 0,
    })
    toast.success(tt("supplierAdded"), { description: tt("supplierAddedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: add, label: t("add"), flow: "st-su-add" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="truck" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input data-flow="st-su-name" value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("cr")} required error={tried ? errs.cr : undefined}>
          <Input data-flow="st-su-cr" inputMode="numeric" dir="ltr" value={f.cr} onChange={(e) => set({ cr: e.target.value })} />
        </Field>
        <Field label={t("vat")} required error={tried ? errs.vat : undefined}>
          <Input data-flow="st-su-vat" inputMode="numeric" dir="ltr" value={f.vat} onChange={(e) => set({ vat: e.target.value })} />
        </Field>
        <Field label={t("payDays")}>
          {(c) => (
            <Select value={f.pay} onValueChange={(v) => set({ pay: v })}>
              <SelectTrigger {...c} data-flow="st-su-pay" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAY_DAYS.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {t("payDaysN", { n: d })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("email")} error={tried ? errs.email : undefined}>
          <Input data-flow="st-su-email" type="email" dir="ltr" value={f.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
      </div>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Start a count */

export function StartCountDialog({ onOpenChange }: Open) {
  const t = useTranslations("stock.dialog.count")
  const tt = useTranslations("stock.toast")
  const { b, branch } = useStockText()
  const names = useNames()
  const router = useRouter()
  const counts = useCounts()
  const [br, setBr] = React.useState<BranchId>(HOME_BRANCH)
  const [area, setArea] = React.useState(AREAS[0].id)
  const [counters, setCounters] = React.useState<string[]>(["nora", "majed"])
  const [blind, setBlind] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const running = counts.some((c) => c.branch === br && (c.status === "running" || c.status === "paused"))
  const errs = { branch: running ? t("errRunning", { branch: branch(br) }) : undefined, counters: counters.length ? undefined : t("errCounters") }
  const invalid = Object.values(errs).some(Boolean)
  const start = () => {
    setTried(true)
    if (invalid) return
    startCount({ branch: br, areaId: area, counters, blind })
    toast.success(tt("countStarted"), { description: tt("countStartedText", { names: names(counters) }) })
    onOpenChange(false)
    router.push("/stock/counts")
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: start, label: t("start"), flow: "st-sc-start" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="clipboard-tick" title={t("title")} description={t("sub")} width="sm:max-w-140" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <BranchSelect label={t("branch")} value={br} onChange={setBr} error={tried ? errs.branch : undefined} flow="st-sc-branch" />
        <Field label={t("area")} required>
          {(c) => (
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger {...c} data-flow="st-sc-area" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AREAS.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {b(x.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("counters")} error={tried ? errs.counters : undefined}>
        {() => (
          <div data-flow="st-sc-counters" className="flex flex-wrap gap-x-5 gap-y-2.5 rounded-[10px] border p-3">
            {Object.keys(COUNTERS).map((id) => (
              <CheckRow key={id} checked={counters.includes(id)} onChange={(v) => setCounters((xs) => (v ? [...xs, id] : xs.filter((x) => x !== id)))}>
                {b(COUNTERS[id])}
              </CheckRow>
            ))}
          </div>
        )}
      </Field>
      <CheckRow checked={blind} onChange={setBlind} flow="st-sc-blind">
        {t("blind")}
      </CheckRow>
      <Note>{t("note")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Edit prices / reorder (product page, gaps in the design) */

const PRICE_KEYS = ["counter", "online", "business", "cost"] as const

export function PricesDialog({ onOpenChange, productId }: Open & { productId: string }) {
  const t = useTranslations("stock.dialog.prices")
  const tp = useTranslations("stock.product.price")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const { b, money } = useStockText()
  const p = useProducts().find((x) => x.id === productId)!
  const [f, setF] = React.useState<Record<(typeof PRICE_KEYS)[number], string>>(
    Object.fromEntries(PRICE_KEYS.map((k) => [k, p.prices[k].toFixed(2)])) as Record<(typeof PRICE_KEYS)[number], string>
  )
  const [tried, setTried] = React.useState(false)
  const errs = Object.fromEntries(
    PRICE_KEYS.map((k) => {
      const v = parseMoney(f[k])
      const err = !(v > 0) ? t("errPrice") : k !== "cost" && p.sfdaMaxPrice !== undefined && v > p.sfdaMaxPrice ? t("errMax", { amount: money(p.sfdaMaxPrice) }) : undefined
      return [k, err]
    })
  ) as Record<(typeof PRICE_KEYS)[number], string | undefined>
  const invalid = Object.values(errs).some(Boolean)
  const save = () => {
    setTried(true)
    if (invalid) return
    updateProduct({ ...p, prices: Object.fromEntries(PRICE_KEYS.map((k) => [k, parseMoney(f[k])])) as Product["prices"] })
    toast.success(tt("pricesSaved"), { description: tt("pricesSavedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: ta("save"), flow: "st-pr-save" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="money-recive" title={t("title")} description={b(p.short)} width="sm:max-w-140" {...a}>
      <div className="grid grid-cols-2 gap-3">
        {PRICE_KEYS.map((k) => (
          <Field key={k} label={tp(k)} required error={tried ? errs[k] : undefined}>
            <Input data-flow={`st-pr-${k}`} inputMode="decimal" dir="ltr" value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

export function ReorderDialog({ onOpenChange, productId }: Open & { productId: string }) {
  const t = useTranslations("stock.dialog.reorder")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const { b, branch } = useStockText()
  const p = useProducts().find((x) => x.id === productId)!
  const [f, setF] = React.useState(Object.fromEntries(BRANCHES.map((br) => [br, { point: String(p.reorder[br].point), qty: String(p.reorder[br].qty) }])) as Record<BranchId, { point: string; qty: string }>)
  const [tried, setTried] = React.useState(false)
  const bad = (s: string) => !/^\d+$/.test(s.trim())
  const invalid = BRANCHES.some((br) => bad(f[br].point) || bad(f[br].qty))
  const save = () => {
    setTried(true)
    if (invalid) return
    updateProduct({ ...p, reorder: Object.fromEntries(BRANCHES.map((br) => [br, { point: Number(f[br].point), qty: Number(f[br].qty) }])) as Product["reorder"] })
    toast.success(tt("reorderSaved"), { description: tt("reorderSavedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: save, label: ta("save"), flow: "st-ro-save" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="refresh" title={t("title")} description={`${b(p.short)} · ${t("sub")}`} width="sm:max-w-140" {...a}>
      <div className="flex flex-col gap-3">
        {BRANCHES.map((br) => (
          <div key={br} className="grid grid-cols-[80px_1fr_1fr] items-end gap-3">
            <span className="pb-2.5 text-sm text-foreground">{branch(br)}</span>
            <Field label={t("point")} error={tried && bad(f[br].point) ? t("errNum") : undefined}>
              <Input data-flow={`st-ro-point-${br}`} inputMode="numeric" dir="ltr" value={f[br].point} onChange={(e) => setF((x) => ({ ...x, [br]: { ...x[br], point: e.target.value } }))} />
            </Field>
            <Field label={t("qty")} error={tried && bad(f[br].qty) ? t("errNum") : undefined}>
              <Input data-flow={`st-ro-qty-${br}`} inputMode="numeric" dir="ltr" value={f[br].qty} onChange={(e) => setF((x) => ({ ...x, [br]: { ...x[br], qty: e.target.value } }))} />
            </Field>
          </div>
        ))}
      </div>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}


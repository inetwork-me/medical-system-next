"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { RadioGroup } from "radix-ui"

import { cn } from "@/lib/utils"
import { can } from "@/lib/permissions"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Product } from "@/modules/stock/data"
import { COUNTER_PATIENT, PHARMACY_BRANCH, PHARMACY_TODAY, factKey, type CartLine } from "./data"
import { ChangeBatchDialog, ReceiveBatchDialog } from "./dialogs"
import { PharmacyFrame } from "./frame"
import { Card, Chip, IconTile, KvRows, Latin, Note, ltrRun, usePharmacyText } from "./parts"
import { cartTotals, expiryBucket, recommendedBatch, sellOrder, type PBatch } from "./rules"
import {
  addToCart,
  clearCart,
  coverOf,
  holdSale,
  newSale,
  resumeSale,
  setLineBatch,
  setLineQty,
  setPatient,
  takePayment,
  useCart,
  useHeldSales,
  useCounterBatches,
  usePharmacyProducts,
} from "./store"

/*
 * Pharmacy · Counter (Figma "Pharmacy · Counter"). Desktop: Find a product + Current sale | Patient & prescription,
 * Recommended batches, Payment. Tablet and mobile: one column in that order. Every line carries its batch, pre-picked by the
 * selling order (soonest expiry, then oldest received); the batch chip opens Change batch. Take payment logs each line with
 * its batch cost and real price, takes the packs off their batches and sends the receipt by SMS.
 */

type Dlg = { kind: "receive" } | { kind: "change"; line: CartLine; preselect?: string } | null

/** Held sales (button on md+, icon in the sale card on mobile): pick one to put it back on the counter. */
function useHeldItems(onResume: (productId?: string) => void): ActionItem[] {
  const t = useTranslations("pharmacy.counter")
  const tt = useTranslations("pharmacy.toast")
  const held = useHeldSales()
  if (!held.length) return [{ key: "none", icon: "info-circle", label: t("noHeld"), disabled: true }]
  return held.map((h) => ({
    key: h.saleId,
    icon: "receipt-2",
    flow: "ph-held-item",
    label: <bdi>{t("heldItem", { id: h.saleId, n: h.lines.length, time: h.at.slice(11, 16) })}</bdi>,
    onSelect: () => {
      resumeSale(h.saleId)
      onResume(h.lines[0]?.productId)
      toast.message(tt("resumed", { id: h.saleId }))
    },
  }))
}

export function PharmacyCounter() {
  const t = useTranslations("pharmacy")
  const tt = useTranslations("pharmacy.toast")
  const { branch } = usePharmacyText()
  const cart = useCart()
  const held = useHeldSales()
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const [selected, setSelected] = React.useState<string | undefined>(cart.lines[0]?.productId)
  const sel = cart.lines.find((l) => l.productId === selected) ?? cart.lines[0]
  const close = (o: boolean) => !o && setDlg(null)
  const canSell = can("pharmacy", "create")
  const heldItems = useHeldItems(setSelected)

  const start = () => {
    const r = newSale()
    if (r.held) toast.info(tt("held", { id: r.held }), { description: tt("heldText", { next: r.next }) })
  }
  return (
    <PharmacyFrame
      tab="counter"
      crumb={t("crumb.counter", { branch: branch(PHARMACY_BRANCH) })}
      actions={
        canSell ? (
          <>
            <ActionMenu
              title={t("counter.heldTitle")}
              trigger={
                <Button data-flow="ph-held" variant="outline" className="max-xl:hidden">
                  <Icon name="timer-1" size={16} />
                  {t("actions.heldSales", { n: held.length })}
                </Button>
              }
              groups={[heldItems]}
            />
            <Button data-flow="ph-receive" variant="outline" onClick={() => setDlg({ kind: "receive" })}>
              <Icon name="box-add" size={16} />
              {t("actions.receive")}
            </Button>
            <Button data-flow="ph-new-sale" onClick={start}>
              <Icon name="add" size={16} />
              {t("actions.newSale")}
            </Button>
          </>
        ) : undefined
      }
    >
      {/* Toasts sit bottom-end from tablet up: the bottom space lets Hold / Take payment scroll clear of them. */}
      <div className="grid gap-4 md:gap-6 md:pb-28 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <FindProduct
            onAdded={setSelected}
            onChangeBatch={(productId) => {
              const line = cart.lines.find((l) => l.productId === productId)
              if (line) setDlg({ kind: "change", line })
            }}
          />
          <CurrentSale
            selected={sel?.productId}
            onSelect={setSelected}
            onChange={(line) => setDlg({ kind: "change", line })}
            heldMenu={
              <ActionMenu
                title={t("counter.heldTitle")}
                trigger={
                  <Button data-flow="ph-held" variant="outline" size="icon-sm" className="xl:hidden" aria-label={t("actions.heldSales", { n: held.length })}>
                    <Icon name="timer-1" size={16} />
                  </Button>
                }
                groups={[heldItems]}
              />
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <PatientCard />
          <Recommended line={sel} onPick={(line, preselect) => setDlg({ kind: "change", line, preselect })} />
          <Payment />
        </div>
      </div>
      {dlg?.kind === "receive" && <ReceiveBatchDialog productId={sel?.productId} onOpenChange={close} />}
      {dlg?.kind === "change" && <ChangeBatchDialog line={dlg.line} preselect={dlg.preselect} onOpenChange={close} />}
    </PharmacyFrame>
  )
}

/* ------------------------------------------------------------------ find a product */

function FindProduct({ onAdded, onChangeBatch }: { onAdded: (id: string) => void; onChangeBatch: (productId: string) => void }) {
  const t = useTranslations("pharmacy.counter")
  const ta = useTranslations("pharmacy.actions")
  const tt = useTranslations("pharmacy.toast")
  const { b, money, packMonth } = usePharmacyText()
  const products = usePharmacyProducts()
  const batches = useCounterBatches()
  const cart = useCart()
  // The design shows the search mid-typing ("amlo"), so the counter opens on it.
  const [q, setQ] = React.useState("amlo")
  const query = q.trim().toLowerCase()
  const hits = query ? products.filter((p) => [p.name.en, p.name.ar, p.short.en, p.short.ar, p.sku, p.gtin ?? ""].some((s) => s.toLowerCase().includes(query))).slice(0, 5) : []
  const add = (p: Product) => {
    const r = addToCart(p.id)
    if (r === "none") return toast.warning(tt("none"), { description: tt("noneText", { name: b(p.short) }) })
    if (r === "max" || r === "maxOther") {
      const line = cart.lines.find((l) => l.productId === p.id)
      const b = batches.find((x) => line && x.key === factKey(p.id, line.batchNo)) ?? recommendedBatch(batches, p.id, PHARMACY_TODAY)
      // Another batch still has packs: offer Change batch (picking it needs a reason, as always).
      return toast.warning(tt("max", { n: b?.qty ?? 0, batch: b?.batchNo ?? "" }), r === "maxOther" ? { description: tt("maxOther"), action: { label: ta("changeBatch"), onClick: () => onChangeBatch(p.id) } } : undefined)
    }
    onAdded(p.id)
  }
  return (
    <Card title={t("findTitle")} description={t("findText")}>
      <Input
        data-flow="ph-search"
        aria-label={t("searchLabel")}
        placeholder={t("searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          // A scanner types the GTIN then Enter: an exact code adds the pack at once.
          if (e.key !== "Enter") return
          const exact = products.find((p) => p.gtin === q.trim() || p.sku === q.trim())
          if (exact) {
            add(exact)
            setQ("")
          } else if (hits.length === 1) add(hits[0])
        }}
        startIcon={<Icon name="scan-barcode" size={16} />}
      />
      {query && (
        <ul className="flex flex-col overflow-hidden rounded-[10px] border">
          {hits.length === 0 && <li className="px-3.5 py-3 text-sm text-muted-foreground">{t("noMatch", { q })}</li>}
          {hits.map((p, i) => {
            const open = sellOrder(batches, p.id, PHARMACY_TODAY)
            const rec = open[0]
            const stock = open.reduce((n, x) => n + x.qty, 0)
            return (
              <li key={p.id} className={cn("flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0", i === 0 && "bg-accent/60")}>
                <IconTile icon="pill" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{b(p.fullName ?? p.name)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{rec ? t("resultLine", { stock, batches: open.length, batch: rec.batchNo, month: packMonth(rec.expiry) }) : t("outOfStock")}</span>
                </div>
                <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                  <bdi>{money(rec?.sellPrice ?? p.prices.counter)}</bdi>
                </span>
                <Button data-flow="ph-add" variant="outline" size="sm" className="max-md:size-8 max-md:px-0" onClick={() => add(p)} disabled={!rec} aria-label={t("addLabel", { name: b(p.fullName ?? p.name) })}>
                  <Icon name="add" size={16} />
                  <span className="max-md:hidden">{ta("add")}</span>
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ current sale */

/** How a line's batch reads: "sell first" (recommended, expiring within 90 days), "oldest here" (recommended), or "picked by you". */
function useBatchState() {
  const batches = useCounterBatches()
  return (l: CartLine) => {
    const b = batches.find((x) => x.key === factKey(l.productId, l.batchNo))
    const rec = recommendedBatch(batches, l.productId, PHARMACY_TODAY)
    const isRec = !!b && b.key === rec?.key
    const bucket = b ? expiryBucket(b, PHARMACY_TODAY) : "later"
    return { batch: b, state: !isRec ? ("picked" as const) : bucket === "later" ? ("oldest" as const) : ("sellFirst" as const), soon: bucket === "in30" || bucket === "in90" }
  }
}

function BatchChip({ line, soon, onChange, name }: { line: CartLine; soon: boolean; onChange: () => void; name: string }) {
  const t = useTranslations("pharmacy.counter")
  return (
    <button type="button" data-flow="ph-batch" onClick={onChange} aria-label={t("changeBatch", { name, batch: line.batchNo })} className="w-fit cursor-pointer rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <Chip tone={soon ? "warning" : "success"} icon="arrow-swap-horizontal">
        {line.batchNo}
      </Chip>
    </button>
  )
}

function Stepper({ line, max, name }: { line: CartLine; max: number; name: string }) {
  const t = useTranslations("pharmacy.counter")
  const tt = useTranslations("pharmacy.toast")
  return (
    <div data-flow="ph-qty" className="inline-flex h-8 items-center rounded-md border bg-card">
      <Button variant="ghost" size="icon-sm" className="w-7.5" aria-label={t("decrease", { name })} onClick={() => setLineQty(line.productId, line.qty - 1)}>
        <Icon name="minus" size={16} />
      </Button>
      <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-label={t("qtyOf", { name })}>
        {line.qty}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="w-7.5"
        aria-label={t("increase", { name })}
        onClick={() => (line.qty >= max ? toast.warning(tt("max", { n: max, batch: line.batchNo })) : setLineQty(line.productId, line.qty + 1))}
      >
        <Icon name="add" size={16} />
      </Button>
    </div>
  )
}

function CurrentSale({ selected, onSelect, onChange, heldMenu }: { selected?: string; onSelect: (id: string) => void; onChange: (l: CartLine) => void; heldMenu: React.ReactNode }) {
  const t = useTranslations("pharmacy.counter")
  const ta = useTranslations("pharmacy.actions")
  const tt = useTranslations("pharmacy.toast")
  const { b, n2, money, packMonth } = usePharmacyText()
  const cart = useCart()
  const products = usePharmacyProducts()
  const stateOf = useBatchState()
  const sub = (p?: Product) => (!p ? "" : p.rxOnly ? t("rxLine", { sku: p.sku }) : p.vatRate ? t("otcLine", { vat: p.vatRate }) : t("otcNoVat", { sku: p.sku }))
  const rows = cart.lines.map((l) => {
    const p = products.find((x) => x.id === l.productId)
    const s = stateOf(l)
    return { l, p, name: p ? b(p.fullName ?? p.name) : l.productId, s, exp: s.batch ? t("exp", { month: packMonth(s.batch.expiry), state: t(`state.${s.state}`) }) : "", max: s.batch?.qty ?? l.qty }
  })
  return (
    <Card
      flow="ph-sale"
      title={t("saleTitle", { id: cart.saleId })}
      description={t("saleText", { n: cart.lines.length })}
      action={
        <>
          {heldMenu}
          <Button
            variant="outline"
            size="sm"
            disabled={!cart.lines.length}
            onClick={() => {
              clearCart()
              toast.message(tt("cleared"))
            }}
          >
            <Icon name="trash" size={16} />
            {ta("clear")}
          </Button>
        </>
      }
    >
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-1 rounded-[10px] border border-dashed py-8 text-center">
          <span className="text-sm font-medium text-foreground">{t("emptyTitle")}</span>
          <span className="text-xs text-muted-foreground">{t("empty")}</span>
        </div>
      ) : (
        <>
          {/* Table from tablet up (Price from desktop) */}
          <div className="hidden overflow-hidden rounded-[10px] border md:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[170px]" />
                <col className="w-[108px]" />
                <col className="hidden w-[76px] xl:table-column" />
                <col className="w-[84px]" />
                <col className="w-[48px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr className="text-xs text-muted-foreground">
                  <th className="h-10 ps-4 text-start font-medium">{t("col.item")}</th>
                  <th className="px-2 text-start font-medium">{t("col.batch")}</th>
                  <th className="px-2 text-start font-medium">{t("col.qty")}</th>
                  <th className="hidden px-2 text-end font-medium xl:table-cell">{t("col.price")}</th>
                  <th className="px-2 text-end font-medium">{t("col.total")}</th>
                  <th className="pe-4" />
                </tr>
              </thead>
              <tbody className="[&>tr]:border-t">
                {rows.map(({ l, p, name, s, exp, max }) => (
                  <tr key={l.productId} onClick={() => onSelect(l.productId)} className={cn("cursor-pointer", selected === l.productId && rows.length > 1 && "bg-accent/40")}>
                    <td className="py-2.5 ps-4 align-middle">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm text-foreground">{name}</span>
                        <span className="text-xs text-muted-foreground">{sub(p)}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-col gap-1">
                        <BatchChip line={l} soon={s.soon} name={name} onChange={() => onChange(l)} />
                        <span className="text-xs whitespace-nowrap text-muted-foreground">{exp}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
                      <Stepper line={l} max={max} name={name} />
                    </td>
                    <td className="hidden px-2 py-2.5 text-end align-middle tabular-nums xl:table-cell">{n2(l.unitPrice)}</td>
                    <td className="px-2 py-2.5 text-end align-middle tabular-nums">{n2(l.qty * l.unitPrice)}</td>
                    <td className="pe-4 align-middle" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon-sm" aria-label={t("remove", { name })} onClick={() => setLineQty(l.productId, 0)}>
                        <Icon name="trash" size={16} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile rows */}
          <ul className="flex flex-col overflow-hidden rounded-[10px] border md:hidden">
            {rows.map(({ l, name, exp, max }) => (
              <li key={l.productId} className={cn("flex items-start gap-3 border-b px-3.5 py-3 last:border-b-0", selected === l.productId && rows.length > 1 && "bg-accent/40")} onClick={() => onSelect(l.productId)}>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="text-sm font-medium text-foreground">{name}</span>
                  <button
                    type="button"
                    data-flow="ph-batch"
                    onClick={(e) => {
                      e.stopPropagation()
                      onChange(l)
                    }}
                    className="w-fit cursor-pointer text-start text-xs text-muted-foreground underline-offset-2 hover:underline"
                    aria-label={t("changeBatch", { name, batch: l.batchNo })}
                  >
                    <Latin>{l.batchNo}</Latin> · {exp}
                  </button>
                  <div onClick={(e) => e.stopPropagation()}>
                    <Stepper line={l} max={max} name={name} />
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-semibold tabular-nums text-foreground">
                    <bdi>{money(l.qty * l.unitPrice)}</bdi>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <bdi>{t("lineTotal", { qty: l.qty, price: n2(l.unitPrice) })}</bdi>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Note>{t("batchNote")}</Note>
    </Card>
  )
}

/* ------------------------------------------------------------------ patient */

function PatientCard() {
  const t = useTranslations("pharmacy.counter")
  const ta = useTranslations("pharmacy.actions")
  const { b, longDay } = usePharmacyText()
  const cart = useCart()
  const sara = cart.patient === "sara"
  const rxInSale = cart.lines.filter((l) => COUNTER_PATIENT.rxItems.includes(l.productId)).length
  return (
    <Card
      title={t("patientTitle")}
      action={
        <ActionMenu
          title={t("pickPatient")}
          trigger={
            <Button variant="outline" size="sm">
              {ta("change")}
            </Button>
          }
          groups={[
            [
              { key: "sara", icon: "user", label: <bdi>{`${b(COUNTER_PATIENT.name)} · ${COUNTER_PATIENT.rx}`}</bdi>, onSelect: () => setPatient("sara") },
              { key: "walkin", icon: "user-remove", label: t("walkin"), onSelect: () => setPatient("walkin") },
            ],
          ]}
        />
      }
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-accent-foreground">{sara ? COUNTER_PATIENT.initials.en : <Icon name="user" size={18} />}</span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold text-foreground">{sara ? b(COUNTER_PATIENT.name) : t("walkin")}</span>
          <span className="text-xs text-muted-foreground">{sara ? t("patientLine", { mrn: COUNTER_PATIENT.mrn, age: COUNTER_PATIENT.age }) : t("walkinText")}</span>
        </div>
      </div>
      {sara && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip tone="info" icon="clipboard-text">
              {COUNTER_PATIENT.rx}
            </Chip>
            <Chip tone="success" dot>
              {t("rxItems", { n: rxInSale, m: COUNTER_PATIENT.rxItems.length })}
            </Chip>
          </div>
          <KvRows
            rows={[
              [t("prescribedBy"), b(COUNTER_PATIENT.doctor)],
              [t("written"), t("today", { date: longDay(PHARMACY_TODAY) })],
            ]}
          />
        </>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ recommended batches */

function Recommended({ line, onPick }: { line?: CartLine; onPick: (line: CartLine, preselect: string) => void }) {
  const t = useTranslations("pharmacy.counter")
  const { b, supplier, pack, packMonth, days } = usePharmacyText()
  const products = usePharmacyProducts()
  const batches = useCounterBatches()
  const p = line && products.find((x) => x.id === line.productId)
  const order: PBatch[] = line ? sellOrder(batches, line.productId, PHARMACY_TODAY) : []
  return (
    <Card flow="ph-recommended" title={t("recTitle")} description={p ? t("recText", { name: b(p.short) }) : undefined}>
      {!line || !order.length ? (
        <p className="text-xs text-muted-foreground">{t("recEmpty")}</p>
      ) : (
        <RadioGroup.Root
          value={line.batchNo}
          onValueChange={(v) => {
            const x = order.find((o) => o.batchNo === v)
            if (!x) return
            // The recommended batch needs nothing; any other one goes through Change batch (a reason is required).
            if (x.key === order[0].key) setLineBatch(line.productId, x)
            else onPick(line, v)
          }}
          className="flex flex-col gap-3"
          aria-label={t("recTitle")}
        >
          {order.map((x, i) => {
            const pos = i === 1 ? "after" : i === order.length - 1 ? "newest" : "next"
            return (
              <div key={x.key} className="relative">
                <RadioOption
                  value={x.batchNo}
                  className={cn(i === 0 && "pe-24")}
                  title={i === 0 ? t("recFirst", { batch: x.batchNo }) : x.batchNo}
                  description={
                    i === 0
                      ? t("recLineFirst", { supplier: supplier(x.supplierId), date: pack(x.expiry), n: days(x.expiry), left: x.qty })
                      : t("recLine", { supplier: supplier(x.supplierId), month: packMonth(x.expiry), pos: t(`pos.${pos}`), left: x.qty })
                  }
                />
                {i === 0 && (
                  <Chip tone={expiryBucket(x, PHARMACY_TODAY) === "later" ? "success" : "warning"} dot className="pointer-events-none absolute end-3 top-3">
                    {t("soonest")}
                  </Chip>
                )}
              </div>
            )
          })}
        </RadioGroup.Root>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ payment */

type Method = "card" | "cash" | "split"
function Payment() {
  const t = useTranslations("pharmacy.counter")
  const ta = useTranslations("pharmacy.actions")
  const tt = useTranslations("pharmacy.toast")
  const { money } = usePharmacyText()
  const cart = useCart()
  const products = usePharmacyProducts()
  const [method, setMethod] = React.useState<Method>("card")
  const cover = coverOf(cart.patient)
  const priced = cart.lines.map((l) => {
    const p = products.find((x) => x.id === l.productId)
    return { qty: l.qty, unitPrice: l.unitPrice, vatRate: p?.vatRate ?? 0, rx: !!p?.rxOnly }
  })
  const tot = cartTotals(priced, cover)
  // Prescription items need the patient with the prescription (a walk-in customer buys over-the-counter items only).
  const rxMissing = cart.patient === "walkin" ? priced.filter((x) => x.rx).length : 0
  const pay = () => {
    const r = takePayment(products)
    if (!r) return
    toast.success(tt("paid", { id: r.saleId, amount: money(r.paid) }), {
      description: r.phone ? tt("paidText", { phone: ltrRun(r.phone) }) : tt("paidWalkin"),
      action: { label: ta("print"), onClick: () => toast.message(tt("printing")) },
    })
  }
  return (
    <Card title={t("payTitle")}>
      <KvRows
        rows={[
          [t("subtotal"), <bdi key="s">{money(tot.subtotal)}</bdi>],
          [t("vat"), <bdi key="v">{money(tot.vat)}</bdi>],
          ...(cover ? [[t("insurance", { pct: Math.round(cover * 100) }), <bdi key="i">{money(-tot.insurance)}</bdi>, "success"] as [string, React.ReactNode, "success"]] : []),
        ]}
      />
      <div className="flex items-center gap-3 font-semibold text-foreground">
        <span className="min-w-0 flex-1 text-base">{t("pays")}</span>
        <span className="text-xl tabular-nums">
          <bdi>{money(tot.pay)}</bdi>
        </span>
      </div>
      <div data-flow="ph-method">
        <Segmented<Method>
          value={method}
          onValueChange={setMethod}
          aria-label={t("methodLabel")}
          options={[
            { value: "card", label: t("method.card") },
            { value: "cash", label: t("method.cash") },
            { value: "split", label: t("method.split") },
          ]}
        />
      </div>
      {rxMissing > 0 && <Note tone="warning">{t("rxMissing", { n: rxMissing })}</Note>}
      <ButtonGroup className="*:flex-1">
        <Button
          data-flow="ph-hold"
          variant="outline"
          disabled={!cart.lines.length}
          onClick={() => {
            const r = holdSale()
            toast.info(tt("held", { id: r.held }), { description: tt("heldText", { next: r.next }) })
          }}
        >
          <Icon name="clock" size={16} />
          {ta("hold")}
        </Button>
        <Button data-flow="ph-pay" disabled={!cart.lines.length || rxMissing > 0} onClick={pay}>
          <Icon name="money-recive" size={16} />
          {ta("takePayment")}
        </Button>
      </ButtonGroup>
    </Card>
  )
}

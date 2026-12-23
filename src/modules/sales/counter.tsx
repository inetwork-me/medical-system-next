"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { GROUP_ROW, primaryFirst } from "@/lib/button-order"
import { usePageTitle } from "@/components/shell/page-title"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Category, Product } from "@/modules/stock/data"
import { useBatches, useProducts, sellable } from "@/modules/stock/store"
import { round2 } from "@/modules/billing/money"
import { person } from "@/modules/treasury/data"
import { useRequests } from "@/modules/treasury/checks-store"
import { useCashierOf } from "@/modules/treasury/store"
import { COUNTER_CATEGORIES, COUNTER_GRID, HOME_BRANCH, SERVICES } from "./data"
import { fromProduct, fromService, pointsEarned, pointsUsable, pointsValue, priceCart, type Sellable } from "./rules"
import { addToCart, holdCart, paySale, resumeHeld, setCartQty, useCart, useCustomers, useHeld, useOffers } from "./store"
import { CustomerDialog, PayDialog, ReturnDialog } from "./dialogs"
import { DiscountDialog } from "./request-dialogs"
import { PHARMACY_HREF, SalesFrame, salesCan } from "./frame"
import { Chip, Initials, Latin, Note, num, useSalesText } from "./parts"

const CAT_ICON: Record<Category, IconName> = { medicines: "drop", vitamins: "sun-1", diabetes: "health", optical: "eye", skin: "sun-1", supplies: "health" }
const ICON_OF: Record<string, IconName> = { "omega-3-60": "heart" }
type Cat = Category | "all"
type Blocked = { text: string; rx?: boolean } | null
const COMPACT: Cat[] = ["all", "medicines", "vitamins", "diabetes"]

/** Product grid: search / scan, category tabs, tiles with price, stock at this branch and Rx / Low chips. */
function Grid({ onBlocked }: { onBlocked: (b: Blocked) => void }) {
  const t = useTranslations("sales.counter")
  const tc = useTranslations("sales.category")
  const ta = useTranslations("sales.actions")
  const { b, money, branch } = useSalesText()
  const products = useProducts()
  const batches = useBatches()
  const cart = useCart()
  const stockOn = isModuleEnabled("stock")
  const pharmacy = isTabEnabled("sales", "pharmacy")
  const [q, setQ] = React.useState("")
  const [cat, setCat] = React.useState<Cat>("all")
  const query = q.trim().toLowerCase()
  const onHand = (p: Product) => sellable(batches, p.id, HOME_BRANCH)

  if (!stockOn) {
    const list = SERVICES.filter((s) => !query || s.name.en.toLowerCase().includes(query) || s.name.ar.includes(q.trim()))
    return (
      <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchServices")} aria-label={t("searchServices")} startIcon={<Icon name="search-normal-1" size={16} />} />
        <Note>{t("servicesOnly")}</Note>
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {list.map((s) => (
            <li key={s.id}>
              <Tile icon="health" name={b(s.name)} price={money(s.price)} onClick={() => addToCart(s.id)} />
            </li>
          ))}
        </ul>
      </section>
    )
  }

  const byQuery = (p: Product) => !query || [p.name.en, p.sku, p.gtin ?? "", p.sfdaCode ?? ""].some((v) => v.toLowerCase().includes(query)) || p.name.ar.includes(q.trim())
  const ordered = [...COUNTER_GRID.map((id) => products.find((p) => p.id === id)!).filter(Boolean), ...products.filter((p) => !COUNTER_GRID.includes(p.id))]
  const list = ordered.filter((p) => byQuery(p) && (cat === "all" || p.category === cat))
  // As drawn: 8 tiles on desktop, 6 on tablet and mobile, until a search or a category narrows the list.
  const cap = !query && cat === "all"
  const add = (p: Product) => {
    const n = onHand(p)
    const inCart = cart.lines.find((l) => l.productId === p.id)?.qty ?? 0
    if (p.rxOnly) return onBlocked({ text: pharmacy ? t("rxBlocked", { name: b(p.short) }) : t("rxBlockedNoPharmacy", { name: b(p.short) }), rx: pharmacy })
    if (n <= 0) return onBlocked({ text: t("outBlocked", { name: b(p.short), branch: branch(HOME_BRANCH) }) })
    if (inCart >= n) return onBlocked({ text: t("maxStock", { n, name: b(p.short), branch: branch(HOME_BRANCH) }) })
    onBlocked(null)
    addToCart(p.id)
  }
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <div className="flex gap-2">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-flow="sl-search"
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="flex-1"
          onKeyDown={(e) => {
            // A scanner types the barcode and Enter: an exact GTIN / SKU match goes straight into the cart.
            if (e.key !== "Enter") return
            const hit = products.find((p) => p.gtin === q.trim() || p.sku === q.trim())
            if (hit) {
              add(hit)
              setQ("")
            }
          }}
        />
        <Button variant="outline" size="icon" aria-label={ta("scan")} onClick={() => toast.info(ta("scan"), { description: t("search") })}>
          <Icon name="scan-barcode" size={20} />
        </Button>
      </div>
      <Segmented size="sm" value={cat} onValueChange={setCat} aria-label={tc("all")} className="hidden self-start xl:flex *:h-6" options={COUNTER_CATEGORIES.map((c) => ({ value: c, label: tc(c) }))} />
      <Segmented size="sm" value={COMPACT.includes(cat) ? cat : "all"} onValueChange={setCat} aria-label={tc("all")} className="*:h-6 *:flex-1 xl:hidden" options={COMPACT.map((c) => ({ value: c, label: tc(c) }))} />
      {list.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("noResults", { q: q.trim() })}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {list.map((p, i) => {
            const n = onHand(p)
            const low = n > 0 && n <= p.reorder[HOME_BRANCH].point
            return (
              <li key={p.id} className={cn(cap && i >= 6 && "hidden", cap && i >= 6 && i < 8 && "xl:block")}>
                <Tile
                  icon={ICON_OF[p.id] ?? CAT_ICON[p.category]}
                  name={b(p.name)}
                  price={money(p.prices.counter)}
                  stock={n > 0 ? t("inStock", { n: num(n) }) : t("out")}
                  chip={
                    p.rxOnly ? (
                      <Chip tone="info">
                        {t("rx")}
                      </Chip>
                    ) : low ? (
                      <Chip tone="warning">
                        {t("low")}
                      </Chip>
                    ) : n <= 0 ? (
                      <Chip tone="destructive">
                        {t("out")}
                      </Chip>
                    ) : undefined
                  }
                  dim={n <= 0}
                  onClick={() => add(p)}
                  flow="sl-tile"
                />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Tile({ icon, name, price, stock, chip, dim, onClick, flow }: { icon: IconName; name: string; price: string; stock?: string; chip?: React.ReactNode; dim?: boolean; onClick: () => void; flow?: string }) {
  return (
    <button
      type="button"
      data-flow={flow}
      onClick={onClick}
      className={cn(
        "flex h-full w-full flex-col gap-3 rounded-lg border bg-card p-3 text-start outline-none transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
        dim && "opacity-60"
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name={icon} size={18} />
        </span>
        {chip}
      </span>
      {/* The name takes the spare height, so the price row sits at the bottom of every card in the row. */}
      <span className="flex-1 text-sm text-foreground">{name}</span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="text-sm text-primary tabular-nums">
          <bdi>{price}</bdi>
        </span>
        {stock && <span className="text-xs text-muted-foreground tabular-nums">{stock}</span>}
      </span>
    </button>
  )
}

/**
 * The sale: customer (insurance + points), lines with steppers and offer / insurance chips, totals (with a discount taken
 * off within the cashier's limit), To pay, the cashier and Treasury shift taking the money, Hold · Discount · Pay.
 */
function Cart({ blocked, onBlocked }: { blocked: Blocked; onBlocked: (b: Blocked) => void }) {
  const t = useTranslations("sales.counter")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const ts = useTranslations("sales")
  const { b, money, product, branch } = useSalesText()
  const cart = useCart()
  const offers = useOffers()
  const batches = useBatches()
  const customers = useCustomers()
  const c = cart.customerId ? customers.find((x) => x.id === cart.customerId) : undefined
  const [dlg, setDlg] = React.useState<"customer" | "pay" | "discount" | null>(null)
  const desk = useCashierOf("sales")
  const items = cart.lines
    .map((l) => {
      const p = product(l.productId)
      const s = SERVICES.find((x) => x.id === l.productId)
      const item: Sellable | undefined = p ? fromProduct(p) : s ? fromService(s) : undefined
      return item && { item, qty: l.qty }
    })
    .filter((x): x is { item: Sellable; qty: number } => !!x)
  const base = priceCart(items, c, offers)
  // A discount taken off at the counter (within the cashier's limit) comes off what the customer pays.
  const discount = Math.min(cart.discount?.amount ?? 0, base.toPay)
  const priced = { ...base, toPay: round2(base.toPay - discount) }
  const usable = c ? pointsUsable(c.points, priced.toPay) : 0
  const earns = c ? pointsEarned(priced.toPay) : 0
  const insurer = c?.insurance ? b(c.insurance.insurer) : ""
  const canSell = salesCan("create")
  const pay = (method: "card" | "cash" | "split" | "points", usedPoints: number, sms: boolean) => {
    const paidCash = method === "points" ? priced.toPay - pointsValue(usedPoints) : priced.toPay
    const earned = c ? pointsEarned(paidCash) : 0
    const id = paySale({
      toPay: priced.toPay,
      earned,
      usedPoints,
      customerId: c?.id ?? null,
      customer: c?.name ?? { en: "Walk-in", ar: "مراجع" },
      payment: method,
      lines: priced.lines.map((l) => ({ productId: l.item.id, qty: l.qty, price: l.item.price, product: !!product(l.item.id), name: l.item.name })),
    })
    onBlocked(null)
    toast.success(tt("paid", { id: `⁦${id}⁩` }), { description: c ? (sms ? tt("paidSms", { n: num(earned) }) : tt("paidNoSms", { n: num(earned) })) : tt("paidWalkIn") })
  }
  return (
    <section data-tour="list" className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5" aria-label={t("toPay")}>
      <div className="flex items-center gap-3 rounded-[10px] bg-muted p-3">
        <Initials text={c ? c.initials : "—"} className="bg-transparent" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm text-foreground">
            {c ? (
              <>
                {b(c.name)} · <Latin>{c.mrn}</Latin>
              </>
            ) : (
              ts("walkIn")
            )}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {c ? (c.insurance ? t("customerSub", { insurer: b(c.insurance.insurer), cls: c.insurance.class, points: num(c.points) }) : t("customerNoIns", { points: num(c.points) })) : t("walkInSub")}
          </span>
        </div>
        <Button data-flow="sl-add-customer" variant="outline" size="sm" onClick={() => setDlg("customer")}>
          {c ? ta("change") : ta("addCustomer")}
        </Button>
      </div>
      {blocked && (
        <div className="flex flex-col gap-2">
          <Note tone="warning">{blocked.text}</Note>
          {blocked.rx && (
            <Button variant="outline" size="sm" className="self-start" asChild>
              <Link href={PHARMACY_HREF}>{t("pharmacy")}</Link>
            </Button>
          )}
        </div>
      )}
      {priced.lines.length === 0 ? (
        <div className="flex flex-col items-center gap-1 py-8 text-center">
          <span className="text-sm font-medium text-foreground">{t("emptyTitle")}</span>
          <span className="text-xs text-muted-foreground">{t("empty")}</span>
        </div>
      ) : (
        <ul data-flow="sl-lines" className="flex flex-col">
          {priced.lines.map((l) => {
            const name = b(l.item.name)
            return (
              <li key={l.item.id} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0 text-foreground">{name}</span>
                  <span className="shrink-0 tabular-nums text-foreground">{money(l.gross)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" className="size-8" aria-label={ta("decrease", { name })} onClick={() => setCartQty(l.item.id, l.qty - 1)}>
                      <Icon name="minus" size={16} />
                    </Button>
                    <span className="w-5 text-center text-sm tabular-nums" aria-label={t("qty", { name })}>
                      {l.qty}
                    </span>
                    <Button
                      data-flow="sl-plus"
                      variant="outline"
                      size="icon"
                      className="size-8"
                      aria-label={ta("increase", { name })}
                      onClick={() => {
                        const p = product(l.item.id)
                        const max = p ? sellable(batches, p.id, HOME_BRANCH) : Infinity
                        if (l.qty >= max) return onBlocked({ text: t("maxStock", { n: max, name: p ? b(p.short) : name, branch: branch(HOME_BRANCH) }) })
                        setCartQty(l.item.id, l.qty + 1)
                      }}
                    >
                      <Icon name="add" size={16} />
                    </Button>
                  </div>
                  {l.insurer > 0 ? (
                    <Chip tone="success">
                      {t("covered", { insurer, pct: Math.round((c?.insurance?.cover ?? 0) * 100) })}
                    </Chip>
                  ) : l.offer > 0 ? (
                    <Chip tone="info">
                      {t("offer")}
                    </Chip>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <dl data-flow="sl-totals" className="flex flex-col gap-2.5 rounded-[10px] border p-3 text-sm">
        <Row k={t("subtotal")} v={money(priced.subtotal)} />
        {priced.offer > 0 && <Row k={t("offerRow")} v={`− ${money(priced.offer)}`} tone="success" />}
        {priced.insurer > 0 && <Row k={t("insurerPays", { insurer })} v={`− ${money(priced.insurer)}`} tone="success" />}
        <Row k={t("vat", { rate: 15 })} v={money(priced.vat)} />
        {discount > 0 && <Row k={t("discountRow")} v={`− ${money(discount)}`} tone="success" />}
      </dl>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-foreground">{t("toPay")}</span>
        <span className="text-xl font-semibold tabular-nums text-foreground">
          <bdi>{money(priced.toPay)}</bdi>
        </span>
      </div>
      {c && priced.toPay > 0 && (
        <p className="text-xs text-muted-foreground">{usable >= 100 ? t("orUse", { n: num(earns), p: num(usable), amount: money(pointsValue(usable)) }) : t("earns", { n: num(earns) })}</p>
      )}
      {desk && (
        <p className="text-xs text-muted-foreground">
          <bdi>{t("cashierLine", { name: b(person(desk.cashier).name), shift: desk.shift })}</bdi>
        </p>
      )}
      {canSell && (
        // v12.5: Pay · Discount · Hold from the right in Arabic (primary rightmost); English unchanged.
        <div className={cn("gap-3", GROUP_ROW)}>
          {primaryFirst(
            <>
          <Button
            data-flow="sl-hold"
            variant="outline"
            size="lg"
            disabled={!priced.lines.length}
            onClick={() => {
              holdCart()
              onBlocked(null)
              toast.info(tt("held"), { description: tt("heldText") })
            }}
          >
            {ta("hold")}
          </Button>
          <Button data-flow="sl-discount" variant="outline" size="lg" disabled={!priced.lines.length || discount > 0} onClick={() => setDlg("discount")}>
            {ta("discount")}
          </Button>
          <Button data-flow="sl-pay" size="lg" className="flex-1" disabled={!priced.lines.length} onClick={() => setDlg("pay")}>
            {ta("pay", { amount: money(priced.toPay) })}
          </Button>
            </>
          )}
        </div>
      )}
      {dlg === "customer" && <CustomerDialog current={c} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "pay" && <PayDialog input={{ toPay: priced.toPay, customer: c }} onPay={pay} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "discount" && <DiscountDialog toPay={priced.toPay} items={priced.lines.reduce((n, l) => n + l.qty, 0)} customer={c} onOpenChange={(o) => !o && setDlg(null)} />}
    </section>
  )
}

function Row({ k, v, tone }: { k: string; v: string; tone?: "success" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className={cn("tabular-nums", tone === "success" ? "text-success" : "text-foreground")}>
        <bdi>{v}</bdi>
      </dd>
    </div>
  )
}

/** Counter (POS) · Olaya: Return (+ Held sales when any), product grid | the sale. */
export function CounterTab() {
  const t = useTranslations("sales")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tn = useTranslations("shell.nav")
  const { branch, b, customer } = useSalesText()
  const held = useHeld()
  const requests = useRequests()
  const reqOf = (id?: string) => (id ? requests.find((r) => r.id === id) : undefined)
  const heldNote = (h: (typeof held)[number]) => {
    const r = reqOf(h.discount?.requestId)
    if (!r) return ""
    return ` · ${r.status === "approved" ? t("counter.heldApproved") : r.status === "rejected" ? t("counter.heldRejected") : t("counter.heldWaiting")}`
  }
  const [returning, setReturning] = React.useState(false)
  const [blocked, setBlocked] = React.useState<Blocked>(null)
  usePageTitle({ title: t("counterTitle", { branch: branch(HOME_BRANCH) }), mobileTitle: true, crumbs: [{ label: tn("sales"), href: "/sales" }] })
  return (
    <SalesFrame
      actions={
        <>
          {held.length > 0 && (
            <ActionMenu
              title={ta("heldSales", { n: held.length })}
              trigger={
                <Button data-flow="sl-held" variant="outline">
                  <Icon name="timer-1" size={18} />
                  {ta("heldSales", { n: held.length })}
                </Button>
              }
              groups={[
                held.map((h) => ({
                  key: h.id,
                  flow: "sl-held-item",
                  icon: "receipt-2" as const,
                  label: `${h.at} · ${customer(h.customerId) ? b(customer(h.customerId)!.name) : t("walkIn")} · ${t("items", { n: h.lines.reduce((n, l) => n + l.qty, 0) })}${heldNote(h)}`,
                  onSelect: () => {
                    const r = reqOf(h.discount?.requestId)
                    resumeHeld(h.id, r?.status === "approved")
                    if (!r) toast.info(tt("resumedSale"))
                    else if (r.status === "approved") toast.success(tt("resumedDiscount"))
                    else toast.info(r.status === "rejected" ? tt("resumedNoDiscount") : tt("resumedWaiting"))
                  },
                })),
              ]}
            />
          )}
          {salesCan("create") && (
            <Button data-flow="sl-return" variant="outline" onClick={() => setReturning(true)}>
              {ta("return")}
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_416px] xl:items-start xl:gap-6">
        <Grid onBlocked={setBlocked} />
        <Cart blocked={blocked} onBlocked={setBlocked} />
      </div>
      {returning && <ReturnDialog onOpenChange={setReturning} />}
    </SalesFrame>
  )
}

"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import {
  ApiError,
  getSalesLookups,
  getSalesReceipt,
  holdSale,
  listSalesHeld,
  listSalesItems,
  openSalesHeld,
  paySale,
  quoteSale,
  type ApiSalesCategory,
  type ApiSalesCustomer,
  type ApiSalesDiscounted,
  type ApiSalesHeld,
  type ApiSalesItem,
  type ApiSalesLookups,
  type ApiSalesMethod,
  type ApiSalesProblem,
  type ApiSalesQuote,
  type ApiSalesReceipt,
} from "@/lib/api"
import { GROUP_ROW, primaryFirst } from "@/lib/button-order"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { ActionMenu } from "@/components/ds/action-menu"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { keyOf, learnItems, linesOf, setLine, toInput, type CounterLine, type KnownItems } from "./counter-lines"
import { SalesFrameLive, codeOf, useSalesLive } from "./live"
import { Chip, Initials, Latin, Note, ltr, num } from "./parts"

/** The dialogs and the receipt, loaded when they are needed. */
const CustomerLive = dynamic(() => import("./counter-dialogs-live").then((m) => m.CustomerLive), { ssr: false })
const PayLive = dynamic(() => import("./counter-dialogs-live").then((m) => m.PayLive), { ssr: false })
const DiscountLive = dynamic(() => import("./counter-dialogs-live").then((m) => m.DiscountLive), { ssr: false })
const ReturnLive = dynamic(() => import("./return-dialogs-live").then((m) => m.ReturnLive), { ssr: false })
const SalesReceipt = dynamic(() => import("./counter-receipt").then((m) => m.SalesReceipt), { ssr: false })

const SEARCH_WAIT = 150
const QUOTE_WAIT = 200
/** A code is typed letter by letter, so it is asked for a little later. */
const COUPON_WAIT = 500

const CAT_ICON: Record<ApiSalesCategory, IconName> = { medicines: "drop", vitamins: "sun-1", diabetes: "health", optical: "eye", skin: "sun-1", supplies: "health" }
type Cat = ApiSalesCategory | "all"
const CATEGORIES: Cat[] = ["all", "medicines", "vitamins", "diabetes", "optical", "skin", "supplies"]
const COMPACT: Cat[] = ["all", "medicines", "vitamins", "diabetes"]

/** The sale on this counter. `held` is the row the server keeps for it: a held sale that came back, or one with a discount. */
type Sale = { lines: CounterLine[]; customer: ApiSalesCustomer | null; coupon: string; held: { id: number; no: string } | null }
const EMPTY: Sale = { lines: [], customer: null, coupon: "", held: null }

type Blocked = { text: string; rx?: boolean } | null
type Quoted = { of: string; data: ApiSalesQuote }

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]?.toUpperCase() ?? "")
    .join("")

/** A small read that the page keeps: the limits and the shift, the held sales. */
function useRead<T>(read: (signal: AbortSignal) => Promise<{ data: T }>, on = true) {
  const [data, setData] = React.useState<T | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!on) return
    const c = new AbortController()
    read(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [read, on, tick])
  const reload = React.useCallback(() => setTick((n) => n + 1), [])
  return { data, failed, reload }
}

/** Where a prescription product is dispensed for this person: the Pharmacy tab of Sales, else the Pharmacy module. */
function pharmacyHref(): string | null {
  if (isTabEnabled("sales", "pharmacy")) return "/sales/pharmacy"
  return isModuleEnabled("pharmacy") && can("pharmacy", "view") ? "/pharmacy" : null
}

/**
 * Sales · Counter on the API: sells the products of the branch of the session, or its services where Stock is off. The server works out every amount
 * and picks the batches; the page asks it again after each change of the sale, and once more when the payment is taken.
 */
export function SalesCounterLive() {
  const t = useTranslations("sales")
  const tc = useTranslations("sales.counter")
  const tv = useTranslations("sales.counter.live")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tn = useTranslations("shell.nav")
  const noShift = useTranslations("treasury.pay")("noShift")
  const { ar, branch, named, clock } = useSalesLive()
  const canSell = can("sales", "create")
  usePageTitle({ title: t("counterTitle", { branch }), mobileTitle: true, crumbs: [{ label: tn("sales"), href: "/sales" }] })

  const lookups = useRead(getSalesLookups)
  const held = useRead(listSalesHeld, canSell)
  const [sale, setSale] = React.useState<Sale>(EMPTY)
  const [known, setKnown] = React.useState<KnownItems>({})
  const [quote, setQuote] = React.useState<Quoted | null>(null)
  const [quoteFailed, setQuoteFailed] = React.useState("")
  // Goes up when the same lines must be asked for again.
  const [round, setRound] = React.useState(0)
  // Goes up when the stock moved, so the tiles are read again.
  const [moved, setMoved] = React.useState(0)
  // A new number for each sale, so the same items sold twice in a row are two sales.
  const [turn, setTurn] = React.useState(0)
  const [blocked, setBlocked] = React.useState<Blocked>(null)
  const [busy, setBusy] = React.useState<"pay" | "hold" | null>(null)
  const [dlg, setDlg] = React.useState<"customer" | "pay" | "discount" | "return" | null>(null)
  const [receipt, setReceipt] = React.useState<ApiSalesReceipt | null>(null)
  const payKey = useRequestKey()
  const holdKey = useRequestKey()

  const body = toInput(sale)
  const askedOf = (s: Sale, n: number) => `${n}:${JSON.stringify(toInput(s))}`
  const asked = askedOf(sale, round)
  const has = sale.lines.length > 0
  const fresh = has && quote?.of === asked
  const couponMoved = !!quote && (quote.data.coupon?.code ?? "") !== sale.coupon
  const shortOf = (x: ApiSalesItem | undefined) => (x ? (ar ? x.short_ar || x.name_ar : x.short_en || x.name_en) || named(x) : "")

  const requote = () => setRound((n) => n + 1)
  const finish = () => {
    setSale(EMPTY)
    setQuote(null)
    setQuoteFailed("")
    setBlocked(null)
    setDlg(null)
    setTurn((n) => n + 1)
    held.reload()
  }
  const gone = () => {
    toast.warning(tv("saleGone"))
    finish()
  }
  const customerGone = () => {
    setSale((s) => ({ ...s, customer: null }))
    toast.warning(tv("customerGone"))
  }

  const ask = React.useEffectEvent((of: string, signal: AbortSignal) => {
    quoteSale(body, signal).then(
      ({ data }) => {
        if (signal.aborted) return
        setKnown((k) => learnItems(k, data.items))
        setQuote({ of, data })
        setQuoteFailed("")
      },
      (e: unknown) => {
        if (signal.aborted) return
        const code = codeOf(e)
        if (code === "sale_gone") return gone()
        if (code === "patient_missing") return customerGone()
        setQuoteFailed(of)
      }
    )
  })
  React.useEffect(() => {
    if (!has || fresh) return
    const c = new AbortController()
    const timer = window.setTimeout(() => ask(asked, c.signal), couponMoved ? COUPON_WAIT : QUOTE_WAIT)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [asked, has, fresh, couponMoved])

  /* ---------------------------------------------------------------- lines */

  const pharmacy = pharmacyHref()
  const stockText = (name: string, n: number) => (n > 0 ? tc("maxStock", { n, name, branch }) : tc("outBlocked", { name, branch }))
  const rxText = (name: string) => (pharmacy ? tc("rxBlocked", { name }) : tc("rxBlockedNoPharmacy", { name }))
  const problemText = (p: ApiSalesProblem, name: string): string => {
    switch (p.code) {
      case "product_gone":
        return tv("productGone", { name })
      case "not_sold_here":
        return tv("notSoldHere", { name })
      case "rx_only":
        return rxText(name)
      case "no_price":
        return tv("noPrice", { name })
      case "not_enough":
        return stockText(name, p.left)
    }
  }
  const qtyOf = (x: { kind: ApiSalesItem["kind"]; id: number }) => sale.lines.find((l) => keyOf(l) === keyOf(x))?.qty ?? 0
  const add = (x: ApiSalesItem) => {
    if (!canSell || busy) return
    setKnown((k) => learnItems(k, [x]))
    const name = shortOf(x)
    if (x.rx) return setBlocked({ text: rxText(name), rx: true })
    if (x.price === null) return setBlocked({ text: tv("noPrice", { name }) })
    if (x.stock !== null && qtyOf(x) >= x.stock) return setBlocked({ text: stockText(name, x.stock) })
    setBlocked(null)
    setSale((s) => ({ ...s, lines: setLine(s.lines, x, (s.lines.find((l) => keyOf(l) === keyOf(x))?.qty ?? 0) + 1) }))
  }
  const step = (l: CounterLine, by: 1 | -1) => {
    const x = known[keyOf(l)]
    if (by > 0 && x && x.stock !== null && l.qty >= x.stock) return setBlocked({ text: stockText(shortOf(x), x.stock) })
    setBlocked(null)
    setSale((s) => ({ ...s, lines: setLine(s.lines, l, l.qty + by) }))
  }

  /* ---------------------------------------------------------------- hold and open */

  const saveHeld = () => holdSale({ ...body, request_key: holdKey({ turn, body }) })
  const holdFailed = (e: unknown, retry: () => void) => {
    const code = codeOf(e)
    if (code === "sale_gone") return gone()
    if (code === "patient_missing") return customerGone()
    toast.error(tv("holdFailed"), { description: tv("nothingSaved"), retry })
  }
  const hold = async () => {
    if (busy || !has) return
    setBusy("hold")
    try {
      await saveHeld()
      finish()
      toast.info(tt("held"), { description: tt("heldText") })
    } catch (e) {
      holdFailed(e, () => void hold())
    } finally {
      setBusy(null)
    }
  }
  const open = async (h: ApiSalesHeld) => {
    if (busy) return
    setBusy("hold")
    try {
      // The sale on the counter waits on Hold while the other one is served.
      if (has) await saveHeld()
    } catch (e) {
      setBusy(null)
      return holdFailed(e, () => void open(h))
    }
    try {
      const { data } = await openSalesHeld(h.id)
      finish()
      const next: Sale = { lines: linesOf(data.quote), customer: data.customer, coupon: data.coupon ?? "", held: { id: data.id, no: data.no } }
      setKnown((k) => learnItems(k, data.quote.items))
      setSale(next)
      setQuote({ of: askedOf(next, round), data: data.quote })
      const state = data.quote.discount?.state
      if (state === "approved") toast.success(tt("resumedDiscount"))
      else toast.info(state === "waiting" ? tt("resumedWaiting") : state === "rejected" ? tt("resumedNoDiscount") : tt("resumedSale"))
    } catch (e) {
      if (has) finish()
      if (codeOf(e) === "sale_gone" || (e instanceof ApiError && e.status === 404)) {
        toast.warning(tv("saleGone"))
        held.reload()
      } else toast.error(tv("heldFailed"), { description: tv("retryText"), retry: () => void open(h) })
    } finally {
      setBusy(null)
    }
  }

  /* ---------------------------------------------------------------- payment */

  const print = (no: string) => {
    toast.message(tv("printing"))
    getSalesReceipt(no).then(
      ({ data }) => setReceipt(data),
      () => toast.error(tv("receiptFailed"), { description: tv("retryText"), retry: () => print(no) })
    )
  }
  const pay = async (method: ApiSalesMethod, cash: number | null, card: number | null) => {
    if (busy || !quote || !fresh) return
    const use = quote.data.points?.use
    if (method === "points" && !use) return
    const input = { ...body, method, cash, card, expected: method === "points" && use ? use.to_pay : quote.data.totals.to_pay }
    const walkIn = !sale.customer
    setBusy("pay")
    try {
      const { data } = await paySale({ ...input, request_key: payKey({ turn, input }) })
      finish()
      setMoved((n) => n + 1)
      toast.success(tt("paid", { id: ltr(data.invoice_no) }), walkIn ? { description: tt("paidWalkIn") } : { description: tt("paidNoSms", { n: num(data.points_earned) }), action: { label: tv("print"), onClick: () => print(data.no) } })
      if (walkIn) print(data.no)
    } catch (e) {
      payRefused(e, () => void pay(method, cash, card))
    } finally {
      setBusy(null)
    }
  }
  const payRefused = (e: unknown, retry: () => void) => {
    switch (codeOf(e)) {
      case "amount_changed":
      case "no_points":
        toast.warning(tv("amountChanged"), { description: tv("amountChangedText") })
        return requote()
      case "split_sum":
        return requote()
      case "no_open_shift":
        toast.warning(noShift)
        return lookups.reload()
      case "sale_gone":
        return gone()
      case "patient_missing":
        return customerGone()
      case "discount_waiting":
        setDlg(null)
        toast.info(tt("resumedWaiting"))
        return requote()
      case "product_gone":
      case "not_sold_here":
      case "rx_only":
      case "not_enough":
      case "no_price":
        // The new amounts say which line and why.
        setDlg(null)
        setMoved((n) => n + 1)
        return requote()
    }
    // The same key goes with the next try: a payment whose answer was lost is not taken twice.
    toast.error(tv("payFailed"), { description: tv("payFailedText"), retry })
  }

  const discounted = (d: ApiSalesDiscounted) => {
    if (d.state === "waiting") return finish()
    setSale((s) => ({ ...s, held: { id: d.id, no: d.no } }))
    requote()
    setDlg(null)
  }

  const waiting = (held.data ?? []).filter((h) => h.id !== sale.held?.id)
  const heldNote = (h: ApiSalesHeld) => (h.discount ? ` · ${tc(h.discount === "approved" ? "heldApproved" : h.discount === "rejected" ? "heldRejected" : "heldWaiting")}` : "")
  const close = (o: boolean) => !o && setDlg(null)
  const totals = has ? quote?.data.totals : undefined

  return (
    <SalesFrameLive
      counts={lookups.data?.counts}
      actions={
        canSell ? (
          <>
            {held.failed && !held.data ? (
              <Button variant="outline" onClick={held.reload}>
                <Icon name="rotate-left" size={18} />
                {tv("heldFailed")} · {tv("retry")}
              </Button>
            ) : waiting.length > 0 ? (
              <ActionMenu
                title={ta("heldSales", { n: waiting.length })}
                trigger={
                  <Button variant="outline" disabled={!!busy}>
                    <Icon name="timer-1" size={18} />
                    {ta("heldSales", { n: waiting.length })}
                  </Button>
                }
                groups={[
                  waiting.map((h) => ({
                    key: String(h.id),
                    icon: "receipt-2" as const,
                    label: `${clock(h.held_at)} · ${h.customer ? named(h.customer) : t("walkIn")} · ${t("items", { n: h.items })}${heldNote(h)}`,
                    onSelect: () => void open(h),
                  })),
                ]}
              />
            ) : null}
            <Button variant="outline" onClick={() => setDlg("return")}>
              {ta("return")}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className={cn("grid gap-4", canSell && "xl:grid-cols-[minmax(0,1fr)_416px] xl:items-start xl:gap-6")}>
        <Grid moved={moved} canSell={canSell} onAdd={add} />
        {canSell && (
          <Cart
            sale={sale}
            known={known}
            quote={has ? (quote?.data ?? null) : null}
            fresh={fresh}
            failed={quoteFailed === asked}
            lookups={lookups}
            blocked={blocked}
            pharmacy={pharmacy}
            busy={busy}
            problemText={(p, l) => problemText(p, shortOf(known[keyOf(l)]))}
            onStep={step}
            onRetry={requote}
            onCoupon={(coupon) => setSale((s) => ({ ...s, coupon }))}
            onHold={() => void hold()}
            onOpen={setDlg}
          />
        )}
      </div>
      {dlg === "customer" && (
        <CustomerLive
          current={sale.customer}
          onUse={(c) => {
            setSale((s) => ({ ...s, customer: c }))
            setDlg(null)
          }}
          onOpenChange={close}
        />
      )}
      {dlg === "pay" && totals && (
        <PayLive toPay={totals.to_pay} points={quote?.data.points?.use ?? null} customer={sale.customer} cashOff={!!lookups.data?.shift.needed && !lookups.data.shift.open} ready={fresh} saving={busy === "pay"} onPay={(m, cash, card) => void pay(m, cash, card)} onOpenChange={close} />
      )}
      {dlg === "discount" && totals && lookups.data && (
        <DiscountLive body={body} total={totals.total} items={sale.lines.reduce((n, l) => n + l.qty, 0)} customer={sale.customer} limit={lookups.data.discount} onDone={discounted} onGone={gone} onStale={requote} onOpenChange={close} />
      )}
      {dlg === "return" && <ReturnLive treasury={!!lookups.data?.shift.needed} onReturned={() => setMoved((n) => n + 1)} onOpenChange={close} />}
      {receipt && <SalesReceipt key={receipt.no} sale={receipt} onDone={() => setReceipt(null)} />}
    </SalesFrameLive>
  )
}

/* ------------------------------------------------------------------ the tiles */

type Rows = { of: string; rows: ApiSalesItem[]; page: number; last: number; total: number }

function Grid({ moved, canSell, onAdd }: { moved: number; canSell: boolean; onAdd: (x: ApiSalesItem) => void }) {
  const t = useTranslations("sales.counter")
  const tv = useTranslations("sales.counter.live")
  const tc = useTranslations("sales.category")
  const ta = useTranslations("sales.actions")
  const { named, money } = useSalesLive()
  const stockOn = isModuleEnabled("stock")
  const field = React.useRef<HTMLInputElement>(null)
  const [q, setQ] = React.useState("")
  const [cat, setCat] = React.useState<Cat>("all")
  const [list, setList] = React.useState<Rows | null>(null)
  const [failed, setFailed] = React.useState("")
  const [tick, setTick] = React.useState(0)
  const [more, setMore] = React.useState(false)
  const query = q.trim()
  const of = `${cat}:${query}`
  const asked = `${moved}:${tick}:${of}`

  React.useEffect(() => {
    const c = new AbortController()
    const timer = window.setTimeout(
      () => {
        listSalesItems({ q: query || undefined, category: cat === "all" ? undefined : cat }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setList({ of, rows: res.data, page: res.meta.page, last: res.meta.last_page, total: res.meta.total })
            setFailed("")
          },
          () => {
            if (!c.signal.aborted) setFailed(asked)
          }
        )
      },
      query ? SEARCH_WAIT : 0
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [asked, of, query, cat])

  const showMore = async () => {
    if (!list || more) return
    setMore(true)
    try {
      const res = await listSalesItems({ q: query || undefined, category: cat === "all" ? undefined : cat, page: list.page + 1 })
      setList((now) => (now?.of === list.of && now.page === list.page ? { ...now, rows: [...now.rows, ...res.data], page: res.meta.page, last: res.meta.last_page, total: res.meta.total } : now))
    } catch {
      toast.error(tv("searchFailed"), { description: tv("retryText"), retry: () => void showMore() })
    } finally {
      setMore(false)
    }
  }

  // A scanner types the barcode and Enter: an exact barcode or SKU goes straight into the sale, also before the answer to the typing came.
  const enter = async () => {
    if (!query || !canSell) return
    const exact = (rows: ApiSalesItem[]) => rows.find((x) => x.gtin === query || x.code?.toLowerCase() === query.toLowerCase())
    let hit = list?.of === of ? exact(list.rows) : undefined
    if (!hit && (list?.of !== of || cat !== "all")) {
      // The next pack can be scanned while this one is looked up.
      setQ("")
      try {
        hit = exact((await listSalesItems({ q: query })).data)
      } catch {
        setQ((now) => now || query)
        return void toast.error(tv("searchFailed"), { description: tv("retryText"), retry: () => setQ(query) })
      }
    }
    if (!hit) return setQ((now) => now || query)
    onAdd(hit)
    setQ((now) => (now.trim() === query ? "" : now))
  }

  // As drawn: 8 tiles on desktop, 6 on tablet and mobile, until a search or a category narrows the list. Services show in full.
  const cap = stockOn && !query && cat === "all"
  const text = stockOn ? t("search") : t("searchServices")
  const search = (
    <Input
      ref={field}
      type="search"
      value={q}
      maxLength={100}
      autoComplete="off"
      onChange={(e) => setQ(e.target.value)}
      data-flow="sl-search"
      placeholder={text}
      aria-label={text}
      startIcon={<Icon name="search-normal-1" size={16} />}
      className="flex-1"
      onKeyDown={(e) => {
        if (e.key === "Enter") void enter()
      }}
    />
  )
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      {stockOn ? (
        <>
          <div className="flex gap-2">
            {search}
            <Button variant="outline" size="icon" aria-label={ta("scan")} onClick={() => field.current?.focus()}>
              <Icon name="scan-barcode" size={20} />
            </Button>
          </div>
          <Segmented size="sm" value={cat} onValueChange={setCat} aria-label={tc("all")} className="hidden self-start xl:flex *:h-6" options={CATEGORIES.map((c) => ({ value: c, label: tc(c) }))} />
          <Segmented size="sm" value={COMPACT.includes(cat) ? cat : "all"} onValueChange={setCat} aria-label={tc("all")} className="*:h-6 *:flex-1 xl:hidden" options={COMPACT.map((c) => ({ value: c, label: tc(c) }))} />
        </>
      ) : (
        <>
          {search}
          <Note>{t("servicesOnly")}</Note>
        </>
      )}
      {failed === asked && list?.of !== of ? (
        <EmptyState
          icon="danger"
          title={tv("searchFailed")}
          description={tv("retryText")}
          className="py-10"
          actions={
            <Button variant="outline" onClick={() => setTick((n) => n + 1)}>
              {tv("retry")}
            </Button>
          }
        />
      ) : !list ? (
        <div aria-hidden className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className={cn("h-32 rounded-lg", i >= 6 && "hidden xl:block")} />
          ))}
        </div>
      ) : list.rows.length === 0 && list.of === of ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("noResults", { q: query || (cat === "all" ? "" : tc(cat)) })}</p>
      ) : (
        <>
          <ul aria-busy={list.of !== of} className={cn("grid grid-cols-2 gap-3 transition-opacity xl:grid-cols-4", list.of !== of && "opacity-60")}>
            {list.rows.map((x, i) => {
              const n = x.stock
              return (
                <li key={keyOf(x)} className={cn(cap && i >= 6 && "hidden", cap && i >= 6 && i < 8 && "xl:block")}>
                  <Tile
                    icon={x.category ? CAT_ICON[x.category] : "health"}
                    name={named(x)}
                    price={x.price === null ? "—" : money(x.price)}
                    stock={n === null ? undefined : n > 0 ? t("inStock", { n: num(n) }) : t("out")}
                    chip={x.rx ? <Chip tone="info">{t("rx")}</Chip> : n === null ? undefined : n <= 0 ? <Chip tone="destructive">{t("out")}</Chip> : x.low ? <Chip tone="warning">{t("low")}</Chip> : undefined}
                    dim={n !== null && n <= 0}
                    onClick={canSell ? () => onAdd(x) : undefined}
                  />
                </li>
              )
            })}
          </ul>
          {!cap && list.of === of && (
            <div className="flex flex-col items-center gap-3">
              <p className="text-xs text-muted-foreground">{tv("showing", { n: num(list.rows.length), total: num(list.total) })}</p>
              {list.page < list.last && (
                <Button variant="outline" size="sm" loading={more} onClick={() => void showMore()}>
                  {ta("showMore")}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** One product or service. Without `onClick` (a person who only looks) it is not a button. */
function Tile({ icon, name, price, stock, chip, dim, onClick }: { icon: IconName; name: string; price: string; stock?: string; chip?: React.ReactNode; dim?: boolean; onClick?: () => void }) {
  const className = cn("flex h-full w-full flex-col gap-3 rounded-lg border bg-card p-3 text-start", onClick && "outline-none transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50", dim && "opacity-60")
  const content = (
    <>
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
    </>
  )
  if (!onClick) return <div className={className}>{content}</div>
  return (
    <button type="button" data-flow="sl-tile" onClick={onClick} className={className}>
      {content}
    </button>
  )
}

/* ------------------------------------------------------------------ the sale */

function Cart({
  sale,
  known,
  quote,
  fresh,
  failed,
  lookups,
  blocked,
  pharmacy,
  busy,
  problemText,
  onStep,
  onRetry,
  onCoupon,
  onHold,
  onOpen,
}: {
  sale: Sale
  known: KnownItems
  quote: ApiSalesQuote | null
  /** The amounts belong to the lines on the screen. */
  fresh: boolean
  failed: boolean
  lookups: { data: ApiSalesLookups | null; failed: boolean; reload: () => void }
  blocked: Blocked
  pharmacy: string | null
  busy: "pay" | "hold" | null
  problemText: (p: ApiSalesProblem, l: CounterLine) => string
  onStep: (l: CounterLine, by: 1 | -1) => void
  onRetry: () => void
  onCoupon: (code: string) => void
  onHold: () => void
  onOpen: (d: "customer" | "pay" | "discount") => void
}) {
  const t = useTranslations("sales.counter")
  const tv = useTranslations("sales.counter.live")
  const tc = useTranslations("sales.dialog.customer")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const ts = useTranslations("sales")
  const later = useTranslations("common.availability")("notAvailable")
  const { named, money, me } = useSalesLive()
  const c = sale.customer
  const has = sale.lines.length > 0
  const totals = quote?.totals
  const points = c ? (quote?.points ?? null) : null
  const pointsText = c ? num(points?.balance ?? c.points.balance) : ""
  const couponBad = fresh && quote?.coupon?.ok === false
  const state = fresh ? quote?.discount?.state : undefined
  const discounted = state === "approved" || state === "waiting"
  const problem = fresh && !!quote?.lines.some((l) => l.problem)
  const ready = has && fresh && !problem && !busy
  const shift = lookups.data?.shift
  const quoted = new Map((quote?.lines ?? []).map((l) => [l.service_id !== null ? `service:${l.service_id}` : `product:${l.product_id}`, l]))
  return (
    <section data-tour="list" className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5" aria-label={t("toPay")}>
      <div className="flex items-center gap-3 rounded-[10px] bg-muted p-3">
        <Initials text={c ? initials(named(c)) : "—"} className="bg-transparent" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm text-foreground">
            {c ? (
              <>
                {named(c)} · <Latin>{c.mrn}</Latin>
              </>
            ) : (
              ts("walkIn")
            )}
          </span>
          {c ? (
            <span className="truncate text-xs text-muted-foreground">{c.insurer ? t("customerSub", { insurer: named(c.insurer), cls: c.insurer.class ?? "—", points: pointsText }) : t("customerNoIns", { points: pointsText })}</span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {t("walkInSub")} · {tc("insurance")}: {later}
            </span>
          )}
        </div>
        <Button variant="outline" size="sm" disabled={!!busy} onClick={() => onOpen("customer")}>
          {c ? ta("change") : ta("addCustomer")}
        </Button>
      </div>
      {blocked && (
        <div className="flex flex-col gap-2">
          <Note tone="warning">{blocked.text}</Note>
          {blocked.rx && pharmacy && (
            <Button variant="outline" size="sm" className="self-start" asChild>
              <Link href={pharmacy}>{t("pharmacy")}</Link>
            </Button>
          )}
        </div>
      )}
      {!has ? (
        <div className="flex flex-col items-center gap-1 py-8 text-center">
          <span className="text-sm font-medium text-foreground">{t("emptyTitle")}</span>
          <span className="text-xs text-muted-foreground">{t("empty")}</span>
        </div>
      ) : (
        <ul data-flow="sl-lines" className="flex flex-col">
          {sale.lines.map((l) => {
            const key = keyOf(l)
            const x = known[key]
            const name = x ? named(x) : ""
            const row = quoted.get(key)
            const same = row?.qty === l.qty
            const wrong = fresh ? row?.problem : null
            return (
              <li key={key} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0 text-foreground">{name}</span>
                  <span className={cn("shrink-0 tabular-nums text-foreground", !same && "opacity-60")}>{money(same && row ? row.total : (x?.price ?? 0) * l.qty)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="icon" className="size-8" disabled={!!busy} aria-label={ta("decrease", { name })} onClick={() => onStep(l, -1)}>
                    <Icon name="minus" size={16} />
                  </Button>
                  <span className="w-5 text-center text-sm tabular-nums" aria-label={t("qty", { name })}>
                    {l.qty}
                  </span>
                  <Button data-flow="sl-plus" variant="outline" size="icon" className="size-8" disabled={!!busy} aria-label={ta("increase", { name })} onClick={() => onStep(l, 1)}>
                    <Icon name="add" size={16} />
                  </Button>
                  {same && row?.offer && (
                    <Chip tone="info" className="ms-auto max-w-full">
                      <span className="truncate">{row.offer.type === "secondHalf" ? t("offer") : named(row.offer)}</span>
                    </Chip>
                  )}
                </div>
                {wrong && <Note tone="warning">{problemText(wrong, l)}</Note>}
              </li>
            )
          })}
        </ul>
      )}
      {(has || sale.coupon) && (
        <Field label={t("coupon")} error={couponBad ? t("couponBad") : undefined}>
          <Input
            dir="ltr"
            maxLength={20}
            autoComplete="off"
            disabled={!!busy}
            value={sale.coupon}
            onChange={(e) =>
              onCoupon(
                toLatinDigits(e.target.value)
                  .toUpperCase()
                  .replace(/[^\p{L}\p{N}_-]/gu, "")
              )
            }
          />
        </Field>
      )}
      <dl data-flow="sl-totals" aria-busy={has && !fresh} className={cn("flex flex-col gap-2.5 rounded-[10px] border p-3 text-sm transition-opacity", has && !fresh && "opacity-60")}>
        <Row k={t("subtotal")} v={money(totals?.subtotal ?? 0)} />
        {!!totals?.offer && <Row k={t("offerRow")} v={`− ${money(totals.offer)}`} tone="success" />}
        <Row k={t("vat", { rate: 15 })} v={money(totals?.vat ?? 0)} />
        {!!totals?.discount && <Row k={t("discountRow")} v={`− ${money(totals.discount)}`} tone="success" />}
      </dl>
      {state === "dropped" && <Note tone="warning">{t("discountDropped")}</Note>}
      {state === "waiting" && <Note>{tt("resumedWaiting")}</Note>}
      {has && !fresh && failed && <Failed text={tv("quoteFailed")} onRetry={onRetry} />}
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-foreground">{t("toPay")}</span>
        <span className={cn("text-xl font-semibold tabular-nums text-foreground transition-opacity", has && !fresh && "opacity-60")}>
          <bdi>{money(totals?.to_pay ?? 0)}</bdi>
        </span>
      </div>
      {points && !!totals && totals.to_pay > 0 && (
        <p className={cn("text-xs text-muted-foreground transition-opacity", !fresh && "opacity-60")}>
          {points.use ? t("orUse", { n: num(points.earns), p: num(points.use.points), amount: money(points.use.value) }) : t("earns", { n: num(points.earns) })}
        </p>
      )}
      {shift?.needed && (
        <p className="text-xs text-muted-foreground">
          <bdi>{shift.open ? t("cashierLine", { name: me, shift: shift.no ? ltr(shift.no) : "—" }) : t("noShift")}</bdi>
        </p>
      )}
      {lookups.failed && !lookups.data && <Failed text={tv("lookupsFailed")} onRetry={lookups.reload} />}
      {/* Pay · Discount · Hold from the right in Arabic (primary rightmost); English unchanged. */}
      <div className={cn("gap-3", GROUP_ROW)}>
        {primaryFirst(
          <>
            <Button variant="outline" size="lg" disabled={!has || !!busy} loading={busy === "hold"} onClick={onHold}>
              {ta("hold")}
            </Button>
            <Button variant="outline" size="lg" disabled={!ready || discounted || !lookups.data || !totals?.total} onClick={() => onOpen("discount")}>
              {ta("discount")}
            </Button>
            <Button data-flow="sl-pay" size="lg" className="flex-1" disabled={!ready || state === "waiting"} onClick={() => onOpen("pay")}>
              {ta("pay", { amount: money(totals?.to_pay ?? 0) })}
            </Button>
          </>
        )}
      </div>
    </section>
  )
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const t = useTranslations("sales.counter.live")
  return (
    <div className="flex flex-col gap-2">
      <Note tone="destructive">{text}</Note>
      <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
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

"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"
import { RadioGroup } from "radix-ui"

import { cn } from "@/lib/utils"
import {
  ApiError,
  clearHeldSale,
  getCounterPatient,
  getCounterPrescription,
  getPharmacyLookups,
  getSaleReceipt,
  holdPharmacySale,
  listHeldSales,
  openHeldSale,
  payPharmacySale,
  quotePharmacySale,
  searchCounterProducts,
  type ApiCounterPatient,
  type ApiCounterPrescription,
  type ApiCounterProduct,
  type ApiHeldSale,
  type ApiPharmacyLookups,
  type ApiSaleInput,
  type ApiSaleLineInput,
  type ApiSaleMethod,
  type ApiSaleProblem,
  type ApiSaleQuote,
  type ApiSaleReceipt,
  type ApiSaleWarning,
} from "@/lib/api"
import { can } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { bareMrn } from "@/lib/mrn"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { useSessionUser } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhTime, riyadhToday } from "@/modules/labs/worklist-source"
import type { CounterAnswers } from "./counter-check-live"
import { NOTHING_KNOWN, addPack, batchesFor, learn, moveLine, setQty, type Known } from "./counter-lines"
import { CounterPatientMenu } from "./counter-patient-menu"
import { MoneyInput, fixed, parseNum } from "./dialog-fields"
import { PharmacyFrame } from "./frame"
import { Card, Chip, IconTile, KvRows, Latin, Note, ltrRun, usePharmacyText } from "./parts"
import { daysUntil, expiryBucket } from "./rules"

/** The dialogs and the receipt, loaded when they are needed. */
const ReceiveBatchLive = dynamic(() => import("./receive-batch-live").then((m) => m.ReceiveBatchLive), { ssr: false })
const CounterBatchLive = dynamic(() => import("./counter-batch-live").then((m) => m.CounterBatchLive), { ssr: false })
const CounterCheckLive = dynamic(() => import("./counter-check-live").then((m) => m.CounterCheckLive), { ssr: false })
const CounterReceipt = dynamic(() => import("./counter-receipt").then((m) => m.CounterReceipt), { ssr: false })

const SEARCH_WAIT = 150
const QUOTE_WAIT = 200

/** The sale on this counter. `held` is the held sale it came from. */
type Sale = { lines: ApiSaleLineInput[]; patient: ApiCounterPatient | null; rx: ApiCounterPrescription | null; held: { id: number; no: string } | null }
const EMPTY: Sale = { lines: [], patient: null, rx: null, held: null }

type Dlg = { kind: "change"; line: ApiSaleLineInput; preselect?: number } | { kind: "check"; warnings: ApiSaleWarning[]; controlled: boolean } | null
type Pay = { method: ApiSaleMethod; cash: number | null; card: number | null }

const bodyOf = (s: Sale): ApiSaleInput => ({ patient_id: s.patient?.id ?? null, prescription_id: s.rx?.id ?? null, lines: s.lines })

/** The sales held today at the branch. */
function useHeld(on: boolean) {
  const [data, setData] = React.useState<ApiHeldSale[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!on) return
    const c = new AbortController()
    listHeldSales(c.signal).then(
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
  }, [on, tick])
  return { data, failed, reload: () => setTick((n) => n + 1) }
}

/**
 * Pharmacy · Counter on the API: sells the batches of the branch of the session. The server works out every amount, the cover, what is left on the prescription
 * and the warnings; the page asks it again after each change of the sale, and once more when the payment is taken.
 */
export function PharmacyCounterLive() {
  const t = useTranslations("pharmacy")
  const tc = useTranslations("pharmacy.counter")
  const tv = useTranslations("pharmacy.counter.live")
  const tl = useTranslations("pharmacy.products.live")
  const tt = useTranslations("pharmacy.toast")
  const tn = useTranslations("treasury.pay")
  const later = useTranslations("common.availability")("thirdParty")
  const { b, ar, money } = usePharmacyText()
  const branch = useSessionUser().branch
  const canSell = can("pharmacy", "create")

  const [sale, setSale] = React.useState<Sale>(EMPTY)
  const [known, setKnown] = React.useState<Known>(NOTHING_KNOWN)
  const [today, setToday] = React.useState("")
  const [selected, setSelected] = React.useState<number | null>(null)
  const [quote, setQuote] = React.useState<{ of: string; data: ApiSaleQuote } | null>(null)
  const [quoteFailed, setQuoteFailed] = React.useState("")
  // Goes up when the same lines must be asked for again.
  const [round, setRound] = React.useState(0)
  const [busy, setBusy] = React.useState<"pay" | "hold" | null>(null)
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const [pay, setPay] = React.useState<Pay>({ method: "card", cash: null, card: null })
  const [lookups, setLookups] = React.useState<ApiPharmacyLookups | null>(null)
  const [receive, setReceive] = React.useState<"no" | "loading" | "open">("no")
  const [receipt, setReceipt] = React.useState<ApiSaleReceipt | null>(null)
  // A new number for each sale, so the same packs sold twice in a row are two sales.
  const [turn, setTurn] = React.useState(0)
  const held = useHeld(canSell)
  const payKey = useRequestKey()
  const holdKey = useRequestKey()

  const body = bodyOf(sale)
  const asked = `${round}:${JSON.stringify(body)}`
  const has = sale.lines.length > 0
  const fresh = has && quote?.of === asked
  const nameOf = (id: number) => {
    const p = known.products[id]
    return p ? (ar ? p.short_ar : p.short_en) : ""
  }

  const requote = () => setRound((n) => n + 1)
  const closedRx = () => {
    setSale((s) => ({ ...s, rx: null }))
    toast.warning(tc("noRx"))
  }

  const ask = React.useEffectEvent((of: string, signal: AbortSignal) => {
    quotePharmacySale(body, signal).then(
      ({ data }) => {
        if (signal.aborted) return
        setKnown((k) => learn(k, data.products))
        setQuote({ of, data })
        setQuoteFailed("")
      },
      (e: unknown) => {
        if (signal.aborted) return
        if (e instanceof ApiError && e.code === "prescription_closed") return closedRx()
        setQuoteFailed(of)
      }
    )
  })
  React.useEffect(() => {
    if (!has) return
    const c = new AbortController()
    const timer = window.setTimeout(() => ask(asked, c.signal), QUOTE_WAIT)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [asked, has])

  const finish = () => {
    setSale(EMPTY)
    setQuote(null)
    setSelected(null)
    setDlg(null)
    setPay({ method: "card", cash: null, card: null })
    setTurn((n) => n + 1)
    held.reload()
  }

  const problemText = (p: ApiSaleProblem, name: string): string => {
    switch (p.code) {
      case "product_gone":
        return tv("productGone", { name })
      case "batch_gone":
        return tv("batchGone", { batch: p.batch_no ?? name })
      case "not_enough":
        return tt("max", { n: p.left ?? 0, batch: p.batch_no ?? "" })
      case "no_price":
        return tv("noPrice", { name })
      case "reason_needed":
        return `${name} · ${t("change.reasonRequired")}`
      case "rx_needed":
        return tc("rxMissing", { n: 1 })
      case "not_on_rx":
        return tc("notOnRx", { name })
      case "over_rx":
        return `${name} · ${tc("rxLeft", { n: p.left ?? 0 })}`
      case "controlled_not_allowed":
        return tv("controlledNo", { name })
    }
  }

  /* ---------------------------------------------------------------- lines */

  const add = (p: ApiCounterProduct, day = today) => {
    setKnown((k) => learn(k, [p]))
    if (day) setToday(day)
    const name = ar ? p.short_ar : p.short_en
    if (!p.batches.length) return void toast.warning(tt("none"), { description: tt("noneText", { name }) })
    const r = addPack(sale.lines, p)
    if (!r) {
      const last = p.batches.find((x) => sale.lines.some((l) => l.batch_id === x.id))
      return void toast.warning(tt("max", { n: last?.qty ?? 0, batch: last?.batch_no ?? "" }))
    }
    setSale((s) => ({ ...s, lines: r.lines }))
    setSelected(r.batch)
  }

  const more = (l: ApiSaleLineInput) => {
    const p = known.products[l.product_id]
    const batch = known.batches[l.batch_id]
    if (batch && l.qty < batch.qty) return setSale((s) => ({ ...s, lines: setQty(s.lines, l.batch_id, l.qty + 1) }))
    const other = p && batchesFor(p, sale.lines).length > 0
    // Another batch still has packs: they go on a second line.
    toast.warning(tt("max", { n: batch?.qty ?? 0, batch: batch?.batch_no ?? "" }), other ? { description: tt("maxOther"), action: { label: t("actions.add"), onClick: () => add(p) } } : undefined)
  }

  /* ---------------------------------------------------------------- hold, open, clear */

  const saveHeld = async () => {
    const { data } = await holdPharmacySale({ ...body, sale_id: sale.held?.id ?? null, request_key: holdKey({ turn, body, held: sale.held?.id }) })
    toast.info(tt("held", { id: data.no }), { description: tv("heldText") })
  }
  const holdFailed = (e: unknown, retry: () => void) => {
    if (e instanceof ApiError && e.code === "sale_gone") {
      toast.warning(tv("saleGone"))
      return finish()
    }
    if (e instanceof ApiError && e.code === "prescription_closed") return closedRx()
    toast.error(tv("holdFailed"), { description: tl("saveFailed"), retry })
  }
  /** Holds the sale on the counter, when it has lines, and starts an empty one. */
  const hold = async () => {
    if (busy) return
    if (!has) return finish()
    setBusy("hold")
    try {
      await saveHeld()
      finish()
    } catch (e) {
      holdFailed(e, hold)
    } finally {
      setBusy(null)
    }
  }

  const open = async (h: ApiHeldSale) => {
    if (busy) return
    setBusy("hold")
    try {
      if (has) await saveHeld()
    } catch (e) {
      setBusy(null)
      return holdFailed(e, () => void open(h))
    }
    try {
      const { data } = await openHeldSale(h.id)
      finish()
      setSale({ lines: data.lines, patient: data.patient, rx: data.prescription, held: { id: data.id, no: data.no } })
      setSelected(data.lines[0]?.batch_id ?? null)
      toast.message(tt("resumed", { id: data.no }))
    } catch (e) {
      if (has) finish()
      if (e instanceof ApiError && (e.code === "sale_gone" || e.status === 404)) {
        toast.warning(tv("saleGone"))
        held.reload()
      } else toast.error(tv("heldFailed"), { description: tl("errorText"), retry: () => void open(h) })
    } finally {
      setBusy(null)
    }
  }

  const clear = async () => {
    if (busy) return
    if (sale.held) {
      setBusy("hold")
      try {
        await clearHeldSale(sale.held.id)
      } catch (e) {
        // Already gone from the list is what was asked for.
        if (!(e instanceof ApiError && (e.code === "sale_gone" || e.status === 404))) {
          toast.error(tl("saveFailed"), { retry: () => void clear() })
          return
        }
      } finally {
        setBusy(null)
      }
    }
    finish()
    toast.message(tt("cleared"))
  }

  /* ---------------------------------------------------------------- patient */

  const [opening, setOpening] = React.useState(false)
  const openPatient = async (pick: { patient: number } | { prescription: number } | null) => {
    if (!pick) return setSale((s) => ({ ...s, patient: null, rx: null }))
    setOpening(true)
    try {
      const { data } = "patient" in pick ? await getCounterPatient(pick.patient) : await getCounterPrescription(pick.prescription)
      setSale((s) => ({ ...s, patient: data.patient, rx: data.prescription }))
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) toast.warning("patient" in pick ? tc("noPatient") : tc("noRx"))
      else toast.error(tv("patientFailed"), { description: tl("errorText"), retry: () => void openPatient(pick) })
    } finally {
      setOpening(false)
    }
  }

  /* ---------------------------------------------------------------- payment */

  const print = (id: number) => {
    toast.message(tt("printing"))
    getSaleReceipt(id).then(
      ({ data }) => setReceipt(data),
      () => toast.error(tv("receiptFailed"), { description: tl("errorText"), retry: () => print(id) })
    )
  }

  const NO_ANSWERS: CounterAnswers = { override_keys: [], override_reason: null, collector: null }
  const take = async (answers: CounterAnswers) => {
    if (busy || !quote || !fresh) return
    const split = pay.method === "split"
    const input = {
      ...body,
      sale_id: sale.held?.id ?? null,
      method: pay.method,
      cash: split ? pay.cash : null,
      card: split ? pay.card : null,
      expected: quote.data.totals.patient_pays,
      ...answers,
    }
    const walkin = !sale.patient
    setBusy("pay")
    try {
      const { data } = await payPharmacySale({ ...input, request_key: payKey({ turn, input }) })
      finish()
      toast.success(tt("paid", { id: data.no, amount: money(data.patient_pays) }), {
        description: walkin ? tt("paidWalkin") : data.mobile ? `${tt("paidText", { phone: ltrRun(data.mobile) })} · ${later}` : undefined,
        action: { label: t("actions.print"), onClick: () => print(data.id) },
      })
      if (walkin) print(data.id)
    } catch (e) {
      refused(e, answers)
    } finally {
      setBusy(null)
    }
  }
  const refused = (e: unknown, answers: CounterAnswers) => {
    const code = e instanceof ApiError ? e.code : null
    if (e instanceof ApiError && code === "check_needed" && e.sale?.warnings?.length) return setDlg({ kind: "check", warnings: e.sale.warnings, controlled: !!quote?.data.controlled })
    if (code === "collector_needed") return setDlg({ kind: "check", warnings: quote?.data.warnings ?? [], controlled: true })
    setDlg(null)
    if (e instanceof ApiError) {
      const line = e.sale?.line === undefined ? undefined : sale.lines[e.sale.line]
      switch (e.code) {
        case "amount_changed":
          toast.warning(tv("amountChanged"), { description: tv("amountChangedText") })
          return requote()
        case "sale_gone":
          toast.warning(tv("saleGone"))
          return finish()
        case "prescription_closed":
          return closedRx()
        case "no_open_shift":
          return void toast.warning(tn("noShift"))
        case "split_sum":
          toast.warning(tc("splitSum", { amount: money(quote?.data.totals.patient_pays ?? 0) }))
          return requote()
        case "product_gone":
        case "batch_gone":
        case "not_enough":
        case "no_price":
        case "reason_needed":
        case "rx_needed":
        case "not_on_rx":
        case "over_rx":
        case "controlled_not_allowed":
          toast.warning(problemText({ code: e.code, left: e.sale?.left, batch_no: e.sale?.batch_no }, line ? nameOf(line.product_id) : ""))
          return requote()
      }
    }
    // The same key goes with the next try: a payment whose answer was lost is not taken twice.
    toast.error(tv("payFailed"), { description: tv("payFailedText"), retry: () => void take(answers) })
  }
  const startPay = () => {
    if (!quote || !fresh) return
    const { warnings, controlled } = quote.data
    if (warnings.length > 0 || controlled) setDlg({ kind: "check", warnings, controlled })
    else void take(NO_ANSWERS)
  }

  /* ---------------------------------------------------------------- receive */

  const startReceive = () => {
    if (lookups) return setReceive("open")
    setReceive("loading")
    getPharmacyLookups().then(
      ({ data }) => {
        setLookups(data)
        setReceive("open")
      },
      () => {
        setReceive("no")
        toast.error(tl("errorTitle"), { description: tl("errorText"), retry: startReceive })
      }
    )
  }

  const line = sale.lines.find((l) => l.batch_id === selected) ?? sale.lines[0]
  const waiting = (held.data ?? []).filter((h) => h.id !== sale.held?.id)
  const heldItems: ActionItem[] =
    held.failed && !held.data
      ? [{ key: "retry", icon: "rotate-left", label: `${tv("heldFailed")} · ${tl("retry")}`, onSelect: held.reload }]
      : !waiting.length
        ? [{ key: "none", icon: "info-circle", label: tc("noHeld"), disabled: true }]
        : waiting.map((h) => ({ key: String(h.id), icon: "receipt-2", label: <bdi>{tc("heldItem", { id: h.no, n: h.items, time: riyadhTime(h.held_at) })}</bdi>, onSelect: () => void open(h) }))
  const change = dlg?.kind === "change" ? known.products[dlg.line.product_id] : undefined

  return (
    <PharmacyFrame
      tab="counter"
      crumb={t("crumb.counter", { branch: b(branch) })}
      actions={
        canSell ? (
          <>
            <ActionMenu
              title={tc("heldTitle")}
              trigger={
                <Button variant="outline" className="max-xl:hidden">
                  <Icon name="timer-1" size={16} />
                  {t("actions.heldSales", { n: waiting.length })}
                </Button>
              }
              groups={[heldItems]}
            />
            <Button variant="outline" onClick={startReceive} disabled={receive === "loading"}>
              <Icon name="box-add" size={16} />
              {t("actions.receive")}
            </Button>
            <Button data-flow="ph-new-sale" onClick={hold} disabled={!!busy}>
              <Icon name="add" size={16} />
              {t("actions.newSale")}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <FindProduct canSell={canSell} onAdd={add} />
          <CurrentSale
            sale={sale}
            known={known}
            quote={fresh ? (quote?.data ?? null) : null}
            today={today}
            selected={line?.batch_id}
            canSell={canSell}
            busy={!!busy}
            onSelect={setSelected}
            onChange={(l) => setDlg({ kind: "change", line: l })}
            onMore={more}
            onQty={(l, n) => setSale((s) => ({ ...s, lines: setQty(s.lines, l.batch_id, n) }))}
            onClear={() => void clear()}
            heldMenu={
              canSell ? (
                <ActionMenu
                  title={tc("heldTitle")}
                  trigger={
                    <Button variant="outline" size="icon-sm" className="xl:hidden" aria-label={t("actions.heldSales", { n: waiting.length })}>
                      <Icon name="timer-1" size={16} />
                    </Button>
                  }
                  groups={[heldItems]}
                />
              ) : null
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <PatientCard sale={sale} quote={fresh ? (quote?.data ?? null) : null} today={today} opening={opening} canSell={canSell} onPick={(p) => void openPatient(p)} />
          <Recommended
            line={line}
            lines={sale.lines}
            product={line && known.products[line.product_id]}
            today={today}
            onFirst={(l, x) => setSale((s) => ({ ...s, lines: moveLine(s.lines, l, x, null) }))}
            onPick={(l, preselect) => setDlg({ kind: "change", line: l, preselect })}
            onSelect={setSelected}
          />
          <Payment
            quote={has ? (quote?.data ?? null) : null}
            fresh={fresh}
            failed={has && quoteFailed === asked}
            has={has}
            canSell={canSell}
            busy={busy}
            pay={pay}
            onPayChange={setPay}
            problemText={(p, id) => problemText(p, nameOf(id))}
            onRetry={requote}
            onHold={() => void hold()}
            onPay={startPay}
          />
        </div>
      </div>
      {receive === "open" && lookups && <ReceiveBatchLive lookups={lookups} productId={line?.product_id} onSaved={requote} onOpenChange={(o) => !o && setReceive("no")} />}
      {dlg?.kind === "change" && change && (
        <CounterBatchLive
          line={dlg.line}
          lines={sale.lines}
          product={change}
          preselect={dlg.preselect}
          today={today}
          onPick={(x, reason) => {
            setSale((s) => ({ ...s, lines: moveLine(s.lines, dlg.line, x, reason) }))
            setSelected(x.id)
          }}
          onOpenChange={(o) => !o && setDlg(null)}
        />
      )}
      {dlg?.kind === "check" && <CounterCheckLive warnings={dlg.warnings} controlled={dlg.controlled} saving={busy === "pay"} onSubmit={(a) => void take(a)} onOpenChange={(o) => !o && setDlg(null)} />}
      {receipt && <CounterReceipt key={receipt.id} sale={receipt} onDone={() => setReceipt(null)} />}
    </PharmacyFrame>
  )
}

/* ------------------------------------------------------------------ find a product */

type Found = { q: string; data: ApiCounterProduct[]; today: string }

function FindProduct({ canSell, onAdd }: { canSell: boolean; onAdd: (p: ApiCounterProduct, today: string) => void }) {
  const t = useTranslations("pharmacy.counter")
  const ta = useTranslations("pharmacy.actions")
  const tl = useTranslations("pharmacy.products.live")
  const { ar, money, packMonth } = usePharmacyText()
  const [q, setQ] = React.useState("")
  const [found, setFound] = React.useState<Found | null>(null)
  const [failed, setFailed] = React.useState("")
  const query = q.trim()
  const name = (p: ApiCounterProduct) => (ar ? p.name_ar : p.name_en)

  React.useEffect(() => {
    if (!query) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      searchCounterProducts(query, c.signal).then(
        (res) => {
          if (c.signal.aborted) return
          setFound({ q: query, data: res.data, today: res.meta.today })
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
  }, [query])

  // A scanner types the barcode then Enter: an exact code adds the pack at once, also before the answer to the typing came.
  const enter = async () => {
    if (!query || !canSell) return
    let hit = found?.q === query ? found : null
    if (!hit) {
      // The next pack can be scanned while this one is looked up.
      setQ("")
      try {
        const res = await searchCounterProducts(query)
        hit = { q: query, data: res.data, today: res.meta.today }
        setFound(hit)
      } catch {
        setQ((now) => now || query)
        return void toast.error(tl("errorTitle"), { description: tl("errorText"), retry: () => setQ(query) })
      }
    }
    const exact = hit.data.find((p) => p.gtin === query || p.sku.toLowerCase() === query.toLowerCase())
    if (exact) {
      onAdd(exact, hit.today)
      return setQ((now) => (now.trim() === query ? "" : now))
    }
    setQ((now) => now || query)
    if (hit.data.length === 1) onAdd(hit.data[0], hit.today)
  }

  const hits = found && (found.q === query || query.startsWith(found.q) || found.q.startsWith(query)) ? found : null
  return (
    <Card title={t("findTitle")} description={t("findText")}>
      <Input
        data-flow="ph-search"
        aria-label={t("searchLabel")}
        placeholder={t("searchPlaceholder")}
        value={q}
        maxLength={100}
        autoComplete="off"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void enter()
        }}
        startIcon={<Icon name="scan-barcode" size={16} />}
      />
      {query && (
        <ul className="flex flex-col overflow-hidden rounded-[10px] border" aria-busy={found?.q !== query}>
          {failed === query && found?.q !== query ? (
            <li className="px-3.5 py-3 text-sm text-muted-foreground">{tl("searchFailed")}</li>
          ) : !hits ? (
            <li className="flex items-center gap-3 px-3.5 py-3">
              <Skeleton className="size-9 rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
            </li>
          ) : hits.data.length === 0 ? (
            <li className="px-3.5 py-3 text-sm text-muted-foreground">{t("noMatch", { q })}</li>
          ) : (
            hits.data.map((p, i) => {
              const next = p.batches[0]
              const price = next?.price ?? p.price
              return (
                <li key={p.id} className={cn("flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0", i === 0 && "bg-accent/60")}>
                  <IconTile icon="pill" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">{name(p)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {next ? t("resultLine", { stock: p.batches.reduce((n, x) => n + x.qty, 0), batches: p.batches.length, batch: next.batch_no, month: packMonth(next.expires_on) }) : t("outOfStock")}
                    </span>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                    <bdi>{price === null ? "—" : money(price)}</bdi>
                  </span>
                  {canSell && (
                    <Button data-flow="ph-add" variant="outline" size="sm" className="max-md:size-8 max-md:px-0" onClick={() => onAdd(p, hits.today)} disabled={!next} aria-label={t("addLabel", { name: name(p) })}>
                      <Icon name="add" size={16} />
                      <span className="max-md:hidden">{ta("add")}</span>
                    </Button>
                  )}
                </li>
              )
            })
          )}
        </ul>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ current sale */

function CurrentSale({
  sale,
  known,
  quote,
  today,
  selected,
  canSell,
  busy,
  onSelect,
  onChange,
  onMore,
  onQty,
  onClear,
  heldMenu,
}: {
  sale: Sale
  known: Known
  quote: ApiSaleQuote | null
  today: string
  selected?: number
  canSell: boolean
  busy: boolean
  onSelect: (batch: number) => void
  onChange: (l: ApiSaleLineInput) => void
  onMore: (l: ApiSaleLineInput) => void
  onQty: (l: ApiSaleLineInput, qty: number) => void
  onClear: () => void
  heldMenu: React.ReactNode
}) {
  const t = useTranslations("pharmacy.counter")
  const tc = useTranslations("pharmacy.counter.live")
  const ta = useTranslations("pharmacy.actions")
  const { ar, n2, money, packMonth } = usePharmacyText()
  const lines = sale.lines
  const sub = (p: ApiCounterProduct) => (p.rx ? t("rxLine", { sku: p.sku }) : p.vat_rate ? t("otcLine", { vat: Math.round(p.vat_rate * 100) }) : t("otcNoVat", { sku: p.sku }))
  const rows = lines.map((l) => {
    const p = known.products[l.product_id]
    const batch = known.batches[l.batch_id]
    const q = quote?.lines.find((x) => x.batch_id === l.batch_id)
    const bucket = batch && today ? expiryBucket({ expiry: batch.expires_on }, today) : "later"
    const state = batchesFor(p, lines, l)[0]?.id !== l.batch_id ? ("picked" as const) : bucket === "later" ? ("oldest" as const) : ("sellFirst" as const)
    return { l, p, batch, name: p ? (ar ? p.name_ar : p.name_en) : "", price: q?.price ?? batch?.price ?? 0, soon: bucket !== "later", exp: batch ? t("exp", { month: packMonth(batch.expires_on), state: t(`state.${state}`) }) : "", bad: !!q?.problem }
  })
  const stepper = (l: ApiSaleLineInput, name: string) => (
    <div data-flow="ph-qty" className="inline-flex h-8 items-center rounded-md border bg-card">
      <Button variant="ghost" size="icon-sm" className="w-7.5" aria-label={t("decrease", { name })} disabled={busy} onClick={() => onQty(l, l.qty - 1)}>
        <Icon name="minus" size={16} />
      </Button>
      <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-label={t("qtyOf", { name })}>
        {l.qty}
      </span>
      <Button variant="ghost" size="icon-sm" className="w-7.5" aria-label={t("increase", { name })} disabled={busy} onClick={() => onMore(l)}>
        <Icon name="add" size={16} />
      </Button>
    </div>
  )
  const lineCls = (r: (typeof rows)[number]) => cn(selected === r.l.batch_id && rows.length > 1 && "bg-accent/40", r.bad && "bg-warning-soft/40")
  return (
    <Card
      title={sale.held ? t("saleTitle", { id: sale.held.no }) : tc("saleTitle")}
      description={t("saleText", { n: lines.length })}
      action={
        canSell ? (
          <>
            {heldMenu}
            <Button variant="outline" size="sm" disabled={!lines.length || busy} onClick={onClear}>
              <Icon name="trash" size={16} />
              {ta("clear")}
            </Button>
          </>
        ) : undefined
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
                {rows.map((r) => {
                  const { l, p, batch, name, price } = r
                  if (!p || !batch)
                    return (
                      <tr key={l.batch_id}>
                        <td colSpan={6} className="px-4 py-3.5">
                          <Skeleton className="h-5 w-full" />
                        </td>
                      </tr>
                    )
                  return (
                    <tr key={l.batch_id} onClick={() => onSelect(l.batch_id)} className={cn("cursor-pointer", lineCls(r))}>
                      <td className="py-2.5 ps-4 align-middle">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-sm text-foreground">{name}</span>
                          <span className="text-xs text-muted-foreground">{sub(p)}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col gap-1">
                          <button
                            type="button"
                            data-flow="ph-batch"
                            disabled={busy}
                            onClick={() => onChange(l)}
                            aria-label={t("changeBatch", { name, batch: batch.batch_no })}
                            className="w-fit cursor-pointer rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                          >
                            <Chip tone={r.soon ? "warning" : "success"} icon="arrow-swap-horizontal">
                              {batch.batch_no}
                            </Chip>
                          </button>
                          <span className="text-xs whitespace-nowrap text-muted-foreground">{r.exp}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 align-middle" onClick={(e) => e.stopPropagation()}>
                        {stepper(l, name)}
                      </td>
                      <td className="hidden px-2 py-2.5 text-end align-middle tabular-nums xl:table-cell">{n2(price)}</td>
                      <td className="px-2 py-2.5 text-end align-middle tabular-nums">{n2(l.qty * price)}</td>
                      <td className="pe-4 align-middle" onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon-sm" aria-label={t("remove", { name })} disabled={busy} onClick={() => onQty(l, 0)}>
                          <Icon name="trash" size={16} />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {/* Mobile rows */}
          <ul className="flex flex-col overflow-hidden rounded-[10px] border md:hidden">
            {rows.map((r) => {
              const { l, p, batch, name, price } = r
              if (!p || !batch)
                return (
                  <li key={l.batch_id} className="border-b px-3.5 py-3 last:border-b-0">
                    <Skeleton className="h-12 w-full" />
                  </li>
                )
              return (
                <li key={l.batch_id} className={cn("flex items-start gap-3 border-b px-3.5 py-3 last:border-b-0", lineCls(r))} onClick={() => onSelect(l.batch_id)}>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="text-sm font-medium text-foreground">{name}</span>
                    <button
                      type="button"
                      data-flow="ph-batch"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation()
                        onChange(l)
                      }}
                      className="w-fit cursor-pointer text-start text-xs text-muted-foreground underline-offset-2 hover:underline"
                      aria-label={t("changeBatch", { name, batch: batch.batch_no })}
                    >
                      <Latin>{batch.batch_no}</Latin> · {r.exp}
                    </button>
                    <div onClick={(e) => e.stopPropagation()}>{stepper(l, name)}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      <bdi>{money(l.qty * price)}</bdi>
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{t("lineTotal", { qty: l.qty, price: n2(price) })}</bdi>
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <Note>{t("batchNote")}</Note>
    </Card>
  )
}

/* ------------------------------------------------------------------ patient */

function PatientCard({
  sale,
  quote,
  today,
  opening,
  canSell,
  onPick,
}: {
  sale: Sale
  quote: ApiSaleQuote | null
  today: string
  opening: boolean
  canSell: boolean
  onPick: (p: { patient: number } | { prescription: number } | null) => void
}) {
  const t = useTranslations("pharmacy.counter")
  const tc = useTranslations("pharmacy.counter.live")
  const { ar, longDay } = usePharmacyText()
  const { patient, rx } = sale
  const side = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar || v.name_en : v.name_en || v.name_ar)
  const initials = patient
    ? side(patient)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => Array.from(w)[0])
        .join(ar ? " " : "")
        .toUpperCase()
    : ""
  /** The day it was written, on the clinic's clock. */
  const written = rx ? riyadhToday(Date.parse(rx.written_at)) : ""
  const given = rx ? Math.min(rx.items.length, new Set(quote?.lines.filter((l) => l.on_rx).map((l) => l.product_id)).size) : 0
  const about = (p: ApiCounterPatient) => (p.age === null ? tc(p.insured ? "patientInsuredNoAge" : "patientNoAge", { mrn: bareMrn(p.mrn) }) : tc(p.insured ? "patientInsured" : "patientPlain", { mrn: bareMrn(p.mrn), age: p.age }))
  return (
    <Card title={t("patientTitle")} action={canSell ? <CounterPatientMenu disabled={opening} onPick={onPick} /> : undefined}>
      <div className="flex items-center gap-3" aria-busy={opening}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-accent-foreground">{patient ? initials : <Icon name="user" size={18} />}</span>
        {opening ? (
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-48" />
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold text-foreground">{patient ? <bdi>{side(patient)}</bdi> : t("walkin")}</span>
            <span className="text-xs text-muted-foreground">{patient ? about(patient) : t("walkinText")}</span>
          </div>
        )}
      </div>
      {rx && !opening && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip tone="info" icon="clipboard-text">
              {rx.code}
            </Chip>
            <Chip tone="success" dot>
              {t("rxItems", { n: given, m: rx.items.length })}
            </Chip>
          </div>
          <KvRows
            rows={[
              [t("prescribedBy"), rx.prescriber ? <bdi key="d">{side(rx.prescriber)}</bdi> : "—"],
              [t("written"), written === today ? t("today", { date: longDay(written) }) : longDay(written)],
            ]}
          />
        </>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ recommended batches */

function Recommended({
  line,
  lines,
  product,
  today,
  onFirst,
  onPick,
  onSelect,
}: {
  line?: ApiSaleLineInput
  lines: ApiSaleLineInput[]
  product?: ApiCounterProduct
  today: string
  onFirst: (line: ApiSaleLineInput, batch: ApiCounterProduct["batches"][number]) => void
  onPick: (line: ApiSaleLineInput, preselect: number) => void
  onSelect: (batch: number) => void
}) {
  const t = useTranslations("pharmacy.counter")
  const { ar, pack, packMonth } = usePharmacyText()
  const order = line ? batchesFor(product, lines, line) : []
  return (
    <Card flow="ph-recommended" title={t("recTitle")} description={product ? t("recText", { name: ar ? product.short_ar : product.short_en }) : undefined}>
      {!line || !order.length ? (
        <p className="text-xs text-muted-foreground">{t("recEmpty")}</p>
      ) : (
        <RadioGroup.Root
          value={String(line.batch_id)}
          onValueChange={(v) => {
            const x = order.find((o) => String(o.id) === v)
            if (!x) return
            // The recommended batch needs nothing; any other one goes through Change batch (a reason is required).
            if (x.id !== order[0].id) return onPick(line, x.id)
            onFirst(line, x)
            onSelect(x.id)
          }}
          className="flex flex-col gap-3"
          aria-label={t("recTitle")}
        >
          {order.map((x, i) => {
            const supplier = (ar ? x.supplier?.name_ar : x.supplier?.name_en) ?? "—"
            const pos = i === 1 ? "after" : i === order.length - 1 ? "newest" : "next"
            return (
              <div key={x.id} className="relative">
                <RadioOption
                  value={String(x.id)}
                  className={cn(i === 0 && "pe-24")}
                  title={i === 0 ? t("recFirst", { batch: x.batch_no }) : x.batch_no}
                  description={
                    i === 0
                      ? t("recLineFirst", { supplier, date: pack(x.expires_on), n: daysUntil(x.expires_on, today), left: x.qty })
                      : t("recLine", { supplier, month: packMonth(x.expires_on), pos: t(`pos.${pos}`), left: x.qty })
                  }
                />
                {i === 0 && (
                  <Chip tone={expiryBucket({ expiry: x.expires_on }, today) === "later" ? "success" : "warning"} dot className="pointer-events-none absolute end-3 top-3">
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

const NO_TOTALS: ApiSaleQuote["totals"] = { subtotal: 0, vat: 0, total: 0, insurer_share: 0, patient_pays: 0 }

function Payment({
  quote,
  fresh,
  failed,
  has,
  canSell,
  busy,
  pay,
  onPayChange,
  problemText,
  onRetry,
  onHold,
  onPay,
}: {
  /** The last answer; the amounts stay on screen, muted, while the next one is on its way. */
  quote: ApiSaleQuote | null
  fresh: boolean
  failed: boolean
  has: boolean
  canSell: boolean
  busy: "pay" | "hold" | null
  pay: Pay
  onPayChange: (p: Pay) => void
  problemText: (p: ApiSaleProblem, productId: number) => string
  onRetry: () => void
  onHold: () => void
  onPay: () => void
}) {
  const t = useTranslations("pharmacy.counter")
  const tc = useTranslations("pharmacy.counter.live")
  const tl = useTranslations("pharmacy.products.live")
  const ta = useTranslations("pharmacy.actions")
  const { money } = usePharmacyText()
  const [typed, setTyped] = React.useState({ cash: "", card: "" })
  const tot = quote?.totals ?? NO_TOTALS
  const cover = quote?.cover ?? null
  const loading = has && !quote && !failed
  const amount = (n: number) => (loading ? <Skeleton className="h-4 w-20" /> : <bdi className={cn(has && !fresh && "opacity-60")}>{money(n)}</bdi>)
  const bad = fresh ? (quote?.lines.filter((l) => l.problem) ?? []) : []
  const rxMissing = bad.filter((l) => l.problem?.code === "rx_needed").length
  const split = pay.method === "split"
  const cents = (n: number | null) => Math.round((n ?? 0) * 100)
  const splitOff = split && !((pay.cash ?? 0) > 0 && (pay.card ?? 0) > 0 && cents(pay.cash) + cents(pay.card) === cents(tot.patient_pays))
  // Typing one part fills the other with the rest.
  const part = (key: "cash" | "card", v: string) => {
    const other = key === "cash" ? "card" : "cash"
    const n = parseNum(v)
    const rest = Number.isFinite(n) ? (cents(tot.patient_pays) - cents(n)) / 100 : NaN
    const next = { ...typed, [key]: v, ...(rest > 0 ? { [other]: fixed(rest) } : {}) }
    setTyped(next)
    const value = (s: string) => (Number.isFinite(parseNum(s)) ? parseNum(s) : null)
    onPayChange({ method: "split", cash: value(next.cash), card: value(next.card) })
  }
  const method = (m: ApiSaleMethod) => {
    setTyped({ cash: "", card: "" })
    onPayChange({ method: m, cash: null, card: null })
  }
  return (
    <Card title={t("payTitle")}>
      <KvRows
        rows={[
          [t("subtotal"), <React.Fragment key="s">{amount(tot.subtotal)}</React.Fragment>],
          [t("vat"), <React.Fragment key="v">{amount(tot.vat)}</React.Fragment>],
          ...(cover
            ? [
                [
                  <span key="l" className="flex flex-col">
                    {t("insurance", { pct: Math.round(cover.pct) })}
                    {cover.reason && <span className="text-xs">{t(cover.reason === "no_cover" ? "noCover" : "needsApproval")}</span>}
                  </span>,
                  <React.Fragment key="i">{amount(cover.amount > 0 ? -cover.amount : 0)}</React.Fragment>,
                  cover.amount > 0 ? "success" : undefined,
                ] as [React.ReactNode, React.ReactNode, "success" | undefined],
              ]
            : []),
        ]}
      />
      <div className="flex items-center gap-3 font-semibold text-foreground">
        <span className="min-w-0 flex-1 text-base">{t("pays")}</span>
        <span className="text-xl tabular-nums">{amount(tot.patient_pays)}</span>
      </div>
      {canSell && (
        <>
          <div data-flow="ph-method">
            <Segmented<ApiSaleMethod>
              value={pay.method}
              onValueChange={method}
              aria-label={t("methodLabel")}
              options={[
                { value: "card", label: t("method.card") },
                { value: "cash", label: t("method.cash") },
                { value: "split", label: t("method.split") },
              ]}
            />
          </div>
          {split && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("splitCash")}>
                <MoneyInput value={typed.cash} onChange={(v) => part("cash", v)} />
              </Field>
              <Field label={t("splitCard")}>
                <MoneyInput value={typed.card} onChange={(v) => part("card", v)} />
              </Field>
              {splitOff && fresh && (typed.cash || typed.card) && <Note tone="warning" className="col-span-2">{t("splitSum", { amount: money(tot.patient_pays) })}</Note>}
            </div>
          )}
          {rxMissing > 0 && <Note tone="warning">{t("rxMissing", { n: rxMissing })}</Note>}
          {bad.map((l) =>
            l.problem && l.problem.code !== "rx_needed" ? (
              <Note key={l.batch_id} tone="warning">
                {problemText(l.problem, l.product_id)}
              </Note>
            ) : null
          )}
          {failed && (
            <>
              <Note tone="destructive">{tc("quoteFailed")}</Note>
              <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>
                {tl("retry")}
              </Button>
            </>
          )}
          <ButtonGroup className="*:flex-1">
            <Button variant="outline" disabled={!has || !!busy} onClick={onHold}>
              <Icon name="clock" size={16} />
              {ta("hold")}
            </Button>
            <Button data-flow="ph-pay" disabled={!fresh || !!busy || bad.length > 0 || splitOff} loading={busy === "pay"} onClick={onPay}>
              <Icon name="money-recive" size={16} />
              {ta("takePayment")}
            </Button>
          </ButtonGroup>
        </>
      )}
    </Card>
  )
}

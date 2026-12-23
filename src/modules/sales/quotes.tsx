"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { routeRequest } from "@/lib/approval-limits"
import { cn } from "@/lib/utils"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ds/button-group"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useProducts } from "@/modules/stock/store"
import { raiseRequest } from "@/modules/treasury/checks-store"
import { cashierOf } from "@/modules/treasury/store"
import { QUOTE_UNITS, QUOTE_VALID_DAYS, QUOTE_VALID_OPTIONS, SALES_TODAY, SERVICES, type Account, type Quote, type QuoteLine, type QuoteUnit } from "./data"
import { addDays, linePctUnder, quoteTotals } from "./rules"
import { cancelQuote, duplicateQuote, saveQuote, useNextQuoteNo } from "./store"
import { Chip, Note, ltr, num, useSalesText } from "./parts"

/**
 * v12.4 · Quote builder (replaces the single-item New quote): many lines from the whole catalogue (their price list
 * first, then services and Stock products) plus custom lines; qty and unit price editable on every line; extra
 * discount, VAT 15% on VAT lines, total; notes; Save draft · Send quote. A line under their price list by more than
 * the user's discount limit can be saved as a draft; sending it raises a discount request and the quote waits.
 */

type Open = { onOpenChange: (open: boolean) => void }
type Draft = QuoteLine & { key: string; qtyText: string; priceText: string }
const parseNum = (s: string) => {
  const n = Number(s.replace(/,/g, "").trim())
  return s.trim() === "" || !Number.isFinite(n) ? NaN : n
}
const fmt2 = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
let seq = 0
const toDraft = (l: QuoteLine): Draft => ({ ...l, key: `l${++seq}`, qtyText: String(l.qty), priceText: fmt2(l.unitPrice) })

/** "Sent" quotes past their "valid for" read Expired. */
export const quoteShownStatus = (q: Quote): Quote["status"] =>
  q.status === "waiting" && q.validDays && addDays(q.sent, q.validDays) < SALES_TODAY ? "expired" : q.status

type CatItem = { key: string; ref: string; name: QuoteLine["name"]; theirs?: number; list: number; vat: boolean; kind: "theirs" | "service" | "product" }

/** The whole catalogue for a quote: their price-list items first ("Their price"), then services, then Stock products. */
function useCatalogue(account: Account): CatItem[] {
  const products = useProducts()
  return React.useMemo(() => {
    const theirs: CatItem[] = account.prices.map((p) => ({ key: `pl-${p.id}`, ref: p.id, name: p.name, theirs: p.theirs, list: p.list, vat: true, kind: "theirs" }))
    const services: CatItem[] = SERVICES.map((s) => ({ key: `sv-${s.id}`, ref: s.id, name: s.name, list: s.price, vat: s.vatRate === 15, kind: "service" }))
    const stock: CatItem[] = products.filter((p) => !p.rxOnly).map((p) => ({ key: `pr-${p.id}`, ref: p.id, name: p.name, list: p.prices.counter, vat: p.vatRate === 15, kind: "product" }))
    return [...theirs, ...services, ...stock]
  }, [account.prices, products])
}

/* ------------------------------------------------------------------ builder */

export function QuoteBuilder({ onOpenChange, account, quote }: Open & { account: Account; quote?: Quote }) {
  const t = useTranslations("sales.biz.builder")
  const tt = useTranslations("sales.biz.quoteToast")
  const ta = useTranslations("sales.actions")
  const { b, money, ar } = useSalesText()
  const nextNo = useNextQuoteNo()
  const catalogue = useCatalogue(account)
  const editing = !!quote
  const [name, setName] = React.useState(quote ? b(quote.title) : "")
  const [valid, setValid] = React.useState(String(quote?.validDays ?? QUOTE_VALID_DAYS))
  const [lines, setLines] = React.useState<Draft[]>(() => (quote?.lines ?? []).map(toDraft))
  const [extraType, setExtraType] = React.useState<"pct" | "amount">(quote?.extra?.type ?? "amount")
  const [extraText, setExtraText] = React.useState(quote?.extra?.value ? String(quote.extra.value) : "0")
  const [notes, setNotes] = React.useState(quote?.notes ?? "")
  const [picking, setPicking] = React.useState(false)
  const [q, setQ] = React.useState("")
  const [custom, setCustom] = React.useState<{ desc: string; unit: QuoteUnit; price: string; vat: boolean } | null>(null)
  const [customTried, setCustomTried] = React.useState(false)
  const [tried, setTried] = React.useState(false)

  const parsed = lines.map((l) => ({ ...l, qty: parseNum(l.qtyText), unitPrice: parseNum(l.priceText) }))
  const lineErr = (l: (typeof parsed)[number]) => ({ qty: !(l.qty >= 1) ? t("errQty") : undefined, price: !(l.unitPrice >= 0) ? t("errPrice") : undefined })
  const ok = parsed.filter((l) => !lineErr(l).qty && !lineErr(l).price)
  const extraVal = parseNum(extraText)
  const extra = { type: extraType, value: extraVal > 0 ? extraVal : 0 }
  const totals = quoteTotals(ok, extra)
  const errs = { name: !name.trim() ? t("errName") : undefined, lines: lines.length === 0 ? t("errLines") : undefined }
  const invalid = !!errs.name || !!errs.lines || ok.length !== parsed.length
  const inactive = account.status === "inactive"
  // The line furthest under its price list, and whether that's beyond the user's own discount limit.
  const under = parsed.map((l) => ({ l, pct: linePctUnder(l) })).sort((x, y) => y.pct - x.pct)[0]
  const needsOk = !!under && under.pct > 0 && routeRequest("discount", under.pct, { treasury: isModuleEnabled("treasury") }) !== "cashier"

  const update = (key: string, patch: Partial<Draft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const addCat = (c: CatItem) => {
    const same = lines.find((l) => l.kind === "catalogue" && l.ref === c.ref)
    if (same) update(same.key, { qtyText: String((parseNum(same.qtyText) || 0) + 1) })
    else setLines((ls) => [...ls, toDraft({ kind: "catalogue", ref: c.ref, name: c.name, qty: 1, unitPrice: c.theirs ?? c.list, theirs: c.theirs, list: c.list, vat: c.vat })])
    setPicking(false)
    setQ("")
  }
  const addCustom = () => {
    setCustomTried(true)
    if (!custom) return
    const price = parseNum(custom.price)
    if (!custom.desc.trim() || !(price >= 0)) return
    const d = custom.desc.trim()
    setLines((ls) => [...ls, toDraft({ kind: "custom", name: { en: d, ar: d }, unit: custom.unit, qty: 1, unitPrice: price, vat: custom.vat })])
    setCustom(null)
    setCustomTried(false)
  }
  const query = q.trim().toLowerCase()
  const matches = (query ? catalogue.filter((c) => c.name.en.toLowerCase().includes(query) || c.name.ar.includes(q.trim())) : catalogue).slice(0, 8)

  const orders = account.contacts.find((c) => c.kind === "orders")
  const contact = orders ? (ar ? orders.nameAr : orders.name) : b(account.short)
  const save = (send: boolean) => {
    setTried(true)
    if (invalid || (send && inactive)) return
    const id = quote?.id ?? nextNo
    const title = { en: name.trim(), ar: name.trim() }
    const finalLines: QuoteLine[] = ok.map((l) => ({ kind: l.kind, ref: l.ref, name: l.name, unit: l.unit, qty: l.qty, unitPrice: l.unitPrice, theirs: l.theirs, list: l.list, vat: l.vat }))
    let requestId: string | undefined
    let to: string | undefined
    if (send && needsOk && under) {
      const short = under.l.unitPrice - (under.l.theirs ?? under.l.list ?? under.l.unitPrice)
      const r = raiseRequest({
        type: "discount",
        source: "sales",
        target: id,
        targetTotal: totals.total,
        patient: account.name,
        pct: under.pct,
        amount: Math.round(short * under.l.qty * 100) / 100,
        reason: { en: `Quote line under their price list · ${under.l.name.en}`, ar: `سطر أقل من قائمة أسعارهم · ${under.l.name.ar}` },
        askedBy: cashierOf("sales")?.cashier ?? "noura",
      })
      requestId = r.id
      to = r.to
    }
    const status: Quote["status"] = !send ? "draft" : requestId && to !== "cashier" ? "approval" : "waiting"
    const res = saveQuote(account.id, { id: quote?.id, title, total: totals.total, status, validDays: Number(valid), lines: finalLines, extra, notes: notes.trim() || undefined, requestId })
    const no = ltr(res?.id ?? id)
    if (status === "draft") toast.success(tt("draft", { id: no }), { description: tt("draftText") })
    else if (status === "approval")
      toast.success(tt("approval", { id: no }), { description: to === "branchManager" ? tt("approvalManager") : to === "financeManager" ? tt("approvalFinance") : tt("approvalTreasurer") })
    else if (res && res.version > 1) toast.success(tt("resent", { v: res.version, id: no }), { description: tt("sentText", { name: contact }) })
    else toast.success(tt("sent", { id: no }), { description: tt("sentText", { name: contact }) })
    onOpenChange(false)
  }

  const sourceLine = (l: Draft) =>
    l.kind === "custom"
      ? t("customSub", { unit: t(`units.${l.unit ?? "each"}`) })
      : l.theirs !== undefined
        ? t("theirs", { price: money(l.theirs), list: fmt2(l.list ?? l.theirs) })
        : parseNum(l.priceText) !== l.list
          ? t("manual", { list: fmt2(l.list ?? 0) })
          : t("listOnly", { list: money(l.list ?? 0) })
  const lineTotal = (l: Draft) => {
    const qn = parseNum(l.qtyText)
    const pn = parseNum(l.priceText)
    return qn >= 0 && pn >= 0 ? qn * pn : 0
  }
  const resend = quote && (quote.status === "waiting" || quote.status === "approval")
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="document-text"
      title={editing ? t("editTitle", { name: b(account.short) }) : t("title", { name: b(account.short) })}
      description={editing ? <bdi>{t("editSub", { id: ltr(quote!.id), v: quote!.version ?? 1 })}</bdi> : t("sub")}
      width="sm:max-w-190"
      primary={
        <Button data-flow="sl-q-send" onClick={() => save(true)} disabled={inactive}>
          {resend ? t("resend", { v: (quote!.version ?? 1) + 1 }) : t("send")}
        </Button>
      }
      secondary={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {ta("cancel")}
          </Button>
          <Button variant="outline" onClick={() => save(false)}>
            {t("draft")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
        <Field label={t("name")} required error={tried ? errs.name : undefined}>
          <Input data-flow="sl-q-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePh")} />
        </Field>
        <Field label={t("valid")} required>
          {(c) => (
            <Select value={valid} onValueChange={setValid}>
              <SelectTrigger {...c} data-flow="sl-q-valid" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUOTE_VALID_OPTIONS.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {t("days", { n: d })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>

      {/* Lines: a table on desktop, one card per line on mobile. */}
      {lines.length > 0 ? (
        <div data-flow="sl-q-lines" className="shrink-0 overflow-hidden rounded-xl border">
          <div className="hidden grid-cols-[minmax(0,1fr)_80px_110px_100px_36px] items-center gap-3 bg-muted px-3 py-2.5 text-xs text-muted-foreground sm:grid">
            <span>{t("item")}</span>
            <span>{t("qty")}</span>
            <span>{t("price")}</span>
            <span className="text-end">{t("total")}</span>
            <span />
          </div>
          <ul className="divide-y">
            {lines.map((l) => {
              const e = lineErr({ ...l, qty: parseNum(l.qtyText), unitPrice: parseNum(l.priceText) })
              return (
                <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_80px_110px_100px_36px]">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                      <span className="truncate">{b(l.name)}</span>
                      {l.kind === "custom" && <Chip tone="info">{t("custom")}</Chip>}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>{sourceLine(l)}</bdi>
                      {!l.vat && ` · ${t("noVat")}`}
                    </span>
                  </div>
                  <Button variant="outline" size="icon" className="size-9 sm:order-last" aria-label={t("remove", { name: b(l.name) })} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                    <Icon name="trash" size={18} />
                  </Button>
                  <div className="col-span-2 grid grid-cols-[80px_minmax(0,1fr)_auto] items-start gap-3 sm:contents">
                    <Input
                      inputMode="numeric"
                      dir="ltr"
                      aria-label={t("qty")}
                      aria-invalid={tried && !!e.qty}
                      value={l.qtyText}
                      onChange={(ev) => update(l.key, { qtyText: ev.target.value.replace(/[^\d]/g, "") })}
                    />
                    <Input
                      inputMode="decimal"
                      dir="ltr"
                      aria-label={t("price")}
                      aria-invalid={tried && !!e.price}
                      value={l.priceText}
                      onChange={(ev) => update(l.key, { priceText: ev.target.value })}
                      onBlur={() => {
                        const n = parseNum(l.priceText)
                        if (n >= 0) update(l.key, { priceText: fmt2(n) })
                      }}
                    />
                    <span className="self-center text-end text-sm font-semibold tabular-nums text-foreground">
                      <bdi>{money(lineTotal(l), { whole: true })}</bdi>
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <p className={cn("shrink-0 rounded-xl border border-dashed px-4 py-6 text-center text-sm", tried && errs.lines ? "border-destructive text-destructive" : "text-muted-foreground")}>{t("empty")}</p>
      )}

      {/* Add item: search the whole catalogue. */}
      {picking ? (
        <div className="flex shrink-0 flex-col gap-2 rounded-xl border p-3">
          <div className="flex gap-2">
            <Input data-flow="sl-q-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} autoFocus />
            <Button variant="outline" onClick={() => (setPicking(false), setQ(""))}>
              {t("close")}
            </Button>
          </div>
          <ul data-flow="sl-q-items" className="flex max-h-60 flex-col overflow-y-auto rounded-md border">
            {matches.length ? (
              matches.map((c) => (
                <li key={c.key} className="border-b last:border-b-0">
                  <button type="button" onClick={() => addCat(c)} className="flex w-full items-center gap-3 px-3 py-2 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted/60">
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">{b(c.name)}</span>
                    {c.kind === "theirs" ? <Chip tone="success">{t("theirTag")}</Chip> : <Chip tone="neutral">{c.kind === "service" ? t("service") : t("product")}</Chip>}
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                      <bdi>{money(c.theirs ?? c.list)}</bdi>
                    </span>
                  </button>
                </li>
              ))
            ) : (
              <li className="px-3 py-2 text-sm text-muted-foreground">{t("noMatch")}</li>
            )}
          </ul>
        </div>
      ) : custom ? (
        <div className="flex shrink-0 flex-col gap-3 rounded-xl border p-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px_140px]">
            <Field label={t("cDesc")} required error={customTried && !custom.desc.trim() ? t("errCDesc") : undefined}>
              <Input value={custom.desc} onChange={(e) => setCustom({ ...custom, desc: e.target.value })} placeholder={t("cDescPh")} autoFocus />
            </Field>
            <Field label={t("cUnit")}>
              {(c) => (
                <Select value={custom.unit} onValueChange={(v) => setCustom({ ...custom, unit: v as QuoteUnit })}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUOTE_UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {t(`units.${u}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("cPrice")} required error={customTried && !(parseNum(custom.price) >= 0) ? t("errCPrice") : undefined}>
              <Input inputMode="decimal" dir="ltr" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <Switch checked={custom.vat} onCheckedChange={(v) => setCustom({ ...custom, vat: v })} />
              {t("cVat")}
            </label>
            <span className="flex-1" />
            <ButtonGroup>
              <Button variant="outline" size="sm" onClick={() => (setCustom(null), setCustomTried(false))}>
                {ta("cancel")}
              </Button>
              <Button size="sm" onClick={addCustom}>
                {t("cAdd")}
              </Button>
            </ButtonGroup>
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button data-flow="sl-q-add" variant="outline" onClick={() => setPicking(true)}>
            <Icon name="add" size={18} />
            {t("addItem")}
          </Button>
          <Button variant="outline" onClick={() => setCustom({ desc: "", unit: "day", price: "", vat: true })}>
            <Icon name="add" size={18} />
            {t("customLine")}
          </Button>
        </div>
      )}

      {/* Summary */}
      <div data-flow="sl-q-summary" className="flex shrink-0 flex-col divide-y rounded-xl border px-3">
        <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("subtotal")}</span>
          <span className="tabular-nums text-foreground">
            <bdi>{money(totals.subtotal, { whole: true })}</bdi>
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-2 text-sm">
          <span className="text-muted-foreground">{t("extra")}</span>
          <span className="flex items-center gap-2">
            <Segmented
              size="sm"
              value={extraType}
              onValueChange={setExtraType}
              aria-label={t("extra")}
              options={[
                { value: "amount", label: t("extraSar") },
                { value: "pct", label: t("extraPct") },
              ]}
            />
            <Input inputMode="decimal" dir="ltr" aria-label={t("extra")} value={extraText} onChange={(e) => setExtraText(e.target.value)} className="h-8 w-24 text-end" />
            <span className="w-24 text-end tabular-nums text-foreground">
              <bdi>{totals.discount ? `−${money(totals.discount, { whole: true })}` : money(0, { whole: true })}</bdi>
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("vat")}</span>
          <span className="tabular-nums text-foreground">
            <bdi>{money(totals.vat, { whole: true })}</bdi>
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("grand")}</span>
          <span className="font-semibold tabular-nums text-foreground">
            <bdi>{money(totals.total, { whole: true })}</bdi>
          </span>
        </div>
      </div>

      <Field label={t("notes")}>
        <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notesPh")} />
      </Field>

      {inactive && <Note tone="warning">{t("blocked", { name: b(account.short) })}</Note>}
      {needsOk && under && !inactive && <Note tone="warning">{t("under", { name: b(under.l.name), pct: num(under.pct, 1) })}</Note>}
      {tried && invalid && <Note tone="destructive">{errs.lines ?? t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ cancel + menu */

/** Cancel quote: confirm with a reason; it stays in the list, marked Cancelled. */
export function CancelQuoteDialog({ onOpenChange, account, quote }: Open & { account: Account; quote: Quote }) {
  const t = useTranslations("sales.biz.cancelQ")
  const tt = useTranslations("sales.biz.quoteToast")
  const { b, money } = useSalesText()
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const err = !reason.trim() ? t("errReason") : undefined
  const go = () => {
    setTried(true)
    if (err) return
    cancelQuote(account.id, quote.id, reason.trim())
    toast.success(tt("cancelled", { id: ltr(quote.id) }), { description: tt("cancelledText") })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="close-circle"
      tone="destructive"
      title={<bdi>{t("title", { id: ltr(quote.id) })}</bdi>}
      description={t("sub", { name: b(quote.title), total: money(quote.total, { whole: true }) })}
      width="sm:max-w-140"
      primary={
        <Button data-flow="sl-cq-submit" variant="destructive" onClick={go}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("keep")}
        </Button>
      }
    >
      <Field label={t("reason")} required error={tried ? err : undefined}>
        <Textarea data-flow="sl-cq-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} />
      </Field>
      <Note>{t("note", { name: b(account.short) })}</Note>
      {tried && err && <Note tone="destructive">{err}</Note>}
    </ResponsiveDialog>
  )
}

/** Quote row ⋯: Open · Edit quote · Duplicate · Cancel quote (red). Cancelled quotes keep Open and Duplicate only. */
export function QuoteMenu({ account, quote, onOpen, onEdit, onCancel }: { account: Account; quote: Quote; onOpen: () => void; onEdit: () => void; onCancel: () => void }) {
  const t = useTranslations("sales.biz.qmenu")
  const tt = useTranslations("sales.biz.quoteToast")
  const { b } = useSalesText()
  const closed = quote.status === "cancelled" || quote.status === "accepted" || quote.status === "declined"
  const duplicate = () => {
    const id = duplicateQuote(account.id, quote.id)
    if (id) toast.success(tt("duplicated", { id: ltr(id) }), { description: tt("duplicatedText") })
  }
  return (
    <ActionMenu
      title={b(quote.title)}
      width="w-55"
      trigger={
        <Button data-flow="sl-qmenu" variant="outline" size="icon" className="size-8 shrink-0" aria-label={t("title")}>
          <Icon name="more" size={18} />
        </Button>
      }
      groups={[
        [
          { key: "open", flow: "sl-qm-open", icon: "document-text", label: t("open"), onSelect: onOpen },
          !closed && account.status !== "inactive" && { key: "edit", flow: "sl-qm-edit", icon: "edit-2", label: t("edit"), onSelect: onEdit },
          account.status !== "inactive" && { key: "dup", flow: "sl-qm-dup", icon: "copy", label: t("duplicate"), onSelect: duplicate },
          !closed && { key: "cancel", flow: "sl-qm-cancel", icon: "close-circle", label: t("cancel"), destructive: true, onSelect: onCancel },
        ],
      ]}
    />
  )
}

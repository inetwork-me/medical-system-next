"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  addAccountQuote,
  findAccountItems,
  getAccountQuote,
  getSalesAccount,
  updateAccountQuote,
  type ApiAccountItem,
  type ApiAccountQuote,
  type ApiAccountQuoteRow,
  type ApiAccountQuoteSaved,
  type ApiAccountQuoteUnit,
  type ApiSalesAccount,
} from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { amount } from "@/modules/billing/money"
import { parseMoney, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { Chip, Note, ltr, num } from "./parts"
import { quoteSums, quoteUnder } from "./quote-math"

/* The quote window on the API: lines from the catalogue or in their own words, the sums while it is typed, Save draft and Send. The server works everything out again. */

const VALID_DAYS = [7, 14, 30, 60]
const UNITS: ApiAccountQuoteUnit[] = ["each", "person", "day", "visit"]
const MAX_LINES = 100
const MAX_QTY = 60000
const MAX_PRICE = 9999999

/** `key` null is a line of their own words. */
type Line = { id: number; key: string | null; name_en: string; name_ar: string; unit: ApiAccountQuoteUnit | null; qty: string; price: string; list: number | null; theirs: number | null; vat_rate: number }
type Custom = { text: string; unit: ApiAccountQuoteUnit; price: string; vat: boolean }

const isPrice = (s: string) => {
  const n = parseMoney(s)
  return n >= 0 && n <= MAX_PRICE
}
const isQty = (s: string) => /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= MAX_QTY

/** How far this person sends a quote alone, in percent: a number, or null for no limit. */
type Limit = number | null
type Props = Open & {
  account: ApiSalesAccount
  quote?: ApiAccountQuoteRow
  /** Not known on the list of accounts: the window asks for it. */
  limit?: Limit
  /** After a save; the quote is `waiting` when it was sent, so it can be printed. */
  onSaved: (quote: ApiAccountQuoteRow) => void
}

export function QuoteBuilderLive({ account, quote, limit, onOpenChange, onSaved }: Props) {
  const t = useTranslations("sales.biz.builder")
  const ta = useTranslations("sales.actions")
  const tl = useTranslations("sales.counter.live")
  const { named } = useSalesLive()
  const no = quote?.no
  const known = limit !== undefined
  const [data, setData] = React.useState<{ quote: ApiAccountQuote | null; limit: Limit } | null>(!no && limit !== undefined ? { quote: null, limit } : null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!no && known) return
    const ctl = new AbortController()
    Promise.all([no ? getAccountQuote(no, ctl.signal).then((res) => res.data) : null, known ? (limit ?? null) : getSalesAccount(String(account.id), ctl.signal).then((res) => res.data.discount?.limit ?? null)]).then(
      ([q, l]) => !ctl.signal.aborted && setData({ quote: q, limit: l }),
      () => !ctl.signal.aborted && setFailed(true)
    )
    return () => ctl.abort()
  }, [no, known, limit, account.id, tick])

  if (data) return <BuilderForm account={account} quote={data.quote} limit={data.limit} onOpenChange={onOpenChange} onSaved={onSaved} />
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="document-text"
      title={t(quote ? "editTitle" : "title", { name: named(account) })}
      width="sm:max-w-190"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        failed ? (
          <Button
            onClick={() => {
              setFailed(false)
              setTick((n) => n + 1)
            }}
          >
            {tl("retry")}
          </Button>
        ) : (
          <Button disabled>{t("send")}</Button>
        )
      }
    >
      {failed ? (
        <Note tone="destructive">{t("loadFailed")}</Note>
      ) : (
        <div aria-hidden className="flex flex-col gap-3">
          <Skeleton className="h-9" />
          <Skeleton className="h-40" />
          <Skeleton className="h-36" />
        </div>
      )}
    </ResponsiveDialog>
  )
}

function BuilderForm({ account, quote, limit, onOpenChange, onSaved }: Open & { account: ApiSalesAccount; quote: ApiAccountQuote | null; limit: Limit; onSaved: (quote: ApiAccountQuoteRow) => void }) {
  const t = useTranslations("sales.biz.builder")
  const tt = useTranslations("sales.biz.quoteToast")
  const ta = useTranslations("sales.actions")
  const tl = useTranslations("sales.counter.live")
  const tv = useTranslations("common.availability")
  const { money, named } = useSalesLive()
  const keyFor = useRequestKey()
  const ids = React.useRef(quote?.lines.length ?? 0)
  const [name, setName] = React.useState(quote?.name ?? "")
  const [valid, setValid] = React.useState(String(quote?.valid_days ?? 30))
  const [lines, setLines] = React.useState<Line[]>(() => (quote?.lines ?? []).map((l, i) => ({ ...l, id: i, qty: String(l.qty), price: amount(l.price) })))
  const [extraKind, setExtraKind] = React.useState<"amount" | "pct">(quote?.extra.kind ?? "amount")
  const [extraText, setExtraText] = React.useState(String(quote?.extra.value ?? 0))
  const [notes, setNotes] = React.useState(quote?.notes ?? "")
  const [picking, setPicking] = React.useState(false)
  const [custom, setCustom] = React.useState<Custom | null>(null)
  const [customTried, setCustomTried] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState<"draft" | "send" | null>(null)
  const [failed, setFailed] = React.useState<React.ReactNode>(null)

  const ok = lines.filter((l) => isQty(l.qty) && isPrice(l.price))
  const sumLines = ok.map((l) => ({ qty: Number(l.qty), price: parseMoney(l.price), theirs: l.theirs, vat_rate: l.vat_rate }))
  const typedExtra = extraText.trim() === "" ? 0 : parseMoney(extraText)
  const extraBad = !(typedExtra >= 0 && typedExtra <= (extraKind === "pct" ? 100 : MAX_PRICE))
  const extra = { kind: extraKind, value: extraBad ? 0 : typedExtra }
  const sums = quoteSums(sumLines, extra)
  const errs = { name: !name.trim() ? t("errName") : undefined, lines: lines.length === 0 ? t("errLines") : undefined }
  const invalid = !!errs.name || !!errs.lines || ok.length !== lines.length || extraBad
  const under = quoteUnder(sumLines, sums.discount)
  const needsOk = under !== null && limit !== null && under.pct > limit
  const inactive = !account.active
  const next = quote?.next_version ?? 1

  const update = (id: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const add = (l: Omit<Line, "id" | "qty">) => {
    ids.current += 1
    const id = ids.current
    setLines((ls) => [...ls, { ...l, id, qty: "1" }])
  }
  const pick = (c: ApiAccountItem) => {
    const same = lines.find((l) => l.key === c.key)
    if (same) update(same.id, { qty: String((Number(same.qty) || 0) + 1) })
    else add({ key: c.key, name_en: c.name_en, name_ar: c.name_ar, unit: null, price: amount(c.theirs), list: c.list, theirs: c.theirs, vat_rate: c.vat_rate })
    setPicking(false)
  }
  const addCustom = () => {
    setCustomTried(true)
    if (!custom || !custom.text.trim() || !isPrice(custom.price)) return
    const text = custom.text.trim()
    add({ key: null, name_en: text, name_ar: text, unit: custom.unit, price: amount(parseMoney(custom.price)), list: null, theirs: null, vat_rate: custom.vat ? 0.15 : 0 })
    setCustom(null)
    setCustomTried(false)
  }

  const refusal = (e: unknown): React.ReactNode => {
    const code = codeOf(e)
    const line = e instanceof ApiError ? e.refused?.line : undefined
    if ((code === "item_gone" || code === "rx_only") && line !== undefined && lines[line]) return t("itemGone", { name: named(lines[line]) })
    if (code === "quote_changed") return t("changed")
    if (code === "quote_closed") return t("closed")
    if (code === "account_inactive") return t("blocked", { name: named(account) })
    return tl("nothingSaved")
  }
  const say = (saved: ApiAccountQuoteSaved) => {
    const q = saved.quote
    const id = ltr(q.no)
    if (q.status === "approval") {
      const text = { cashier: "approvalTreasurer", treasurer: "approvalTreasurer", branch_manager: "approvalManager", finance: "approvalFinance", admin: "approvalAdmin" } as const
      toast.success(tt("approval", { id }), { description: tt(text[saved.waits_for ?? "treasurer"]) })
    } else if (q.status === "waiting") {
      // Nothing is mailed: the quote opens to be printed.
      const description = (
        <>
          {tt("sentText", { name: named(account) })} · {tv("thirdParty")}
          <span className="block">{tt("printText")}</span>
        </>
      )
      toast.success(q.version > 1 ? tt("resent", { v: q.version, id }) : tt("sent", { id }), { description })
    } else toast.success(tt("draft", { id }), { description: tt("draftText") })
  }
  const save = (send: boolean) => {
    setTried(true)
    if (invalid || saving || inactive) return
    setFailed(null)
    setSaving(send ? "send" : "draft")
    const body = {
      send,
      name: name.trim(),
      valid_days: Number(valid),
      notes: notes.trim() || null,
      extra,
      lines: lines.map((l) => {
        const sum = { qty: Number(l.qty), price: parseMoney(l.price) }
        return l.key !== null ? { key: l.key, ...sum } : { text: l.name_en || l.name_ar, unit: l.unit ?? "each", vat: l.vat_rate > 0, ...sum }
      }),
    }
    const request_key = keyFor(body)
    ;(quote ? updateAccountQuote(quote.no, { ...body, request_key, revision: quote.revision }) : addAccountQuote(account.id, { ...body, request_key })).then(
      (res) => {
        say(res.data)
        onSaved(res.data.quote)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(null)
        setFailed(refusal(e))
      }
    )
  }

  const from = (l: Line) => {
    if (l.key === null) return t("customSub", { unit: t(`units.${l.unit ?? "each"}`) })
    const list = l.list ?? 0
    if (l.theirs !== null && l.theirs !== list) return t("theirs", { price: money(l.theirs), list: amount(list) })
    return parseMoney(l.price) !== list ? t("manual", { list: amount(list) }) : t("listOnly", { list: money(list) })
  }
  const lineTotal = (l: Line) => (isQty(l.qty) && isPrice(l.price) ? Math.round(Number(l.qty) * parseMoney(l.price) * 100) / 100 : 0)
  const underName = under ? (under.line === null ? t("whole") : named(ok[under.line])) : ""

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="document-text"
      title={t(quote ? "editTitle" : "title", { name: named(account) })}
      description={quote ? <bdi>{t("editSub", { id: ltr(quote.no), v: quote.version })}</bdi> : t("sub")}
      width="sm:max-w-190"
      primary={
        <Button data-flow="sl-q-send" onClick={() => save(true)} disabled={inactive || saving === "draft"} loading={saving === "send"}>
          {next > 1 ? t("resend", { v: next }) : t("send")}
        </Button>
      }
      secondary={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={!!saving}>
            {ta("cancel")}
          </Button>
          <Button variant="outline" onClick={() => save(false)} disabled={inactive || saving === "send"} loading={saving === "draft"}>
            {t("draft")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
        <Field label={t("name")} required error={tried ? errs.name : undefined}>
          <Input data-flow="sl-q-name" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePh")} />
        </Field>
        <Field label={t("valid")} required>
          {(c) => (
            <Select value={valid} onValueChange={setValid}>
              <SelectTrigger {...c} data-flow="sl-q-valid" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VALID_DAYS.map((d) => (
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
            {lines.map((l) => (
              <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-3 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_80px_110px_100px_36px]">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                    <span className="truncate">{named(l)}</span>
                    {l.key === null && <Chip tone="info">{t("custom")}</Chip>}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <bdi>{from(l)}</bdi>
                    {l.vat_rate === 0 && ` · ${t("noVat")}`}
                  </span>
                </div>
                <Button variant="outline" size="icon" className="size-9 sm:order-last" aria-label={t("remove", { name: named(l) })} onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}>
                  <Icon name="trash" size={18} />
                </Button>
                <div className="col-span-2 grid grid-cols-[80px_minmax(0,1fr)_auto] items-start gap-3 sm:contents">
                  <Input
                    inputMode="numeric"
                    dir="ltr"
                    aria-label={t("qty")}
                    title={tried && !isQty(l.qty) ? t("errQty") : undefined}
                    aria-invalid={tried && !isQty(l.qty)}
                    value={l.qty}
                    onChange={(e) => update(l.id, { qty: e.target.value.replace(/[^\d]/g, "") })}
                  />
                  <Input
                    inputMode="decimal"
                    dir="ltr"
                    aria-label={t("price")}
                    title={tried && !isPrice(l.price) ? t("errPrice") : undefined}
                    aria-invalid={tried && !isPrice(l.price)}
                    value={l.price}
                    onChange={(e) => update(l.id, { price: e.target.value })}
                    onBlur={() => isPrice(l.price) && update(l.id, { price: amount(parseMoney(l.price)) })}
                  />
                  <span className="self-center text-end text-sm font-semibold tabular-nums text-foreground">
                    <bdi>{money(lineTotal(l), { whole: true })}</bdi>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className={cn("shrink-0 rounded-xl border border-dashed px-4 py-6 text-center text-sm", tried && errs.lines ? "border-destructive text-destructive" : "text-muted-foreground")}>{t("empty")}</p>
      )}

      {picking ? (
        <Catalogue accountId={account.id} onPick={pick} onClose={() => setPicking(false)} />
      ) : custom ? (
        <div className="flex shrink-0 flex-col gap-3 rounded-xl border p-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px_140px]">
            <Field label={t("cDesc")} required error={customTried && !custom.text.trim() ? t("errCDesc") : undefined}>
              <Input maxLength={200} value={custom.text} onChange={(e) => setCustom({ ...custom, text: e.target.value })} placeholder={t("cDescPh")} autoFocus />
            </Field>
            <Field label={t("cUnit")}>
              {(c) => (
                <Select value={custom.unit} onValueChange={(v) => setCustom({ ...custom, unit: UNITS.find((u) => u === v) ?? "each" })}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {t(`units.${u}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("cPrice")} required error={customTried && !isPrice(custom.price) ? t("errCPrice") : undefined}>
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
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setCustom(null)
                  setCustomTried(false)
                }}
              >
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
          <Button data-flow="sl-q-add" variant="outline" onClick={() => setPicking(true)} disabled={lines.length >= MAX_LINES}>
            <Icon name="add" size={18} />
            {t("addItem")}
          </Button>
          <Button variant="outline" onClick={() => setCustom({ text: "", unit: "day", price: "", vat: true })} disabled={lines.length >= MAX_LINES}>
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
            <bdi>{money(sums.subtotal, { whole: true })}</bdi>
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-2 text-sm">
          <span className="text-muted-foreground">{t("extra")}</span>
          <span className="flex items-center gap-2">
            <Segmented
              size="sm"
              value={extraKind}
              onValueChange={setExtraKind}
              aria-label={t("extra")}
              options={[
                { value: "amount", label: t("extraSar") },
                { value: "pct", label: t("extraPct") },
              ]}
            />
            <Input inputMode="decimal" dir="ltr" aria-label={t("extra")} aria-invalid={tried && extraBad} value={extraText} onChange={(e) => setExtraText(e.target.value)} className="h-8 w-24 text-end" />
            <span className="w-24 text-end tabular-nums text-foreground">
              <bdi>{sums.discount ? `−${money(sums.discount, { whole: true })}` : money(0, { whole: true })}</bdi>
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("vat")}</span>
          <span className="tabular-nums text-foreground">
            <bdi>{money(sums.vat, { whole: true })}</bdi>
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("grand")}</span>
          <span className="font-semibold tabular-nums text-foreground">
            <bdi>{money(sums.total, { whole: true })}</bdi>
          </span>
        </div>
      </div>

      <Field label={t("notes")}>
        <Textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notesPh")} />
      </Field>

      {inactive && <Note tone="warning">{t("blocked", { name: named(account) })}</Note>}
      {needsOk && under && !inactive && <Note tone="warning">{t("under", { name: underName, pct: num(under.pct, 1) })}</Note>}
      {tried && invalid ? <Note tone="destructive">{errs.lines ?? t("errFix")}</Note> : failed && <Note tone="destructive">{failed}</Note>}
    </ResponsiveDialog>
  )
}

/** Add item: eight items of the catalogue, their own prices first; typing searches it. */
function Catalogue({ accountId, onPick, onClose }: { accountId: number; onPick: (item: ApiAccountItem) => void; onClose: () => void }) {
  const t = useTranslations("sales.biz.builder")
  const tl = useTranslations("sales.counter.live")
  const { money, named } = useSalesLive()
  const [q, setQ] = React.useState("")
  const [found, setFound] = React.useState<ApiAccountItem[] | "failed" | null>(null)
  const text = q.trim()

  React.useEffect(() => {
    const ctl = new AbortController()
    const timer = window.setTimeout(
      () =>
        findAccountItems(accountId, text, ctl.signal).then(
          (res) => !ctl.signal.aborted && setFound(res.data),
          () => !ctl.signal.aborted && setFound("failed")
        ),
      text ? 120 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.abort()
    }
  }, [accountId, text])

  return (
    <div className="flex shrink-0 flex-col gap-2 rounded-xl border p-3">
      <div className="flex gap-2">
        <Input data-flow="sl-q-search" type="search" maxLength={80} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} autoFocus />
        <Button variant="outline" onClick={onClose}>
          {t("close")}
        </Button>
      </div>
      <ul data-flow="sl-q-items" className="flex max-h-60 flex-col overflow-y-auto rounded-md border">
        {found === null ? (
          Array.from({ length: 4 }, (_, i) => (
            <li key={i} aria-hidden className="border-b p-2 last:border-b-0">
              <Skeleton className="h-6" />
            </li>
          ))
        ) : found === "failed" ? (
          <li role="alert" className="px-3 py-2 text-sm text-muted-foreground">
            {tl("searchFailed")}
          </li>
        ) : found.length ? (
          found.map((c) => (
            <li key={c.key} className="border-b last:border-b-0">
              <button type="button" onClick={() => onPick(c)} className="flex w-full items-center gap-3 px-3 py-2 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted/60">
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{named(c)}</span>
                {c.kind === "theirs" ? <Chip tone="success">{t("theirTag")}</Chip> : <Chip tone="neutral">{t(c.kind)}</Chip>}
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  <bdi>{money(c.theirs)}</bdi>
                </span>
              </button>
            </li>
          ))
        ) : (
          <li className="px-3 py-2 text-sm text-muted-foreground">{t("noMatch")}</li>
        )}
      </ul>
    </div>
  )
}

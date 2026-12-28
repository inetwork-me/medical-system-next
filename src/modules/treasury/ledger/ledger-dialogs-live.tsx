"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  approveTreasuryLedgerEntry,
  closeTreasuryLedgerMonth,
  exportTreasuryLedger,
  getTreasuryLedger,
  getTreasuryLedgerEntry,
  rejectTreasuryLedgerEntry,
  reverseTreasuryLedgerEntry,
  sendTreasuryLedgerEntry,
  verifyTreasuryLedgerExport,
  type ApiTreasuryLedgerChart,
  type ApiTreasuryLedgerEntry,
  type ApiTreasuryLedgerLang,
  type ApiTreasuryLedgerManualType,
  type ApiTreasuryLedgerMonth,
  type ApiTreasuryLedgerVerified,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { useSessionUser } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { treasuryCan } from "../frame"
import { clock, halalasOf, riyadhToday, riyals, useSaveKey } from "../live-parts"
import { KvRows, Note } from "../parts"
import { amount2, periodText } from "./format"
import { useLedgerLiveText } from "./live-text"

/* Treasury > Ledger, the dialogs on the real API: desktop and tablet dialog, mobile sheet. What the server refuses shows in the dialog. */

const WIDTH = "sm:max-w-140"
type Close = { onOpenChange: (open: boolean) => void }
const money = (halalas: number) => amount2(riyals(halalas))
const toDate = (iso: string) => (iso ? new Date(`${iso}T12:00`) : undefined)
const fromDate = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")
/** Halalas of a typed amount (Arabic digits too): 0 when empty, null when it is not an amount. */
const amountOf = (text: string) => (text.trim() ? halalasOf(text.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))) : 0)

/** The words of a refusal of the ledger, or "save failed". */
function useRefusal() {
  const { t, locale } = useLedgerLiveText(null)
  return (e: unknown): string => {
    if (!(e instanceof ApiError)) return t("live.saveFailed")
    const month = e.refused?.month ? periodText(e.refused.month, locale).month : ""
    switch (e.refused?.code ?? e.code) {
      case "month_closed":
        return t("dlg.view.closedErr", { month })
      case "month_not_over":
        return t("live.notOver", { month })
      case "earlier_open":
        return t("live.closeEarlier", { month })
      case "entries_wait":
        return t("live.closeBlocked", { month, n: e.refused?.count ?? 1 })
      case "not_reversible":
        return t("dlg.view.cantReverse")
      case "unknown_account":
      case "unknown_centre":
        return t("live.oldAccount")
      case "too_many_rows":
        return t("live.tooManyRows", { n: e.refused?.count ?? 0 })
      case "already_decided":
        return t("live.decided")
      case "own_entry":
        return t("dlg.view.self")
      case "forbidden":
        return t("dlg.view.notAllowed")
      default:
        return t("live.saveFailed")
    }
  }
}

/* ================================================================== Export ledger */

type Scope = "this" | "range" | "all"

/** Export ledger: account(s) · period · page · format · language. A print is drawn here from the server's rows; a CSV is made by the queue. */
export function ExportLive({ chart, account, period: initial, months, onOpenChange }: Close & { chart: ApiTreasuryLedgerChart; account: string; period: string; months: ApiTreasuryLedgerMonth[] }) {
  const { t: tl, locale, ar: rtl, account: nameOf, accountLine } = useLedgerLiveText(chart)
  const tc = useTranslations("common.availability")
  const tt = useTranslations("treasury.live")
  const t = (k: string, v?: Record<string, string | number>) => tl(`dlg.export.${k}` as "dlg.export.title", v)
  const refusal = useRefusal()
  const { branch } = useSessionUser()
  const [scope, setScope] = React.useState<Scope>("this")
  const [from, setFrom] = React.useState(account)
  const [to, setTo] = React.useState(account)
  const [period, setPeriod] = React.useState(initial)
  const [format, setFormat] = React.useState<"pdf" | "csv">("pdf")
  const [lang, setLang] = React.useState<ApiTreasuryLedgerLang>("ar")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  /** The entries of the account in the picked month. */
  const [entries, setEntries] = React.useState<{ period: string; n: number } | null>(null)
  React.useEffect(() => {
    const c = new AbortController()
    getTreasuryLedger({ account, period, filter: "all", search: "" }, null, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setEntries({ period, n: res.meta.figures.entries })
      },
      () => undefined
    )
    return () => c.abort()
  }, [account, period])

  const p = periodText(period, locale)
  const rangeBad = scope === "range" && from > to
  const codes = chart.accounts.filter((a) => a.active).map((a) => a.code)
  const accounts = scope === "this" ? [account] : scope === "all" ? codes : codes.filter((c) => c >= from && c <= to)
  const options = codes.map((c) => ({ value: c, label: accountLine(c) }))
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setError(null)
  }

  const run = async () => {
    if (busy || rangeBad || !accounts.length) return
    setBusy(true)
    setError(null)
    try {
      const { data } = await exportTreasuryLedger({ accounts, period, format, language: lang })
      let n = data.rows ?? 0
      if (data.print) {
        const base = `general-ledger-${accounts.length === 1 ? accounts[0] : scope === "all" ? "all" : `${accounts[0]}-${accounts[accounts.length - 1]}`}-${period}`
        const { ledgerPdfLive } = await import("./print-live")
        const { files, pages } = await ledgerPdfLive(period, lang === "both" ? ["ar", "en"] : [lang], { chart, print: data.print, code: data.code, branch })
        for (const f of files) saveBlob(f.blob, `${base}-${f.lang}.pdf`)
        n = pages
      }
      toast.success(tl("toast.exported"), { description: tl(data.print ? "toast.exportedPdf" : "toast.exportedCsv", { n, count: String(n) }) })
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof ApiError && e.refused ? refusal(e) : tt("exportFailed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="export"
      title={t("title")}
      description={<span dir={rtl ? "rtl" : undefined}>{t("sub", { code: account, name: nameOf(account), n: entries?.period === period ? entries.n : "…" })}</span>}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="tr-ex-run" onClick={run} loading={busy} disabled={rangeBad || !accounts.length}>
          {t("export")}
        </Button>
      }
    >
      <Field label={t("accounts")}>
        {() => (
          <div data-flow="tr-ex-scope">
            <Segmented aria-label={t("accounts")} value={scope} onValueChange={change(setScope)} className="w-full *:flex-1" options={(["this", "range", "all"] as Scope[]).map((s) => ({ value: s, label: t(`scope.${s}`) }))} />
          </div>
        )}
      </Field>
      {scope === "range" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("from")}>{(c) => <Combobox {...c} options={options} value={from} onChange={change(setFrom)} placeholder={t("from")} searchPlaceholder={tl("findAccountSearch")} emptyText={tl("noAccount")} className="w-full" />}</Field>
          <Field label={t("to")} error={rangeBad ? t("rangeErr") : undefined}>
            {(c) => <Combobox {...c} options={options} value={to} onChange={change(setTo)} placeholder={t("to")} searchPlaceholder={tl("findAccountSearch")} emptyText={tl("noAccount")} className="w-full" />}
          </Field>
        </div>
      )}
      <div data-flow="tr-ex-period">
        <KvRows
          boxed
          rows={[
            [t("periodKv"), <span key="p" dir={rtl ? "rtl" : undefined}>{t("periodValue", { month: p.month, last: p.last, gmonth: p.gMonth })}</span>],
            [t("hijri"), p.hSpan],
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("periodField")}>
          {(c) => (
            <Select value={period} onValueChange={change(setPeriod)}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map((x) => (
                  <SelectItem key={x.month} value={x.month}>
                    {periodText(x.month, locale).month}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("page")}>
          <Input value={t("landscape")} readOnly aria-readonly />
        </Field>
      </div>
      <div data-flow="tr-ex-format">
        <Field label={t("format")}>
          {(c) => (
            <Select value={format} onValueChange={(v) => change(setFormat)(v === "csv" ? "csv" : "pdf")}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pdf">{t("formats.pdf")}</SelectItem>
                <SelectItem value="xlsx" disabled>
                  {`${t("formats.xlsx")} · ${tc("notAvailable")}`}
                </SelectItem>
                <SelectItem value="csv">{t("formats.csv")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div data-flow="tr-ex-lang">
        <Field label={t("language")}>
          {(c) => (
            <Select value={lang} onValueChange={(v) => change(setLang)(v === "en" || v === "both" ? v : "ar")}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["ar", "en", "both"] as const).map((l) => (
                  <SelectItem key={l} value={l}>
                    {t(`langs.${l}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {error ? <Note tone="destructive">{error}</Note> : <Note>{t(`note.${format}`)}</Note>}
    </ResponsiveDialog>
  )
}

/* ================================================================== New journal entry */

type Line = { account: string; cc: string; debit: string; credit: string }
const TYPES: ApiTreasuryLedgerManualType[] = ["adjustment", "opening", "accrual", "correction"]
const EMPTY: Line = { account: "", cc: "", debit: "", credit: "" }

/** New journal entry (manual): date · type · description · lines with + Add line; only balanced entries go for approval. */
export function NewEntryLive({ chart, onOpenChange, onSaved }: Close & { chart: ApiTreasuryLedgerChart; onSaved: () => void }) {
  const { t: tl, locale, ar: rtl, account: nameOf, centre } = useLedgerLiveText(chart)
  const t = (k: string, v?: Record<string, string | number>) => tl(`dlg.new.${k}` as "dlg.new.title", v)
  const refusal = useRefusal()
  const saveKey = useSaveKey()
  const [date, setDate] = React.useState(riyadhToday)
  const [type, setType] = React.useState<ApiTreasuryLedgerManualType>("adjustment")
  const [desc, setDesc] = React.useState("")
  const [lines, setLines] = React.useState<Line[]>([EMPTY, EMPTY])
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const d = lines.reduce((n, l) => n + (amountOf(l.debit) ?? 0), 0)
  const c = lines.reduce((n, l) => n + (amountOf(l.credit) ?? 0), 0)
  const balanced = d > 0 && d === c
  const set = (i: number, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
    setError(null)
  }
  const options = chart.accounts.filter((a) => a.active).map((a) => ({ value: a.code, label: rtl ? `${nameOf(a.code, true)} · ${a.code}` : `${a.code} · ${nameOf(a.code, true)}` }))
  const centres = chart.centres.filter((x) => x.active)

  /** What the server found in a line or a field that this dialog let through. */
  const fieldText = (errors: Record<string, string[]>) => {
    const all = Object.entries(errors)
    if (all.some(([k]) => k === "date")) return t("err.date")
    if (all.some(([, v]) => v.includes("both_sides"))) return t("err.bothSides")
    if (all.some(([, v]) => v.includes("zero"))) return t("err.zero")
    if (all.some(([, v]) => v.includes("unbalanced"))) return t("err.unbalanced")
    return tl("live.tooLong")
  }
  const send = () => {
    if (busy) return
    if (!date) return setError(t("err.date"))
    const used = lines.filter((l) => l.account || l.debit.trim() || l.credit.trim())
    if (used.length < 2) return setError(t("err.empty"))
    if (used.some((l) => !l.account)) return setError(t("err.account"))
    const parsed = used.map((l) => ({ account_code: l.account, cost_centre: l.cc || null, debit: amountOf(l.debit), credit: amountOf(l.credit) }))
    const ready = parsed.flatMap((l) => (l.debit !== null && l.credit !== null && l.debit + l.credit > 0 ? [{ ...l, debit: l.debit, credit: l.credit }] : []))
    if (ready.length < parsed.length) return setError(t("err.zero"))
    if (ready.some((l) => l.debit > 0 && l.credit > 0)) return setError(t("err.bothSides"))
    if (!balanced) return setError(t("err.unbalanced"))
    if (!desc.trim()) return setError(t("err.description"))
    const body = { date, type, description: desc.trim(), lines: ready }
    setBusy(true)
    sendTreasuryLedgerEntry({ ...body, save_key: saveKey(JSON.stringify(body)) }).then(
      ({ data }) => {
        toast.success(tl("toast.sent"), { description: tl("toast.sentSub", { id: data.no }) })
        onSaved()
        onOpenChange(false)
      },
      (e) => {
        setBusy(false)
        if (e instanceof ApiError && e.refused?.code === "month_closed") return setError(t("err.closed", { month: periodText(date.slice(0, 7), locale).month }))
        setError(e instanceof ApiError && !e.refused && e.fieldErrors ? fieldText(e.fieldErrors) : refusal(e))
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="note-2"
      title={t("title")}
      description={<span dir={rtl ? "rtl" : undefined}>{tl("live.newSub")}</span>}
      width="sm:max-w-160"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tl("dlg.export.cancel")}
        </Button>
      }
      primary={
        <Button data-flow="tr-je-send" onClick={send} loading={busy}>
          {t("send")}
        </Button>
      }
    >
      <div data-flow="tr-je-when" className="grid gap-3 sm:grid-cols-2">
        <Field label={t("date")} required>
          {(f) => (
            <DatePicker
              {...f}
              value={toDate(date)}
              onChange={(x) => {
                setDate(fromDate(x))
                setError(null)
              }}
              placeholder={t("datePh")}
              max={toDate(riyadhToday())}
              className="w-full"
            />
          )}
        </Field>
        <Field label={t("type")}>
          {(f) => (
            <Select value={type} onValueChange={(v) => setType(TYPES.find((x) => x === v) ?? "adjustment")}>
              <SelectTrigger {...f} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {t(`types.${x}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("desc")} required>
        <Input
          data-flow="tr-je-desc"
          value={desc}
          maxLength={240}
          onChange={(e) => {
            setDesc(e.target.value)
            setError(null)
          }}
          dir="auto"
        />
      </Field>
      <fieldset data-flow="tr-je-lines" className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium text-foreground">{t("lines")}</legend>
        <div className="hidden grid-cols-[minmax(0,1fr)_120px_96px_96px_36px] gap-2 text-xs text-muted-foreground sm:grid">
          <span>{t("account")}</span>
          <span>{t("cc")}</span>
          <span>{t("debit")}</span>
          <span>{t("credit")}</span>
          <span />
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-[minmax(0,1fr)_120px_96px_96px_36px] sm:rounded-none sm:border-0 sm:p-0">
            <Combobox
              options={options}
              value={l.account || undefined}
              onChange={(v) => set(i, { account: v })}
              placeholder={t("accountPh")}
              searchPlaceholder={tl("findAccountSearch")}
              emptyText={tl("noAccount")}
              className="col-span-2 w-full sm:col-span-1"
              aria-label={`${t("account")} ${i + 1}`}
            />
            <Select value={l.cc || "none"} onValueChange={(v) => set(i, { cc: v === "none" ? "" : v })}>
              <SelectTrigger className="col-span-2 w-full sm:col-span-1" aria-label={`${t("cc")} ${i + 1}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("noCc")}</SelectItem>
                {centres.map((x) => (
                  <SelectItem key={x.code} value={x.code}>
                    {centre(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input inputMode="decimal" dir="ltr" maxLength={14} className="text-end tabular-nums" value={l.debit} onChange={(e) => set(i, { debit: e.target.value, credit: e.target.value ? "" : l.credit })} placeholder="0.00" aria-label={`${t("debit")} ${i + 1}`} />
            <Input inputMode="decimal" dir="ltr" maxLength={14} className="text-end tabular-nums" value={l.credit} onChange={(e) => set(i, { credit: e.target.value, debit: e.target.value ? "" : l.debit })} placeholder="0.00" aria-label={`${t("credit")} ${i + 1}`} />
            <Button variant="outline" size="icon" className="col-span-2 w-full sm:col-span-1 sm:w-9" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} disabled={lines.length <= 2} aria-label={t("remove")}>
              <Icon name="trash" size={16} />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" className="w-fit" onClick={() => setLines((ls) => [...ls, EMPTY])} disabled={lines.length >= 50}>
          <Icon name="add" size={16} />
          {t("addLine")}
        </Button>
      </fieldset>
      <div data-flow="tr-je-balance">
        {error ? (
          <Note tone="destructive">{error}</Note>
        ) : (
          <Note tone={balanced ? "info" : "warning"}>
            <span dir={rtl ? "rtl" : undefined}>{balanced ? t("balanced", { d: money(d), c: money(c) }) : t("unbalanced", { d: money(d), c: money(c) })}</span>
          </Note>
        )}
      </div>
    </ResponsiveDialog>
  )
}

/* ================================================================== View journal entry */

/** A journal entry: its lines, who posted it and when; Print entry, Reverse entry (reason required); a waiting one is approved or rejected here. */
export function EntryLive({ id, no, chart, onOpenChange, onChanged }: Close & { id: number; no: string; chart: ApiTreasuryLedgerChart | null; onChanged: () => void }) {
  const { t: tl, locale, ar: rtl, dates, who, poster, account: nameOf } = useLedgerLiveText(chart)
  const tt = useTranslations("treasury.live")
  const t = (k: string, v?: Record<string, string | number>) => tl(`dlg.view.${k}` as "dlg.view.title", v)
  const refusal = useRefusal()
  const { branch } = useSessionUser()
  const [e, setEntry] = React.useState<ApiTreasuryLedgerEntry | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"print" | "reverse" | "approve" | "reject" | null>(null)
  React.useEffect(() => {
    const c = new AbortController()
    getTreasuryLedgerEntry(id, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setEntry(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [id, tick])

  const closeButton = (
    <Button variant="outline" onClick={() => onOpenChange(false)}>
      {t("close")}
    </Button>
  )
  if (!e)
    return (
      <ResponsiveDialog open onOpenChange={onOpenChange} icon="document-text" title={t("title", { id: no })} width={WIDTH} secondary={closeButton}>
        {failed ? (
          <EmptyState
            icon="document-text"
            title={tl("live.entryError")}
            description={tt("errorText")}
            className="py-8"
            actions={
              <Button variant="outline" onClick={() => setTick((n) => n + 1)}>
                {tt("retry")}
              </Button>
            }
          />
        ) : (
          <div role="status" aria-busy className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        )}
      </ResponsiveDialog>
    )

  const pending = e.status === "pending"
  const decides = pending && e.can_decide
  const asksReason = decides || e.can_reverse
  const status = tl(`print.status.${e.status}`)
  const day = (iso: string) => `${dates.dayMonth(iso)} ${dates.year(iso)}`
  const rows: [React.ReactNode, React.ReactNode][] = e.lines.map((l, i) => [
    l.debit ? t("debit") : t("credit"),
    <span key={i} dir={rtl ? "rtl" : undefined}>
      {t("line", { code: l.account_code, name: nameOf(l.account_code, true), amount: money(l.debit || l.credit) })}
    </span>,
  ])
  if (pending || !e.posted_at) rows.push([t("createdBy"), who(e.by)])
  else rows.push([t("postedBy"), t("postedAt", { name: poster(e), time: clock(e.posted_at) })])
  if (e.reversal_of) rows.push([t("reverses"), <bdi key="r">{e.reversal_of}</bdi>])
  if (e.reversed_by) rows.push([t("reversedBy"), <bdi key="rb">{e.reversed_by}</bdi>])
  if (e.reason) rows.push([t("reasonGiven"), <span key="why" dir="auto">{e.reason}</span>])
  if (e.late_from) rows.push([t("late"), tl("live.late", { date: day(e.late_from) })])

  const act = (kind: "reverse" | "approve" | "reject", call: () => Promise<{ data: ApiTreasuryLedgerEntry }>, said: (after: ApiTreasuryLedgerEntry) => void) => {
    if (busy) return
    setBusy(kind)
    setError(null)
    call().then(
      ({ data }) => {
        said(data)
        onChanged()
        onOpenChange(false)
      },
      (x) => {
        setBusy(null)
        setError(refusal(x))
        if (x instanceof ApiError && x.status === 409) onChanged()
      }
    )
  }
  const reverse = () => {
    setTried(true)
    if (!reason.trim()) return
    act(
      "reverse",
      () => reverseTreasuryLedgerEntry(e.id, reason.trim()),
      (x) => toast.success(tl("toast.reversed"), { description: tl("toast.reversedSub", { rid: x.reversed_by ?? "", id: e.no }) })
    )
  }
  const approve = () =>
    act(
      "approve",
      () => approveTreasuryLedgerEntry(e.id),
      () => toast.success(tl("toast.approved"), { description: tl("toast.approvedSub", { id: e.no }) })
    )
  const reject = () => {
    setTried(true)
    if (!reason.trim()) return
    act(
      "reject",
      () => rejectTreasuryLedgerEntry(e.id, reason.trim()),
      () => toast.success(tl("toast.rejected"), { description: tl("toast.rejectedSub", { id: e.no, name: who(e.by) }) })
    )
  }
  const print = async () => {
    if (busy || !chart) return
    setBusy("print")
    setError(null)
    try {
      const { data } = await exportTreasuryLedger({ entry_id: e.id, language: locale })
      if (!data.print) throw new Error("no print")
      const { entryPdfLive } = await import("./print-live")
      saveBlob(await entryPdfLive(e, locale, poster(e), { chart, print: data.print, code: data.code, branch }), `journal-entry-${e.no}.pdf`)
      toast.success(tl("toast.printed"), { description: tl("toast.printedSub", { id: e.no }) })
    } catch {
      setError(tl("live.printFailed"))
    } finally {
      setBusy(null)
    }
  }
  const canPrint = !pending && treasuryCan("export") && chart !== null

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="document-text"
      title={t("title", { id: e.no })}
      description={<span dir={rtl ? "rtl" : undefined}>{e.ref ? t("sub", { status, date: day(e.date), source: e.ref }) : t("subManual", { status, date: day(e.date) })}</span>}
      width={WIDTH}
      secondary={
        decides ? (
          <Button variant="outline" onClick={reject} loading={busy === "reject"} disabled={busy === "approve"}>
            {t("reject")}
          </Button>
        ) : e.can_reverse ? (
          <Button variant="outline" onClick={reverse} loading={busy === "reverse"} disabled={busy === "print"}>
            {t("reverse")}
          </Button>
        ) : (
          closeButton
        )
      }
      primary={
        decides ? (
          <Button onClick={approve} loading={busy === "approve"} disabled={busy === "reject"}>
            {t("approve")}
          </Button>
        ) : canPrint ? (
          <Button onClick={print} loading={busy === "print"} disabled={busy === "reverse"}>
            {t("print")}
          </Button>
        ) : undefined
      }
    >
      <KvRows boxed rows={rows} />
      {asksReason && (
        <Field label={decides ? t("rejectReason") : t("reason")} error={tried && !reason.trim() ? (decides ? t("rejectErr") : t("reasonErr")) : undefined}>
          <Input
            value={reason}
            maxLength={240}
            onChange={(x) => {
              setReason(x.target.value)
              setError(null)
            }}
            placeholder={decides ? t("rejectPh") : t("reasonPh")}
            dir="auto"
          />
        </Field>
      )}
      {error ? (
        <Note tone="destructive">{error}</Note>
      ) : pending ? (
        <Note>{e.mine && holdsPermission("treasury.ledger.approve") ? t("self") : t("pendingNote")}</Note>
      ) : e.reversed_by ? (
        <Note>{t("reversedNote", { id: e.reversed_by })}</Note>
      ) : null}
    </ResponsiveDialog>
  )
}

/* ================================================================== Verify a printed copy */

/** Verify a printed copy: the code on the page → the kept export (accounts, period, who, when) and whether the entries still match. */
export function VerifyLive({ chart, onOpenChange }: Close & { chart: ApiTreasuryLedgerChart | null }) {
  const { t: tl, locale, ar: rtl, dates, who, accountTitle } = useLedgerLiveText(chart)
  const t = (k: string) => tl(`dlg.verify.${k}` as "dlg.verify.title")
  const [code, setCode] = React.useState("")
  const [result, setResult] = React.useState<{ x: ApiTreasuryLedgerVerified | null } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const check = () => {
    if (busy || !code.trim()) return
    setBusy(true)
    setFailed(false)
    verifyTreasuryLedgerExport(code.trim()).then(
      ({ data }) => {
        setBusy(false)
        setResult({ x: data })
      },
      () => {
        setBusy(false)
        setFailed(true)
      }
    )
  }
  const x = result?.x
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="shield-tick"
      title={t("title")}
      description={t("sub")}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tl("dlg.view.close")}
        </Button>
      }
      primary={
        <Button onClick={check} loading={busy} disabled={!code.trim()}>
          {t("check")}
        </Button>
      }
    >
      <Field label={t("code")}>
        <Input
          value={code}
          maxLength={30}
          readOnly={busy}
          onChange={(e) => {
            setCode(e.target.value)
            setResult(null)
            setFailed(false)
          }}
          onKeyDown={(e) => e.key === "Enter" && check()}
          placeholder="LG-7K4-Q2M"
          dir="ltr"
          className={cn("uppercase tabular-nums", rtl && "text-end")}
        />
      </Field>
      {failed && <Note tone="destructive">{tl("live.verifyFailed")}</Note>}
      {result && !x && <Note tone="destructive">{t("none")}</Note>}
      {x && (
        <>
          <Note tone={x.matches ? "info" : "warning"} icon={x.matches ? "tick-circle" : undefined}>
            {x.matches ? t("ok") : t("changed")}
          </Note>
          <KvRows
            boxed
            rows={[
              [t("accounts"), <span key="a" dir={rtl ? "rtl" : undefined}>{x.accounts.map((a) => accountTitle(a)).join(rtl ? "، " : ", ")}</span>],
              [t("period"), `${periodText(x.month, locale).month} · ${periodText(x.month, locale).hSpan}`],
              [t("format"), x.format.toUpperCase()],
              [t("by"), who(x.by)],
              [t("at"), `${dates.dayMonth(x.at)} ${dates.year(x.at)} · ${clock(x.at)}`],
            ]}
          />
        </>
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== Close a month */

/** Close a month: nothing posts into it afterwards; late documents go to the next open month. */
export function ClosePeriodLive({ period, onOpenChange, onClosed }: Close & { period: string; onClosed: () => void }) {
  const { t, locale } = useLedgerLiveText(null)
  const refusal = useRefusal()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const p = periodText(period, locale)
  const confirm = () => {
    if (busy) return
    setBusy(true)
    setError(null)
    closeTreasuryLedgerMonth(period).then(
      () => {
        toast.success(t("toast.closed", { month: p.month }), { description: t("toast.closedSub") })
        onClosed()
        onOpenChange(false)
      },
      (e) => {
        setBusy(false)
        const already = e instanceof ApiError && e.refused?.code === "already_closed"
        setError(already ? t("live.alreadyClosed", { month: p.month }) : refusal(e))
        if (already) onClosed()
      }
    )
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="lock"
      title={t("dlg.close.title", { month: p.month })}
      description={t("dlg.close.sub", { span: p.hSpan })}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("dlg.export.cancel")}
        </Button>
      }
      primary={
        <Button onClick={confirm} loading={busy}>
          {t("dlg.close.confirm")}
        </Button>
      }
    >
      <Note tone="warning">{t("dlg.close.note", { month: p.month })}</Note>
      {error && <Note tone="destructive">{error}</Note>}
    </ResponsiveDialog>
  )
}

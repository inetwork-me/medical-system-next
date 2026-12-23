"use client"

import * as React from "react"

import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TODAY } from "../data"
import { treasuryCan } from "../frame"
import { KvRows, Note } from "../parts"
import { ACCOUNTS, COST_CENTRES, accountName, type CostCentre } from "./accounts"
import { accountTitle, amount2, periodText } from "./format"
import { useLedgerText } from "./ledger-tab"
import { entryPdf, ledgerPdf, pagesOf } from "./print"
import { ledgerCsv, ledgerXlsx } from "./sheet"
import {
  accountLedger,
  approveEntry,
  closePeriod,
  currentUser,
  getEntries,
  personOf,
  r2,
  recordExport,
  rejectEntry,
  reverseEntry,
  sendManual,
  useAccountLedger,
  useEntry,
  useNextId,
  usePeriods,
  verifyCode,
  type VerifyResult,
} from "./store"
import type { ExportFormat, ManualType } from "./types"

/* v15.1 · Ledger overlays (Figma "Treasury · Ledger · Overlays"): desktop/tablet dialog, mobile sheet. Every confirm ends in
 * its toast; errors show on the fields and in a destructive strip, never as a toast. */

type Open = { open: boolean; onOpenChange: (open: boolean) => void }
const WIDTH = "sm:max-w-140"
const toDate = (iso: string) => (iso ? new Date(`${iso}T12:00`) : undefined)
const fromDate = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")
const parseAmount = (s: string) => {
  const v = s.trim().replace(/,/g, "").replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
  if (!v) return 0
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}
const POSTING = ACCOUNTS.filter((a) => a.isPosting && a.active)

/* ================================================================== Export ledger */

type Scope = "this" | "range" | "all"
type Lang = "ar" | "en" | "both"

/** Export ledger: account(s) · period · page · format (PDF formal print by default) · language. */
export function ExportDialog({ open, onOpenChange, account, period: initial }: Open & { account: string; period: string }) {
  const { t: tl, locale, ar } = useLedgerText()
  const t = (k: string, v?: Record<string, string | number>) => tl(`dlg.export.${k}` as "dlg.export.title", v)
  const periods = usePeriods()
  const [scope, setScope] = React.useState<Scope>("this")
  const [from, setFrom] = React.useState(account)
  const [to, setTo] = React.useState(account)
  const [period, setPeriod] = React.useState(initial)
  const [format, setFormat] = React.useState<ExportFormat>("pdf")
  const [lang, setLang] = React.useState<Lang>("ar")
  const [busy, setBusy] = React.useState(false)
  const ledger = useAccountLedger(account, period)
  const p = periodText(period, locale)
  const rangeBad = scope === "range" && from > to
  const accounts = scope === "this" ? [account] : scope === "all" ? POSTING.map((a) => a.code) : POSTING.map((a) => a.code).filter((c) => c >= from && c <= to)
  const options = POSTING.map((a) => ({ value: a.code, label: ar ? `${accountName(a.code, "ar")} · ${a.code}` : `${a.code} · ${accountName(a.code, "en")}` }))

  const run = async () => {
    if (rangeBad || !accounts.length) return
    setBusy(true)
    try {
      const list = getEntries()
      const ledgers = accounts.map((a) => accountLedger(list, a, period))
      const langs: ("ar" | "en")[] = lang === "both" ? ["ar", "en"] : [lang]
      const pages = ledgers.reduce((n, l) => n + pagesOf(l), 0)
      const x = recordExport({ accounts, period, format, language: lang, pages: format === "pdf" ? pages : undefined })
      const preparedBy = personOf(currentUser()).name
      const base = `general-ledger-${accounts.length === 1 ? accounts[0] : scope === "all" ? "all" : `${accounts[0]}-${accounts[accounts.length - 1]}`}-${period}`
      let rows = 0
      for (const l of langs) {
        if (format === "pdf") saveBlob((await ledgerPdf(ledgers, { lang: l, code: x.code, preparedBy })).blob, `${base}-${l}.pdf`)
        else if (format === "xlsx") saveBlob(ledgerXlsx(ledgers, l), `${base}-${l}.xlsx`)
        else {
          const c = ledgerCsv(ledgers, l)
          rows = c.rows
          saveBlob(c.blob, `${base}-${l}.csv`)
        }
      }
      const n = format === "pdf" ? pages : format === "xlsx" ? ledgers.length : rows
      const key = format === "pdf" ? "toast.exportedPdf" : format === "xlsx" ? "toast.exportedXlsx" : "toast.exportedCsv"
      toast.success(tl("toast.exported"), { description: tl(key as "toast.exportedPdf", { n, count: String(n) }) })
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }

  const select = <T extends string>(value: T, set: (v: T) => void, items: [T, string][]) =>
    function Sel(c: { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) {
      return (
        <Select value={value} onValueChange={(v) => set(v as T)}>
          <SelectTrigger {...c} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map(([v, label]) => (
              <SelectItem key={v} value={v}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="export"
      title={t("title")}
      description={<span dir={ar ? "rtl" : undefined}>{t("sub", { code: account, name: accountName(account, locale), n: ledger.rows.length })}</span>}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="tr-ex-run" onClick={run} disabled={busy || rangeBad}>
          {t("export")}
        </Button>
      }
    >
      <Field label={t("accounts")}>
        {() => (
          <div data-flow="tr-ex-scope">
          <Segmented
            aria-label={t("accounts")}
            value={scope}
            onValueChange={setScope}
            className="w-full *:flex-1"
            options={(["this", "range", "all"] as Scope[]).map((s) => ({ value: s, label: t(`scope.${s}`) }))}
          />
          </div>
        )}
      </Field>
      {scope === "range" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("from")}>{(c) => <Combobox {...c} options={options} value={from} onChange={setFrom} placeholder={t("from")} searchPlaceholder={tl("findAccountSearch")} emptyText={tl("noAccount")} className="w-full" />}</Field>
          <Field label={t("to")} error={rangeBad ? t("rangeErr") : undefined}>
            {(c) => <Combobox {...c} options={options} value={to} onChange={setTo} placeholder={t("to")} searchPlaceholder={tl("findAccountSearch")} emptyText={tl("noAccount")} className="w-full" />}
          </Field>
        </div>
      )}
      <div data-flow="tr-ex-period">
      <KvRows
        boxed
        rows={[
          [t("periodKv"), <span key="p" dir={ar ? "rtl" : undefined}>{t("periodValue", { month: p.month, last: p.last, gmonth: p.gMonth })}</span>],
          [t("hijri"), p.hSpan],
        ]}
      />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("periodField")}>{select(period, setPeriod, periods.map((x) => [x.month, periodText(x.month, locale).month]))}</Field>
        <Field label={t("page")}>
          <Input value={t("landscape")} readOnly aria-readonly />
        </Field>
      </div>
      <div data-flow="tr-ex-format">
      <Field label={t("format")}>{select(format, setFormat, (["pdf", "xlsx", "csv"] as ExportFormat[]).map((f) => [f, t(`formats.${f}`)]))}</Field>
      </div>
      <div data-flow="tr-ex-lang">
      <Field label={t("language")}>{select(lang, setLang, (["ar", "en", "both"] as Lang[]).map((l) => [l, t(`langs.${l}`)]))}</Field>
      </div>
      <Note>{t(`note.${format}`)}</Note>
    </ResponsiveDialog>
  )
}

/* ================================================================== New journal entry */

type Line = { account: string; cc: CostCentre | ""; debit: string; credit: string }
const TYPES: ManualType[] = ["adjustment", "opening", "accrual", "correction"]

/** New journal entry (manual): date · type · description · lines with + Add line; only balanced entries go for approval. */
export function NewEntryDialog({ open, onOpenChange }: Open) {
  const { t: tl, locale, ar } = useLedgerText()
  const t = (k: string, v?: Record<string, string | number>) => tl(`dlg.new.${k}` as "dlg.new.title", v)
  const [date, setDate] = React.useState("2026-11-30")
  const [type, setType] = React.useState<ManualType>("adjustment")
  const [desc, setDesc] = React.useState(() => t("descDefault"))
  const [lines, setLines] = React.useState<Line[]>([
    { account: "1101", cc: "treasury", debit: "500.00", credit: "" },
    { account: "1131", cc: "home", debit: "", credit: "500.00" },
  ])
  const [error, setError] = React.useState<string | null>(null)
  const nextId = useNextId(date || TODAY)
  const d = r2(lines.reduce((n, l) => n + (parseAmount(l.debit) || 0), 0))
  const c = r2(lines.reduce((n, l) => n + (parseAmount(l.credit) || 0), 0))
  const balanced = d > 0 && d === c
  const set = (i: number, patch: Partial<Line>) => (setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))), setError(null))
  const options = POSTING.map((a) => ({ value: a.code, label: ar ? `${accountName(a.code, "ar", true)} · ${a.code}` : `${a.code} · ${accountName(a.code, "en", true)}` }))
  const ccName = (k: CostCentre) => COST_CENTRES[k][ar ? "ar" : "en"]

  const send = () => {
    if (!date) return setError(t("err.date"))
    const parsed = lines.map((l) => ({ accountCode: l.account, costCentre: l.cc || undefined, debit: parseAmount(l.debit), credit: parseAmount(l.credit) }))
    if (parsed.some((l) => Number.isNaN(l.debit) || Number.isNaN(l.credit))) return setError(t("err.zero"))
    const r = sendManual({ date, type, description: desc, lines: parsed })
    if (!r.ok) return setError(r.error === "closed" ? t("err.closed", { month: periodText(date.slice(0, 7), locale).month }) : t(`err.${r.error}`))
    toast.success(tl("toast.sent"), { description: tl("toast.sentSub", { id: r.id }) })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="note-2"
      title={t("title")}
      description={<span dir={ar ? "rtl" : undefined}>{t("sub", { id: nextId })}</span>}
      width="sm:max-w-160"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tl("dlg.export.cancel")}
        </Button>
      }
      primary={
        <Button data-flow="tr-je-send" onClick={send}>
          {t("send")}
        </Button>
      }
    >
      <div data-flow="tr-je-when" className="grid gap-3 sm:grid-cols-2">
        <Field label={t("date")} required>
          {(f) => <DatePicker {...f} value={toDate(date)} onChange={(x) => (setDate(fromDate(x)), setError(null))} placeholder={t("datePh")} max={toDate(TODAY)} className="w-full" />}
        </Field>
        <Field label={t("type")}>
          {(f) => (
            <Select value={type} onValueChange={(v) => setType(v as ManualType)}>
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
        <Input data-flow="tr-je-desc" value={desc} onChange={(e) => (setDesc(e.target.value), setError(null))} dir="auto" />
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
            <Select value={l.cc || "none"} onValueChange={(v) => set(i, { cc: v === "none" ? "" : (v as CostCentre) })}>
              <SelectTrigger className="col-span-2 w-full sm:col-span-1" aria-label={`${t("cc")} ${i + 1}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("noCc")}</SelectItem>
                {(Object.keys(COST_CENTRES) as CostCentre[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {ccName(k)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input inputMode="decimal" dir="ltr" className="text-end tabular-nums" value={l.debit} onChange={(e) => set(i, { debit: e.target.value, credit: e.target.value ? "" : l.credit })} placeholder="0.00" aria-label={`${t("debit")} ${i + 1}`} />
            <Input inputMode="decimal" dir="ltr" className="text-end tabular-nums" value={l.credit} onChange={(e) => set(i, { credit: e.target.value, debit: e.target.value ? "" : l.debit })} placeholder="0.00" aria-label={`${t("credit")} ${i + 1}`} />
            <Button variant="outline" size="icon" className="col-span-2 w-full sm:col-span-1 sm:w-9" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} disabled={lines.length <= 2} aria-label={t("remove")}>
              <Icon name="trash" size={16} />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" className="w-fit" onClick={() => setLines((ls) => [...ls, { account: "", cc: "", debit: "", credit: "" }])}>
          <Icon name="add" size={16} />
          {t("addLine")}
        </Button>
      </fieldset>
      <div data-flow="tr-je-balance">
        {error ? (
          <Note tone="destructive">{error}</Note>
        ) : (
          <Note tone={balanced ? "info" : "warning"}>
            <span dir={ar ? "rtl" : undefined}>{balanced ? t("balanced", { d: amount2(d), c: amount2(c) }) : t("unbalanced", { d: amount2(d), c: amount2(c) })}</span>
          </Note>
        )}
      </div>
    </ResponsiveDialog>
  )
}

/* ================================================================== View journal entry */

/** A journal entry: its lines, who posted it and when; Print entry, Reverse entry (reason required); pending ones are approved here. */
export function EntryDialog({ id, open, onOpenChange }: Open & { id: string }) {
  const { t: tl, locale, ar, dates, name } = useLedgerText()
  const t = (k: string, v?: Record<string, string | number>) => tl(`dlg.view.${k}` as "dlg.view.title", v)
  const e = useEntry(id)
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  if (!e) return null
  const lang = ar ? "ar" : "en"
  const status = tl(`print.status.${e.status}` as "print.status.posted")
  const day = `${dates.dayMonth(e.date)} ${dates.year(e.date)}`
  const pending = e.status === "pending"
  const canReverse = e.status === "posted" && e.source.type !== "reversal"
  const lineText = (code: string, amount: number) => t("line", { code, name: accountName(code, locale, true), amount: amount2(amount) })
  const rows: [React.ReactNode, React.ReactNode][] = [
    ...e.lines.map((l): [React.ReactNode, React.ReactNode] => [l.debit ? t("debit") : t("credit"), <span key={l.accountCode} dir={ar ? "rtl" : undefined}>{lineText(l.accountCode, l.debit || l.credit)}</span>]),
  ]
  if (pending) rows.push([t("createdBy"), name(e.createdBy)])
  else rows.push([t("postedBy"), t("postedAt", { name: name(e.approvedBy ?? e.createdBy), time: e.postedAt?.slice(11) ?? "" })])
  if (e.reversalOf) rows.push([t("reverses"), <bdi key="r">{e.reversalOf}</bdi>])
  if (e.reversedBy) rows.push([t("reversedBy"), <bdi key="rb">{e.reversedBy}</bdi>])
  if (e.reason) rows.push([t("reasonGiven"), e.reason])
  if (e.lateNote) rows.push([t("late"), e.lateNote[lang]])

  const print = async () => {
    setBusy(true)
    try {
      saveBlob(await entryPdf(e, { lang, preparedBy: personOf(currentUser()).name }), `journal-entry-${e.id}.pdf`)
      toast.success(tl("toast.printed"), { description: tl("toast.printedSub", { id: e.id }) })
    } finally {
      setBusy(false)
    }
  }
  const reverse = () => {
    setTried(true)
    if (!reason.trim()) return
    const r = reverseEntry(e.id, reason)
    if (!r.ok) return setError(r.error === "closed" ? t("closedErr", { month: periodText(TODAY.slice(0, 7), locale).month }) : t("cantReverse"))
    toast.success(tl("toast.reversed"), { description: tl("toast.reversedSub", { rid: r.id, id: e.id }) })
    onOpenChange(false)
  }
  const approve = () => {
    if (!treasuryCan("approve")) return setError(t("notAllowed"))
    const r = approveEntry(e.id)
    if (r === "self") return setError(t("self"))
    if (r === "closed") return setError(t("closedErr", { month: periodText(e.period, locale).month }))
    if (r !== "ok") return
    toast.success(tl("toast.approved"), { description: tl("toast.approvedSub", { id: e.id }) })
    onOpenChange(false)
  }
  const reject = () => {
    setTried(true)
    if (!treasuryCan("approve")) return setError(t("notAllowed"))
    if (!reason.trim()) return
    rejectEntry(e.id, reason.trim())
    toast.success(tl("toast.rejected"), { description: tl("toast.rejectedSub", { id: e.id, name: name(e.createdBy) }) })
    onOpenChange(false)
  }
  const sub = e.source.id ? t("sub", { status, date: day, source: e.source.id }) : t("subManual", { status, date: day })

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="document-text"
      title={t("title", { id: e.id })}
      description={<span dir={ar ? "rtl" : undefined}>{sub}</span>}
      width={WIDTH}
      secondary={
        pending ? (
          <Button data-flow="tr-ev-reject" variant="outline" onClick={reject}>
            {t("reject")}
          </Button>
        ) : canReverse && treasuryCan("edit") ? (
          <Button data-flow="tr-ev-reverse" variant="outline" onClick={reverse}>
            {t("reverse")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        )
      }
      primary={
        pending ? (
          <Button data-flow="tr-ev-approve" onClick={approve}>
            {t("approve")}
          </Button>
        ) : (
          <Button data-flow="tr-ev-print" onClick={print} disabled={busy}>
            {t("print")}
          </Button>
        )
      }
    >
      <div data-flow="tr-ev-lines">
        <KvRows boxed rows={rows} />
      </div>
      {(pending || canReverse) && (
        <Field label={pending ? t("rejectReason") : t("reason")} error={tried && !reason.trim() ? (pending ? t("rejectErr") : t("reasonErr")) : undefined}>
          <Input data-flow="tr-ev-reason" value={reason} onChange={(x) => (setReason(x.target.value), setError(null))} placeholder={pending ? t("rejectPh") : t("reasonPh")} dir="auto" />
        </Field>
      )}
      {error ? <Note tone="destructive">{error}</Note> : pending ? <Note>{t("pendingNote")}</Note> : e.reversedBy ? <Note>{t("reversedNote", { id: e.reversedBy })}</Note> : null}
    </ResponsiveDialog>
  )
}

/* ================================================================== Verify a printed copy */

/** Verify a printed copy: the code on the page → the stored export (accounts, period, who, when) and whether it still matches. */
export function VerifyDialog({ open, onOpenChange }: Open) {
  const { t: tl, locale, ar, dates, name } = useLedgerText()
  const t = (k: string) => tl(`dlg.verify.${k}` as "dlg.verify.title")
  const [code, setCode] = React.useState("")
  const [result, setResult] = React.useState<VerifyResult | null>(null)
  const check = () => setResult(verifyCode(code))
  return (
    <ResponsiveDialog
      open={open}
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
        <Button data-flow="tr-vf-check" onClick={check} disabled={!code.trim()}>
          {t("check")}
        </Button>
      }
    >
      <Field label={t("code")}>
        <Input data-flow="tr-vf-code" value={code} onChange={(e) => (setCode(e.target.value), setResult(null))} onKeyDown={(e) => e.key === "Enter" && check()} placeholder="LG-7K4-Q2M" dir="ltr" className={cn("uppercase tabular-nums", ar && "text-end")} />
      </Field>
      {result && !result.found && <Note tone="destructive">{t("none")}</Note>}
      {result?.found && (
        <div data-flow="tr-vf-result" className="flex flex-col gap-4">
          <Note tone={result.matches ? "info" : "warning"} icon={result.matches ? "tick-circle" : undefined}>
            {result.matches ? t("ok") : t("changed")}
          </Note>
          <KvRows
            boxed
            rows={[
              [t("accounts"), <span key="a" dir={ar ? "rtl" : undefined}>{result.x.accounts.map((a) => accountTitle(a, locale)).join(ar ? "، " : ", ")}</span>],
              [t("period"), `${periodText(result.x.period, locale).month} · ${periodText(result.x.period, locale).hSpan}`],
              [t("format"), result.x.format.toUpperCase()],
              [t("by"), name(result.x.by)],
              [t("at"), `${dates.dayMonth(result.x.at.slice(0, 10))} ${dates.year(result.x.at.slice(0, 10))} · ${result.x.at.slice(11)}`],
            ]}
          />
        </div>
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== Close a month */

/** Close a month (finance manager): nothing posts into it afterwards; late documents go to the next open month. */
export function ClosePeriodDialog({ open, onOpenChange, period }: Open & { period: string }) {
  const { t: tl, locale } = useLedgerText()
  const p = periodText(period, locale)
  const confirm = () => {
    if (!closePeriod(period)) return onOpenChange(false)
    toast.success(tl("toast.closed", { month: p.month }), { description: tl("toast.closedSub") })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="lock"
      title={tl("dlg.close.title", { month: p.month })}
      description={tl("dlg.close.sub", { span: p.hSpan })}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tl("dlg.export.cancel")}
        </Button>
      }
      primary={
        <Button data-flow="tr-cl-confirm" onClick={confirm}>
          {tl("dlg.close.confirm")}
        </Button>
      }
    >
      <div data-flow="tr-cl-note">
        <Note tone="warning">{tl("dlg.close.note", { month: p.month })}</Note>
      </div>
    </ResponsiveDialog>
  )
}

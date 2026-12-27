"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useMediaQuery } from "@/hooks/use-media-query"
import { ApiError, receiveStockOrder, type ApiStockOrderPage, type ApiStockReceiptInput } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { CheckRow } from "./form-parts"
import { MobilePageBar, PURCHASING_HREF } from "./frame"
import { DeliveryCard, side, toCome, worth } from "./order-parts-live"
import { Card, KvRows, Latin, Note, TD, TH, ltr, num, orderNo } from "./parts"

type Line = ApiStockOrderPage["lines"][number]
/** One batch of a line, as typed. `id` only tells the rows apart on the screen. */
type Typed = { id: number; qty: string; batch: string; expiry?: Date }
type Problem = "tooMany" | "required" | "expired"
type RowProblems = { qty?: Problem; batch?: Problem; expiry?: Problem }

const EMPTY: Typed[] = [{ id: 0, qty: "", batch: "" }]
/** The day of a picked date, as it stands in the field. */
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const units = (r: Typed) => Number(r.qty || 0)
const total = (rows: Typed[]) => rows.reduce((n, r) => n + units(r), 0)

/** What is wrong with one row. "Fill this in" waits until the person tried to confirm; the other two show at once. */
function problems(r: Typed, i: number, rows: Typed[], line: Line, today: string, tried: boolean): RowProblems {
  const out: RowProblems = {}
  const n = units(r)
  if (i === rows.length - 1 && total(rows) > toCome(line)) out.qty = "tooMany"
  if (r.expiry && day(r.expiry) < today) out.expiry = "expired"
  if (tried) {
    if (n > 0 && !r.batch.trim()) out.batch = "required"
    if (n > 0 && !r.expiry) out.expiry = "required"
    if (n === 0 && r.qty === "" && (r.batch.trim() || r.expiry)) out.qty ??= "required"
  }
  return out
}
const bad = (p: RowProblems) => !!(p.qty || p.batch || p.expiry)

type LineProps = {
  line: Line
  rows: Typed[]
  today: string
  tried: boolean
  wide: boolean
  onRow: (line: number, row: number, patch: Partial<Typed>) => void
  onSplit: (line: number) => void
}

/** One line of the order with its batches. Memoised: typing in one line never draws the others of a long order again. */
const LineRows = React.memo(function LineRows({ line, rows, today, tried, wide, onRow, onSplit }: LineProps) {
  const t = useTranslations("stock.po")
  const tr = useTranslations("stock.receive")
  const td = useTranslations("common.dateField")
  const ar = useLocale() === "ar"
  const name = side(ar, line.product)
  const due = toCome(line)
  const short = Math.max(0, due - total(rows))
  const note = short > 0 ? <StatusBadge tone="warning">{t("short", { n: short })}</StatusBadge> : <StatusBadge tone="success">{t("complete")}</StatusBadge>
  const text = (p: Problem | undefined) => (p === "tooMany" ? tr("tooMany", { n: num(due) }) : p ? tr(p) : undefined)
  const split = (
    <Button variant="ghost" size="sm" className="h-auto min-h-8 whitespace-normal text-start" onClick={() => onSplit(line.id)}>
      <Icon name="add" size={16} />
      {tr("splitBatch")}
    </Button>
  )
  // On the wide table the headings are the labels, so there the label of a field is for a screen reader only.
  const field = (r: Typed, i: number) => {
    const p = problems(r, i, rows, line, today, tried)
    const label = (col: string) => (wide ? <span className="sr-only">{`${name} · ${col}`}</span> : col)
    return {
      qty: (
        <Field label={label(t("col.received"))} error={text(p.qty)}>
          {(c) => (
            <Input
              {...c}
             
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              maxLength={9}
              value={r.qty}
              onChange={(e) => onRow(line.id, r.id, { qty: toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 9) })}
            />
          )}
        </Field>
      ),
      batch: (
        <Field label={label(t("col.batch"))} error={text(p.batch)}>
          {(c) => <Input {...c} dir="ltr" autoComplete="off" maxLength={40} value={r.batch} onChange={(e) => onRow(line.id, r.id, { batch: e.target.value })} />}
        </Field>
      ),
      expiry: (
        <Field label={label(t("col.expires"))} error={text(p.expiry)}>
          {(c) => <DatePicker {...c} calendar="gregory" placeholder={td("mask")} value={r.expiry} onChange={(d) => onRow(line.id, r.id, { expiry: d })} />}
        </Field>
      ),
    }
  }

  if (wide) {
    return (
      <>
        {rows.map((r, i) => {
          const f = field(r, i)
          const cell = cn(TD, "align-top")
          return (
            <tr key={r.id} className={i === 0 ? "border-t" : undefined}>
              <td className={cn(cell, "pt-5")}>{i === 0 && <span className="line-clamp-2">{name}</span>}</td>
              <td className={cn(cell, "pt-5 tabular-nums text-muted-foreground")}>{i === 0 && num(due)}</td>
              <td className={cell}>{f.qty}</td>
              <td className={cell}>{f.batch}</td>
              <td className={cell}>{f.expiry}</td>
              <td className={cell}>
                <div className="flex flex-col items-start gap-1.5">
                  {i === 0 && <div className="flex min-h-9 items-center">{note}</div>}
                  {i === rows.length - 1 && split}
                </div>
              </td>
            </tr>
          )
        })}
      </>
    )
  }
  return (
    <li className="flex flex-col gap-3 border-b py-4 first:pt-0 last:border-b-0">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm text-foreground">{name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t("col.ordered")} {num(due)}
          </span>
        </div>
        {note}
      </div>
      {rows.map((r, i) => {
        const f = field(r, i)
        return (
          <div key={r.id} className={cn("grid grid-cols-2 items-start gap-3 sm:grid-cols-3", i > 0 && "border-t border-dashed pt-3")}>
            {f.qty}
            {f.batch}
            <div className="max-sm:col-span-2">{f.expiry}</div>
          </div>
        )
      })}
      <div>{split}</div>
    </li>
  )
})

type Totals = { units: number; due: number; back: { line: Line; n: number }[] }

function ConfirmDialog({ p, sum, note, saving, problem, onConfirm, onOpenChange }: {
  p: ApiStockOrderPage
  sum: Totals
  note: string
  saving: boolean
  problem: boolean
  onConfirm: (keepOpen: boolean) => void
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations("stock.dialog.receipt")
  const tr = useTranslations("stock.receive")
  const ts = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const [keepOpen, setKeepOpen] = React.useState(true)
  const short = (l: Line) => (ar ? l.product.short_ar : l.product.short_en)
  const left = sum.due - sum.units
  const back = !sum.back.length
    ? t("none")
    : sum.back.length > 5
      ? ts("units", { n: left })
      : sum.back.map((b) => t("backOrderN", { n: b.n, product: short(b.line) })).join(ar ? "، " : ", ")
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="box-add"
      title={t("title")}
      description={
        <>
          <Latin>{orderNo(p)}</Latin> · {side(ar, p.supplier)}
          {note && (
            <>
              {" · "}
              <Latin>{note}</Latin>
            </>
          )}
        </>
      }
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => onConfirm(keepOpen)} disabled={saving} aria-busy={saving}>
          {t("confirm")}
        </Button>
      }
    >
      <KvRows
        boxed
        rows={[
          [t("received"), t("receivedN", { received: num(sum.units), ordered: num(sum.due) })],
          [t("backOrder"), back],
          [
            t("bill"),
            <React.Fragment key="bill">
              {t("billWaiting")}
              <span className="block text-xs text-muted-foreground">{tv("notAvailable")}</span>
            </React.Fragment>,
          ],
        ]}
      />
      {left > 0 && (
        <CheckRow checked={keepOpen} onChange={setKeepOpen} disabled={saving}>
          {t("keepOpen")}
        </CheckRow>
      )}
      {problem && <Note tone="destructive">{tr("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

/**
 * Receive a delivery (STK-08): the packs that are still to come, each with what arrived, its batch and its expiry. Every field starts empty. The numbers
 * typed stay when a save fails or the order changed meanwhile.
 */
export function ReceiveLive({ p, onReceived, onStale }: { p: ApiStockOrderPage; onReceived: (p: ApiStockOrderPage) => void; onStale: () => void }) {
  const t = useTranslations("stock.po")
  const tr = useTranslations("stock.receive")
  const ta = useTranslations("stock.actions")
  const ts = useTranslations("stock")
  const tt = useTranslations("stock.toast")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const wide = useMediaQuery("(min-width: 1280px)", true)
  const keyFor = useRequestKey()
  const [typed, setTyped] = React.useState<Record<number, Typed[]>>({})
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [asking, setAsking] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const today = React.useMemo(() => riyadhToday(), [])

  const onRow = React.useCallback((line: number, row: number, patch: Partial<Typed>) => {
    setTyped((all) => ({ ...all, [line]: (all[line] ?? EMPTY).map((r) => (r.id === row ? { ...r, ...patch } : r)) }))
  }, [])
  const onSplit = React.useCallback((line: number) => {
    setTyped((all) => {
      const rows = all[line] ?? EMPTY
      return { ...all, [line]: [...rows, { id: rows[rows.length - 1].id + 1, qty: "", batch: "" }] }
    })
  }, [])

  const lines = React.useMemo(() => p.lines.filter((l) => toCome(l) > 0), [p.lines])
  const rowsOf = (l: Line) => typed[l.id] ?? EMPTY
  const got = (l: Line) => total(rowsOf(l))
  const left = (l: Line) => Math.max(0, toCome(l) - got(l))
  const sum: Totals = {
    units: lines.reduce((n, l) => n + got(l), 0),
    due: lines.reduce((n, l) => n + toCome(l), 0),
    back: lines.filter((l) => left(l) > 0).map((l) => ({ line: l, n: left(l) })),
  }
  const wrong = (check: boolean) => lines.some((l) => rowsOf(l).some((r, i, all) => bad(problems(r, i, all, l, today, check))))

  const ask = () => {
    setTried(true)
    setFailed(false)
    if (sum.units > 0 && !wrong(true)) setAsking(true)
  }
  const confirm = (keepOpen: boolean) => {
    if (saving) return
    const body: ApiStockReceiptInput = {
      receipts: p.receipts,
      delivery_note: note.trim() || null,
      keep_open: keepOpen,
      lines: lines
        .filter((l) => got(l) > 0)
        .map((l) => ({
          line_id: l.id,
          batches: rowsOf(l)
            .filter((r) => units(r) > 0)
            .map((r) => ({ batch_no: r.batch.trim(), expires_on: r.expiry ? day(r.expiry) : "", qty: units(r) })),
        })),
    }
    setSaving(true)
    setFailed(false)
    receiveStockOrder(p.id, keyFor([p.id, body]), body).then(
      (res) => {
        toast.success(tt("received", { branch: side(ar, p.branch) }), { description: ts("units", { n: sum.units }) })
        onReceived(res.data)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && (e.code === "order_state" || e.code === "receipt_too_many")) {
          setAsking(false)
          toast.warning(tr("changed"))
          onStale()
        } else setFailed(true)
      }
    )
  }

  const title = <Latin>{orderNo(p)}</Latin>
  const sub = { supplier: side(ar, p.supplier), branch: side(ar, p.branch), dn: note.trim() ? ltr(note.trim()) : "—" }
  const report = (
    <Unavailable reason="notAvailable" className="max-md:flex-1">
      <Button variant="outline" className="w-full max-md:h-10" disabled>
        {ta("reportProblem")}
      </Button>
    </Unavailable>
  )
  const confirmButton = (
    <Button onClick={ask} disabled={sum.units === 0}>
      {ta("confirmReceipt")}
    </Button>
  )
  const items = lines.map((l) => <LineRows key={l.id} line={l} rows={rowsOf(l)} today={today} tried={tried} wide={wide} onRow={onRow} onSplit={onSplit} />)

  return (
    <>
      <MobilePageBar
        back={PURCHASING_HREF}
        title={title}
        menuTitle={title}
        items={[
          {
            key: "problem",
            icon: "danger",
            label: (
              <span className="flex flex-col">
                {ta("reportProblem")}
                <span className="text-xs">{tv("notAvailable")}</span>
              </span>
            ),
            disabled: true,
          },
          { key: "confirm", icon: "box-add", label: ta("confirmReceipt"), disabled: sum.units === 0, onSelect: ask },
        ]}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {report}
              {confirmButton}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <Card title={t("receiveTitle", { id: ltr(orderNo(p)) })} description={t("sub", sub)}>
            <Note icon="scan-barcode">
              {t("scan")}
              <span className="block pt-1 opacity-80">{tv("notAvailable")}</span>
            </Note>
            <Field label={tr("deliveryNote")} className="max-w-72">
              <Input dir="ltr" autoComplete="off" maxLength={40} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {wide ? (
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full table-fixed border-collapse text-sm">
                  <colgroup>
                    <col />
                    <col className="w-[9%]" />
                    <col className="w-[12%]" />
                    <col className="w-[17%]" />
                    <col className="w-[20%]" />
                    <col className="w-[20%]" />
                  </colgroup>
                  <thead className="bg-muted">
                    <tr>
                      {[t("col.item"), t("col.ordered"), t("col.received"), t("col.batch"), t("col.expires"), t("col.note")].map((h) => (
                        <th key={h} className={TH}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>{items}</tbody>
                </table>
              </div>
            ) : (
              <ul className="flex flex-col">{items}</ul>
            )}
            {tried && wrong(true) && (
              <p role="alert" className="text-xs text-destructive">
                {tr("fix")}
              </p>
            )}
          </Card>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <DeliveryCard ordered={worth(lines, toCome)} received={worth(lines, got)} back={{ units: sum.back.length, value: worth(lines, left) }} />
            <Card title={t("bill")}>
              <p className="text-xs text-muted-foreground">
                {t("billWaiting")}
                <span className="block pt-1">{tv("notAvailable")}</span>
              </p>
            </Card>
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>
        {report}
        {confirmButton}
      </MobileActionBar>
      {asking && <ConfirmDialog p={p} sum={sum} note={note.trim()} saving={saving} problem={failed} onConfirm={confirm} onOpenChange={setAsking} />}
    </>
  )
}

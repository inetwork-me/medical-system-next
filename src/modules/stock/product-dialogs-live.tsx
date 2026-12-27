"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, adjustStockProduct, updateStockPrices, updateStockReorder, type ApiStockAdjustReason, type ApiStockPriceKey, type ApiStockProductBranch, type ApiStockProductPage } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { formatMoney } from "@/modules/billing/money"
import { parseMoney, parseSigned } from "./form-parts"
import { KvRows, Note } from "./parts"

/* The dialogs of the product page on the API. A failed save keeps the dialog open with what was typed; a save hands the new page back to the screen. */

type DialogProps = { p: ApiStockProductPage; onOpenChange: (open: boolean) => void; onSaved: (p: ApiStockProductPage) => void }

/** A text that tells of something not running yet, with "Not available yet" under it. */
function NotYet({ children }: { children: React.ReactNode }) {
  const tv = useTranslations("common.availability")
  return (
    <>
      {children}
      <span className="block text-xs">{tv("notAvailable")}</span>
    </>
  )
}

function useSaveActions({ onOpenChange, saving, save }: { onOpenChange: (open: boolean) => void; saving: boolean; save: () => void }) {
  const ta = useTranslations("stock.actions")
  return {
    onOpenChange: (o: boolean) => !saving && onOpenChange(o),
    secondary: (
      <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
        {ta("cancel")}
      </Button>
    ),
    primary: (
      <Button onClick={save} disabled={saving}>
        {ta("save")}
      </Button>
    ),
  }
}

const REASONS: ApiStockAdjustReason[] = ["damaged", "lost", "found", "sample"]

/**
 * Adjust the stock of the branch of the session. The save sends the System number shown: when someone else changed the stock meanwhile the API refuses, the
 * dialog takes the new number over and nothing is saved until Save is pressed again (`onStale` lets the page behind it read again).
 */
export function AdjustLive({ p, branch, onOpenChange, onSaved, onStale }: DialogProps & { branch: ApiStockProductBranch; onStale: () => void }) {
  const t = useTranslations("stock.dialog.adjust")
  const tl = useTranslations("stock.product.live")
  const tt = useTranslations("stock.toast")
  const ar = useLocale() === "ar"
  const [system, setSystem] = React.useState(branch.qty)
  const [reason, setReason] = React.useState<ApiStockAdjustReason>("damaged")
  const [change, setChange] = React.useState("")
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<"changed" | "noBatch" | "failed" | null>(null)
  const name = ar ? branch.name_ar : branch.name_en
  const n = parseSigned(change)
  const after = Number.isNaN(n) ? "" : String(system + n)
  const errChange =
    Number.isNaN(n) || n === 0
      ? t("errChange")
      : reason === "found"
        ? n < 0
          ? t("errSignUp")
          : undefined
        : n > 0
          ? t("errSign", { reason: t(reason) })
          : system + n < 0
            ? t("errBelow", { branch: name, n: system })
            : undefined

  const save = () => {
    setTried(true)
    setProblem(null)
    if (errChange || saving) return
    setSaving(true)
    adjustStockProduct(p.id, { reason, change: n, expected: system, note: note.trim() || null }).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("stockAdjusted"), { description: tt("stockAdjustedText", { branch: name, n: res.data.branches.find((b) => b.id === branch.id)?.qty ?? system + n }) })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.system !== undefined && (e.code === "stock_changed" || e.code === "stock_not_enough")) {
          setSystem(e.system)
          setProblem("changed")
          return onStale()
        }
        setProblem(e instanceof ApiError && e.code === "stock_no_batch" ? "noBatch" : "failed")
      }
    )
  }
  const actions = useSaveActions({ onOpenChange, saving, save })

  return (
    <ResponsiveDialog open icon="box" tone="warning" title={t("title")} description={`${ar ? p.short_ar : p.short_en} · ${name}`} width="sm:max-w-140" {...actions}>
      <KvRows boxed rows={[[t("system"), t("systemAt", { n: system, branch: name })]]} />
      <Field label={t("reason")} required>
        {() => <Segmented value={reason} onValueChange={setReason} aria-label={t("reason")} options={REASONS.map((r) => ({ value: r, label: t(r) }))} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("change")} required error={tried ? errChange : undefined}>
          <Input inputMode="numeric" dir="ltr" maxLength={8} placeholder={reason === "found" ? "3" : "−2"} value={change} onChange={(e) => setChange(e.target.value)} />
        </Field>
        <Field label={t("newQty")}>
          <Input
            inputMode="numeric"
            dir="ltr"
            maxLength={7}
            value={after}
            onChange={(e) => {
              const v = parseSigned(e.target.value)
              setChange(Number.isNaN(v) ? "" : String(v - system).replace(/^-/, "−"))
            }}
          />
        </Field>
      </div>
      <Field label={t("note")}>
        <Textarea rows={3} maxLength={500} placeholder={t("notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {problem === "changed" && <Note tone="warning">{t("changed")}</Note>}
      {problem === "noBatch" && <Note tone="destructive">{t("noBatch")}</Note>}
      {problem === "failed" && <Note tone="destructive">{tl("saveFailed")}</Note>}
      {!problem && tried && errChange && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

const PRICE_KEYS: ApiStockPriceKey[] = ["counter", "online", "business", "cost"]

/** Edit the four prices. A selling price above the SFDA maximum is refused here and by the API. */
export function PricesLive({ p, onOpenChange, onSaved }: DialogProps) {
  const t = useTranslations("stock.dialog.prices")
  const tl = useTranslations("stock.product.live")
  const tp = useTranslations("stock.product.price")
  const tt = useTranslations("stock.toast")
  const locale = useLocale()
  const start = (k: ApiStockPriceKey) => p.prices[k]?.toFixed(2) ?? ""
  const [f, setF] = React.useState<Record<ApiStockPriceKey, string>>({ counter: start("counter"), online: start("online"), business: start("business"), cost: start("cost") })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const max = p.sfda_max_price
  const err = (k: ApiStockPriceKey) => {
    const v = parseMoney(f[k])
    if (!(v > 0)) return t("errPrice")
    return k !== "cost" && max !== null && v > max ? t("errMax", { amount: formatMoney(max, locale) }) : undefined
  }
  const invalid = PRICE_KEYS.some((k) => err(k))

  const save = () => {
    setTried(true)
    setFailed(false)
    if (invalid || saving) return
    setSaving(true)
    updateStockPrices(p.id, { counter: parseMoney(f.counter), online: parseMoney(f.online), business: parseMoney(f.business), cost: parseMoney(f.cost) }).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("pricesSaved"), { description: <NotYet>{tt("pricesSavedText")}</NotYet> })
        onOpenChange(false)
      },
      () => {
        setSaving(false)
        setFailed(true)
      }
    )
  }
  const actions = useSaveActions({ onOpenChange, saving, save })

  return (
    <ResponsiveDialog open icon="money-recive" title={t("title")} description={locale === "ar" ? p.short_ar : p.short_en} width="sm:max-w-140" {...actions}>
      <div className="grid grid-cols-2 gap-3">
        {PRICE_KEYS.map((k) => (
          <Field key={k} label={tp(k)} required error={tried ? err(k) : undefined}>
            <Input inputMode="decimal" dir="ltr" maxLength={10} value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : failed && <Note tone="destructive">{tl("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

const isWhole = (s: string) => /^\d+$/.test(s.trim())

/** Edit the reorder point and quantity of each branch the user may change. A branch without one starts at 0, which means it has none. */
export function ReorderLive({ p, branches, onOpenChange, onSaved }: DialogProps & { branches: ApiStockProductBranch[] }) {
  const t = useTranslations("stock.dialog.reorder")
  const tl = useTranslations("stock.product.live")
  const tt = useTranslations("stock.toast")
  const ar = useLocale() === "ar"
  const [rows, setRows] = React.useState(() => branches.map((b) => ({ id: b.id, name: ar ? b.name_ar : b.name_en, point: String(b.reorder_point ?? 0), qty: String(b.reorder_qty ?? 0) })))
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const invalid = rows.some((r) => !isWhole(r.point) || !isWhole(r.qty))
  const set = (id: number, patch: { point?: string; qty?: string }) => setRows((old) => old.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  const save = () => {
    setTried(true)
    setFailed(false)
    if (invalid || saving) return
    setSaving(true)
    updateStockReorder(
      p.id,
      rows.map((r) => ({ branch_id: r.id, point: Number(r.point), qty: Number(r.qty) }))
    ).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("reorderSaved"), { description: <NotYet>{tt("reorderSavedText")}</NotYet> })
        onOpenChange(false)
      },
      () => {
        setSaving(false)
        setFailed(true)
      }
    )
  }
  const actions = useSaveActions({ onOpenChange, saving, save })

  return (
    <ResponsiveDialog
      open
      icon="refresh"
      title={t("title")}
      description={
        <NotYet>
          {ar ? p.short_ar : p.short_en} · {t("sub")}
        </NotYet>
      }
      width="sm:max-w-140"
      {...actions}
    >
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-[80px_1fr_1fr] items-end gap-3">
            <span className="pb-2.5 text-sm text-foreground">{r.name}</span>
            <Field label={t("point")} error={tried && !isWhole(r.point) ? t("errNum") : undefined}>
              <Input inputMode="numeric" dir="ltr" maxLength={7} value={r.point} onChange={(e) => set(r.id, { point: e.target.value })} />
            </Field>
            <Field label={t("qty")} error={tried && !isWhole(r.qty) ? t("errNum") : undefined}>
              <Input inputMode="numeric" dir="ltr" maxLength={7} value={r.qty} onChange={(e) => set(r.id, { qty: e.target.value })} />
            </Field>
          </div>
        ))}
      </div>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : failed && <Note tone="destructive">{tl("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

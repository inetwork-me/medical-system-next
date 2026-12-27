"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, getStockLookups, getStockOrderSuggestion, sendStockOrder, type ApiStockLookups, type ApiStockOrderSuggestion } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { refreshOpenOrders } from "./open-orders"
import { KvRows, Note, ltr, orderNo } from "./parts"

type Props = {
  onOpenChange: (open: boolean) => void
  onSent?: () => void
  /** Opened from a supplier, or from a product with its main supplier. */
  supplierId?: number
  /** Opened from a draft, with its branch. */
  branchId?: number
}

/**
 * New purchase order on the API. The server says what is below its reorder point for the supplier and the branch; the order holds exactly that. When it
 * changed before Send, the dialog reads it again and asks to check it. Nothing is mailed, and the message says so.
 */
export function OrderDialogLive({ onOpenChange, onSent, supplierId, branchId: draftBranch }: Props) {
  const t = useTranslations("stock.dialog.po")
  const tl = useTranslations("stock.pos.live")
  const tt = useTranslations("stock.toast")
  const ts = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const tv = useTranslations("common.availability")
  const locale = useLocale()
  const ar = locale === "ar"
  const dates = useDates()
  const keyFor = useRequestKey()

  const [suppliers, setSuppliers] = React.useState<ApiStockLookups["suppliers"]>([])
  const [view, setView] = React.useState<{ supplierId?: number; branchId?: number }>({ supplierId, branchId: draftBranch })
  const [got, setGot] = React.useState<{ view: typeof view; data: ApiStockOrderSuggestion } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<"changed" | "saveFailed" | null>(null)

  React.useEffect(() => {
    if (suppliers.length) return
    const c = new AbortController()
    getStockLookups(c.signal).then(
      (res) => {
        if (!c.signal.aborted) setSuppliers(res.data.suppliers)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [suppliers.length, tick])

  React.useEffect(() => {
    const c = new AbortController()
    getStockOrderSuggestion(view, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setGot({ view, data: res.data })
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [view, tick])

  const name = (v: { name_en: string; name_ar: string } | null | undefined) => (v ? (ar ? v.name_ar : v.name_en) : "")
  // The last answer keeps the two lists filled; its figures show only while they are about what is chosen now.
  const last = got?.data
  const offer = got?.view === view ? got.data : null
  const chosen = view.supplierId ?? last?.supplier?.id
  const branchId = view.branchId ?? last?.branch_id ?? undefined
  const branches = last?.branches ?? []
  const list = last?.supplier && !suppliers.some((s) => s.id === last.supplier?.id) ? [last.supplier, ...suppliers] : suppliers
  const arrives = (day: string) => `${dates.weekdayShort(day)} ${dates.dayMonth(day)}`

  const pick = (next: typeof view) => {
    setProblem(null)
    setFailed(false)
    setView({ supplierId: chosen, branchId, ...next })
  }
  const retry = () => {
    setFailed(false)
    setTick((n) => n + 1)
  }
  const send = () => {
    if (saving || !offer?.supplier || offer.branch_id === null || !offer.items) return
    const body = { supplier_id: offer.supplier.id, branch_id: offer.branch_id, version: offer.version }
    const supplier = name(offer.supplier)
    setSaving(true)
    setProblem(null)
    sendStockOrder(keyFor(body), body).then(
      (res) => {
        const x = res.data
        if (x.status === "awaiting_approval") toast.success(tt("poApproval", { id: ltr(orderNo(x)) }), { description: tt("poApprovalText") })
        else
          toast.success(tt("poSent", { supplier, id: ltr(orderNo(x)) }), {
            description: (
              <>
                {x.expected_on && tt("poSentText", { date: arrives(x.expected_on) })}
                <span className="block text-xs">{tv("thirdParty")}</span>
              </>
            ),
          })
        if (onSent) onSent()
        else refreshOpenOrders()
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        const changed = e instanceof ApiError && (e.code === "order_changed" || e.code === "order_empty")
        setProblem(changed ? "changed" : "saveFailed")
        // A new view object: the old figures leave the screen until the new ones are here.
        if (changed) setView({ ...view })
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="truck"
      title={t("title")}
      description={t("sub")}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        failed ? (
          <Button onClick={retry}>{tl("retry")}</Button>
        ) : (
          <Button onClick={send} disabled={saving || !offer?.supplier || !offer.items} aria-busy={saving}>
            {ta("sendPo")}
          </Button>
        )
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("supplier")} required>
          {(c) => (
            <Select value={chosen === undefined || !list.some((s) => s.id === chosen) ? "" : String(chosen)} onValueChange={(v) => pick({ supplierId: Number(v) })} disabled={!list.length || saving}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {list.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {name(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("deliverTo")} required>
          {(c) => (
            <Select value={branchId === undefined ? "" : String(branchId)} onValueChange={(v) => pick({ branchId: Number(v) })} disabled={!branches.length || saving}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)}>
                    {name(b)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {failed ? (
        <Note tone="destructive">{tl("errorText")}</Note>
      ) : !offer ? (
        <Skeleton aria-hidden className="h-32" />
      ) : offer.items ? (
        <>
          <KvRows
            boxed
            rows={[
              [t("suggested"), t("suggestedN", { n: offer.items })],
              [t("total"), offer.total === null ? "—" : formatMoney(offer.total, locale, { whole: true })],
              [t("arrives"), offer.arrives_on === null || offer.days === null ? "—" : t("arrivesOn", { date: arrives(offer.arrives_on), days: ts("days", { n: offer.days }) })],
            ]}
          />
          {offer.needs_approval && <Note tone="warning">{t("approval", { amount: formatMoney(offer.approval_over, locale, { whole: true }) })}</Note>}
        </>
      ) : (
        offer.supplier && <Note>{t("nothing", { supplier: name(offer.supplier), branch: name(branches.find((b) => b.id === offer.branch_id)) })}</Note>
      )}
      {problem && !failed && <Note tone={problem === "changed" ? "warning" : "destructive"}>{tl(problem)}</Note>}
    </ResponsiveDialog>
  )
}

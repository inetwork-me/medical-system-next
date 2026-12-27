"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, getStockTransferOptions, listStockProducts, sendStockTransfer, type ApiStockTransferOptions } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { Combobox, type ComboOption } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CheckRow } from "./form-parts"
import { Note, ltr, num } from "./parts"

type Props = {
  onOpenChange: (open: boolean) => void
  onSent: () => void
  /** Opened from a product or one of its batches: the product is fixed. */
  product?: { id: number; name: string }
  batchId?: number
  /** Opened from the overview: the branches and the quantity it suggests. It can be sent only when `fromId` is the branch of the session. */
  init?: { fromId: number; toId: number; qty: number }
}

type Branch = ApiStockTransferOptions["branches"][number]

const month = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** The products the typed text finds (first page of the server's search). The first answer also picks the first product, as the design opens. */
function useProductPicker(off: boolean) {
  const ar = useLocale() === "ar"
  const [q, setQ] = React.useState("")
  const [tick, setTick] = React.useState(0)
  const [found, setFound] = React.useState<ComboOption[]>([])
  const [picked, setPicked] = React.useState<ComboOption | null>(null)
  const [state, setState] = React.useState<"loading" | "ready" | "error">("loading")
  const term = q.trim()
  React.useEffect(() => {
    if (off) return
    const c = new AbortController()
    const timer = window.setTimeout(
      () => {
        listStockProducts({ filter: "all", q: term, page: 1 }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            const list = res.data.map((x) => ({ value: String(x.id), label: `${ar ? x.name_ar : x.name_en} · ${x.sku}` }))
            setFound(list)
            setState("ready")
            setPicked((p) => p ?? list[0] ?? null)
          },
          () => {
            if (!c.signal.aborted) setState("error")
          }
        )
      },
      term === "" ? 0 : 250
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [off, term, ar, tick])
  return {
    picked,
    state,
    // The picked product stays in the list, so the field keeps its name while another one is searched.
    options: picked && term === "" && !found.some((o) => o.value === picked.value) ? [picked, ...found] : found,
    search: setQ,
    pick: (id: string) => setPicked(found.find((o) => o.value === id) ?? picked),
    retry: () => {
      setState("loading")
      setTick((n) => n + 1)
    },
  }
}

/**
 * Move stock to another branch, on the API. Stock is sent from the branch of the session only. The server checks the quantity again when it is saved: when the
 * batch no longer has it the dialog stays open with the new numbers.
 */
export function TransferDialogLive({ onOpenChange, onSent, product, batchId, init }: Props) {
  const t = useTranslations("stock.dialog.transfer")
  const tl = useTranslations("stock.transfers.live")
  const tt = useTranslations("stock.toast")
  const ta = useTranslations("stock.actions")
  const ar = useLocale() === "ar"
  const keyFor = useRequestKey()
  const picker = useProductPicker(!!product)
  const productId = product?.id ?? (picker.picked ? Number(picker.picked.value) : null)

  const [got, setGot] = React.useState<ApiStockTransferOptions | null>(null)
  const [readFailed, setReadFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (productId === null) return
    const c = new AbortController()
    getStockTransferOptions(productId, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setGot(res.data)
        setReadFailed(false)
      },
      () => {
        if (!c.signal.aborted) setReadFailed(true)
      }
    )
    return () => c.abort()
  }, [productId, tick])

  // The answer of the product before never fills the form of this one.
  const opts = got && got.product.id === productId ? got : null
  const [toId, setToId] = React.useState<number | null>(init?.toId ?? null)
  const [batch, setBatch] = React.useState<number | null>(batchId ?? null)
  const [qty, setQty] = React.useState(init ? String(init.qty) : "")
  const [coldPick, setColdPick] = React.useState<boolean | null>(null)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<"stockChanged" | "saveFailed" | null>(null)

  const name = (b: Branch | undefined) => (b ? (ar ? b.name_ar : b.name_en) : "")
  const text = (b: Branch) => (b.qty === null ? name(b) : t("inStock", { branch: name(b), n: num(b.qty) }))
  const from = opts?.branches.find((b) => b.id === (init?.fromId ?? opts.session_branch_id))
  const elsewhere = !!opts && !!from && from.id !== opts.session_branch_id
  const to = opts?.branches.find((b) => b.id === toId) ?? opts?.branches.find((b) => b.id !== opts.session_branch_id)
  // The batches of the answer are those of the branch of the session.
  const live = elsewhere ? [] : (opts?.batches ?? [])
  const chosen = live.find((x) => x.id === batch) ?? live[0]
  const cold = coldPick ?? opts?.product.cold_chain ?? false
  const n = /^\d{1,7}$/.test(qty.trim()) ? Number(qty.trim()) : NaN
  const errs = {
    to: !to || to.id === from?.id ? t("errSame") : undefined,
    qty: !chosen ? t("errNone", { branch: name(from) }) : !(n >= 1 && n <= chosen.qty) ? t("errQty", { max: num(chosen.qty) }) : undefined,
  }
  const invalid = !!(errs.to || errs.qty)

  const send = () => {
    if (!opts || saving || elsewhere) return
    setTried(true)
    setProblem(null)
    if (invalid || !chosen || !to) return
    const body = { batch_id: chosen.id, to_branch_id: to.id, qty: n, cold_box: cold }
    setSaving(true)
    sendStockTransfer(keyFor(body), body).then(
      (res) => {
        toast.success(tt("transferSent", { id: ltr(res.data.number) }), { description: tt("transferSentText", { to: name(to) }) })
        onSent()
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        const moved = e instanceof ApiError && ["transfer_not_enough", "transfer_expired", "validation", "not_found"].includes(e.code)
        setProblem(moved ? "stockChanged" : "saveFailed")
        if (moved) setTick((k) => k + 1)
      }
    )
  }

  const failed = readFailed || (!product && picker.state === "error" && !picker.picked)
  const retry = () => {
    setReadFailed(false)
    if (!product && !picker.picked) picker.retry()
    else setTick((k) => k + 1)
  }
  const pickProduct = (id: string) => {
    picker.pick(id)
    setBatch(null)
    setColdPick(null)
    setReadFailed(false)
    setProblem(null)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="arrow-swap-horizontal"
      title={t("title")}
      description={product && (product.name || (opts ? (ar ? opts.product.name_ar : opts.product.name_en) : undefined))}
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
          <Button onClick={send} disabled={!opts || saving || elsewhere} aria-busy={saving}>
            {ta("send")}
          </Button>
        )
      }
    >
      {!product && (
        <Field label={t("product")} required>
          {(c) => (
            <Combobox
              {...c}
              options={picker.options}
              value={picker.picked?.value}
              onChange={pickProduct}
              placeholder="—"
              searchPlaceholder={tl("productSearch")}
              emptyText={tl(picker.state === "loading" ? "productLoading" : picker.state === "error" ? "errorText" : "productEmpty")}
              onSearch={picker.search}
              className="w-full"
            />
          )}
        </Field>
      )}
      <div aria-busy={!opts && !failed} className="grid gap-3 sm:grid-cols-2">
        <Field label={t("from")} required>
          {(c) => (
            <Select value={from ? String(from.id) : ""} disabled={!from}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>{from && <SelectItem value={String(from.id)}>{text(from)}</SelectItem>}</SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("to")} required error={tried && opts ? errs.to : undefined}>
          {(c) => (
            <Select value={to ? String(to.id) : ""} onValueChange={(v) => setToId(Number(v))} disabled={!opts}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {opts?.branches.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)}>
                    {text(b)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("qty")} required error={tried && opts ? errs.qty : undefined}>
          <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label={t("batch")}>
          {(c) => (
            <Select value={chosen ? String(chosen.id) : ""} onValueChange={(v) => setBatch(Number(v))} disabled={!live.length}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {live.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {t("batchOpt", { batch: ltr(x.batch_no), date: month(x.expires_on) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <CheckRow checked={cold} onChange={setColdPick} disabled={!opts}>
        {t("coldBox")}
      </CheckRow>
      {failed ? (
        <Note tone="destructive">{tl("errorText")}</Note>
      ) : elsewhere ? (
        <Note tone="warning">{tl("otherBranch", { branch: name(from) })}</Note>
      ) : problem ? (
        <Note tone={problem === "stockChanged" ? "warning" : "destructive"}>{tl(problem)}</Note>
      ) : tried && opts && invalid ? (
        <Note tone="destructive">{t("errFix")}</Note>
      ) : (
        opts && <Note>{t("note", { from: name(from), to: name(to) })}</Note>
      )}
    </ResponsiveDialog>
  )
}

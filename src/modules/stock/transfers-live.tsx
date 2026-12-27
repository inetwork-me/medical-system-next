"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { useDates } from "@/i18n/dates"
import { ApiError, listStockTransfers, receiveStockTransfer, sendRequestedStockTransfer, type ApiStockTransfer, type ApiStockTransferList } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { StockFrame, stockCan } from "./frame"
import { Card, IconTile, TransferBadge, ltr, num } from "./parts"
import { usePaged } from "./use-paged"

/** The Move stock dialog, loaded when it is opened. */
const TransferDialogLive = dynamic(() => import("./transfer-dialog-live").then((m) => m.TransferDialogLive), { ssr: false })

const SKELETON_ROWS = 5
const BADGE = { requested: "requested", sent: "onTheWay", received: "received" } as const
/** Someone else was first: the list is read again. */
const CHANGED = ["transfer_state", "transfer_received"]

/** Stock > Transfers on the API: what is still open first, then the newest received, 20 a page. */
export function TransfersTabLive() {
  return (
    <React.Suspense fallback={null}>
      <TransfersScreen />
    </React.Suspense>
  )
}

/** A numeric id of the page's address, else undefined. */
const idOf = (v: string | null) => (v && /^\d{1,15}$/.test(v) ? Number(v) : undefined)

function TransfersScreen() {
  const t = useTranslations("stock.transfers")
  const tl = useTranslations("stock.transfers.live")
  const tp = useTranslations("stock.products")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const ar = useLocale() === "ar"
  const dates = useDates()
  const load = React.useCallback((page: number, signal: AbortSignal) => listStockTransfers(page, signal), [])
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiStockTransfer, ApiStockTransferList>(load, 0)
  // Opened from a batch of Pharmacy (`?product=&batch=`): Move stock opens on it.
  const params = useSearchParams()
  const [from, setFrom] = React.useState(() => ({ product: idOf(params.get("product")), batch: idOf(params.get("batch")) }))
  const [creating, setCreating] = React.useState(from.product !== undefined && stockCan("create"))
  const [busy, setBusy] = React.useState<number | null>(null)

  const loading = phase === "loading"
  const name = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
  const short = (x: ApiStockTransfer) => (ar ? x.short_ar : x.short_en)

  const sub = (x: ApiStockTransfer) => {
    const id = ltr(x.number)
    if (x.status === "requested") return t("requested", { id, from: name(x.from) })
    if (x.status === "received") return t("received", { id, name: x.received_by ? name(x.received_by) : "" })
    if (x.driver) return t(x.cold_box ? "onTheWay" : "onTheWayNoBox", { id, driver: x.driver })
    if (!x.sent_on || x.sent_on === meta?.today) return x.cold_box ? tl("sentTodayBox", { id }) : t("onTheWayNoDriver", { id })
    return tl(x.cold_box ? "sentOnBox" : "sentOn", { id, date: dates.short(x.sent_on) })
  }

  const run = (x: ApiStockTransfer, kind: "send" | "receive") => {
    setBusy(x.id)
    const call = kind === "send" ? sendRequestedStockTransfer(x.id) : receiveStockTransfer(x.id)
    call.then(
      () => {
        setBusy(null)
        if (kind === "send") toast.success(tt("transferSent", { id: ltr(x.number) }), { description: tt("transferSentText", { to: name(x.to) }) })
        else toast.success(tt("transferArrived", { branch: name(x.to) }), { description: tt("transferArrivedText", { qty: num(x.qty), product: short(x), id: ltr(x.number) }) })
        reload()
      },
      (e: unknown) => {
        setBusy(null)
        const code = e instanceof ApiError ? e.code : ""
        if (CHANGED.includes(code)) {
          toast.info(tl(code === "transfer_received" ? "alreadyReceived" : "changed", { id: ltr(x.number) }))
          return reload()
        }
        const refused = code === "transfer_not_enough" || code === "transfer_expired"
        toast.error(tl(kind === "send" ? "sendFailed" : "receiveFailed"), { description: tl(refused ? "stockChanged" : "errorText"), retry: () => run(x, kind) })
      }
    )
  }

  const action = (x: ApiStockTransfer) => {
    const kind = x.can_send ? "send" : x.can_receive ? "receive" : null
    return (
      kind && (
        <Button variant="outline" size="sm" className="max-md:ms-auto" disabled={busy !== null} aria-busy={busy === x.id} onClick={() => run(x, kind)}>
          {ta(kind === "send" ? "send" : "confirmArrival")}
        </Button>
      )
    )
  }

  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <Button onClick={() => setCreating(true)} disabled={!meta?.has_destination}>
            <Icon name="add" size={18} />
            {ta("newTransfer")}
          </Button>
        )
      }
    >
      <Card title={t("title")} description={t("sub")}>
        {phase === "error" ? (
          <EmptyState
            icon="danger"
            title={tl("errorTitle")}
            description={tl("errorText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={reload}>
                {tl("retry")}
              </Button>
            }
          />
        ) : loading ? (
          <div aria-hidden className="flex flex-col gap-2">
            {Array.from({ length: SKELETON_ROWS }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : rows.length ? (
          <>
            <ul className="flex flex-col">
              {rows.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3 last:border-b-0">
                  <IconTile icon="arrow-swap-horizontal" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm text-foreground">{t("row", { from: name(x.from), to: name(x.to), product: short(x), qty: num(x.qty) })}</span>
                    <span className="text-xs text-muted-foreground">{sub(x)}</span>
                  </div>
                  <div className="flex items-center gap-2 max-md:w-full max-md:ps-12">
                    <TransferBadge status={BADGE[x.status]} />
                    {action(x)}
                  </div>
                </li>
              ))}
            </ul>
            {moreFailed && (
              <p role="alert" className="text-xs text-muted-foreground">
                {tl("moreFailed")}
              </p>
            )}
            <footer className="flex items-center gap-3">
              <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                {tp("showing", { shown: num(rows.length), total: num(meta?.total ?? rows.length) })}
              </span>
              <Button variant="outline" size="sm" onClick={showMore} disabled={more || !meta || meta.page >= meta.last_page}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        ) : (
          <EmptyState icon="arrow-swap-horizontal" title={t("empty")} description={t("emptyText")} className="py-12" />
        )}
      </Card>
      {creating && (
        <TransferDialogLive
          product={from.product === undefined ? undefined : { id: from.product, name: "" }}
          batchId={from.batch}
          onOpenChange={(open) => {
            setCreating(open)
            if (!open) setFrom({ product: undefined, batch: undefined })
          }}
          onSent={reload}
        />
      )}
    </StockFrame>
  )
}

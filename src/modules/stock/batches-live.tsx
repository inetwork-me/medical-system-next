"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { exportStockExpiry, listStockExpiry, type ApiStockExpiryList, type ApiStockExpiryRow } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { StockFrame, stockCan } from "./frame"
import { Card, EXPIRY_TONE, Latin, MiniStat, MobileList, MobileRow, StatGrid, Table, TD, num } from "./parts"
import { usePaged } from "./use-paged"

/* The dialogs, loaded when a row asks for one. */
const WriteOffLive = dynamic(() => import("./write-off-live").then((m) => m.WriteOffLive), { ssr: false })
const TransferDialogLive = dynamic(() => import("./transfer-dialog-live").then((m) => m.TransferDialogLive), { ssr: false })

const COLS = [undefined, "w-[9%]", "w-[9%]", "w-[9%]", "w-[7%]", "w-[17%]", "w-[132px]"]
const SKELETON_ROWS = 7
const FILE = "expiry-list.csv"

/** Expiry as the design prints it: "08/2027". */
const month = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** Export: the server makes the CSV. The button waits for it; leaving the page stops the wait. */
function ExportButton() {
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tl = useTranslations("stock.batches.live")
  const locale = useLocale() === "ar" ? "ar" : "en"
  const [busy, setBusy] = React.useState(false)
  const ctl = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => ctl.current?.abort(), [])

  const run = () => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    exportStockExpiry(locale, c.signal).then(
      (blob) => {
        if (c.signal.aborted) return
        setBusy(false)
        saveBlob(blob, FILE)
        toast.info(tt("exported"), { description: <Latin>{FILE}</Latin> })
      },
      () => {
        if (c.signal.aborted) return
        setBusy(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: run })
      }
    )
  }
  return (
    <Button variant="outline" onClick={run} disabled={busy} aria-busy={busy}>
      <Icon name="export" size={18} />
      {ta("export")}
    </Button>
  )
}

/** Stock > Batches and expiry on the API: expired batches first, then the nearest expiry, 20 a page. */
export function BatchesTabLive() {
  const t = useTranslations("stock.batches")
  const tl = useTranslations("stock.batches.live")
  const tp = useTranslations("stock.products")
  const ta = useTranslations("stock.actions")
  const tb = useTranslations("stock.status.batch")
  const locale = useLocale()
  const ar = locale === "ar"
  const load = React.useCallback((page: number, signal: AbortSignal) => listStockExpiry(page, signal), [])
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiStockExpiryRow, ApiStockExpiryList>(load, 0)
  const [writeOff, setWriteOff] = React.useState<ApiStockExpiryRow | null>(null)
  const [move, setMove] = React.useState<ApiStockExpiryRow | null>(null)

  const loading = phase === "loading"
  const tiles = meta?.tiles
  const figure = (n: number | undefined) => (n === undefined ? <Skeleton className="inline-block h-5 w-12 align-middle" /> : num(n))
  const name = (x: ApiStockExpiryRow) => (ar ? x.name_ar : x.name_en)
  const branch = (x: ApiStockExpiryRow) => (ar ? x.branch_ar : x.branch_en)
  const at = tiles?.blocked_at[0]
  const others = (tiles?.blocked_at.length ?? 0) - 1

  // An own-branch grant writes off at the branch of the session only.
  const canWriteOff = stockCan("edit")
  const everyBranch = holdsPermission("stock.edit")
  // Stock is sent from the branch of the session only, and only where the hospital uses transfers.
  const canMove = stockCan("create") && isTabEnabled("stock", "transfers")
  const action = (x: ApiStockExpiryRow) => {
    if (x.state === "expired") {
      return (
        canWriteOff &&
        (everyBranch || x.branch_id === meta?.session_branch_id) && (
          <Button variant="outline" size="sm" onClick={() => setWriteOff(x)}>
            {ta("writeOff")}
          </Button>
        )
      )
    }
    return (
      canMove &&
      x.branch_id === meta?.session_branch_id && (
        <Button variant="outline" size="sm" onClick={() => setMove(x)}>
          {ta("move")}
        </Button>
      )
    )
  }
  const badge = (x: ApiStockExpiryRow) => <StatusBadge tone={EXPIRY_TONE[x.state]}>{tb(x.state)}</StatusBadge>

  return (
    <StockFrame actions={stockCan("export") && <ExportButton />}>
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
        ) : (
          <>
            <StatGrid wide>
              <MiniStat
                label={t("tile.expired")}
                value={figure(tiles?.expired)}
                caption={at && [t("blockedAt", { branch: ar ? at.name_ar : at.name_en }), others > 0 && tl("more", { n: others })].filter(Boolean).join(" ")}
                tone="destructive"
              />
              <MiniStat label={t("tile.in30")} value={figure(tiles?.in30)} />
              <MiniStat label={t("tile.in90")} value={figure(tiles?.in90)} caption={tiles && t("atCost", { value: formatMoney(tiles.in90_value, locale, { whole: true }) })} tone="warning" />
              <MiniStat label={t("tile.batches")} value={figure(tiles?.batches)} />
            </StatGrid>
            {!loading && !rows.length ? (
              <EmptyState icon="calendar-tick" title={t("empty")} description={t("emptyText")} className="py-12" />
            ) : (
              <>
                <Table
                  head={[
                    t("col.product"),
                    t("col.batch"),
                    t("col.branch"),
                    t("col.expires"),
                    t("col.qty"),
                    t("col.status"),
                    <span key="a" className="sr-only">
                      {ta("more")}
                    </span>,
                  ]}
                  cols={COLS}
                >
                  {loading
                    ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                        <tr key={i} aria-hidden>
                          <td colSpan={COLS.length} className={TD}>
                            <Skeleton className="h-8" />
                          </td>
                        </tr>
                      ))
                    : rows.map((x) => (
                        <tr key={x.id}>
                          <td className={cn(TD, "truncate")}>{name(x)}</td>
                          <td className={cn(TD, "truncate")}>
                            <Latin>{x.batch_no}</Latin>
                          </td>
                          <td className={cn(TD, "truncate")}>{branch(x)}</td>
                          <td className={cn(TD, "tabular-nums")}>{month(x.expires_on)}</td>
                          <td className={cn(TD, "tabular-nums")}>{num(x.qty)}</td>
                          <td className={TD}>{badge(x)}</td>
                          <td className={cn(TD, "text-end")}>{action(x)}</td>
                        </tr>
                      ))}
                </Table>
                {loading ? (
                  <div aria-hidden className="flex flex-col gap-2 xl:hidden">
                    {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                      <Skeleton key={i} className="h-14" />
                    ))}
                  </div>
                ) : (
                  <>
                    <MobileList>
                      {rows.map((x) => (
                        <MobileRow
                          key={x.id}
                          icon="box"
                          tone={x.state === "expired" ? "destructive" : "accent"}
                          title={name(x)}
                          sub={t("rowSub", { batch: `\u2066${x.batch_no}\u2069`, branch: branch(x), date: month(x.expires_on), n: num(x.qty) })}
                          badge={badge(x)}
                          end={action(x) || undefined}
                        />
                      ))}
                    </MobileList>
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
                )}
              </>
            )}
          </>
        )}
      </Card>
      {writeOff && <WriteOffLive row={writeOff} onOpenChange={(o) => !o && setWriteOff(null)} onDone={reload} />}
      {move && <TransferDialogLive product={{ id: move.product_id, name: name(move) }} batchId={move.id} onOpenChange={(o) => !o && setMove(null)} onSent={reload} />}
    </StockFrame>
  )
}

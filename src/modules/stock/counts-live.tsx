"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import {
  ApiError,
  approveStockCount,
  assignStockRecount,
  getStockCount,
  listStockCountLines,
  pauseStockCount,
  sendBackStockCount,
  type ApiStockCount,
  type ApiStockCountLine,
  type ApiStockCountPage,
  type ApiStockCountPerson,
} from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { MobileActionBar } from "@/components/shell/page"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useHalalas, useItemProblem, usePeopleNames } from "./count-text"
import { StockFrame, stockCan } from "./frame"
import { Card, MiniStat, MobileList, MobileRow, Note, StatGrid, Table, TD, num } from "./parts"

/* The dialogs, loaded when they open. */
const StartCountLive = dynamic(() => import("./count-dialogs-live").then((m) => m.StartCountLive), { ssr: false })
const FinishCountLive = dynamic(() => import("./count-dialogs-live").then((m) => m.FinishCountLive), { ssr: false })
const EnterCountLive = dynamic(() => import("./count-dialogs-live").then((m) => m.EnterCountLive), { ssr: false })

const SKELETON_ROWS = 7
/** How often the page looks whether a large count is closed. */
const CLOSING_MS = 3000

/** Not counted yet, Matches, "2 short · 1 damaged". A dash for a counter of a blind count, who gets no difference. */
function DiffBadge({ l, blind }: { l: ApiStockCountLine; blind: boolean }) {
  const t = useTranslations("stock.count")
  if (blind) return <span className="text-muted-foreground">—</span>
  if (l.counted === null || l.difference === null) return <StatusBadge tone="neutral">{t("notCounted")}</StatusBadge>
  if (l.difference === 0) return <StatusBadge tone="success">{t("matches")}</StatusBadge>
  const main = l.difference < 0 ? t("short", { n: -l.difference }) : t("extra", { n: l.difference })
  return <StatusBadge tone="warning">{l.damaged ? `${main} · ${t("damaged", { n: l.damaged })}` : main}</StatusBadge>
}

function CountLines({ rows, blind, onEnter }: { rows: ApiStockCountLine[]; blind: boolean; onEnter: (l: ApiStockCountLine) => void }) {
  const t = useTranslations("stock.count")
  const ta = useTranslations("stock.actions")
  const ar = useLocale() === "ar"
  const name = (l: ApiStockCountLine) => (ar ? l.name_ar : l.name_en)
  const dash = (n: number | null) => (n === null ? "—" : num(n))
  /** Nothing entered yet by whoever has the item now. */
  const first = (l: ApiStockCountLine) => l.counted === null || l.recount
  const enter = (l: ApiStockCountLine) =>
    l.can_enter && (
      <Button variant="outline" size="sm" className="shrink-0" onClick={() => onEnter(l)} aria-label={`${first(l) ? t("enter") : ta("edit")} · ${name(l)}`}>
        {first(l) ? t("enter") : ta("edit")}
      </Button>
    )
  return (
    <>
      <Table head={[t("col.item"), t("col.system"), t("col.counted"), t("col.difference")]} cols={[undefined, "w-[13%]", "w-[13%]", "w-[36%]"]}>
        {rows.map((l) => (
          <tr key={l.id}>
            <td className={cn(TD, "truncate")}>{name(l)}</td>
            <td className={cn(TD, "tabular-nums text-muted-foreground")}>{dash(l.system)}</td>
            <td className={cn(TD, "tabular-nums")}>{dash(l.counted)}</td>
            <td className={TD}>
              <div className="flex items-center justify-between gap-2">
                <DiffBadge l={l} blind={blind} />
                {enter(l)}
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((l) => (
          <MobileRow
            key={l.id}
            icon="clipboard-tick"
            tone="muted"
            title={name(l)}
            sub={l.counted === null ? t("rowSubNotCounted", { system: dash(l.system) }) : t("rowSub", { system: dash(l.system), counted: num(l.counted) })}
            badge={blind ? undefined : <DiffBadge l={l} blind={blind} />}
            end={enter(l) || undefined}
          />
        ))}
      </MobileList>
    </>
  )
}

/** Recount before closing: gives the items with a difference to a person who did not count them. */
function RecountCard({ c, busy, onAssign }: { c: ApiStockCount; busy: boolean; onAssign: (p: ApiStockCountPerson) => void }) {
  const t = useTranslations("stock.count")
  const { name } = usePeopleNames()
  const { assigned, candidate } = c.recount!
  // Without the right to give it away the API names no one, which is not the same as having no one.
  const none = !assigned && !candidate && c.can.finish
  if (!assigned && !candidate && !none) return null
  return (
    <Card title={t("recount")} description={t("recountSub")}>
      <Button variant="outline" className="h-auto min-h-10 w-full whitespace-normal" data-flow="st-recount" disabled={!candidate || busy} onClick={() => candidate && onAssign(candidate)}>
        {candidate ? t("assign", { name: name(candidate) }) : assigned ? t("assigned", { name: name(assigned) }) : t("recount")}
      </Button>
      {none && <p className="text-xs text-muted-foreground">{t("noOther")}</p>}
    </Card>
  )
}

/**
 * Counts on the API: the open count of the branch of the session. Counters enter the numbers of an item on its row. In a blind count they get no system
 * number and no difference, and cannot finish. Every change answers with the page, so nothing is read twice.
 */
export function CountsTabLive() {
  const t = useTranslations("stock.count")
  const tl = useTranslations("stock.count.live")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tp = useTranslations("stock.products")
  const tn = useTranslations("shell.nav")
  const tabs = useTranslations("shell.tabs.stock")
  const ar = useLocale() === "ar"
  const money = useHalalas()
  const { name: personName, names } = usePeopleNames()
  const itemProblem = useItemProblem()

  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [c, setCount] = React.useState<ApiStockCount | null>(null)
  const [rows, setRows] = React.useState<ApiStockCountLine[]>([])
  const [meta, setMeta] = React.useState({ page: 1, last_page: 1, total: 0 })
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [starting, setStarting] = React.useState(false)
  const [finishing, setFinishing] = React.useState(false)
  const [entering, setEntering] = React.useState<ApiStockCountLine | null>(null)
  // An answer that arrives after a newer page is on the screen is dropped.
  const version = React.useRef(0)

  const apply = React.useCallback((page: ApiStockCountPage) => {
    version.current++
    setCount(page.data)
    setRows(page.lines?.data ?? [])
    setMeta(page.lines?.meta ?? { page: 1, last_page: 1, total: 0 })
    setMore(false)
    setMoreFailed(false)
    setPhase("ready")
  }, [])

  const load = React.useCallback(
    (signal?: AbortSignal) => {
      const mine = ++version.current
      return getStockCount(signal).then(
        (page) => {
          if (!signal?.aborted && mine === version.current) apply(page)
        },
        () => {
          if (!signal?.aborted && mine === version.current) setPhase((p) => (p === "ready" ? p : "error"))
        }
      )
    },
    [apply]
  )

  React.useEffect(() => {
    const ctl = new AbortController()
    void load(ctl.signal)
    return () => ctl.abort()
  }, [load])

  // The queue closes a large count: look again until it has.
  const closing = c?.status === "closing"
  React.useEffect(() => {
    if (!closing) return
    const timer = window.setInterval(() => void load(), CLOSING_MS)
    return () => window.clearInterval(timer)
  }, [closing, load])

  const branchName = c ? (ar ? c.branch.name_ar : c.branch.name_en) : ""
  const crumbs = [{ label: tn("stock"), href: "/stock" }]
  usePageTitle(c ? { title: t("headerTitle", { branch: branchName }), mobileTitle: true, crumbs } : { title: tabs("counts"), crumbs })

  const showMore = () => {
    if (!c || more || meta.page >= meta.last_page) return
    const mine = version.current
    setMore(true)
    setMoreFailed(false)
    listStockCountLines(c.id, meta.page + 1).then(
      (res) => {
        if (mine !== version.current) return
        setRows((old) => [...old, ...res.data.filter((l) => !old.some((o) => o.id === l.id))])
        setMeta(res.meta)
        setMore(false)
      },
      () => {
        if (mine !== version.current) return
        setMore(false)
        setMoreFailed(true)
      }
    )
  }

  /** Run a change of the count. When someone else changed it first, the page is read again and says so. */
  const run = (call: () => Promise<ApiStockCountPage>, done: (page: ApiStockCountPage) => void) => {
    if (busy) return
    setBusy(true)
    call().then(
      (page) => {
        setBusy(false)
        apply(page)
        done(page)
      },
      (e: unknown) => {
        setBusy(false)
        const refused = e instanceof ApiError && e.code.startsWith("count_")
        if (refused) void load()
        toast.error((e instanceof ApiError && itemProblem(e.code, e.product)) || tl(refused ? "changed" : "saveFailed"), { retry: refused ? () => void load() : () => run(call, done) })
      }
    )
  }

  if (phase !== "ready") {
    return (
      <StockFrame>
        {phase === "error" ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="danger"
              title={tl("errorTitle")}
              description={tl("errorText")}
              className="py-16"
              actions={
                <Button
                  variant="outline"
                  onClick={() => {
                    setPhase("loading")
                    void load()
                  }}
                >
                  {tl("retry")}
                </Button>
              }
            />
          </div>
        ) : (
          <div aria-hidden className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
            <Card>
              <Skeleton className="h-7 w-56" />
              <Skeleton className="h-2" />
              {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </Card>
            <Skeleton className="h-52 rounded-xl" />
          </div>
        )}
      </StockFrame>
    )
  }

  const start = starting && <StartCountLive onOpenChange={setStarting} onStarted={apply} />
  if (!c) {
    return (
      <StockFrame>
        <div className="rounded-xl border bg-card" data-flow="st-count-none">
          <EmptyState
            icon="clipboard-tick"
            title={t("none")}
            description={t("noneText")}
            className="py-16"
            actions={
              stockCan("create") && (
                <Button onClick={() => setStarting(true)}>
                  <Icon name="clipboard-tick" size={18} />
                  {ta("startCount")}
                </Button>
              )
            }
          />
        </div>
        {start}
      </StockFrame>
    )
  }

  const d = c.differences
  const net = d?.net_halalas ?? 0
  const togglePause = () => {
    const paused = c.status === "running"
    run(
      () => pauseStockCount(c.id, paused),
      () => (paused ? toast.info(tt("countPaused"), { description: tt("countPausedText") }) : toast.info(tt("countResumed"), { description: tt("countResumedText") }))
    )
  }
  const approve = () =>
    run(
      () => approveStockCount(c.id),
      (page) => page.status === "finished" && toast.success(tt("countFinished"), { description: tt("countFinishedText", { n: d?.items ?? 0 }) })
    )
  const sendBack = () =>
    run(
      () => sendBackStockCount(c.id),
      () => toast.info(tt("countResumed"), { description: tt("countResumedText") })
    )
  const buttons = c.can.approve ? (
    <>
      <Button variant="outline" onClick={sendBack} disabled={busy}>
        {t("sendBack")}
      </Button>
      <Button onClick={approve} disabled={busy}>
        {t("approve")}
      </Button>
    </>
  ) : c.can.pause || c.can.finish ? (
    <>
      {c.can.pause && (
        <Button variant="outline" onClick={togglePause} disabled={busy}>
          {c.status === "paused" ? ta("resume") : ta("pause")}
        </Button>
      )}
      {c.can.finish && (
        <Button onClick={() => setFinishing(true)} data-flow="st-finish" disabled={busy}>
          {ta("finishCount")}
        </Button>
      )}
    </>
  ) : null
  const pct = c.total ? Math.round((c.counted / c.total) * 100) : 0
  const error = c.close_error

  return (
    <StockFrame actions={buttons && <div className="contents max-md:hidden">{buttons}</div>}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <Card flow="st-count-card" title={t("title", { area: c.area ? (ar ? c.area.name_ar : c.area.name_en) : tl("allProducts") })} description={c.blind ? t("blind") : t("open")}>
          <div className="flex flex-col gap-2">
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">{t("progress", { counted: num(c.counted), total: num(c.total), counters: names(c.counters) })}</span>
          </div>
          {c.status === "paused" && <Note>{t("paused")}</Note>}
          {c.awaiting_halalas !== null && <Note tone="warning">{t("awaiting", { amount: money(c.awaiting_halalas) })}</Note>}
          {closing && <Note>{tl("closing")}</Note>}
          {error && <Note tone="destructive">{itemProblem(error.code, error.product) ?? tl("closeFailed")}</Note>}
          <CountLines rows={rows} blind={d === null} onEnter={setEntering} />
          {moreFailed && (
            <p role="alert" className="text-xs text-muted-foreground">
              {tl("moreFailed")}
            </p>
          )}
          {meta.total > rows.length && (
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
                {tp("showing", { shown: num(rows.length), total: num(meta.total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={showMore} disabled={more}>
                {ta("showMore")}
              </Button>
            </footer>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <Card flow="st-count-diffs" title={t("diffs")}>
            <StatGrid>
              <MiniStat label={t("diffItems")} value={d ? num(d.items) : "—"} />
              <MiniStat
                label={t("diffValue")}
                value={d ? money(net) : "—"}
                caption={d ? (net < 0 ? t("netShort") : net > 0 ? t("netExtra") : t("even")) : undefined}
                tone={net === 0 ? undefined : "warning"}
              />
            </StatGrid>
            <Note>{t("rule", { amount: money(c.limit_halalas) })}</Note>
          </Card>
          {c.recount && (
            <RecountCard
              c={c}
              busy={busy}
              onAssign={(p) =>
                run(
                  () => assignStockRecount(c.id, p.id),
                  () => toast.success(tt("recountAssigned", { name: personName(p) }), { description: tt("recountAssignedText", { n: d?.items ?? 0 }) })
                )
              }
            />
          )}
        </div>
      </div>
      {buttons && <MobileActionBar>{buttons}</MobileActionBar>}
      {finishing && c.differences && <FinishCountLive c={c} onOpenChange={setFinishing} onDone={apply} onStale={() => void load()} />}
      {entering && (
        <EnterCountLive
          key={entering.id}
          countId={c.id}
          line={entering}
          onOpenChange={(open) => !open && setEntering(null)}
          onSaved={(line, count) => {
            setCount(count)
            setRows((old) => old.map((l) => (l.id === line.id ? line : l)))
          }}
          onStale={() => void load()}
        />
      )}
      {start}
    </StockFrame>
  )
}

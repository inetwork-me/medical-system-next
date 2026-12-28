"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { listSalesPrescriptions, type ApiSalesRxName, type ApiSalesRxRow, type ApiSalesRxTiles } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { NoAccessCard } from "@/components/shell/permissions"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useSessionUser } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { RxStatus } from "./data"
import { Card, CodeLine, Latin, MiniStat, MobileList, MobileRow, RxStatusBadge, StatGrid, TD, Table, num } from "./parts"
import { salesSessionTabs, seesPrescriptions } from "./session-access"

const RegisterDialog = dynamic(() => import("./register-live").then((m) => m.RegisterDialogLive), { ssr: false })

const PAGE = 20
/** The most rows one request may ask for. */
const MOST = 100
/** The queue is read again while the page is open and visible. */
const POLL = 30_000

type State = { rows: ApiSalesRxRow[]; total: number; more: boolean; tiles: ApiSalesRxTiles; version: string }

const dispenseHref = (no: string) => `/sales/pharmacy/dispense?rx=${encodeURIComponent(no)}`
const statusOf = (x: ApiSalesRxRow): RxStatus => (x.step === "handed_over" ? "handedOver" : x.step)

/** Page 1 of the queue, "Show more", and a quiet read of the rows on screen every 30 seconds. A quiet read that fails keeps the rows. */
function useQueue() {
  const [state, setState] = React.useState<State | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [more, setMore] = React.useState<"idle" | "loading" | "failed">("idle")
  const [now, setNow] = React.useState(() => Date.now())
  const held = React.useRef<State | null>(null)
  const ctl = React.useRef<AbortController | null>(null)
  const put = (s: State) => {
    held.current = s
    setState(s)
  }

  const read = React.useCallback(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const old = held.current
    const limit = Math.min(MOST, Math.max(PAGE, old?.rows.length ?? 0))
    listSalesPrescriptions({ offset: 0, limit, known: old?.version }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setNow(Date.now())
        setFailed(false)
        setMore("idle")
        if (res.data === null) return
        put({ rows: res.data, total: res.meta.total, more: res.meta.more, tiles: res.meta.tiles, version: res.meta.version })
      },
      () => {
        if (c.signal.aborted) return
        setMore("idle")
        if (!held.current) setFailed(true)
      }
    )
  }, [])

  React.useEffect(() => {
    read()
    const seen = () => document.visibilityState === "visible"
    const tick = window.setInterval(() => seen() && read(), POLL)
    const back = () => seen() && read()
    document.addEventListener("visibilitychange", back)
    return () => {
      window.clearInterval(tick)
      document.removeEventListener("visibilitychange", back)
      ctl.current?.abort()
    }
  }, [read])

  const showMore = () => {
    const old = held.current
    if (!old || more === "loading") return
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    setMore("loading")
    listSalesPrescriptions({ offset: old.rows.length, limit: PAGE }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setMore("idle")
        if (res.data === null) return
        const have = new Set(old.rows.map((r) => r.id))
        // The version is of another range, so the next quiet read answers in full.
        put({ rows: [...old.rows, ...res.data.filter((r) => !have.has(r.id))], total: res.meta.total, more: res.meta.more, tiles: res.meta.tiles, version: res.meta.version })
      },
      () => {
        if (!c.signal.aborted) setMore("failed")
      }
    )
  }

  const retry = () => {
    setFailed(false)
    read()
  }
  return { state, failed, more, now, showMore, retry }
}

/** Sales · Pharmacy on the API: the prescriptions Medical records sent to the pharmacy of the session's branch. */
export function PharmacyQueueLive() {
  return seesPrescriptions() ? <Queue /> : <NoAccess />
}

function NoAccess() {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="sales" always only={salesSessionTabs()} />} />
      <NoAccessCard module="sales" />
    </PageContainer>
  )
}

function Queue() {
  const t = useTranslations("sales.pharmacy")
  const ta = useTranslations("sales.actions")
  const ts = useTranslations("sales")
  const tc = useTranslations("common")
  const ar = useLocale() === "ar"
  const user = useSessionUser()
  const { state, failed, more, now, showMore, retry } = useQueue()
  const [register, setRegister] = React.useState(false)
  const side = (x: ApiSalesRxName) => (ar ? x.name_ar : x.name_en)
  const rows = state?.rows
  const tiles = state?.tiles
  const figure = (v: (x: ApiSalesRxTiles) => number) => (tiles ? num(v(tiles)) : failed ? "—" : <Skeleton className="h-7 w-12" />)
  const itemsText = (x: ApiSalesRxRow) => `${ts("items", { n: x.items })} · ${x.controlled ? t("controlled") : x.payer ? side(x.payer) : t("cash")}`
  const waits = (x: ApiSalesRxRow) => (x.approval_items > 0 && x.payer ? t("laterWaits", { n: x.approval_items, insurer: side(x.payer) }) : null)
  const action = (x: ApiSalesRxRow) => (x.step === "handed_over" ? ta("view") : ta("dispense"))
  const longest = tiles?.waiting && tiles.longest_from ? Math.max(0, Math.floor((now - Date.parse(tiles.longest_from)) / 60_000)) : null
  const head = [t("patient"), t("source"), t("prescribedBy"), t("items"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]
  const cols = [undefined, "w-[10%]", "w-[21%]", "w-[15%]", "w-[15%]", "w-[112px]"]

  return (
    <PageContainer>
      <PageHeader
        mobileTabsFirst
        tabs={<ModuleTabsNav module="sales" always only={salesSessionTabs()} counts={tiles?.waiting ? { pharmacy: num(tiles.waiting) } : undefined} />}
        actions={
          <Button variant="outline" onClick={() => setRegister(true)}>
            <Icon name="lock" size={18} />
            {ta("register")}
          </Button>
        }
      />
      <Card
        title={t("title")}
        description={
          <>
            {t("sub", { branch: ar ? user.branch.ar : user.branch.en })}
            <span className="block">
              {t("wasfaty")} · {tc("availability.thirdParty")}
            </span>
          </>
        }
      >
        <StatGrid wide>
          <MiniStat label={t("waiting")} value={figure((x) => x.waiting)} caption={longest === null ? undefined : t("longest", { n: num(longest) })} tone="warning" />
          <MiniStat label={t("ready")} value={figure((x) => x.ready)} />
          <MiniStat label={t("dispensed")} value={figure((x) => x.dispensed)} />
          <MiniStat
            label={t("approvals")}
            value={figure((x) => x.approvals)}
            caption={tiles?.approvals && tiles.approval_payer ? t("waitingFor", { insurer: side(tiles.approval_payer) }) : undefined}
            tone="warning"
          />
        </StatGrid>
        {failed && !rows ? (
          <EmptyState
            icon="danger"
            title={t("errorTitle")}
            description={t("errorText")}
            actions={
              <Button variant="outline" onClick={retry}>
                {tc("actions.tryAgain")}
              </Button>
            }
          />
        ) : !rows ? (
          <div role="status" aria-busy>
            <Table head={head} cols={cols}>
              {[0, 1, 2, 3, 4].map((i) => (
                <tr key={i}>
                  {[0, 1, 2, 3, 4, 5].map((k) => (
                    <td key={k} className={TD}>
                      <Skeleton className={cn("h-3", k === 0 ? "h-8 w-32" : "w-16")} />
                    </td>
                  ))}
                </tr>
              ))}
            </Table>
            <MobileList>
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="border-b py-3 last:border-b-0">
                  <Skeleton className="h-12 w-full" />
                </li>
              ))}
            </MobileList>
          </div>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table head={head} cols={cols}>
              {rows.map((x) => (
                <tr key={x.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{side(x)}</span>
                      <Latin className="self-start text-xs text-muted-foreground">{x.no}</Latin>
                    </div>
                  </td>
                  <td className={TD}>
                    <StatusBadge tone="info" className="self-start">
                      {t("records")}
                    </StatusBadge>
                  </td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{x.prescriber && side(x.prescriber)}</td>
                  <td className={cn(TD, "truncate", x.controlled ? "text-destructive" : "text-foreground")}>
                    {itemsText(x)}
                    {waits(x) && <span className="block truncate text-xs text-muted-foreground">{waits(x)}</span>}
                  </td>
                  <td className={TD}>
                    <RxStatusBadge status={statusOf(x)} />
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow={x.step === "handed_over" ? undefined : "sl-rx-open"} variant="outline" size="sm" asChild>
                      <Link href={dispenseHref(x.no)}>{action(x)}</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <div data-flow="sl-rx-mlist">
              <MobileList>
                {rows.map((x) => (
                  <MobileRow
                    key={x.id}
                    icon="document-text"
                    tone={x.controlled ? "destructive" : "accent"}
                    title={side(x)}
                    sub={
                      <>
                        <CodeLine code={x.no}>{itemsText(x)}</CodeLine>
                        {waits(x) && <span className="block">{waits(x)}</span>}
                      </>
                    }
                    badge={<RxStatusBadge status={statusOf(x)} />}
                    href={dispenseHref(x.no)}
                    label={`${action(x)} ${x.no}`}
                  />
                ))}
              </MobileList>
            </div>
            <div className="flex flex-col items-center gap-2">
              {state.more && (
                <Button variant="outline" onClick={showMore} disabled={more === "loading"} aria-busy={more === "loading"}>
                  {ta("showMore")}
                </Button>
              )}
              {more === "failed" && (
                <p role="alert" className="text-xs text-destructive">
                  {t("moreFailed")}
                </p>
              )}
              <p className="text-xs text-muted-foreground tabular-nums">{t("showing", { n: num(rows.length), total: num(state.total) })}</p>
            </div>
          </>
        )}
      </Card>
      {register && <RegisterDialog onOpenChange={setRegister} />}
    </PageContainer>
  )
}

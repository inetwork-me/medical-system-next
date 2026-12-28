"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { listSupportRequests, type ApiSupportFilter, type ApiSupportRequestList, type ApiSupportRequestRow } from "@/lib/api"
import { bi } from "@/lib/mock/bi"
import { readOrgBranding, subscribeOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, HELP_HREF, HelpFrame, Latin, MiniStat, MobileList, MobileRow, NEW_REQUEST_HREF, PriorityText, StatGrid, Table, TD, num, requestHref } from "./parts"
import { RequestsTab } from "./requests"
import { SupportStatus, useSupportText } from "./support"
import { setOpenSupportRequests } from "./support-badge"

const FIRST = 5
const MORE = 10
const TYPING_MS = 200

type Got = { key: string; rows: ApiSupportRequestRow[]; total: number }
type Head = { seesAll: boolean; counts: NonNullable<ApiSupportRequestList["counts"]>; tiles: NonNullable<ApiSupportRequestList["tiles"]> }

/** The list with its counts and tiles: five rows, then ten more at a time. Old rows stay in view while a new search or filter is read. */
function useSupportRequests(filter: ApiSupportFilter, q: string) {
  const key = `${filter}|${q}`
  const [attempt, setAttempt] = React.useState(0)
  const [head, setHead] = React.useState<Head | null>(null)
  const [got, setGot] = React.useState<Got | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [adding, setAdding] = React.useState(false)
  const ask = `${key}|${attempt}`
  const askRef = React.useRef(ask)
  React.useEffect(() => {
    askRef.current = ask
    const abort = new AbortController()
    listSupportRequests({ filter, q, skip: 0, take: FIRST }, abort.signal).then(
      (r) => {
        if (abort.signal.aborted) return
        setGot({ key: ask, rows: r.data, total: r.meta.total })
        if (r.counts && r.tiles) {
          setHead({ seesAll: r.meta.sees_all, counts: r.counts, tiles: r.tiles })
          setOpenSupportRequests(r.counts.open)
        }
      },
      () => !abort.signal.aborted && setFailed(ask)
    )
    return () => abort.abort()
  }, [ask, filter, q])
  const error = failed === ask
  return {
    head,
    got,
    error,
    busy: !error && got?.key !== ask,
    adding,
    reload: () => setAttempt((n) => n + 1),
    /** Resolves to the number of rows added. */
    more: async () => {
      if (!got || got.key !== ask) return 0
      setAdding(true)
      try {
        const r = await listSupportRequests({ filter, q, skip: got.rows.length, take: MORE })
        if (askRef.current !== ask) return 0
        const seen = new Set(got.rows.map((x) => x.number))
        const fresh = r.data.filter((x) => !seen.has(x.number))
        setGot({ key: ask, rows: [...got.rows, ...fresh], total: r.meta.total })
        return fresh.length
      } finally {
        setAdding(false)
      }
    },
  }
}

/** Support requests on a real session (HLP-08): tiles, search and filters, the table with "Show more". */
export function LiveRequestsTab() {
  const t = useTranslations("help.requests")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tl = useTranslations("help.load")
  const tc = useTranslations("common.actions")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const { ar, area, person, when } = useSupportText()
  const branding = React.useSyncExternalStore(subscribeOrgBranding, readOrgBranding, () => null)
  const [typed, setTyped] = React.useState("")
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<ApiSupportFilter>("all")
  usePageTitle({ title: tg("requests"), crumbs: [{ label: tn("help"), href: HELP_HREF }] })
  React.useEffect(() => {
    const wait = window.setTimeout(() => setQ(typed.trim()), TYPING_MS)
    return () => window.clearTimeout(wait)
  }, [typed])
  const { head, got, error, busy, adding, reload, more } = useSupportRequests(filter, q)
  const mayCreate = holdsPermission("help.requests.create")
  const newRequest = mayCreate && (
    <Button asChild>
      <Link href={NEW_REQUEST_HREF}>
        <Icon name="add" size={18} />
        {ta("newRequest")}
      </Link>
    </Button>
  )
  const showMore = () =>
    void more().then(
      (n) => n > 0 && toast.info(tt("more", { n }), { description: tt("moreText") }),
      () => toast.error(tl("error"), { description: tl("errorText"), retry: showMore })
    )
  const minutes = head?.tiles.first_reply_minutes ?? null
  const rows = got?.rows ?? []
  const waitingFor = head?.tiles.waiting_subject?.split(" ").slice(0, 2).join(" ")
  const group = branding ? bi(branding.short, ar ? "ar" : "en") : ""
  const kind = (r: ApiSupportRequestRow) => (r.priority === null ? <span className="text-foreground">{t("idea")}</span> : <PriorityText p={r.priority} />)
  return (
    <HelpFrame actions={newRequest || undefined}>
      <Card title={t("title")} description={!head ? undefined : head.seesAll ? t("subAll", { group }) : t("ownOnly")}>
        {head ? (
          <StatGrid wide>
            <MiniStat label={t("open")} value={num(head.counts.open)} />
            <MiniStat label={t("waiting")} value={num(head.counts.waiting)} caption={waitingFor || undefined} tone="warning" />
            <MiniStat label={t("firstReply")} value={minutes === null ? "–" : t("hm", { h: Math.floor(minutes / 60), m: minutes % 60 })} caption={minutes === null ? t("noReplyYet") : t("avg")} />
            <MiniStat label={t("solved")} value={num(head.tiles.solved_this_month)} />
          </StatGrid>
        ) : (
          !error && (
            <StatGrid wide>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20 rounded-[10px]" />
              ))}
            </StatGrid>
          )
        )}
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={setFilter}
              aria-label={t("title")}
              className="*:h-6 max-xl:min-w-max"
              options={[
                { value: "open" as ApiSupportFilter, label: t("filterOpen", { n: head?.counts.open ?? 0 }) },
                { value: "waiting" as ApiSupportFilter, label: t("filterWaiting", { n: head?.counts.waiting ?? 0 }) },
                { value: "solved" as ApiSupportFilter, label: t("filterSolved") },
                { value: "all" as ApiSupportFilter, label: t("filterAll") },
              ]}
            />
          </div>
        </div>
        {error ? (
          <EmptyState icon="danger" title={tl("error")} description={tl("errorText")} className="py-16" actions={<Button onClick={reload}>{tc("tryAgain")}</Button>} />
        ) : !got ? (
          <div role="status" aria-busy className="flex flex-col gap-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          q || filter !== "all" ? (
            <EmptyState icon="search-normal-1" title={t("noMatch")} className="py-16" />
          ) : (
            <EmptyState icon="message-question" title={t("none")} className="py-16" actions={newRequest || undefined} />
          )
        ) : (
          <div aria-busy={busy} className={cn("flex flex-col gap-4 transition-opacity", busy && "opacity-60")}>
            <Table head={[t("request"), t("openedBy"), t("priority"), t("status"), t("updated"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[16%]", "w-[10%]", "w-[15%]", "w-[11%]", "w-[88px]"]}>
              {rows.map((r) => (
                <tr key={r.number}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <bdi className="truncate text-sm text-foreground">{r.subject || "—"}</bdi>
                      <span className="truncate text-xs text-muted-foreground">{ar ? <>{area(r.area).split(" › ")[0]} · <Latin>{r.number}</Latin></> : <><Latin>{r.number}</Latin> · {area(r.area).split(" › ")[0]}</>}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "truncate text-foreground")}>{person(r.opened_by)}</td>
                  <td className={TD}>{kind(r)}</td>
                  <td className={TD}>
                    <SupportStatus status={r.status} />
                  </td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{when(r.updated_at)}</td>
                  <td className={cn(TD, "text-end")}>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={requestHref(r.number)}>{ta("open")}</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {rows.map((r) => (
                <MobileRow key={r.number} icon="message-question" title={<bdi>{r.subject || "—"}</bdi>} sub={<>{when(r.updated_at)} · <Latin>{r.number}</Latin></>} badge={<SupportStatus status={r.status} />} href={requestHref(r.number)} label={r.number} />
              ))}
            </MobileList>
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("showing", { n: rows.length, total: got.total })}</span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={showMore} disabled={busy || adding || rows.length >= got.total}>
                <Icon name="add" size={16} />
                {ta("showMore")}
              </Button>
            </footer>
          </div>
        )}
      </Card>
    </HelpFrame>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function RequestsRoute() {
  return useSampleData() ? <RequestsTab /> : <LiveRequestsTab />
}

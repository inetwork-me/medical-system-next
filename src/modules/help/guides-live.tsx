"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  answerHelpGuideRequest,
  listHelpGuideRequests,
  listHelpGuides,
  restoreHelpGuide,
  type ApiHelpGuideFilter,
  type ApiHelpGuideList,
  type ApiHelpGuideRequest,
  type ApiHelpGuideRow,
} from "@/lib/api"
import { readOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { GuidesTab } from "./guides"
import { isHelpLive } from "./help-access"
import { HelpLoadFailed, both } from "./live"
import { Card, GuideBadge, HelpFrame, MiniStat, MobileList, MobileRow, Note, StatGrid, Table, TD, editHref, guideHref, num, useHelpText } from "./parts"

const FIRST = 6
const GUIDE_PATH = "/help/guides/guide"
const EDIT_PATH = "/help/guides/edit"

/* ------------------------------------------------------------------ reading */

type View = { rows: ApiHelpGuideRow[]; meta: ApiHelpGuideList["meta"] | null }

/** The rows of a filter and a search, from the API, and more of them on request. The rows on the screen stay while the next answer is on its way. */
function useGuideList(filter: ApiHelpGuideFilter, q: string) {
  const [view, setView] = React.useState<View>({ rows: [], meta: null })
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = React.useState<"idle" | "loading" | "failed">("idle")
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current = c
    const timer = window.setTimeout(
      () =>
        listHelpGuides({ filter, q, offset: 0 }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, meta: res.meta })
            setMore("idle")
            setPhase("ready")
          },
          () => !c.signal.aborted && setPhase("error")
        ),
      q ? 200 : 0
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [filter, q, tick])

  const showMore = () => {
    const c = ctl.current
    if (!c || more === "loading") return
    setMore("loading")
    listHelpGuides({ filter, q, offset: view.rows.length }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: [...v.rows, ...res.data.filter((r) => !v.rows.some((x) => x.id === r.id))], meta: res.meta }))
        setMore("idle")
      },
      () => !c.signal.aborted && setMore("failed")
    )
  }
  const reload = React.useCallback(() => {
    setPhase((p) => (p === "error" ? "loading" : p))
    setTick((n) => n + 1)
  }, [])
  return { ...view, phase, more, showMore, reload }
}

/* ------------------------------------------------------------------ parts */

/** A link to a page of the guides; while that page is not on the API it is switched off and says so. */
function PageButton({ path, href, icon, size, children }: { path: string; href: string; icon?: boolean; size?: "sm"; children: React.ReactNode }) {
  const tav = useTranslations("common.availability")
  const inside = (
    <>
      {icon && <Icon name="add" size={18} />}
      {children}
    </>
  )
  if (isHelpLive(path)) {
    return (
      <Button variant={icon ? "default" : "outline"} size={size} asChild>
        <Link href={href}>{inside}</Link>
      </Button>
    )
  }
  return (
    <span title={tav("notAvailable")} className="inline-flex cursor-not-allowed">
      <Button variant={icon ? "default" : "outline"} size={size} disabled>
        {inside}
        <span className="sr-only">{tav("notAvailable")}</span>
      </Button>
    </span>
  )
}

/** The guides colleagues asked for: write it, or say that it is not needed (D461). */
function RequestsDialog({ onAnswered, onOpenChange }: { onAnswered: () => void; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("help.guides")
  const ta = useTranslations("help.actions")
  const tl = useTranslations("help.load")
  const tc = useTranslations("common.actions")
  const { b, date } = useHelpText()
  const [rows, setRows] = React.useState<ApiHelpGuideRequest[] | null>(null)
  const [total, setTotal] = React.useState(0)
  const [failed, setFailed] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState<number | null>(null)
  const [refused, setRefused] = React.useState<"answered" | "failed" | null>(null)

  const load = React.useCallback((offset: number, signal?: AbortSignal) => {
    return listHelpGuideRequests(offset, signal).then(
      (res) => {
        if (signal?.aborted) return
        setRows((old) => (offset === 0 || !old ? res.data : [...old, ...res.data.filter((r) => !old.some((x) => x.id === r.id))]))
        setTotal(res.meta.total)
        setFailed(false)
        setLoading(false)
      },
      () => {
        if (signal?.aborted) return
        setFailed(true)
        setLoading(false)
      }
    )
  }, [])
  React.useEffect(() => {
    const c = new AbortController()
    void load(0, c.signal)
    return () => c.abort()
  }, [load])
  const again = (offset: number) => {
    setLoading(true)
    setFailed(false)
    void load(offset)
  }

  const gone = (id: number) => {
    setRows((old) => old?.filter((r) => r.id !== id) ?? null)
    setTotal((n) => Math.max(0, n - 1))
    onAnswered()
  }
  const notNeeded = async (id: number) => {
    setBusy(id)
    setRefused(null)
    try {
      await answerHelpGuideRequest(id, "not_needed")
      gone(id)
    } catch (e) {
      if (e instanceof ApiError && (e.code === "guide_request_answered" || e.status === 404)) {
        setRefused("answered")
        gone(id)
      } else setRefused("failed")
    }
    setBusy(null)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="message-question"
      title={t("asked")}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("close")}
        </Button>
      }
    >
      {refused && <Note tone="destructive">{t(refused === "answered" ? "requestAnswered" : "actionFailed")}</Note>}
      {rows === null ? (
        failed ? (
          <EmptyState icon="danger" title={tl("error")} description={tl("errorText")} actions={<Button onClick={() => again(0)}>{tc("tryAgain")}</Button>} />
        ) : (
          <div role="status" aria-busy className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        )
      ) : rows.length === 0 && total === 0 ? (
        <EmptyState icon="message-question" title={t("noRequests")} />
      ) : (
        <ul className="flex flex-col divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 py-3 first:pt-0">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span dir="auto" className="text-sm text-foreground">
                  {r.topic}
                </span>
                {r.reason && (
                  <span dir="auto" className="text-xs whitespace-pre-line text-muted-foreground">
                    {r.reason}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">{[r.asked_by && b(both(r.asked_by.name, r.asked_by.name_ar)), date(r.asked_at)].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <PageButton path={EDIT_PATH} href={`${EDIT_PATH}?request=${r.id}`} size="sm">
                  {t("writeIt")}
                </PageButton>
                <Button variant="ghost" size="sm" loading={busy === r.id} disabled={busy !== null} onClick={() => notNeeded(r.id)}>
                  {t("notNeeded")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows !== null && failed && <Note tone="destructive">{tl("error")}</Note>}
      {rows !== null && rows.length < total && (
        <Button variant="outline" size="sm" loading={loading} onClick={() => again(rows.length)}>
          <Icon name="add" size={16} />
          {ta("showMore")}
        </Button>
      )}
    </ResponsiveDialog>
  )
}

function RowsLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-2">
      {Array.from({ length: FIRST }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ page */

/** The clinic's own guides on a real session (HLP-05): search, filter and pages run on the server; a reader gets published guides only. */
function LiveGuides() {
  const t = useTranslations("help.guides")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.tabs")
  const { b, date, ar } = useHelpText()
  const writes = holdsPermission("help.guides.edit")
  const restores = holdsPermission("help.guides.delete")
  const [text, setText] = React.useState("")
  const [filter, setFilter] = React.useState<ApiHelpGuideFilter>("all")
  const [asked, setAsked] = React.useState(false)
  const [busy, setBusy] = React.useState<number | null>(null)
  const q = text.trim()
  const { rows, meta, phase, more, showMore, reload } = useGuideList(filter, q)

  const brand = readOrgBranding()
  const group = brand ? b(brand.short) : ""
  const title = group ? tt("guidesOf", { name: group }) : tt("guidesPlain")
  const list = (names: string[]) => names.join(ar ? "، " : ", ")
  const name = (x: { name_en: string; name_ar: string | null }) => b(both(x.name_en, x.name_ar))
  const where = (g: ApiHelpGuideRow) => (g.branches.length === 0 ? t("all") : list(g.branches.map(name)))
  const who = (g: ApiHelpGuideRow) => list(g.roles.map(name))
  const by = (g: ApiHelpGuideRow) => [g.owner && b(both(g.owner.name, g.owner.name_ar)), date(g.updated_on)].filter(Boolean).join(" · ")
  const badge = (g: ApiHelpGuideRow) =>
    g.status === "archived" ? <StatusBadge tone="neutral">{t("archived")}</StatusBadge> : <GuideBadge status={g.status === "review_due" ? "reviewDue" : g.status} />

  const bringBack = async (id: number) => {
    setBusy(id)
    try {
      await restoreHelpGuide(id)
      toast.success(t("restored"))
      reload()
    } catch (e) {
      toast.error(t("actionFailed"), { retry: () => void bringBack(id) })
      if (e instanceof ApiError && (e.status === 404 || e.code === "guide_not_archived")) reload()
    }
    setBusy(null)
  }
  const action = (g: ApiHelpGuideRow) => {
    if (g.status === "archived") {
      return restores ? (
        <Button variant="outline" size="sm" loading={busy === g.id} disabled={busy !== null} onClick={() => bringBack(g.id)}>
          {t("restore")}
        </Button>
      ) : null
    }
    return (
      <PageButton path={writes ? EDIT_PATH : GUIDE_PATH} href={writes ? editHref(String(g.id)) : guideHref(String(g.id))} size="sm">
        {writes ? ta("edit") : ta("open")}
      </PageButton>
    )
  }
  /** A draft that was never published has nothing to read; an archived guide comes back first. */
  const opens = (g: ApiHelpGuideRow) => (g.status === "archived" ? null : g.status === "draft" ? (isHelpLive(EDIT_PATH) ? editHref(String(g.id)) : null) : isHelpLive(GUIDE_PATH) ? guideHref(String(g.id)) : null)

  const counts = meta?.counts
  const newGuide = (
    <PageButton path={EDIT_PATH} href={EDIT_PATH} icon>
      {ta("newGuide")}
    </PageButton>
  )
  const none = phase === "ready" && counts?.all === 0 && !counts.archived && !q

  let body: React.ReactNode
  if (phase === "error") body = <HelpLoadFailed onRetry={reload} />
  else if (none) body = <EmptyState icon="document-text" title={t("none")} description={writes ? undefined : t("noneText")} className="py-12" actions={writes && newGuide} />
  else {
    const options: { value: ApiHelpGuideFilter; label: string }[] = [
      { value: "all", label: t("filterAll", { n: counts?.all ?? 0 }) },
      { value: "published", label: t("filterPublished", { n: counts?.published ?? 0 }) },
    ]
    if (writes) {
      options.push(
        { value: "draft", label: t("filterDrafts", { n: counts?.draft ?? 0 }) },
        { value: "review_due", label: t("filterReview", { n: counts?.review_due ?? 0 }) },
        { value: "archived", label: t("filterArchived", { n: counts?.archived ?? 0 }) }
      )
    }
    body = (
      <>
        <StatGrid wide={writes}>
          {!counts ? (
            Array.from({ length: writes ? 4 : 2 }, (_, i) => <Skeleton key={i} className="h-18 w-full rounded-lg" />)
          ) : (
            <>
              <MiniStat label={t("published")} value={num(counts.published)} />
              {writes && <MiniStat label={t("drafts")} value={num(counts.draft ?? 0)} />}
              {writes && <MiniStat label={t("reviewDue")} value={num(counts.review_due ?? 0)} caption={t("reviewPassed")} tone="warning" />}
              <MiniStat label={t("read")} value={num(counts.reads)} />
            </>
          )}
        </StatGrid>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={title} className="*:h-6 max-xl:min-w-max" options={options} />
          </div>
        </div>
        {phase === "loading" ? (
          <RowsLoading />
        ) : rows.length === 0 ? (
          <EmptyState icon="search-normal-1" title={t("noMatch")} className="py-10" />
        ) : (
          <>
            <Table
              head={[t("guide"), t("branches"), t("who"), t("status"), t("reads"), <span key="a" className="sr-only">{writes ? ta("edit") : ta("open")}</span>]}
              cols={[undefined, "w-[11%]", "w-[18%]", "w-[13%]", "w-[8%]", filter === "archived" ? "w-[180px]" : "w-[88px]"]}
            >
              {rows.map((g) => {
                const href = opens(g)
                const text = (
                  <>
                    <span dir="auto" className="truncate text-start text-sm text-foreground">
                      {g.title || t("untitled")}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{by(g)}</span>
                  </>
                )
                return (
                  <tr key={g.id}>
                    <td className={TD}>
                      {href ? (
                        <Link href={href} className="flex min-w-0 flex-col gap-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                          {text}
                        </Link>
                      ) : (
                        <span className="flex min-w-0 flex-col gap-0.5">{text}</span>
                      )}
                    </td>
                    <td title={where(g)} className={cn(TD, "truncate text-foreground")}>
                      {where(g)}
                    </td>
                    <td title={who(g)} className={cn(TD, "truncate text-muted-foreground")}>
                      {who(g)}
                    </td>
                    <td className={TD}>{badge(g)}</td>
                    <td className={cn(TD, "tabular-nums text-foreground")}>{g.status === "draft" ? "—" : num(g.reads)}</td>
                    <td className={cn(TD, "text-end")}>{action(g)}</td>
                  </tr>
                )
              })}
            </Table>
            <MobileList>
              {rows.map((g) => (
                <React.Fragment key={g.id}>
                  <MobileRow icon="buildings" title={<span dir="auto">{g.title || t("untitled")}</span>} sub={[where(g), who(g)].filter(Boolean).join(" · ")} badge={badge(g)} href={opens(g) ?? undefined} label={g.title || t("untitled")} />
                  {g.status === "archived" && restores && <li className="pb-3">{action(g)}</li>}
                </React.Fragment>
              ))}
            </MobileList>
          </>
        )}
        {more === "failed" && <Note tone="destructive">{t("actionFailed")}</Note>}
        {phase === "ready" && rows.length > 0 && (
          <footer className="flex items-center gap-3">
            <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("showing", { n: rows.length, total: meta?.total ?? rows.length })}</span>
            <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={showMore} loading={more === "loading"} disabled={rows.length >= (meta?.total ?? 0)}>
              <Icon name="add" size={16} />
              {ta("showMore")}
            </Button>
          </footer>
        )}
      </>
    )
  }

  return (
    <HelpFrame actions={writes && newGuide}>
      <Card
        title={title}
        description={group ? t("subOf", { name: group }) : t("subPlain")}
        action={
          writes && !!meta?.requests ? (
            <Button variant="outline" size="sm" onClick={() => setAsked(true)}>
              <Icon name="message-question" size={16} />
              {t("askedCount", { n: meta.requests })}
            </Button>
          ) : undefined
        }
      >
        {body}
      </Card>
      {asked && (
        <RequestsDialog
          onAnswered={reload}
          onOpenChange={() => setAsked(false)}
        />
      )}
    </HelpFrame>
  )
}

export function GuidesRoute() {
  return useSampleData() ? <GuidesTab /> : <LiveGuides />
}

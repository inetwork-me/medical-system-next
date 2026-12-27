"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import {
  ApiError,
  declineAccountQuote,
  duplicateAccountQuote,
  getSalesAccount,
  listAccountActivity,
  listAccountPrices,
  reactivateSalesAccount,
  type ApiAccountActivityRow,
  type ApiAccountOrderRow,
  type ApiAccountQuoteRow,
  type ApiSalesAccountPage,
} from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ACCOUNTS_HREF, MobilePageBar, orderHref } from "./frame"
import { codeOf, useSalesLive } from "./live"
import { ORDER_STATUS } from "./orders-live"
import { Bar, Card, Initials, KvRows, Latin, Note, OrderStatusBadge, QuoteBadge, TD, ltr, num } from "./parts"
import { useAccountLookups } from "./use-account-lookups"
import { useAccountPapers } from "./use-account-papers"

/** The dialogs, loaded when they open. */
const SaveAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.SaveAccountLive), { ssr: false })
const DeactivateAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.DeactivateAccountLive), { ssr: false })
const DeleteAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.DeleteAccountLive), { ssr: false })
const QuoteBuilderLive = dynamic(() => import("./quote-builder-live").then((m) => m.QuoteBuilderLive), { ssr: false })
const CancelQuoteLive = dynamic(() => import("./quote-dialogs-live").then((m) => m.CancelQuoteLive), { ssr: false })
const AcceptQuoteLive = dynamic(() => import("./quote-dialogs-live").then((m) => m.AcceptQuoteLive), { ssr: false })
const PricesLive = dynamic(() => import("./quote-dialogs-live").then((m) => m.PricesLive), { ssr: false })

type Loaded = { state: "loading" } | { state: "ready"; account: ApiSalesAccountPage } | { state: "missing" } | { state: "error" }
type Dialog = { kind: "new" | "edit" | "deactivate" | "delete" | "prices" } | { kind: "quote" | "cancel" | "accept"; quote: ApiAccountQuoteRow } | null

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase()

/** One business account on the API: their prices, quotes and orders | credit, contacts, details. One read; the dialogs' code loads when one opens. */
export function AccountPageLive() {
  const t = useTranslations("sales.account")
  const tl = useTranslations("sales.counter.live")
  const id = useSearchParams().get("id") ?? ""
  const valid = /^\d{1,18}$/.test(id)
  const [data, setData] = React.useState<{ id: string } & Loaded>({ id, state: "loading" })
  const [tick, setTick] = React.useState(0)
  const reload = React.useCallback(() => setTick((n) => n + 1), [])

  React.useEffect(() => {
    if (!valid) return
    const ctl = new AbortController()
    getSalesAccount(id, ctl.signal).then(
      (res) => !ctl.signal.aborted && setData({ id, state: "ready", account: res.data }),
      (e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 404) return setData({ id, state: "missing" })
        // A page that is open stays open when reading it again fails.
        setData((old) => (old.id === id && old.state === "ready" ? old : { id, state: "error" }))
      }
    )
    return () => ctl.abort()
  }, [id, valid, tick])

  const shown: Loaded = !valid ? { state: "missing" } : data.id === id ? data : { state: "loading" }
  if (shown.state === "ready") return <AccountView key={id} account={shown.account} patch={(change) => setData((old) => (old.id === id && old.state === "ready" ? { ...old, account: change(old.account) } : old))} reload={reload} />
  if (shown.state === "loading") return <AccountSkeleton />
  const missing = shown.state === "missing"
  return (
    <Frame title={t("back")}>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon={missing ? "buildings" : "danger"}
          title={missing ? t("notFound") : t("loadFailed")}
          description={missing ? t("notFoundText") : tl("retryText")}
          className="py-16"
          actions={
            missing ? (
              <Button variant="outline" asChild>
                <Link href={ACCOUNTS_HREF}>{t("back")}</Link>
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setData({ id, state: "loading" })
                  reload()
                }}
              >
                {tl("retry")}
              </Button>
            )
          }
        />
      </div>
    </Frame>
  )
}

function useCrumbs() {
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  return [
    { label: tn("sales"), href: "/sales" },
    { label: tp("accounts"), href: ACCOUNTS_HREF },
  ]
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  const crumbs = useCrumbs()
  return (
    <>
      <PageTitle title={title} crumbs={crumbs.slice(0, 1)} back={ACCOUNTS_HREF} />
      <PageContainer>{children}</PageContainer>
    </>
  )
}

const GRID = "grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6"
const COLUMN = "flex min-w-0 flex-col gap-4 xl:gap-6"

/** The cards with their headings; the rows are skeletons. */
function AccountSkeleton() {
  const t = useTranslations("sales.account")
  const rows = (n: number) => (
    <div aria-hidden className="flex flex-col gap-3">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className="h-9" />
      ))}
    </div>
  )
  return (
    <Frame title={t("back")}>
      <div className={GRID} aria-busy>
        <div className={COLUMN}>
          <Card title={t("prices")}>{rows(4)}</Card>
          <Card title={t("quotes")}>{rows(4)}</Card>
        </div>
        <div className={COLUMN}>
          <Card title={t("credit")}>{rows(2)}</Card>
          <Card title={t("details")}>{rows(3)}</Card>
        </div>
      </div>
    </Frame>
  )
}

/** Reads the next page of a list, one at a time. */
function useMore<T>(read: (shown: number) => Promise<{ rows: T[]; total: number }>, done: (page: { rows: T[]; total: number }) => void) {
  const [state, setState] = React.useState<"idle" | "busy" | "failed">("idle")
  const more = (shown: number) => {
    if (state === "busy") return
    setState("busy")
    read(shown).then(
      (page) => {
        setState("idle")
        done(page)
      },
      () => setState("failed")
    )
  }
  return { more, busy: state === "busy", failed: state === "failed" }
}

/** Rows that are there already are not repeated. */
function joined<T>(rows: T[], next: T[], keyOf: (row: T) => string): T[] {
  const have = new Set(rows.map(keyOf))
  return [...rows, ...next.filter((r) => !have.has(keyOf(r)))]
}

function ShowMore({ shown, total, busy, failed, onMore }: { shown: number; total: number; busy: boolean; failed: boolean; onMore: () => void }) {
  const t = useTranslations("sales.account")
  const ta = useTranslations("sales.actions")
  if (shown >= total) return null
  return (
    <>
      {failed && (
        <p role="alert" className="text-xs text-muted-foreground">
          {t("moreFailed")}
        </p>
      )}
      <footer className="flex items-center gap-3">
        <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
          {t("showing", { n: num(shown), total: num(total) })}
        </span>
        <Button variant="outline" size="sm" onClick={onMore} loading={busy}>
          {ta("showMore")}
        </Button>
      </footer>
    </>
  )
}

const rowKey = (r: ApiAccountActivityRow) => `${r.kind}:${r.no}`
const PRICES_PAGE = 20

/** `patch` changes the account as it is then, so an answer that comes late loses nothing. */
function AccountView({ account: a, patch, reload }: { account: ApiSalesAccountPage; patch: (change: (a: ApiSalesAccountPage) => ApiSalesAccountPage) => void; reload: () => void }) {
  const t = useTranslations("sales.account")
  const ta = useTranslations("sales.actions")
  const tb = useTranslations("sales.biz")
  const tm = useTranslations("sales.biz.amenu")
  const tt = useTranslations("sales.biz.acctToast")
  const tq = useTranslations("sales.biz.quoteToast")
  const tl = useTranslations("sales.counter.live")
  const tv = useTranslations("common.availability")
  const router = useRouter()
  const crumbs = useCrumbs()
  const { named, money, dates } = useSalesLive()
  const lookups = useAccountLookups()
  const papers = useAccountPapers()
  const keyFor = useRequestKey()
  const presses = React.useRef(0)
  const [dlg, setDlg] = React.useState<Dialog>(null)
  const [busy, setBusy] = React.useState(false)
  const close = (open: boolean) => !open && setDlg(null)

  const morePrices = useMore(
    (shown) => listAccountPrices(a.id, Math.floor(shown / PRICES_PAGE) + 1).then((res) => res.data),
    (page) => patch((old) => ({ ...old, prices: { ...old.prices, total: page.total, rows: joined(old.prices.rows, page.rows, (p) => p.key) } }))
  )
  const moreActivity = useMore(
    (shown) => listAccountActivity(a.id, shown).then((res) => res.data),
    (page) => patch((old) => ({ ...old, activity: { total: page.total, rows: joined(old.activity.rows, page.rows, rowKey) } }))
  )

  const whole = (n: number) => money(n, { whole: true })
  const day = (iso: string) => `${dates.dayMonth(iso)}${dates.year(iso) === dates.year(new Date()) ? "" : ` ${dates.year(iso)}`}`
  const canManage = holdsPermission("sales.accounts.manage")
  const canQuote = holdsPermission("sales.quotes.create")
  const canPrint = holdsPermission("sales.view")
  const canAct = canQuote && a.active
  const name = named(a)

  /** A quote that was made or changed, in its place or on top, with the figures that follow from it. */
  const putQuote = (q: ApiAccountQuoteRow, order?: ApiAccountOrderRow) =>
    patch((old) => {
      const { rows, total } = old.activity
      const known = rows.some((r) => rowKey(r) === rowKey(q))
      const next: ApiAccountActivityRow[] = known ? rows.map((r) => (rowKey(r) === rowKey(q) ? q : r)) : [q, ...rows]
      const open = old.open_quotes.filter((no) => no !== q.no)
      const orders = order && !rows.some((r) => rowKey(r) === rowKey(order)) ? [order] : []
      return {
        ...old,
        used: true,
        open_quotes: q.status === "waiting" ? [...open, q.no] : open,
        activity: { rows: [...orders, ...next], total: total + (known ? 0 : 1) + orders.length },
      }
    })
  const saved = (q: ApiAccountQuoteRow) => {
    putQuote(q)
    if (q.status === "waiting") papers.printQuote(q.no)
  }

  /** One press of an action without a window. */
  const run = <T,>(call: () => Promise<{ data: T }>, done: (x: T) => void, failed: string) => {
    if (busy) return
    setBusy(true)
    call().then(
      (res) => {
        setBusy(false)
        done(res.data)
      },
      (e: unknown) => {
        setBusy(false)
        const code = codeOf(e)
        const description = code === "quote_not_waiting" ? tb("builder.moment") : code === "item_gone" || code === "rx_only" ? tl("nothingSaved") : tl("retryText")
        toast.error(failed, { description, retry: () => run(call, done, failed) })
      }
    )
  }
  const turnOn = () =>
    run(
      () => reactivateSalesAccount(a.id),
      (x) => {
        patch((old) => ({ ...old, ...x }))
        toast.success(tt("reactivated"), { description: tt("reactivatedText", { name }) })
      },
      tq("failed")
    )
  const duplicate = (q: ApiAccountQuoteRow) => {
    presses.current += 1
    const key = keyFor({ no: q.no, press: presses.current })
    run(
      () => duplicateAccountQuote(q.no, key),
      (x) => {
        putQuote(x.quote)
        toast.success(tq("duplicated", { id: ltr(x.quote.no) }), { description: tq("duplicatedText") })
      },
      tq("failed")
    )
  }
  const decline = (q: ApiAccountQuoteRow) =>
    run(
      () => declineAccountQuote(q.no),
      (x) => {
        putQuote(x)
        toast.success(tq("declined", { id: ltr(x.no) }), { description: tq("cancelledText") })
      },
      tq("failed")
    )

  const accountItems: ActionItem[] = canManage
    ? [
        { key: "edit", icon: "edit-2", label: tm("edit"), onSelect: () => setDlg({ kind: "edit" }) },
        !a.active
          ? { key: "on", icon: "repeat", label: tm("reactivate"), disabled: busy, onSelect: turnOn }
          : a.used
            ? { key: "off", icon: "pause-circle", label: tm("deactivate"), destructive: true, onSelect: () => setDlg({ kind: "deactivate" }) }
            : { key: "delete", icon: "trash", label: tm("delete"), destructive: true, onSelect: () => setDlg({ kind: "delete" }) },
      ]
    : []

  const quoteItems = (q: ApiAccountQuoteRow): (ActionItem | false)[] => {
    const closed = q.status === "cancelled" || q.status === "accepted" || q.status === "declined"
    const unsent = q.status === "draft" || q.status === "approval"
    const waiting = q.status === "waiting"
    const edit = () => setDlg({ kind: "quote", quote: q })
    return [
      // A quote the company has opens on paper; one it does not have yet opens in the window.
      { key: "open", icon: "document-text", label: tb("qmenu.open"), disabled: papers.opening, onSelect: () => (unsent ? edit() : papers.printQuote(q.no)) },
      !closed && a.active && { key: "edit", icon: "edit-2", label: tb("qmenu.edit"), onSelect: edit },
      a.active && { key: "dup", icon: "copy", label: tb("qmenu.duplicate"), disabled: busy, onSelect: () => duplicate(q) },
      waiting && a.active && { key: "accept", icon: "tick-circle", label: tb("qmenu.accept"), onSelect: () => setDlg({ kind: "accept", quote: q }) },
      waiting && { key: "decline", icon: "minus", label: tb("qmenu.decline"), disabled: busy, onSelect: () => decline(q) },
      !closed && { key: "cancel", icon: "close-circle", label: tb("qmenu.cancel"), destructive: true, onSelect: () => setDlg({ kind: "cancel", quote: q }) },
    ]
  }

  const statement = () => papers.printStatement(a.id)
  const statementButton = (
    <Button variant="outline" onClick={statement} loading={papers.opening}>
      <Icon name="document-download" size={18} />
      {ta("sendStatement")}
    </Button>
  )
  const used = a.credit_limit > 0 ? a.owed / a.credit_limit : a.owed > 0 ? 1 : 0
  const { rows: prices, total: priceTotal } = a.prices
  const { rows: lines, total: lineTotal } = a.activity
  const pricePager = (
    <ShowMore shown={prices.length} total={priceTotal} busy={morePrices.busy} failed={morePrices.failed} onMore={() => morePrices.more(prices.length)} />
  )

  return (
    <>
      <PageTitle title={name} crumbs={crumbs} back={ACCOUNTS_HREF} />
      <MobilePageBar
        back={ACCOUNTS_HREF}
        title={name}
        menuTitle={name}
        items={[
          ...(canAct ? [{ key: "quote", icon: "document-text" as const, label: ta("newQuote"), onSelect: () => setDlg({ kind: "new" }) }] : []),
          ...(canPrint ? [{ key: "statement", icon: "document-download" as const, label: ta("sendStatement"), disabled: papers.opening, onSelect: statement }] : []),
          ...accountItems,
        ]}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {accountItems.length > 0 && (
                <ActionMenu
                  title={name}
                  width="w-57"
                  trigger={
                    <Button variant="outline" size="icon" aria-label={tm("more")}>
                      <Icon name="more" size={18} />
                    </Button>
                  }
                  groups={[accountItems]}
                />
              )}
              {canPrint && statementButton}
              {canAct && (
                <Button data-flow="sl-new-quote" onClick={() => setDlg({ kind: "new" })}>
                  {ta("newQuote")}
                </Button>
              )}
            </>
          }
        />
        <div className={GRID}>
          <div className={COLUMN}>
            {!a.active && <Note tone="warning">{tb("inactiveNote")}</Note>}
            {a.blocked && a.active && <Note tone="destructive">{a.blocked === "overdue" && a.late ? t("blockedOverdue", { amount: whole(a.late.amount), n: a.late.days }) : t("blockedLimit")}</Note>}
            <Card
              title={t("prices")}
              description={a.price_list ? t("pricesSub", { list: named(a.price_list), n: num(a.prices.under_pct, 1) }) : undefined}
              action={
                canManage &&
                prices.length > 0 && (
                  <Button variant="outline" size="sm" onClick={() => setDlg({ kind: "prices" })}>
                    {ta("edit")}
                  </Button>
                )
              }
            >
              {prices.length ? (
                <div className="overflow-hidden rounded-lg border">
                  <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                      <col />
                      <col className="w-[26%] md:w-[20%]" />
                      <col className="w-[26%] md:w-[20%]" />
                    </colgroup>
                    <thead className="bg-muted">
                      <tr>
                        {[t("item"), t("list"), t("theirs")].map((h) => (
                          <th key={h} className="h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="[&>tr]:border-t">
                      {prices.map((p) => (
                        <tr key={p.key}>
                          <td className={cn(TD, "text-foreground")}>{named(p)}</td>
                          <td className={cn(TD, "tabular-nums text-muted-foreground")}>{money(p.list)}</td>
                          <td className={cn(TD, "tabular-nums text-primary")}>{money(p.theirs)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("noPrices")}</p>
              )}
              {pricePager}
            </Card>
            <div data-flow="sl-quotes">
              <Card
                title={t("quotes")}
                action={
                  canAct && (
                    <Button data-flow="sl-new-quote" variant="outline" size="sm" onClick={() => setDlg({ kind: "new" })}>
                      <Icon name="add" size={16} />
                      {ta("newQuote")}
                    </Button>
                  )
                }
              >
                {lines.length ? (
                  <ul className="flex flex-col">
                    {lines.map((l) => {
                      const facts = { id: ltr(l.no), amount: whole(l.total), date: day(l.date) }
                      const sent = l.kind === "quote" && l.status !== "draft" && l.status !== "approval"
                      const inner = (
                        <>
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="text-sm text-foreground">{l.kind === "quote" ? l.name : name}</span>
                            <span className="text-xs text-muted-foreground">{t(sent ? "quoteLine" : "orderLine", facts)}</span>
                            {l.kind === "quote" && l.status === "draft" && l.reject_reason && <span className="text-xs text-warning">{t("rejected", { reason: l.reject_reason })}</span>}
                          </div>
                          {l.kind === "quote" ? <QuoteBadge status={l.status} /> : <OrderStatusBadge status={ORDER_STATUS[l.status]} />}
                          {l.kind === "quote" && canQuote && (
                            <ActionMenu
                              title={l.name}
                              width="w-55"
                              trigger={
                                <Button variant="outline" size="icon" className="size-8 shrink-0" aria-label={tb("qmenu.title")}>
                                  <Icon name="more" size={18} />
                                </Button>
                              }
                              groups={[quoteItems(l)]}
                            />
                          )}
                        </>
                      )
                      return (
                        <li key={rowKey(l)} className="border-b last:border-b-0">
                          {/* An order of another branch has no page in this session. */}
                          {l.kind === "order" && l.here ? (
                            <Link href={orderHref(l.no)} className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                              {inner}
                            </Link>
                          ) : (
                            <div className="flex items-center gap-3 py-3">{inner}</div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
                )}
                <ShowMore shown={lines.length} total={lineTotal} busy={moreActivity.busy} failed={moreActivity.failed} onMore={() => moreActivity.more(lines.length)} />
              </Card>
            </div>
          </div>
          <div className={COLUMN}>
            <Card title={t("credit")} description={t("creditSub", { n: a.pay_days, by: tb(`edit.paysByOpts.${a.pays_by}`) })}>
              <span className="text-sm text-foreground">{t("used", { used: whole(a.owed), limit: num(a.credit_limit) })}</span>
              <Bar value={used} tone={a.state === "overdue" ? "destructive" : a.state === "near" ? "warning" : "primary"} label={t("credit")} />
              {a.state === "near" && <span className="text-xs text-warning">{t("nearLimit", { pct: Math.round(used * 100) })}</span>}
              {canPrint && (
                <>
                  {statementButton}
                  <span className="text-xs text-muted-foreground">
                    {t("statementHint")} {tv("thirdParty")}
                  </span>
                </>
              )}
            </Card>
            {a.contacts && (
              <Card title={t("contacts")}>
                {a.contacts.length ? (
                  <ul className="flex flex-col gap-3">
                    {a.contacts.map((c) => (
                      <li key={c.id} className="flex items-center gap-3">
                        <Initials text={initialsOf(c.name)} />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-sm text-foreground">{c.name}</span>
                          {c.role && <span className="text-xs text-muted-foreground">{c.role}</span>}
                          {c.email && <Latin className="truncate text-xs text-muted-foreground">{c.email}</Latin>}
                          {c.mobile && <Latin className="text-xs text-muted-foreground">{c.mobile}</Latin>}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("noContacts")}</p>
                )}
              </Card>
            )}
            <Card
              title={t("details")}
              action={
                canManage && (
                  <Button variant="outline" size="sm" onClick={() => setDlg({ kind: "edit" })}>
                    {ta("edit")}
                  </Button>
                )
              }
            >
              <KvRows
                rows={[
                  [t("vat"), <Latin key="v">{a.vat_number ?? "—"}</Latin>],
                  [t("cr"), <Latin key="c">{a.cr_number ?? "—"}</Latin>],
                  [t("contract"), a.contract_until ? t("until", { date: dates.monthYear(a.contract_until) }) : "—"],
                ]}
              />
            </Card>
          </div>
        </div>
      </PageContainer>

      {(dlg?.kind === "new" || dlg?.kind === "quote") && (
        <QuoteBuilderLive account={a} quote={dlg.kind === "quote" ? dlg.quote : undefined} limit={a.discount ? a.discount.limit : undefined} onOpenChange={close} onSaved={saved} />
      )}
      {dlg?.kind === "cancel" && <CancelQuoteLive account={a} quote={dlg.quote} onOpenChange={close} onSaved={putQuote} />}
      {dlg?.kind === "accept" && (
        <AcceptQuoteLive
          account={a}
          quote={dlg.quote}
          onOpenChange={close}
          onSaved={(q, no) => {
            putQuote(q, { kind: "order", no, total: q.total, date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" }), status: "to_pack", here: true })
            // The new order counts for the credit hold.
            reload()
          }}
        />
      )}
      {dlg?.kind === "prices" && (
        <PricesLive
          account={a}
          rows={prices}
          more={pricePager}
          onOpenChange={close}
          onSaved={(typed, first) => patch((old) => ({ ...old, prices: { rows: old.prices.rows.map((p) => (p.key in typed ? { ...p, theirs: typed[p.key] } : p)), total: first.total, under_pct: first.under_pct } }))}
        />
      )}
      {/* Another price list or limit changes the prices and the hold too: the page is read again. */}
      {dlg?.kind === "edit" && (
        <SaveAccountLive
          account={a}
          lookups={lookups}
          onOpenChange={close}
          onSaved={(x) => {
            patch((old) => ({ ...old, ...x }))
            reload()
          }}
        />
      )}
      {dlg?.kind === "deactivate" && (
        <DeactivateAccountLive
          account={a}
          onOpenChange={close}
          onSaved={(x) => {
            patch((old) => ({ ...old, ...x }))
            if (a.open_quotes.length) reload()
          }}
        />
      )}
      {dlg?.kind === "delete" && <DeleteAccountLive account={a} onOpenChange={close} onDeleted={() => router.push(ACCOUNTS_HREF)} />}
      {papers.paper}
    </>
  )
}

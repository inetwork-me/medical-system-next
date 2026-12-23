"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { ACCOUNTS, ACCOUNT_FIGURES, SALES_TODAY, type Account, type Quote } from "./data"
import { accountState, creditBlock, orderTotal } from "./rules"
import { hasHistory, setAccountStatus, useAccount, useAccounts, useOrders } from "./store"
import { AddAccountDialog, PricesDialog } from "./dialogs"
import { CancelQuoteDialog, QuoteBuilder, QuoteMenu, quoteShownStatus } from "./quotes"
import { DeactivateAccountDialog, DeleteAccountDialog, EditAccountDialog } from "./account-dialogs"
import { ACCOUNTS_HREF, MobilePageBar, SalesFrame, accountHref, orderHref, salesCan } from "./frame"
import { AccountBadge, Bar, Card, Initials, KvRows, Latin, MiniStat, StatGrid, MobileList, MobileRow, Note, OrderStatusBadge, QuoteBadge, Table, TD, ltr, num, useSalesText } from "./parts"

/* ================================================================== Account actions (v12.4) */

type AcctDlg = { kind: "quote" | "edit" | "deactivate" | "delete"; account: Account } | null

/**
 * The account's actions: New quote (active accounts) · Edit account · Deactivate account (red) — or Turn back on when
 * it's inactive, or Delete account (red) when it has no quotes, no orders and a zero balance.
 */
function useAccountActions(set: (d: AcctDlg) => void) {
  const t = useTranslations("sales.biz.amenu")
  const tt = useTranslations("sales.biz.acctToast")
  const { b } = useSalesText()
  const orders = useOrders()
  const canManage = salesCan("edit")
  const canQuote = salesCan("create")
  return (a: Account, opts: { open?: boolean; quote?: boolean } = {}): ActionItem[] => {
    const inactive = a.status === "inactive"
    const items: (ActionItem | false)[] = [
      !!opts.open && { key: "open", icon: "export", label: t("open"), href: accountHref(a.id) },
      !!opts.quote && canQuote && !inactive && { key: "quote", icon: "document-text", label: t("newQuote"), onSelect: () => set({ kind: "quote", account: a }) },
      canManage && { key: "edit", icon: "edit-2", label: t("edit"), onSelect: () => set({ kind: "edit", account: a }) },
      canManage &&
        (inactive
          ? {
              key: "on",
              icon: "repeat",
              label: t("reactivate"),
              onSelect: () => {
                setAccountStatus(a.id, "active")
                toast.success(tt("reactivated"), { description: tt("reactivatedText", { name: b(a.short) }) })
              },
            }
          : !hasHistory(a, orders)
            ? { key: "delete", icon: "trash", label: t("delete"), destructive: true, onSelect: () => set({ kind: "delete", account: a }) }
            : { key: "off", icon: "pause-circle", label: t("deactivate"), destructive: true, onSelect: () => set({ kind: "deactivate", account: a }) }),
    ]
    return items.filter((x): x is ActionItem => !!x)
  }
}

function AccountDialogs({ dlg, close }: { dlg: AcctDlg; close: () => void }) {
  if (!dlg) return null
  const on = (o: boolean) => !o && close()
  if (dlg.kind === "quote") return <QuoteBuilder account={dlg.account} onOpenChange={on} />
  if (dlg.kind === "edit") return <EditAccountDialog account={dlg.account} onOpenChange={on} />
  if (dlg.kind === "deactivate") return <DeactivateAccountDialog account={dlg.account} onOpenChange={on} />
  return <DeleteAccountDialog account={dlg.account} onOpenChange={on} />
}

/* ================================================================== List */

/** Business accounts: companies that buy on account with their own prices (tiles, table); Add account. */
export function AccountsTab() {
  const t = useTranslations("sales.accounts")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("shell.tabs.sales")
  const { b, money } = useSalesText()
  const accounts = useAccounts()
  const [adding, setAdding] = React.useState(false)
  const tm = useTranslations("sales.biz.amenu")
  const [dlg, setDlg] = React.useState<AcctDlg>(null)
  const actions = useAccountActions(setDlg)
  // Tiles: the design's figures for all 14 accounts, moved by this session's new accounts and quotes.
  const added = accounts.length - ACCOUNTS.length
  const quotesNow = accounts.reduce((n, a) => n + a.quotes.filter((q) => q.status === "waiting").length, 0)
  const quotesSeed = ACCOUNTS.reduce((n, a) => n + a.quotes.filter((q) => q.status === "waiting").length, 0)
  const overdue = accounts.filter((a) => accountState(a) === "overdue")
  return (
    <SalesFrame
      actions={
        salesCan("create") && (
          <Button data-flow="sl-add-account" onClick={() => setAdding(true)}>
            <Icon name="add" size={18} />
            {ta("addAccount")}
          </Button>
        )
      }
    >
      <Card flow="sl-accounts" title={tt("accounts")} description={t("sub")}>
        <StatGrid wide>
          <MiniStat label={t("accounts")} value={num(ACCOUNT_FIGURES.accounts + added)} />
          <MiniStat label={t("owed")} value={money(ACCOUNT_FIGURES.owed, { whole: true })} />
          <MiniStat label={t("overdue")} value={money(overdue.reduce((n, a) => n + a.balance, 0), { whole: true })} caption={overdue.length ? t("overdueN", { n: overdue.length }) : undefined} tone="destructive" />
          <MiniStat label={t("quotes")} value={num(ACCOUNT_FIGURES.openQuotes + quotesNow - quotesSeed)} />
        </StatGrid>
        <Table head={[t("account"), t("limit"), t("balance"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[15%]", "w-[15%]", "w-[18%]", "w-[114px]"]}>
          {accounts.map((a) => (
            <tr key={a.id}>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{b(a.name)}</span>
                  <span className="truncate text-xs text-muted-foreground">{b(a.about)}</span>
                </div>
              </td>
              <td className={cn(TD, "whitespace-nowrap tabular-nums text-foreground")}>{money(a.creditLimit, { whole: true })}</td>
              <td className={cn(TD, "whitespace-nowrap tabular-nums text-foreground")}>{money(a.balance, { whole: true })}</td>
              <td className={TD}>
                <AccountBadge state={accountState(a)} />
              </td>
              <td className={cn(TD, "text-end")}>
                <div className="flex items-center justify-end gap-1.5">
                  <Button data-flow="sl-acct-open" variant="outline" size="sm" asChild>
                    <Link href={accountHref(a.id)}>{ta("open")}</Link>
                  </Button>
                  <ActionMenu
                    title={b(a.short)}
                    width="w-57"
                    trigger={
                      <Button variant="outline" size="icon" className="size-8" aria-label={tm("more")}>
                        <Icon name="more" size={18} />
                      </Button>
                    }
                    groups={[actions(a, { open: true, quote: true })]}
                  />
                </div>
              </td>
            </tr>
          ))}
        </Table>
        <div data-flow="sl-acct-mlist">
        <MobileList>
          {accounts.map((a) => (
            <MobileRow key={a.id} icon="buildings" title={b(a.name)} sub={`${money(a.balance, { whole: true })} / ${money(a.creditLimit, { whole: true })}`} badge={<AccountBadge state={accountState(a)} />} href={accountHref(a.id)} label={b(a.name)} />
          ))}
        </MobileList>
        </div>
      </Card>
      {adding && <AddAccountDialog onOpenChange={setAdding} />}
      <AccountDialogs dlg={dlg} close={() => setDlg(null)} />
    </SalesFrame>
  )
}

/* ================================================================== Account page */

/** Account · Najd Logistics: their price list, quotes and orders | credit (bar, Send statement), contacts, details. */
export function AccountPage() {
  const t = useTranslations("sales.account")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  const { b, money, date, monthYear, ar } = useSalesText()
  const id = useSearchParams().get("id") ?? ""
  const a = useAccount(id)
  const orders = useOrders()
  const [dlg, setDlg] = React.useState<"quote" | "prices" | null>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const tm = useTranslations("sales.biz.amenu")
  const tb = useTranslations("sales.biz")
  const [acctDlg, setAcctDlg] = React.useState<AcctDlg>(null)
  const [quoteDlg, setQuoteDlg] = React.useState<{ kind: "edit" | "cancel"; quote: Quote } | null>(null)
  const actions = useAccountActions(setAcctDlg)
  const crumbs = [
    { label: tn("sales"), href: "/sales" },
    { label: tp("accounts"), href: ACCOUNTS_HREF },
  ]
  if (!a) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={ACCOUNTS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="buildings"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={ACCOUNTS_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const finance = a.contacts.find((c) => c.kind === "finance")
  const statement = () => toast.success(tt("statementSent"), { description: tt("statementSentText", { name: finance ? (ar ? finance.nameAr : finance.name) : b(a.short) }) })
  const inactive = a.status === "inactive"
  const canAct = salesCan("create") && !inactive
  const blocked = creditBlock(a)
  const state = accountState(a)
  const used = a.balance / a.creditLimit
  const theirOrders = orders.filter((o) => o.accountId === a.id)
  const name = b(a.name)
  const lines: { key: string; title: string; sub: React.ReactNode; badge: React.ReactNode; href?: string; quote?: Quote }[] = [
    ...a.quotes.map((q) => ({
      key: q.id,
      title: b(q.title),
      sub: t("quoteLine", { id: ltr(q.id), amount: money(q.total, { whole: true }), date: date(q.sent) }),
      badge: <QuoteBadge status={quoteShownStatus(q)} />,
      quote: q,
    })),
    ...theirOrders.map((o) => ({ key: o.id, title: o.summary ? b(o.summary) : b(o.customer), sub: t("orderLine", { id: ltr(o.id), amount: money(orderTotal(o), { whole: true }), date: o.at.slice(0, 10) === SALES_TODAY ? t("today") : date(o.at) }), badge: <OrderStatusBadge status={o.status} />, href: orderHref(o.id) })),
    ...(a.history ?? []).map((h) => ({ key: h.id, title: b(h.title), sub: t("orderLine", { id: ltr(h.id), amount: money(h.total, { whole: true }), date: date(h.date) }), badge: <OrderStatusBadge status={h.status} /> })),
  ]
  return (
    <>
      <PageTitle title={name} crumbs={crumbs} back={ACCOUNTS_HREF} />
      <MobilePageBar
        back={ACCOUNTS_HREF}
        title={name}
        menuTitle={b(a.short)}
        items={[
          ...(canAct ? [{ key: "quote", icon: "document-text" as const, label: ta("newQuote"), onSelect: () => setDlg("quote") }] : []),
          { key: "statement", icon: "document-download" as const, label: ta("sendStatement"), onSelect: statement },
          ...actions(a),
        ]}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {actions(a).length > 0 && (
                <ActionMenu
                  title={b(a.short)}
                  width="w-57"
                  trigger={
                    <Button variant="outline" size="icon" aria-label={tm("more")}>
                      <Icon name="more" size={18} />
                    </Button>
                  }
                  groups={[actions(a)]}
                />
              )}
              <Button data-flow="sl-statement" variant="outline" onClick={statement}>
                <Icon name="document-download" size={18} />
                {ta("sendStatement")}
              </Button>
              {canAct && (
                <Button data-flow="sl-new-quote" onClick={() => setDlg("quote")}>
                  {ta("newQuote")}
                </Button>
              )}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {inactive && <Note tone="warning">{tb("inactiveNote")}</Note>}
            {blocked && !inactive && <Note tone="destructive">{blocked === "overdue" ? t("blockedOverdue", { amount: money(a.balance, { whole: true }), n: a.lateDays }) : t("blockedLimit")}</Note>}
            <Card
              flow="sl-prices"
              title={t("prices")}
              description={t("pricesSub", { list: b(a.priceList), n: a.underList })}
              action={
                salesCan("edit") && (
                  <Button data-flow="sl-prices-edit" variant="outline" size="sm" onClick={() => setDlg("prices")}>
                    {ta("edit")}
                  </Button>
                )
              }
            >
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
                    {a.prices.map((p) => (
                      <tr key={p.id}>
                        <td className={cn(TD, "text-foreground")}>{b(p.name)}</td>
                        <td className={cn(TD, "tabular-nums text-muted-foreground")}>{money(p.list)}</td>
                        <td className={cn(TD, "tabular-nums text-primary")}>{money(p.theirs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <div data-flow="sl-quotes">
            <Card
              title={t("quotes")}
              action={
                canAct && (
                  <Button data-flow="sl-new-quote" variant="outline" size="sm" onClick={() => setDlg("quote")}>
                    <Icon name="add" size={16} />
                    {ta("newQuote")}
                  </Button>
                )
              }
            >
              {lines.length ? (
                <ul className="flex flex-col">
                  {lines.map((l) => {
                    const q = l.quote
                    const inner = (
                      <>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-sm text-foreground">{l.title}</span>
                          <span className="text-xs text-muted-foreground">{l.sub}</span>
                        </div>
                        {l.badge}
                        {q && salesCan("create") && (
                          <QuoteMenu
                            account={a}
                            quote={q}
                            onOpen={() => setQuoteDlg({ kind: "edit", quote: q })}
                            onEdit={() => setQuoteDlg({ kind: "edit", quote: q })}
                            onCancel={() => setQuoteDlg({ kind: "cancel", quote: q })}
                          />
                        )}
                      </>
                    )
                    return (
                      <li key={l.key} className="border-b last:border-b-0">
                        {l.href ? (
                          <Link href={l.href} className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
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
            </Card>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card flow="sl-credit" title={t("credit")} description={t("creditSub", { n: a.payDays, by: b(a.payBy) })}>
              <span className="text-sm text-foreground">{t("used", { used: money(a.balance, { whole: true }), limit: num(a.creditLimit) })}</span>
              <Bar value={used} tone={state === "overdue" ? "destructive" : state === "near" ? "warning" : "primary"} label={t("credit")} />
              {state === "near" && <span className="text-xs text-warning">{t("nearLimit", { pct: Math.round(used * 100) })}</span>}
              <Button data-flow="sl-statement" variant="outline" onClick={statement}>
                <Icon name="document-download" size={18} />
                {ta("sendStatement")}
              </Button>
            </Card>
            {a.contacts.length > 0 && (
              <Card title={t("contacts")}>
                <ul className="flex flex-col gap-3">
                  {a.contacts.map((c) => (
                    <li key={c.name} className="flex items-center gap-3">
                      <Initials text={c.initials} />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm text-foreground">{ar ? c.nameAr : c.name}</span>
                        <span className="text-xs text-muted-foreground">{b(c.role)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <Card
              title={t("details")}
              action={
                salesCan("edit") && (
                  <Button variant="outline" size="sm" onClick={() => setAcctDlg({ kind: "edit", account: a })}>
                    {ta("edit")}
                  </Button>
                )
              }
            >
              <KvRows
                rows={[
                  [t("vat"), <Latin key="v">{a.vat}</Latin>],
                  [t("cr"), <Latin key="c">{a.cr}</Latin>],
                  [t("contract"), t("until", { date: monthYear(a.contractUntil) })],
                ]}
              />
            </Card>
          </div>
        </div>
      </PageContainer>
      {dlg === "quote" && <QuoteBuilder account={a} onOpenChange={close} />}
      {quoteDlg?.kind === "edit" && <QuoteBuilder account={a} quote={quoteDlg.quote} onOpenChange={(o) => !o && setQuoteDlg(null)} />}
      {quoteDlg?.kind === "cancel" && <CancelQuoteDialog account={a} quote={quoteDlg.quote} onOpenChange={(o) => !o && setQuoteDlg(null)} />}
      <AccountDialogs dlg={acctDlg} close={() => setAcctDlg(null)} />
      {dlg === "prices" && <PricesDialog account={a} onOpenChange={close} />}
    </>
  )
}


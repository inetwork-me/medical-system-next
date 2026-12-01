"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { ACCOUNTS, ACCOUNT_FIGURES, SALES_TODAY } from "./data"
import { accountState, creditBlock, orderTotal } from "./rules"
import { useAccount, useAccounts, useOrders } from "./store"
import { AddAccountDialog, PricesDialog, QuoteDialog } from "./dialogs"
import { ACCOUNTS_HREF, MobilePageBar, SalesFrame, accountHref, orderHref, salesCan } from "./frame"
import { AccountBadge, Bar, Card, Initials, KvRows, Latin, MiniStat, MobileList, MobileRow, Note, OrderStatusBadge, QuoteBadge, Table, TD, ltr, num, useSalesText } from "./parts"

/* ================================================================== List */

/** Business accounts: companies that buy on account with their own prices (tiles, table); Add account. */
export function AccountsTab() {
  const t = useTranslations("sales.accounts")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("shell.tabs.sales")
  const { b, money } = useSalesText()
  const accounts = useAccounts()
  const [adding, setAdding] = React.useState(false)
  // Tiles: the design's figures for all 14 accounts, moved by this session's new accounts and quotes.
  const added = accounts.length - ACCOUNTS.length
  const quotesNow = accounts.reduce((n, a) => n + a.quotes.filter((q) => q.status === "waiting").length, 0)
  const quotesSeed = ACCOUNTS.reduce((n, a) => n + a.quotes.filter((q) => q.status === "waiting").length, 0)
  const overdue = accounts.filter((a) => accountState(a) === "overdue")
  return (
    <SalesFrame
      actions={
        salesCan("create") && (
          <Button onClick={() => setAdding(true)}>
            <Icon name="add" size={18} />
            {ta("addAccount")}
          </Button>
        )
      }
    >
      <Card title={tt("accounts")} description={t("sub")}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MiniStat label={t("accounts")} value={num(ACCOUNT_FIGURES.accounts + added)} />
          <MiniStat label={t("owed")} value={money(ACCOUNT_FIGURES.owed, { whole: true })} />
          <MiniStat label={t("overdue")} value={money(overdue.reduce((n, a) => n + a.balance, 0), { whole: true })} caption={overdue.length ? t("overdueN", { n: overdue.length }) : undefined} tone="destructive" />
          <MiniStat label={t("quotes")} value={num(ACCOUNT_FIGURES.openQuotes + quotesNow - quotesSeed)} />
        </div>
        <Table head={[t("account"), t("limit"), t("balance"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[15%]", "w-[15%]", "w-[18%]", "w-[96px]"]}>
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
                <Button variant="outline" size="sm" asChild>
                  <Link href={accountHref(a.id)}>{ta("open")}</Link>
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        <MobileList>
          {accounts.map((a) => (
            <MobileRow key={a.id} icon="buildings" title={b(a.name)} sub={`${money(a.balance, { whole: true })} / ${money(a.creditLimit, { whole: true })}`} badge={<AccountBadge state={accountState(a)} />} href={accountHref(a.id)} label={b(a.name)} />
          ))}
        </MobileList>
      </Card>
      {adding && <AddAccountDialog onOpenChange={setAdding} />}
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
  const canAct = salesCan("create")
  const blocked = creditBlock(a)
  const state = accountState(a)
  const used = a.balance / a.creditLimit
  const theirOrders = orders.filter((o) => o.accountId === a.id)
  const name = b(a.name)
  const lines: { key: string; title: string; sub: React.ReactNode; badge: React.ReactNode; href?: string }[] = [
    ...a.quotes.map((q) => ({ key: q.id, title: b(q.title), sub: t("quoteLine", { id: ltr(q.id), amount: money(q.total, { whole: true }), date: date(q.sent) }), badge: <QuoteBadge status={q.status} /> })),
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
          canAct && { key: "quote", icon: "document-text" as const, label: ta("newQuote"), onSelect: () => setDlg("quote") },
          { key: "statement", icon: "document-download" as const, label: ta("sendStatement"), onSelect: statement },
        ].filter((x): x is Exclude<typeof x, false> => !!x)}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              <Button variant="outline" onClick={statement}>
                <Icon name="document-download" size={18} />
                {ta("sendStatement")}
              </Button>
              {canAct && <Button onClick={() => setDlg("quote")}>{ta("newQuote")}</Button>}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {blocked && <Note tone="destructive">{blocked === "overdue" ? t("blockedOverdue", { amount: money(a.balance, { whole: true }), n: a.lateDays }) : t("blockedLimit")}</Note>}
            <Card
              title={t("prices")}
              description={t("pricesSub", { list: b(a.priceList), n: a.underList })}
              action={
                salesCan("edit") && (
                  <Button variant="outline" size="sm" onClick={() => setDlg("prices")}>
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
            <Card
              title={t("quotes")}
              action={
                canAct && (
                  <Button variant="outline" size="sm" onClick={() => setDlg("quote")}>
                    <Icon name="add" size={16} />
                    {ta("newQuote")}
                  </Button>
                )
              }
            >
              {lines.length ? (
                <ul className="flex flex-col">
                  {lines.map((l) => {
                    const inner = (
                      <>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-sm text-foreground">{l.title}</span>
                          <span className="text-xs text-muted-foreground">{l.sub}</span>
                        </div>
                        {l.badge}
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
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("credit")} description={t("creditSub", { n: a.payDays, by: b(a.payBy) })}>
              <span className="text-sm text-foreground">{t("used", { used: money(a.balance, { whole: true }), limit: num(a.creditLimit) })}</span>
              <Bar value={used} tone={state === "overdue" ? "destructive" : state === "near" ? "warning" : "primary"} label={t("credit")} />
              {state === "near" && <span className="text-xs text-warning">{t("nearLimit", { pct: Math.round(used * 100) })}</span>}
              <Button variant="outline" onClick={statement}>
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
            <Card title={t("details")}>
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
      {dlg === "quote" && <QuoteDialog account={a} onOpenChange={close} />}
      {dlg === "prices" && <PricesDialog account={a} onOpenChange={close} />}
    </>
  )
}


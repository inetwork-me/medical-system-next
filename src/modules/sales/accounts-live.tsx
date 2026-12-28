"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { ApiError, listSalesAccounts, reactivateSalesAccount, type ApiAccountQuoteRow, type ApiSalesAccount, type ApiSalesAccountList } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import { accountHref } from "./frame"
import { SalesFrameLive, useSalesLive } from "./live"
import { AccountBadge, Card, MiniStat, MobileList, MobileRow, StatGrid, Table, TD, num } from "./parts"
import { useAccountLookups } from "./use-account-lookups"
import { useAccountPapers } from "./use-account-papers"

/** The dialogs, loaded when they open. */
const SaveAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.SaveAccountLive), { ssr: false })
const DeactivateAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.DeactivateAccountLive), { ssr: false })
const DeleteAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.DeleteAccountLive), { ssr: false })
const QuoteBuilderLive = dynamic(() => import("./quote-builder-live").then((m) => m.QuoteBuilderLive), { ssr: false })

type Dialog = { kind: "add" } | { kind: "edit" | "quote" | "deactivate" | "delete"; account: ApiSalesAccount } | null

const COLS = [undefined, "w-[15%]", "w-[15%]", "w-[18%]", "w-[114px]"]
const SKELETON_ROWS = 7

const load = (page: number, signal: AbortSignal) => listSalesAccounts(page, signal)

/**
 * Business accounts on the API, 20 at a time: late ones first, then near the limit, then by name. A row that was changed on this visit shows its new values where it is;
 * an added account stays on top until the page is opened again.
 */
export function AccountsTabLive() {
  const t = useTranslations("sales.accounts")
  const ta = useTranslations("sales.actions")
  const tm = useTranslations("sales.biz.amenu")
  const tl = useTranslations("sales.counter.live")
  const tt = useTranslations("sales.biz.acctToast")
  const tn = useTranslations("shell.tabs.sales")
  const { ar, money, named } = useSalesLive()
  const whole = (n: number) => money(n, { whole: true })
  const canManage = holdsPermission("sales.accounts.manage")
  const canQuote = holdsPermission("sales.quotes.create")

  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiSalesAccount, ApiSalesAccountList>(load, 0)
  const [added, setAdded] = React.useState<ApiSalesAccount[]>([])
  const [changed, setChanged] = React.useState<Record<number, ApiSalesAccount>>({})
  const [dlg, setDlg] = React.useState<Dialog>(null)
  const [busy, setBusy] = React.useState<number | null>(null)
  const lookups = useAccountLookups()
  const papers = useAccountPapers()
  /** Quotes sent or closed on this visit, for the tile. */
  const [quotes, setQuotes] = React.useState(0)
  const close = (open: boolean) => !open && setDlg(null)
  const change = (a: ApiSalesAccount) => setChanged((old) => ({ ...old, [a.id]: a }))

  const quoted = (a: ApiSalesAccount, q: ApiAccountQuoteRow) => {
    if (q.status === "waiting") {
      setQuotes((n) => n + 1)
      papers.printQuote(q.no)
    }
    change({ ...a, used: true, open_quotes: q.status === "waiting" ? [...a.open_quotes, q.no] : a.open_quotes })
  }

  const list = [...added, ...rows.filter((r) => !added.some((a) => a.id === r.id))].map((a) => changed[a.id] ?? a)
  const total = Math.max(meta?.total ?? 0, list.length)
  const tiles = meta?.tiles

  const turnOn = (a: ApiSalesAccount) => {
    if (busy !== null) return
    setBusy(a.id)
    reactivateSalesAccount(a.id).then(
      (res) => {
        setBusy(null)
        change(res.data)
        toast.success(tt("reactivated"), { description: tt("reactivatedText", { name: named(a) }) })
      },
      (e: unknown) => {
        setBusy(null)
        if (e instanceof ApiError && e.status === 404) return reload()
        toast.error(t("saveFailed"), { description: tl("retryText"), retry: () => turnOn(a) })
      }
    )
  }

  const actions = (a: ApiSalesAccount): (ActionItem | false)[] => [
    { key: "open", icon: "export", label: tm("open"), href: accountHref(String(a.id)) },
    canQuote && a.active && { key: "quote", icon: "document-text", label: tm("newQuote"), onSelect: () => setDlg({ kind: "quote", account: a }) },
    canManage && { key: "edit", icon: "edit-2", label: tm("edit"), onSelect: () => setDlg({ kind: "edit", account: a }) },
    canManage &&
      (!a.active
        ? { key: "on", icon: "repeat", label: tm("reactivate"), disabled: busy !== null, onSelect: () => turnOn(a) }
        : a.used
          ? { key: "off", icon: "pause-circle", label: tm("deactivate"), destructive: true, onSelect: () => setDlg({ kind: "deactivate", account: a }) }
          : { key: "delete", icon: "trash", label: tm("delete"), destructive: true, onSelect: () => setDlg({ kind: "delete", account: a }) }),
  ]
  const addButton = canManage && (
    <Button onClick={() => setDlg({ kind: "add" })}>
      <Icon name="add" size={18} />
      {ta("addAccount")}
    </Button>
  )

  return (
    <SalesFrameLive actions={addButton}>
      <Card title={tn("accounts")} description={t("sub")}>
        {phase === "error" ? (
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={tl("retryText")}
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
              <MiniStat label={t("accounts")} value={tiles ? num(tiles.accounts + added.filter((a) => !rows.some((r) => r.id === a.id)).length) : "—"} />
              <MiniStat label={t("owed")} value={tiles ? whole(tiles.owed) : "—"} />
              <MiniStat
                label={t("overdue")}
                value={tiles ? whole(tiles.overdue.amount) : "—"}
                caption={tiles?.overdue.accounts ? t("overdueN", { n: tiles.overdue.accounts }) : undefined}
                tone="destructive"
              />
              <MiniStat label={t("quotes")} value={tiles ? num(Math.max(0, tiles.open_quotes + quotes)) : "—"} />
            </StatGrid>
            {phase === "ready" && list.length === 0 ? (
              <EmptyState icon="buildings" title={t("empty")} className="py-12" actions={addButton || undefined} />
            ) : (
              <>
                <Table
                  head={[
                    t("account"),
                    t("limit"),
                    t("balance"),
                    t("status"),
                    <span key="a" className="sr-only">
                      {ta("open")}
                    </span>,
                  ]}
                  cols={COLS}
                >
                  {phase === "loading"
                    ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                        <tr key={i} aria-hidden>
                          <td colSpan={COLS.length} className={TD}>
                            <Skeleton className="h-8" />
                          </td>
                        </tr>
                      ))
                    : list.map((a) => (
                        <tr key={a.id}>
                          <td className={TD}>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-sm text-foreground">{named(a)}</span>
                              <span className="truncate text-xs text-muted-foreground">{ar ? a.about_ar : a.about_en}</span>
                            </div>
                          </td>
                          <td className={cn(TD, "whitespace-nowrap tabular-nums text-foreground")}>{whole(a.credit_limit)}</td>
                          <td className={cn(TD, "whitespace-nowrap tabular-nums text-foreground")}>{whole(a.owed)}</td>
                          <td className={TD}>
                            <AccountBadge state={a.state} />
                          </td>
                          <td className={cn(TD, "text-end")}>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button data-flow="sl-acct-open" variant="outline" size="sm" asChild>
                                <Link href={accountHref(String(a.id))}>{ta("open")}</Link>
                              </Button>
                              <ActionMenu
                                title={named(a)}
                                width="w-57"
                                trigger={
                                  <Button variant="outline" size="icon" className="size-8" aria-label={tm("more")}>
                                    <Icon name="more" size={18} />
                                  </Button>
                                }
                                groups={[actions(a)]}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                </Table>
                {phase === "loading" ? (
                  <div aria-hidden className="flex flex-col gap-2 xl:hidden">
                    {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                      <Skeleton key={i} className="h-14" />
                    ))}
                  </div>
                ) : (
                  <>
                    <div data-flow="sl-acct-mlist">
                      <MobileList>
                        {list.map((a) => (
                          <MobileRow key={a.id} icon="buildings" title={named(a)} sub={`${whole(a.owed)} / ${whole(a.credit_limit)}`} badge={<AccountBadge state={a.state} />} href={accountHref(String(a.id))} label={named(a)} />
                        ))}
                      </MobileList>
                    </div>
                    {moreFailed && (
                      <p role="alert" className="text-xs text-muted-foreground">
                        {t("loadFailed")}
                      </p>
                    )}
                    <footer className="flex items-center gap-3">
                      <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                        {t("showing", { n: num(list.length), total: num(total) })}
                      </span>
                      {meta && meta.page < meta.last_page && (
                        <Button variant="outline" size="sm" onClick={showMore} loading={more}>
                          {ta("showMore")}
                        </Button>
                      )}
                    </footer>
                  </>
                )}
              </>
            )}
          </>
        )}
      </Card>
      {dlg?.kind === "add" && <SaveAccountLive lookups={lookups} onOpenChange={close} onSaved={(a) => setAdded((old) => [a, ...old.filter((x) => x.id !== a.id)])} />}
      {dlg?.kind === "edit" && <SaveAccountLive account={dlg.account} lookups={lookups} onOpenChange={close} onSaved={change} />}
      {dlg?.kind === "quote" && <QuoteBuilderLive account={dlg.account} onOpenChange={close} onSaved={(q) => quoted(dlg.account, q)} />}
      {dlg?.kind === "deactivate" && (
        <DeactivateAccountLive
          account={dlg.account}
          onOpenChange={close}
          onSaved={(a) => {
            setQuotes((n) => n + a.open_quotes.length - dlg.account.open_quotes.length)
            change(a)
          }}
        />
      )}
      {dlg?.kind === "delete" && (
        <DeleteAccountLive
          account={dlg.account}
          onOpenChange={close}
          onDeleted={(id) => {
            setAdded((old) => old.filter((a) => a.id !== id))
            reload()
          }}
        />
      )}
      {papers.paper}
    </SalesFrameLive>
  )
}

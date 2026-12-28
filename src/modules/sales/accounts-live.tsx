"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { ApiError, getSalesAccountLookups, listSalesAccounts, reactivateSalesAccount, type ApiSalesAccount, type ApiSalesAccountList, type ApiSalesAccountLookups } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import type { AccountLookups } from "./account-dialogs-live"
import { SalesFrameLive, useSalesLive } from "./live"
import { AccountBadge, Card, MiniStat, MobileList, MobileRow, StatGrid, Table, TD, num } from "./parts"

/** The dialogs, loaded when they open. */
const SaveAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.SaveAccountLive), { ssr: false })
const DeactivateAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.DeactivateAccountLive), { ssr: false })
const DeleteAccountLive = dynamic(() => import("./account-dialogs-live").then((m) => m.DeleteAccountLive), { ssr: false })

type Dialog = { kind: "add" } | { kind: "edit" | "deactivate" | "delete"; account: ApiSalesAccount } | null

const COLS = [undefined, "w-[15%]", "w-[15%]", "w-[18%]", "w-[114px]"]
const SKELETON_ROWS = 7

/** The look-ups of the dialogs, asked when the first one opens. A failed read, or one without a price list, is asked again at the next. */
function useLookupsOnce(): AccountLookups {
  const kept = React.useRef<Promise<ApiSalesAccountLookups> | null>(null)
  return React.useCallback((fresh) => {
    if (fresh || !kept.current) {
      const asked = getSalesAccountLookups().then((res) => res.data)
      kept.current = asked
      const forget = () => {
        if (kept.current === asked) kept.current = null
      }
      asked.then((d) => d.price_lists.length === 0 && forget(), forget)
    }
    return kept.current
  }, [])
}

const load = (page: number, signal: AbortSignal) => listSalesAccounts(page, signal)

/**
 * Business accounts on the API, 20 at a time: late ones first, then near the limit, then by name. A row that was changed on this visit shows its new values where it is;
 * an added account stays on top until the page is opened again. Open and New quote wait for the page of one account.
 */
export function AccountsTabLive() {
  const t = useTranslations("sales.accounts")
  const ta = useTranslations("sales.actions")
  const tm = useTranslations("sales.biz.amenu")
  const tl = useTranslations("sales.counter.live")
  const tt = useTranslations("sales.biz.acctToast")
  const tn = useTranslations("shell.tabs.sales")
  const tv = useTranslations("common.availability")
  const { ar, money, named } = useSalesLive()
  const whole = (n: number) => money(n, { whole: true })
  const canManage = holdsPermission("sales.accounts.manage")
  const canQuote = holdsPermission("sales.quotes.create")

  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiSalesAccount, ApiSalesAccountList>(load, 0)
  const [added, setAdded] = React.useState<ApiSalesAccount[]>([])
  const [changed, setChanged] = React.useState<Record<number, ApiSalesAccount>>({})
  const [dlg, setDlg] = React.useState<Dialog>(null)
  const [busy, setBusy] = React.useState<number | null>(null)
  const lookups = useLookupsOnce()
  const close = (open: boolean) => !open && setDlg(null)
  const change = (a: ApiSalesAccount) => setChanged((old) => ({ ...old, [a.id]: a }))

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

  const soon = (label: string) => (
    <span className="flex min-w-0 flex-col">
      {label}
      <span className="text-xs text-muted-foreground">{tv("notAvailable")}</span>
    </span>
  )
  const actions = (a: ApiSalesAccount): (ActionItem | false)[] => [
    { key: "open", icon: "export", label: soon(tm("open")), disabled: true },
    canQuote && a.active && { key: "quote", icon: "document-text", label: soon(tm("newQuote")), disabled: true },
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
              <MiniStat label={t("quotes")} value={tiles?.open_quotes != null ? num(tiles.open_quotes) : "—"} caption={tiles && tiles.open_quotes === null ? tv("notAvailable") : undefined} />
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
                              <UnavailableTip>
                                <Button data-flow="sl-acct-open" variant="outline" size="sm" disabled>
                                  {ta("open")}
                                </Button>
                              </UnavailableTip>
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
                          <MobileRow key={a.id} icon="buildings" title={named(a)} sub={`${whole(a.owed)} / ${whole(a.credit_limit)}`} badge={<AccountBadge state={a.state} />} />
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
      {dlg?.kind === "deactivate" && <DeactivateAccountLive account={dlg.account} onOpenChange={close} onSaved={change} />}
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
    </SalesFrameLive>
  )
}

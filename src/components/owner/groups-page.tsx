"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl"

import { listOwnerGroups, setOwnerGroupActive, type OwnerGroup, type OwnerGroupList, type OwnerGroupStatus, type OwnerPlanId } from "@/lib/api"
import { cn } from "@/lib/utils"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Pagination } from "@/components/ds/module-controls"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AddGroupDialog, OWNER_PLANS } from "./add-group-dialog"

const ALL = "all"
const SEARCH_PAUSE_MS = 200

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; list: OwnerGroupList; key: string }

/** The address as a link to the group's own sign-in. */
function AddressLink({ group }: { group: OwnerGroup }) {
  const t = useTranslations("owner.groups")
  return (
    <a
      href={`https://${group.address}`}
      target="_blank"
      rel="noopener noreferrer"
      dir="ltr"
      aria-label={t("openAddress", { address: group.address })}
      className="w-fit max-w-full truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
    >
      {group.address}
    </a>
  )
}

/**
 * OWN-03 · Hospital groups. Search (name, admin email, address), filters Plan and Status, the table on desktop and one card per
 * group on mobile, a server pager of 25, the row menu (Open, Suspend or Reactivate with a confirm) and Add group.
 * Open goes to the group page (OWN-04), which is not built yet, so it is switched off and says so (D49).
 */
export function GroupsPage() {
  const t = useTranslations("owner.groups")
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const format = useFormatter()
  const now = useNow()
  const [search, setSearch] = React.useState("")
  const [term, setTerm] = React.useState("")
  const [plan, setPlan] = React.useState<OwnerPlanId | null>(null)
  const [status, setStatus] = React.useState<OwnerGroupStatus | null>(null)
  const [page, setPage] = React.useState(1)
  const [load, setLoad] = React.useState<Load>({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)
  const params = useSearchParams()
  // The dashboard's empty state links here with ?add=1 to open the add dialog.
  const [adding, setAdding] = React.useState(() => params.get("add") === "1")
  const [confirm, setConfirm] = React.useState<OwnerGroup | null>(null)
  const [changing, setChanging] = React.useState(false)

  // Search as you type: the request follows a short pause after the last key.
  React.useEffect(() => {
    const id = setTimeout(() => {
      setTerm(search)
      setPage(1)
    }, SEARCH_PAUSE_MS)
    return () => clearTimeout(id)
  }, [search])

  const key = `${term}|${plan ?? ''}|${status ?? ''}|${page}|${attempt}`
  React.useEffect(() => {
    const ctl = new AbortController()
    listOwnerGroups({ search: term, plan, status, page }, ctl.signal).then(
      (list) => setLoad({ state: "ready", list, key }),
      () => {
        if (!ctl.signal.aborted) setLoad({ state: "error" })
      }
    )
    return () => ctl.abort()
  }, [term, plan, status, page, attempt, key])
  // Rows from an earlier query stay on screen, dimmed, until the new answer arrives.
  const busy = load.state === "ready" && load.key !== key

  const reload = () => {
    setLoad({ state: "loading" })
    setAttempt((n) => n + 1)
  }
  const filtered = term.trim() !== "" || plan !== null || status !== null
  const clear = () => {
    setSearch("")
    setTerm("")
    setPlan(null)
    setStatus(null)
    setPage(1)
  }

  const nameOf = (g: OwnerGroup) => (locale === "ar" ? g.name_ar : g.name_en)
  const planName = (g: OwnerGroup) => (g.plan ? t(`plan.${g.plan.id}`) : "—")
  const branchesText = (g: OwnerGroup) => (g.branches.limit === null ? t("branchesAny", { open: g.branches.open }) : t("branchesOf", { open: g.branches.open, limit: g.branches.limit }))
  const added = (g: OwnerGroup) => format.relativeTime(new Date(g.created_at), now)
  const badge = (g: OwnerGroup) => (
    <StatusBadge tone={g.status === "active" ? "success" : "warning"}>{t(`status.${g.status}`)}</StatusBadge>
  )

  async function applyStatus() {
    if (!confirm) return
    const group = confirm
    setChanging(true)
    try {
      const updated = await setOwnerGroupActive(group.id, group.status !== "active")
      toast.success(t(updated.status === "active" ? "reactivated" : "suspended", { name: nameOf(updated) }))
      setConfirm(null)
      setLoad((l) => (l.state === "ready" ? { ...l, list: { ...l.list, data: l.list.data.map((x) => (x.id === updated.id ? updated : x)) } } : l))
      // The filter may now hide the row, and the totals may move: ask the server again.
      setAttempt((n) => n + 1)
    } catch {
      toast.error(t("statusFailed"), { retry: () => void applyStatus() })
    } finally {
      setChanging(false)
    }
  }

  const menu = (g: OwnerGroup) => (
    <ActionMenu
      title={nameOf(g)}
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("menu")}>
          <Icon name="more" size={20} />
        </Button>
      }
      groups={[
        [{ key: "open", icon: "arrow-right-1", label: `${t("open")} · ${ta("notAvailable")}`, disabled: true }],
        [
          g.status === "active"
            ? { key: "suspend", icon: "pause-circle", label: t("suspend"), onSelect: () => setConfirm(g) }
            : { key: "reactivate", icon: "play", label: t("reactivate"), onSelect: () => setConfirm(g) },
        ],
      ]}
    />
  )

  const list = load.state === "ready" ? load.list : null
  const from = list ? (list.meta.page - 1) * list.meta.per_page + 1 : 0
  const to = list ? Math.min(list.meta.page * list.meta.per_page, list.meta.total) : 0

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-2xl font-semibold text-foreground">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Icon name="add" size={20} />
          {t("add")}
        </Button>
      </header>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search")} aria-label={t("searchLabel")} className="ps-9" maxLength={100} />
        </div>
        <Select value={plan ?? ALL} onValueChange={(v) => { setPlan(v === ALL ? null : (v as OwnerPlanId)); setPage(1) }}>
          <SelectTrigger className="md:w-44" aria-label={t("planLabel")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("allPlans")}</SelectItem>
            {OWNER_PLANS.map((p) => (
              <SelectItem key={p} value={p}>
                {t(`plan.${p}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status ?? ALL} onValueChange={(v) => { setStatus(v === ALL ? null : (v as OwnerGroupStatus)); setPage(1) }}>
          <SelectTrigger className="md:w-44" aria-label={t("statusLabel")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("allStatuses")}</SelectItem>
            <SelectItem value="active">{t("status.active")}</SelectItem>
            <SelectItem value="suspended">{t("status.suspended")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {load.state === "error" ? (
        <EmptyState icon="danger" title={t("error")} description={t("errorHint")} actions={<Button onClick={reload}>{tc("tryAgain")}</Button>} />
      ) : load.state === "loading" ? (
        <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("loading")}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <SkeletonRow key={i} cells={[140, 80, 60, 40]} className={i === 6 ? "border-b-0" : undefined} />
          ))}
        </div>
      ) : list && list.data.length === 0 ? (
        filtered ? (
          <EmptyState icon="search-normal-1" title={t("empty")} description={t("emptyHint")} actions={<Button variant="outline" onClick={clear}>{tc("clearFilters")}</Button>} />
        ) : (
          <EmptyState icon="hospital" title={t("none")} description={t("noneHint")} actions={<Button onClick={() => setAdding(true)}>{t("add")}</Button>} />
        )
      ) : (
        list && (
          <div aria-busy={busy} className={cn("flex flex-col gap-4", busy && "opacity-60 transition-opacity")}>
            <div className="hidden overflow-hidden rounded-lg border md:block">
              <table className="w-full table-fixed text-sm">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th className="w-[30%] px-4 py-3 text-start font-normal">{t("col.group")}</th>
                    <th className="w-[15%] px-3 py-3 text-start font-normal">{t("col.plan")}</th>
                    <th className="w-[11%] px-3 py-3 text-start font-normal">{t("col.status")}</th>
                    <th className="w-[15%] px-3 py-3 text-start font-normal">{t("col.branches")}</th>
                    <th className="w-[8%] px-3 py-3 text-start font-normal">{t("col.staff")}</th>
                    <th className="w-[13%] px-3 py-3 text-start font-normal">{t("col.added")}</th>
                    <th className="w-14 px-3 py-3">
                      <span className="sr-only">{t("col.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((g) => (
                    <tr key={g.id} className="border-t">
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate font-medium text-foreground">{nameOf(g)}</span>
                          <AddressLink group={g} />
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span>{planName(g)}</span>
                          {g.billing && <span className="text-xs text-muted-foreground">{t(`billing.${g.billing}`)}</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3">{badge(g)}</td>
                      <td className="px-3 py-3 text-muted-foreground tabular-nums">{branchesText(g)}</td>
                      <td className="px-3 py-3 tabular-nums">{format.number(g.staff, "integer")}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">{added(g)}</td>
                      <td className="px-3 py-3 text-end">{menu(g)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="flex flex-col gap-3 md:hidden">
              {list.data.map((g) => (
                <li key={g.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                  <div className="flex items-start gap-2">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-medium text-foreground">{nameOf(g)}</span>
                      <AddressLink group={g} />
                    </div>
                    {menu(g)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {badge(g)}
                    <span className="text-xs text-muted-foreground">
                      {planName(g)}
                      {g.billing ? ` · ${t(`billing.${g.billing}`)}` : ""}
                    </span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{t("col.branches")}</dt>
                      <dd className="tabular-nums">{branchesText(g)}</dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{t("col.staff")}</dt>
                      <dd className="tabular-nums">{format.number(g.staff, "integer")}</dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{t("col.added")}</dt>
                      <dd>{added(g)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>

            <Pagination
              page={list.meta.page}
              pageCount={list.meta.last_page}
              onPage={setPage}
              info={t("showing", { from: format.number(from, "integer"), to: format.number(to, "integer"), total: format.number(list.meta.total, "integer") })}
            />
          </div>
        )
      )}

      {adding && (
        <AddGroupDialog
          open
          onOpenChange={setAdding}
          onCreated={(g, sent) => {
            setAdding(false)
            toast.success(t(sent ? "dialog.done" : "dialog.doneNoMail", { name: nameOf(g) }), { description: t(sent ? "dialog.doneText" : "dialog.doneNoMailText") })
            clear()
            setAttempt((n) => n + 1)
          }}
        />
      )}

      {confirm && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => {
            if (!o && !changing) setConfirm(null)
          }}
          title={t(confirm.status === "active" ? "suspendTitle" : "reactivateTitle", { name: nameOf(confirm) })}
          description={t(confirm.status === "active" ? "suspendText" : "reactivateText", { address: confirm.address })}
          tone={confirm.status === "active" ? "destructive" : undefined}
          secondary={
            <Button variant="outline" onClick={() => setConfirm(null)} disabled={changing}>
              {tc("cancel")}
            </Button>
          }
          primary={
            <Button variant={confirm.status === "active" ? "destructive" : "default"} onClick={() => void applyStatus()} loading={changing}>
              {t(confirm.status === "active" ? "suspendConfirm" : "reactivateConfirm")}
            </Button>
          }
        />
      )}
    </section>
  )
}

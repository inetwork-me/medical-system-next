"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  changeOwnerStaff,
  getOwnerGroup,
  inviteOwnerStaff,
  listOwnerSignInLogs,
  listOwnerStaff,
  signInAsOwnerStaff,
  type OwnerGroupDetail,
  type OwnerInviteRole,
  type OwnerSignInLogList,
  type OwnerStaff,
  type OwnerStaffList,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Pagination } from "@/components/ds/module-controls"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Link } from "@/i18n/navigation"
import { GroupTabs } from "./group-tabs"

const SEARCH_PAUSE_MS = 200
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Head = { state: "loading" } | { state: "error" } | { state: "missing" } | { state: "ready"; group: OwnerGroupDetail }
type StaffLoad = { state: "loading" } | { state: "error" } | { state: "ready"; list: OwnerStaffList; key: string }
type LogLoad = { state: "loading" } | { state: "error" } | { state: "ready"; list: OwnerSignInLogList }
type PickBranch = { id: number; name_en: string; name_ar: string }

/**
 * OWN-05 · A group's Staff tab (D57). Search and a server pager of 25, the row menu (Sign in as with a reason and a branch,
 * Resend invitation, Deactivate or Reactivate), Invite admin (admin or medical director only, never a password) and the
 * sign-in-as history. A suspended group is read only.
 */
export function GroupStaffPage({ id }: { id: string }) {
  const t = useTranslations("owner.staff")
  const tg = useTranslations("owner.group")
  const tgs = useTranslations("owner.groups")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const [head, setHead] = React.useState<Head>({ state: "loading" })
  const [headTry, setHeadTry] = React.useState(0)
  const [search, setSearch] = React.useState("")
  const [term, setTerm] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [load, setLoad] = React.useState<StaffLoad>({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)
  const [inviting, setInviting] = React.useState(false)
  const [signing, setSigning] = React.useState<OwnerStaff | null>(null)
  const [confirm, setConfirm] = React.useState<OwnerStaff | null>(null)
  const [changing, setChanging] = React.useState(false)
  const [historyTick, setHistoryTick] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getOwnerGroup(id, ctl.signal).then(
      (group) => setHead({ state: "ready", group }),
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setHead(e instanceof ApiError && e.code === "not_found" ? { state: "missing" } : { state: "error" })
      }
    )
    return () => ctl.abort()
  }, [id, headTry])

  // Search as you type: the request follows a short pause after the last key.
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(search)
      setPage(1)
    }, SEARCH_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [search])

  const key = `${term}|${page}|${attempt}`
  React.useEffect(() => {
    const ctl = new AbortController()
    listOwnerStaff(id, { search: term, page }, ctl.signal).then(
      (list) => setLoad({ state: "ready", list, key }),
      () => {
        if (!ctl.signal.aborted) setLoad({ state: "error" })
      }
    )
    return () => ctl.abort()
  }, [id, term, page, attempt, key])
  const busy = load.state === "ready" && load.key !== key

  const reload = () => {
    setLoad({ state: "loading" })
    setAttempt((n) => n + 1)
  }

  if (head.state === "missing") {
    return (
      <EmptyState
        icon="hospital"
        title={tg("notFound")}
        description={tg("notFoundHint")}
        actions={
          <Button asChild>
            <Link href="/owner/groups">{tg("backToList")}</Link>
          </Button>
        }
      />
    )
  }

  if (head.state === "error") {
    return <EmptyState icon="danger" title={tg("error")} description={tg("errorHint")} actions={<Button onClick={() => { setHead({ state: "loading" }); setHeadTry((n) => n + 1) }}>{tg("retry")}</Button>} />
  }

  if (head.state === "loading") {
    return (
      <section className="flex flex-col gap-5" aria-busy="true" aria-label={tg("loading")}>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-64 rounded-xl" />
      </section>
    )
  }

  const g = head.group
  const suspended = g.status !== "active"
  const groupName = locale === "ar" ? g.name_ar : g.name_en
  const personName = (p: { name_en: string; name_ar: string }) => (locale === "ar" ? p.name_ar : p.name_en)
  const filtered = term.trim() !== ""
  const clear = () => {
    setSearch("")
    setTerm("")
    setPage(1)
  }

  async function applyChange(p: OwnerStaff, action: "deactivate" | "reactivate" | "resend_invite") {
    setChanging(true)
    try {
      const done = await changeOwnerStaff(id, p.id, action)
      if (action === "resend_invite") toast.success(t(done.mailed === false ? "resentNoMail" : "resent", { name: personName(p) }))
      else toast.success(t(action === "deactivate" ? "deactivated" : "reactivated", { name: personName(p) }))
      setConfirm(null)
      setAttempt((n) => n + 1)
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      if (code === "last_admin") toast.warning(t("lastAdmin"))
      else if (code === "group_suspended") toast.warning(t("suspendedHint"))
      else if (code === "not_invited" || code === "not_deactivated" || code === "already_deactivated") {
        toast.warning(t("changed"))
        setConfirm(null)
        setAttempt((n) => n + 1)
      } else toast.error(t("changeFailed"), { retry: () => void applyChange(p, action) })
      if (code === "last_admin") setConfirm(null)
    } finally {
      setChanging(false)
    }
  }

  const statusBadge = (p: OwnerStaff) => (
    <StatusBadge tone={p.status === "active" ? "success" : p.status === "invited" ? "warning" : "neutral"}>{t(`status.${p.status}`)}</StatusBadge>
  )

  const rolesText = (p: OwnerStaff) => (p.roles.length ? p.roles.map((r) => (locale === "ar" ? r.name_ar : r.name_en)).join("، ") : "—")
  const branchesText = (p: OwnerStaff) => (p.all_branches ? t("allBranches") : p.branches.length ? p.branches.map((b) => (locale === "ar" ? b.name_ar : b.name_en)).join(locale === "ar" ? "، " : ", ") : "—")

  const menu = (p: OwnerStaff) => (
    <ActionMenu
      title={personName(p)}
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("menu")}>
          <Icon name="more" size={20} />
        </Button>
      }
      groups={[
        [{ key: "signin", icon: "key", label: t("signInAs"), onSelect: () => setSigning(p), disabled: suspended || p.status !== "active" }],
        [
          ...(p.status === "invited" ? [{ key: "resend", icon: "sms" as const, label: t("resend"), onSelect: () => void applyChange(p, "resend_invite"), disabled: suspended }] : []),
          p.status === "deactivated"
            ? { key: "reactivate", icon: "play" as const, label: t("reactivate"), onSelect: () => void applyChange(p, "reactivate"), disabled: suspended }
            : { key: "deactivate", icon: "pause-circle" as const, label: t("deactivate"), onSelect: () => setConfirm(p), destructive: true, disabled: suspended },
        ],
      ]}
    />
  )

  const list = load.state === "ready" ? load.list : null

  return (
    <section className="flex flex-col gap-5">
      <Link href="/owner/groups" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <Icon name="arrow-left" size={16} className="rtl:rotate-180" />
        {tg("backToList")}
      </Link>

      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-foreground">{groupName}</h1>
          <StatusBadge tone={g.status === "active" ? "success" : "warning"}>{tgs(`status.${g.status}`)}</StatusBadge>
        </div>
        <a href={`https://${g.address}`} target="_blank" rel="noopener noreferrer" dir="ltr" className="w-fit max-w-full truncate text-sm text-muted-foreground hover:text-foreground hover:underline">
          {g.address}
        </a>
      </header>

      <GroupTabs id={id} active="staff" />

      {suspended && (
        <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
          {t("suspendedHint")}
        </p>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search")} aria-label={t("searchLabel")} className="ps-9" maxLength={100} />
        </div>
        <div className="md:ms-auto">
          <Button onClick={() => setInviting(true)} disabled={suspended}>
            <Icon name="add" size={20} />
            {t("invite")}
          </Button>
        </div>
      </div>

      {load.state === "error" ? (
        <EmptyState icon="danger" title={t("error")} description={t("errorHint")} actions={<Button onClick={reload}>{tc("tryAgain")}</Button>} />
      ) : load.state === "loading" ? (
        <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("loading")}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <SkeletonRow key={i} cells={[140, 120, 80, 60, 40]} className={i === 6 ? "border-b-0" : undefined} />
          ))}
        </div>
      ) : list && list.data.length === 0 ? (
        filtered ? (
          <EmptyState icon="search-normal-1" title={t("empty")} description={t("emptyHint")} actions={<Button variant="outline" onClick={clear}>{tc("clearFilters")}</Button>} />
        ) : (
          <EmptyState icon="people" title={t("none")} description={t("noneHint")} actions={<Button onClick={() => setInviting(true)} disabled={suspended}>{t("invite")}</Button>} />
        )
      ) : (
        list && (
          <StaffTable list={list} busy={busy} t={t} onPage={setPage} personName={personName} rolesText={rolesText} branchesText={branchesText} statusBadge={statusBadge} menu={menu} />
        )
      )}

      <SignInHistory key={historyTick} id={id} personName={personName} />

      {inviting && (
        <InviteDialog
          id={id}
          onClose={() => setInviting(false)}
          onDone={(p, mailed) => {
            setInviting(false)
            toast.success(t(mailed ? "invited" : "invitedNoMail", { name: personName(p) }))
            clear()
            setAttempt((n) => n + 1)
          }}
        />
      )}

      {signing && (
        <SignInAsDialog
          id={id}
          person={signing}
          name={personName(signing)}
          onClose={() => {
            setSigning(null)
            setHistoryTick((n) => n + 1)
          }}
        />
      )}

      {confirm && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => {
            if (!o && !changing) setConfirm(null)
          }}
          title={t("deactivateTitle", { name: personName(confirm) })}
          description={t("deactivateText")}
          tone="destructive"
          secondary={
            <Button variant="outline" onClick={() => setConfirm(null)} disabled={changing}>
              {tc("cancel")}
            </Button>
          }
          primary={
            <Button variant="destructive" onClick={() => void applyChange(confirm, "deactivate")} loading={changing}>
              {t("deactivate")}
            </Button>
          }
        />
      )}
    </section>
  )
}

type Translate = ReturnType<typeof useTranslations<"owner.staff">>

function StaffTable({
  list,
  busy,
  t,
  onPage,
  personName,
  rolesText,
  branchesText,
  statusBadge,
  menu,
}: {
  list: OwnerStaffList
  busy: boolean
  t: Translate
  onPage: (n: number) => void
  personName: (p: OwnerStaff) => string
  rolesText: (p: OwnerStaff) => string
  branchesText: (p: OwnerStaff) => string
  statusBadge: (p: OwnerStaff) => React.ReactNode
  menu: (p: OwnerStaff) => React.ReactNode
}) {
  const format = useFormatter()
  const from = (list.meta.page - 1) * list.meta.per_page + 1
  const to = Math.min(list.meta.page * list.meta.per_page, list.meta.total)
  const last = (p: OwnerStaff) => (p.last_active_at ? format.dateTime(new Date(p.last_active_at), { dateStyle: "medium", timeStyle: "short" }) : t("never"))

  return (
    <div aria-busy={busy} className={cn("flex flex-col gap-4", busy && "opacity-60 transition-opacity")}>
      <div className="hidden overflow-hidden rounded-lg border md:block">
        <table className="w-full table-fixed text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="w-[17%] px-4 py-3 text-start font-normal">{t("col.name")}</th>
              <th className="w-[20%] px-3 py-3 text-start font-normal">{t("col.email")}</th>
              <th className="w-[14%] px-3 py-3 text-start font-normal">{t("col.roles")}</th>
              <th className="w-[15%] px-3 py-3 text-start font-normal">{t("col.branches")}</th>
              <th className="w-[11%] px-3 py-3 text-start font-normal">{t("col.status")}</th>
              <th className="w-[15%] px-3 py-3 text-start font-normal">{t("col.lastSignIn")}</th>
              <th className="w-14 px-3 py-3">
                <span className="sr-only">{t("col.actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-4 py-3">
                  <span className="block truncate font-medium text-foreground">{personName(p)}</span>
                </td>
                <td className="px-3 py-3">
                  <span dir="ltr" className="block truncate text-muted-foreground">
                    {p.email}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <span className="block truncate">{rolesText(p)}</span>
                </td>
                <td className="px-3 py-3 text-muted-foreground">
                  <span className="block truncate">{branchesText(p)}</span>
                </td>
                <td className="px-3 py-3">{statusBadge(p)}</td>
                <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">{last(p)}</td>
                <td className="px-3 py-3 text-end">{menu(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-3 md:hidden">
        {list.data.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-medium text-foreground">{personName(p)}</span>
                <span dir="ltr" className="truncate text-xs text-muted-foreground">
                  {p.email}
                </span>
              </div>
              {menu(p)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusBadge(p)}
              <span className="text-xs text-muted-foreground">{rolesText(p)}</span>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{t("col.branches")}</dt>
                <dd>{branchesText(p)}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{t("col.lastSignIn")}</dt>
                <dd>{last(p)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>

      <Pagination
        page={list.meta.page}
        pageCount={list.meta.last_page}
        onPage={onPage}
        info={t("showing", { from: format.number(from, "integer"), to: format.number(to, "integer"), total: format.number(list.meta.total, "integer") })}
      />
    </div>
  )
}

/** Card Sign-in-as history: When, Owner, Staff member, Branch, Reason, IP; a pager of 25. */
function SignInHistory({ id, personName }: { id: string; personName: (p: { name_en: string; name_ar: string }) => string }) {
  const t = useTranslations("owner.staff")
  const tc = useTranslations("common.actions")
  const format = useFormatter()
  const locale = useLocale()
  const [page, setPage] = React.useState(1)
  const [attempt, setAttempt] = React.useState(0)
  const [load, setLoad] = React.useState<LogLoad>({ state: "loading" })

  React.useEffect(() => {
    const ctl = new AbortController()
    listOwnerSignInLogs(id, page, ctl.signal).then(
      (list) => setLoad({ state: "ready", list }),
      () => {
        if (!ctl.signal.aborted) setLoad({ state: "error" })
      }
    )
    return () => ctl.abort()
  }, [id, page, attempt])

  const list = load.state === "ready" ? load.list : null
  const from = list ? (list.meta.page - 1) * list.meta.per_page + 1 : 0
  const to = list ? Math.min(list.meta.page * list.meta.per_page, list.meta.total) : 0

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-6" aria-labelledby="signin-history">
      <header className="flex flex-col gap-1">
        <h2 id="signin-history" className="text-base font-semibold text-card-foreground">
          {t("history.title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("history.hint")}</p>
      </header>

      {load.state === "error" ? (
        <EmptyState icon="danger" title={t("history.error")} actions={<Button onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1) }}>{tc("tryAgain")}</Button>} />
      ) : load.state === "loading" ? (
        <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("history.loading")}>
          {[0, 1, 2].map((i) => (
            <SkeletonRow key={i} cells={[100, 100, 100, 60]} className={i === 2 ? "border-b-0" : undefined} />
          ))}
        </div>
      ) : list && list.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("history.none")}</p>
      ) : (
        list && (
          <div className="flex flex-col gap-4">
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-176 table-fixed text-sm">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th className="w-[17%] px-4 py-3 text-start font-normal">{t("history.when")}</th>
                    <th className="w-[15%] px-3 py-3 text-start font-normal">{t("history.owner")}</th>
                    <th className="w-[17%] px-3 py-3 text-start font-normal">{t("history.staff")}</th>
                    <th className="w-[14%] px-3 py-3 text-start font-normal">{t("history.branch")}</th>
                    <th className="w-[25%] px-3 py-3 text-start font-normal">{t("history.reason")}</th>
                    <th className="w-[12%] px-3 py-3 text-start font-normal">{t("history.ip")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((r) => (
                    <tr key={r.id} className="border-t align-top">
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{r.at ? format.dateTime(new Date(r.at), { dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
                      <td className="px-3 py-3">
                        <span className="block truncate">{r.owner.name ?? r.owner.email ?? "—"}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="block truncate">{personName(r.staff)}</span>
                      </td>
                      <td className="px-3 py-3 text-muted-foreground">{r.branch ? (locale === "ar" ? r.branch.name_ar : r.branch.name_en) : "—"}</td>
                      <td className="px-3 py-3 break-words">{r.reason ?? "—"}</td>
                      <td className="px-3 py-3 text-muted-foreground" dir="ltr">
                        {r.ip ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={list.meta.page}
              pageCount={list.meta.last_page}
              onPage={setPage}
              info={t("showing", { from: format.number(from, "integer"), to: format.number(to, "integer"), total: format.number(list.meta.total, "integer") })}
            />
          </div>
        )
      )}
    </section>
  )
}

function InviteDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (p: OwnerStaff, mailed: boolean) => void }) {
  const t = useTranslations("owner.staff")
  const tc = useTranslations("common.actions")
  const [name, setName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<OwnerInviteRole>("admin")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState<"email" | "limit" | "suspended" | "failed" | null>(null)

  const errors = {
    name: name.trim().length < 2 ? t("invitation.nameRequired") : undefined,
    email: !EMAIL.test(email.trim()) ? t("invitation.emailInvalid") : refused === "email" ? t("invitation.emailUsed") : undefined,
  }

  async function submit() {
    setTried(true)
    if (errors.name || errors.email || busy) return
    setBusy(true)
    setRefused(null)
    try {
      const done = await inviteOwnerStaff(id, { name: name.trim(), email: email.trim(), role })
      onDone(done.person, done.mailed)
    } catch (e) {
      if (e instanceof ApiError && e.code === "user_limit_reached") setRefused("limit")
      else if (e instanceof ApiError && e.code === "group_suspended") setRefused("suspended")
      else if (e instanceof ApiError && e.fieldErrors?.email) setRefused("email")
      else setRefused("failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) onClose()
      }}
      title={t("invitation.title")}
      description={t("invitation.subtitle")}
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void submit()} loading={busy}>
          {t("invitation.send")}
        </Button>
      }
    >
      {refused && refused !== "email" && (
        <p role="alert" className="text-sm text-destructive">
          {t(`invitation.${refused}`)}
        </p>
      )}
      <Field label={t("invitation.name")} required error={tried ? errors.name : undefined}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={255} autoComplete="off" />
      </Field>
      <Field label={t("invitation.email")} required error={tried || refused === "email" ? errors.email : undefined}>
        <Input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            if (refused === "email") setRefused(null)
          }}
          maxLength={255}
          dir="ltr"
          autoComplete="off"
        />
      </Field>
      <Field label={t("invitation.role")} required helper={t("invitation.roleHint")}>
        {(c) => (
          <Select value={role} onValueChange={(v) => setRole(v as OwnerInviteRole)}>
            <SelectTrigger {...c} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">{t("invitation.roleAdmin")}</SelectItem>
              <SelectItem value="director">{t("invitation.roleDirector")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
    </ResponsiveDialog>
  )
}

/**
 * Sign in as: a reason (required) and, when the person works in more than one branch, the branch (D39). The code goes to the
 * group's own address in a new tab, signed in as that person for 30 minutes. The link is also shown here in case the browser
 * blocked the new tab.
 */
function SignInAsDialog({ id, person, name, onClose }: { id: string; person: OwnerStaff; name: string; onClose: () => void }) {
  const t = useTranslations("owner.staff")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const own: PickBranch[] = person.branches.map((b) => ({ id: b.id, name_en: b.name_en, name_ar: b.name_ar }))
  const [reason, setReason] = React.useState("")
  const [choices, setChoices] = React.useState<PickBranch[]>(own.length > 1 ? own : [])
  const [branch, setBranch] = React.useState<string>("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<"failed" | "suspended" | "inactive" | null>(null)
  const [url, setUrl] = React.useState<string | null>(null)

  const needBranch = choices.length > 1
  const errors = {
    reason: reason.trim().length < 3 ? t("signIn.reasonRequired") : undefined,
    branch: needBranch && branch === "" ? t("signIn.branchRequired") : undefined,
  }

  async function submit() {
    setTried(true)
    if (errors.reason || errors.branch || busy) return
    setBusy(true)
    setFailure(null)
    try {
      const target = await signInAsOwnerStaff(id, { user_id: person.id, branch_id: branch === "" ? null : Number(branch), reason: reason.trim() })
      setUrl(target)
      window.open(target, "_blank", "noopener,noreferrer")
    } catch (e) {
      if (e instanceof ApiError && e.code === "branch_required" && e.branches?.length) {
        setChoices(e.branches)
        setTried(false)
      } else if (e instanceof ApiError && e.code === "group_suspended") setFailure("suspended")
      else if (e instanceof ApiError && e.status === 422 && !e.fieldErrors?.reason) setFailure("inactive")
      else setFailure("failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) onClose()
      }}
      title={t("signIn.title", { name })}
      description={t("signIn.subtitle")}
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {url ? tc("close") : tc("cancel")}
        </Button>
      }
      primary={
        url ? undefined : (
          <Button onClick={() => void submit()} loading={busy}>
            {t("signIn.confirm")}
          </Button>
        )
      }
    >
      {url ? (
        <div role="status" className="flex flex-col gap-3 py-2">
          <p className="text-sm font-medium text-foreground">{t("signIn.opened")}</p>
          <p className="text-xs text-muted-foreground">{t("signIn.openedHint")}</p>
          <Button asChild variant="outline" className="w-fit">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Icon name="export" size={18} />
              {t("signIn.openAgain")}
            </a>
          </Button>
        </div>
      ) : (
        <>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {t(`signIn.${failure}`)}
            </p>
          )}
          <Field label={t("signIn.reason")} required helper={t("signIn.reasonHint")} error={tried ? errors.reason : undefined}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} />
          </Field>
          {needBranch && (
            <Field label={t("signIn.branch")} required error={tried ? errors.branch : undefined}>
              {(c) => (
                <Select value={branch} onValueChange={setBranch}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue placeholder={t("signIn.branchPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {choices.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {locale === "ar" ? b.name_ar : b.name_en}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
        </>
      )}
    </ResponsiveDialog>
  )
}

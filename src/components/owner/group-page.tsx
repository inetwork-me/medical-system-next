"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  changeOwnerGroupPlan,
  getOwnerGroup,
  getOwnerTask,
  setOwnerBranchLimit,
  setOwnerGroupActive,
  setOwnerGroupModules,
  setOwnerStorageQuota,
  startOwnerTask,
  updateOwnerGroup,
  type OwnerBilling,
  type OwnerGroupDetail,
  type OwnerModuleKey,
  type OwnerPlanId,
  type OwnerTask,
  type OwnerTaskKind,
} from "@/lib/api"
import { modulesOff, sameKeys, sizeParts, storagePercent, taskOpen } from "@/lib/owner-group"
import { moduleById, type ModuleId } from "@/config/modules"
import { Link } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ChoiceCard, ChoiceGroup } from "@/modules/messages/parts"

type Load = { state: "loading" } | { state: "error" } | { state: "missing" } | { state: "ready"; group: OwnerGroupDetail }

const POLL_MS = 2000

/** A card of the page: title, optional hint, the body and an optional footer row for its buttons. */
function Card({ title, hint, footer, children }: { title: string; hint?: string; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-card-foreground">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
      {footer && <div className="flex flex-wrap items-center gap-2">{footer}</div>}
    </section>
  )
}

/** The size of a stored amount in the unit that suits it, as text. */
function useSize() {
  const t = useTranslations("owner.group")
  const format = useFormatter()
  return (bytes: number | null) => {
    if (bytes === null) return "—"
    const p = sizeParts(bytes)
    return t(`size.${p.unit}`, { v: format.number(p.value) })
  }
}

/**
 * OWN-04 · One hospital group. Header (name, address, status, Suspend or Reactivate), tabs Overview and Staff (OWN-05), five
 * figures, then the cards Details, Plan, Limits, Modules and Maintenance. The whole page is one read; every save answers the
 * group again. Run updates and Recalculate storage are queued jobs: the card shows Running and polls until they end.
 */
export function GroupPage({ id }: { id: string }) {
  const t = useTranslations("owner.group")
  const tg = useTranslations("owner.groups")
  const locale = useLocale()
  const format = useFormatter()
  const size = useSize()
  const [load, setLoad] = React.useState<Load>({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)
  const [confirm, setConfirm] = React.useState(false)
  const [changing, setChanging] = React.useState(false)
  const [tasks, setTasks] = React.useState<{ migrations: OwnerTask | null; storage: OwnerTask | null }>({ migrations: null, storage: null })

  React.useEffect(() => {
    const ctl = new AbortController()
    getOwnerGroup(id, ctl.signal).then(
      (group) => {
        setLoad({ state: "ready", group })
        setTasks(group.tasks)
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setLoad(e instanceof ApiError && e.code === "not_found" ? { state: "missing" } : { state: "error" })
      }
    )
    return () => ctl.abort()
  }, [id, attempt])

  const reload = () => {
    setLoad({ state: "loading" })
    setAttempt((n) => n + 1)
  }

  /** A save answered the group: show it, keep the task state the page already follows. */
  const apply = (group: OwnerGroupDetail) => setLoad({ state: "ready", group })

  if (load.state === "missing") {
    return (
      <EmptyState
        icon="hospital"
        title={t("notFound")}
        description={t("notFoundHint")}
        actions={
          <Button asChild>
            <Link href="/owner/groups">{t("backToList")}</Link>
          </Button>
        }
      />
    )
  }

  if (load.state === "error") {
    return (
      <EmptyState
        icon="danger"
        title={t("error")}
        description={t("errorHint")}
        actions={<Button onClick={reload}>{t("retry")}</Button>}
      />
    )
  }

  if (load.state === "loading") {
    return (
      <section className="flex flex-col gap-5" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      </section>
    )
  }

  const g = load.group
  const name = locale === "ar" ? g.name_ar : g.name_en
  const limitText = g.branches.limit === null ? t("branchesAny", { open: format.number(g.branches.open) }) : t("branchesOf", { open: format.number(g.branches.open), limit: format.number(g.branches.limit) })

  async function applyStatus() {
    setChanging(true)
    try {
      const updated = await setOwnerGroupActive(g.id, g.status !== "active")
      toast.success(tg(updated.status === "active" ? "reactivated" : "suspended", { name }))
      apply({ ...g, status: updated.status })
      setConfirm(false)
    } catch {
      toast.error(tg("statusFailed"), { retry: () => void applyStatus() })
    } finally {
      setChanging(false)
    }
  }

  return (
    <section className="flex flex-col gap-5">
      <Link href="/owner/groups" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <Icon name="arrow-left" size={16} className="rtl:rotate-180" />
        {t("backToList")}
      </Link>

      <header className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-foreground">{name}</h1>
            <StatusBadge tone={g.status === "active" ? "success" : "warning"}>{tg(`status.${g.status}`)}</StatusBadge>
          </div>
          <a
            href={`https://${g.address}`}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            aria-label={tg("openAddress", { address: g.address })}
            className="w-fit max-w-full truncate text-sm text-muted-foreground hover:text-foreground hover:underline"
          >
            {g.address}
          </a>
        </div>
        <Button variant={g.status === "active" ? "outline" : "default"} onClick={() => setConfirm(true)}>
          <Icon name={g.status === "active" ? "pause-circle" : "play"} size={20} />
          {tg(g.status === "active" ? "suspend" : "reactivate")}
        </Button>
      </header>

      <div role="tablist" aria-label={t("tabs")} className="flex gap-1 border-b">
        <button type="button" role="tab" aria-selected="true" className="-mb-px border-b-2 border-primary px-3 py-2 text-sm font-medium text-foreground">
          {t("tabOverview")}
        </button>
        <UnavailableTip>
          <button type="button" role="tab" aria-selected="false" disabled aria-disabled="true" className="cursor-not-allowed px-3 py-2 text-sm font-medium text-muted-foreground opacity-60">
            {t("tabStaff")}
          </button>
        </UnavailableTip>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard icon={g.status === "active" ? "tick-circle" : "pause-circle"} tile={g.status === "active" ? "success" : "warning"} label={t("cardStatus")} value={tg(`status.${g.status}`)} />
        <StatCard icon="people" tile="info" label={t("cardStaff")} value={format.number(g.staff)} />
        <StatCard icon="building-4" label={t("cardBranches")} value={limitText} />
        <StatCard icon="chart-2" label={t("cardDatabase")} value={size(g.database.size_bytes)} />
        <StatCard icon="calendar-2" label={t("cardAdded")} value={format.dateTime(new Date(g.created_at), { dateStyle: "medium" })} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <DetailsCard group={g} onSaved={apply} />
        <PlanCard group={g} onChanged={apply} />
        <LimitsCard group={g} onSaved={apply} task={tasks.storage} onTask={(task) => setTasks((s) => ({ ...s, storage: task }))} />
        <ModulesCard group={g} onSaved={apply} />
        <MaintenanceCard group={g} task={tasks.migrations} onTask={(task) => setTasks((s) => ({ ...s, migrations: task }))} />
      </div>

      <ResponsiveDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={tg(g.status === "active" ? "suspendTitle" : "reactivateTitle", { name })}
        description={tg(g.status === "active" ? "suspendText" : "reactivateText", { address: g.address })}
        icon={g.status === "active" ? "pause-circle" : "play"}
        secondary={
          <Button variant="outline" onClick={() => setConfirm(false)} disabled={changing}>
            {t("cancel")}
          </Button>
        }
        primary={
          <Button onClick={() => void applyStatus()} disabled={changing}>
            {tg(g.status === "active" ? "suspendConfirm" : "reactivateConfirm")}
          </Button>
        }
      />
    </section>
  )
}

/** Card Details: names in both languages and the contact email; Save. */
function DetailsCard({ group, onSaved }: { group: OwnerGroupDetail; onSaved: (g: OwnerGroupDetail) => void }) {
  const t = useTranslations("owner.group")
  const [nameEn, setNameEn] = React.useState(group.name_en)
  const [nameAr, setNameAr] = React.useState(group.name_ar)
  const [email, setEmail] = React.useState(group.email)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const changed = nameEn !== group.name_en || nameAr !== group.name_ar || email !== group.email
  const valid = nameEn.trim() !== "" && nameAr.trim() !== "" && email.trim() !== ""

  async function save() {
    if (!changed || !valid || busy) return
    setBusy(true)
    setError(null)
    try {
      const saved = await updateOwnerGroup(group.id, { name_en: nameEn.trim(), name_ar: nameAr.trim(), email: email.trim() })
      onSaved(saved)
      toast.success(t("detailsSaved"))
    } catch (e) {
      setError(e instanceof ApiError && e.fieldErrors?.email ? t("emailUsed") : t("saveFailed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={t("details")}
      footer={
        <Button onClick={() => void save()} disabled={!changed || !valid || busy}>
          {t("save")}
        </Button>
      }
    >
      <Field label={t("nameEn")} required>
        {(c) => <Input {...c} value={nameEn} onChange={(e) => setNameEn(e.target.value)} maxLength={150} />}
      </Field>
      <Field label={t("nameAr")} required>
        {(c) => <Input {...c} value={nameAr} onChange={(e) => setNameAr(e.target.value)} maxLength={150} dir="rtl" />}
      </Field>
      <Field label={t("email")} required error={error ?? undefined}>
        {(c) => <Input {...c} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />}
      </Field>
    </Card>
  )
}

/** Card Plan: the plan, the billing period, the renewal day, the newest five invoices and Change plan. */
function PlanCard({ group, onChanged }: { group: OwnerGroupDetail; onChanged: (g: OwnerGroupDetail) => void }) {
  const t = useTranslations("owner.group")
  const ts = useTranslations("settings")
  const locale = useLocale()
  const format = useFormatter()
  const [changing, setChanging] = React.useState(false)
  const sar = (v: number) => ts("plan.sar", { v: format.number(v) })
  const planName = group.plan ? (locale === "ar" ? group.plan.name_ar : group.plan.name_en) : "—"

  return (
    <Card
      title={t("plan")}
      footer={
        <Button variant="outline" onClick={() => setChanging(true)} disabled={!group.plan}>
          {ts("plan.change")}
        </Button>
      }
    >
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("planCurrent")}</dt>
          <dd className="font-medium text-foreground">{planName}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{ts("plan.billing")}</dt>
          <dd className="font-medium text-foreground">{group.plan ? ts(group.plan.billing === "yearly" ? "plan.yearly" : "plan.monthly") : "—"}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("renewsOn")}</dt>
          <dd className="font-medium text-foreground">{group.plan?.renews_on ? format.dateTime(new Date(group.plan.renews_on), { dateStyle: "medium" }) : "—"}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("monthlyPrice")}</dt>
          <dd className="font-medium text-foreground tabular-nums">{group.plan ? sar(group.plan.monthly_price) : "—"}</dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-foreground">{t("invoices")}</h3>
        {group.invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ts("plan.noInvoices")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {group.invoices.map((i) => (
              <li key={i.no} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm first:pt-0 last:pb-0">
                <span dir="ltr" className="font-medium text-foreground">
                  {i.no}
                </span>
                <span className="min-w-0 flex-1 basis-40 truncate text-muted-foreground">{locale === "ar" ? i.description_ar : i.description_en}</span>
                <span className="text-xs text-muted-foreground">{format.dateTime(new Date(i.issued_on), { dateStyle: "medium" })}</span>
                <span className="tabular-nums">{sar(i.amount)}</span>
                <StatusBadge tone={i.paid ? "success" : "warning"}>{ts(i.paid ? "plan.paid" : "plan.due")}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </div>

      {changing && group.plan && <ChangePlanDialog group={group} onChanged={onChanged} onOpenChange={setChanging} />}
    </Card>
  )
}

/** Change plan: the same choices, rules and wording as Settings > Plan; the server raises the invoice for the difference. */
function ChangePlanDialog({ group, onChanged, onOpenChange }: { group: OwnerGroupDetail; onChanged: (g: OwnerGroupDetail) => void; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("owner.group")
  const ts = useTranslations("settings")
  const locale = useLocale()
  const format = useFormatter()
  const current = group.plan!
  const [pick, setPick] = React.useState<OwnerPlanId>(current.id)
  const [billing, setBilling] = React.useState<OwnerBilling>(current.billing)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const target = group.plans.find((p) => p.id === pick) ?? group.plans[0]
  const sar = (v: number) => ts("plan.sar", { v: format.number(v) })
  const fitText = ts("plan.errFit", { users: format.number(group.staff), branches: format.number(group.branches.open) })
  const same = pick === current.id && billing === current.billing
  const up = target ? target.monthly_price > current.monthly_price : false

  async function go() {
    if (same) {
      setError(ts("plan.errSame"))
      return
    }
    setBusy(true)
    try {
      const done = await changeOwnerGroupPlan(group.id, pick, billing)
      onChanged(done.group)
      toast.success(t("planChanged", { plan: locale === "ar" ? (target?.name_ar ?? "") : (target?.name_en ?? "") }), {
        description: done.invoice ? ts("toasts.planInvoice", { no: done.invoice.no }) : ts("toasts.planNext"),
      })
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof ApiError && e.code === "plan_does_not_fit" ? fitText : e instanceof ApiError && e.code === "same_plan" ? ts("plan.errSame") : ts("plan.errSave"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={ts("plan.change")}
      description={ts("plan.current", { plan: locale === "ar" ? current.name_ar : current.name_en })}
      icon="card"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void go()} disabled={busy}>
          {up ? ts("plan.upgrade") : pick === current.id ? ts("plan.switch") : ts("plan.downgrade")}
        </Button>
      }
    >
      {error && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive-soft-foreground">
          {error}
        </p>
      )}
      <ChoiceGroup
        value={pick}
        onValueChange={(v) => {
          setPick(v as OwnerPlanId)
          setError(null)
        }}
        aria-label={ts("plan.change")}
      >
        {group.plans.map((p) => (
          <ChoiceCard
            key={p.id}
            value={p.id}
            title={
              <span className="flex items-center justify-between gap-2">
                {locale === "ar" ? p.name_ar : p.name_en}
                {p.id === current.id && <span className="rounded-full bg-info-soft px-2 text-xs text-info-soft-foreground">{ts("plan.currentChip")}</span>}
              </span>
            }
            sub={ts(p.inpatients ? "plan.optionHospital" : "plan.option", { price: sar(p.monthly_price), branches: p.max_branches ?? 0, users: format.number(p.max_users) })}
          />
        ))}
      </ChoiceGroup>
      <Field label={ts("plan.billing")}>
        {(c) => (
          <Select
            value={billing}
            onValueChange={(v) => {
              setBilling(v as OwnerBilling)
              setError(null)
            }}
          >
            <SelectTrigger {...c} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="yearly">{ts("plan.billingYearly")}</SelectItem>
              <SelectItem value="monthly">{ts("plan.billingMonthly")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
    </ResponsiveDialog>
  )
}

/** Keeps asking for a queued task until it ends, then calls `done`. */
function useTaskPoll(groupId: string, task: OwnerTask | null, onTask: (t: OwnerTask) => void, done: (t: OwnerTask) => void) {
  const open = taskOpen(task)
  const taskId = task?.id
  const doneRef = React.useRef(done)
  React.useEffect(() => {
    doneRef.current = done
  }, [done])
  React.useEffect(() => {
    if (!open || !taskId) return
    const timer = setInterval(() => {
      getOwnerTask(groupId, taskId).then(
        (next) => {
          onTask(next)
          if (!taskOpen(next)) doneRef.current(next)
        },
        () => undefined
      )
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [groupId, taskId, open, onTask])
}

/** Starts a queued task and gives it back so the card can follow it. A task still open for this group is returned as it is. */
async function startTask(groupId: string, kind: OwnerTaskKind, onTask: (t: OwnerTask) => void, failedText: string) {
  try {
    onTask(await startOwnerTask(groupId, kind))
  } catch {
    toast.error(failedText, { retry: () => void startTask(groupId, kind, onTask, failedText) })
  }
}

/** Card Limits: Branch limit (a number, or follow the plan) and Storage quota with used / total and Recalculate. */
function LimitsCard({ group, onSaved, task, onTask }: { group: OwnerGroupDetail; onSaved: (g: OwnerGroupDetail) => void; task: OwnerTask | null; onTask: (t: OwnerTask) => void }) {
  const t = useTranslations("owner.group")
  const format = useFormatter()
  const size = useSize()
  const [follow, setFollow] = React.useState(group.branches.override === null)
  const [limit, setLimit] = React.useState(group.branches.override === null ? "" : String(group.branches.override))
  const [quota, setQuota] = React.useState(group.storage.override_gb === null ? "" : String(group.storage.override_gb))
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const wantedLimit = follow ? null : Number.parseInt(limit, 10)
  const limitValid = follow || (Number.isInteger(wantedLimit) && (wantedLimit as number) >= 1 && (wantedLimit as number) <= 1000)
  const wantedQuota = quota.trim() === "" ? null : Number.parseInt(quota, 10)
  const quotaValid = wantedQuota === null || (Number.isInteger(wantedQuota) && wantedQuota >= 1 && wantedQuota <= 100000)
  const changed = wantedLimit !== group.branches.override || wantedQuota !== group.storage.override_gb
  const recalculating = taskOpen(task)
  const percent = storagePercent(group.storage.used_bytes, group.storage.quota_bytes)

  useTaskPoll(
    group.id,
    task,
    onTask,
    React.useCallback(
      (next: OwnerTask) => {
        if (next.state === "failed") {
          toast.error(t("recalcFailed"), { retry: () => void startTask(group.id, "storage", onTask, t("recalcFailed")) })
          return
        }
        getOwnerGroup(group.id).then(onSaved, () => undefined)
      },
      [group.id, onSaved, onTask, t]
    )
  )

  async function save() {
    if (!changed || !limitValid || !quotaValid || busy) return
    setBusy(true)
    setError(null)
    try {
      let saved = group
      if (wantedLimit !== group.branches.override) saved = await setOwnerBranchLimit(group.id, wantedLimit)
      if (wantedQuota !== group.storage.override_gb) saved = await setOwnerStorageQuota(group.id, wantedQuota)
      onSaved(saved)
      toast.success(t("limitsSaved"))
    } catch {
      setError(t("saveFailed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={t("limits")}
      footer={
        <Button onClick={() => void save()} disabled={!changed || !limitValid || !quotaValid || busy}>
          {t("save")}
        </Button>
      }
    >
      <Field label={t("branchLimit")} helper={follow ? t("branchLimitFollow", { n: group.branches.plan_limit === null ? t("anyNumber") : format.number(group.branches.plan_limit) }) : t("branchLimitHint")} error={error ?? undefined}>
        {(c) => (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={follow ? "plan" : "number"}
              onValueChange={(v) => {
                setFollow(v === "plan")
                if (v === "number" && limit === "") setLimit(String(group.branches.limit ?? group.branches.open ?? 1))
              }}
            >
              <SelectTrigger {...c} className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="plan">{t("followPlan")}</SelectItem>
                <SelectItem value="number">{t("setNumber")}</SelectItem>
              </SelectContent>
            </Select>
            {!follow && <Input type="number" inputMode="numeric" min={1} max={1000} value={limit} onChange={(e) => setLimit(e.target.value)} aria-label={t("branchLimit")} className="w-28" />}
          </div>
        )}
      </Field>

      <Field label={t("storageQuota")} helper={t("storageQuotaHint", { gb: group.storage.plan_quota_gb === null ? "—" : format.number(group.storage.plan_quota_gb) })}>
        {(c) => (
          <div className="flex items-center gap-2">
            <Input {...c} type="number" inputMode="numeric" min={1} max={100000} value={quota} placeholder={group.storage.plan_quota_gb === null ? "" : String(group.storage.plan_quota_gb)} onChange={(e) => setQuota(e.target.value)} className="w-32" />
            <span className="text-sm text-muted-foreground">{t("gb")}</span>
          </div>
        )}
      </Field>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-foreground">
            {group.storage.quota_bytes === null ? t("storageUsedNoLimit", { used: size(group.storage.used_bytes) }) : t("storageUsed", { used: size(group.storage.used_bytes), total: size(group.storage.quota_bytes) })}
          </span>
          <Button variant="outline" size="sm" disabled={recalculating} onClick={() => void startTask(group.id, "storage", onTask, t("recalcFailed"))}>
            <Icon name="refresh" size={16} />
            {recalculating ? t("recalculating") : t("recalculate")}
          </Button>
        </div>
        {percent !== null && (
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t("storageQuota")} className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>
    </Card>
  )
}

/** Card Modules: the medical modules, on or off for the whole group. Dashboard and Patients are always on (D65). */
function ModulesCard({ group, onSaved }: { group: OwnerGroupDetail; onSaved: (g: OwnerGroupDetail) => void }) {
  const t = useTranslations("owner.group")
  const ts = useTranslations("settings")
  const tn = useTranslations("shell")
  const [off, setOff] = React.useState<OwnerModuleKey[]>(() => modulesOff(group.modules))
  const [busy, setBusy] = React.useState(false)
  const saved = modulesOff(group.modules)
  const changed = !sameKeys(off, saved)

  const label = (key: OwnerModuleKey) => (key === "eyes_dental" ? ts("mods.eyesDental") : tn(`nav.${moduleById(key as ModuleId).labelKey}` as "nav.lab"))
  const icon = (key: OwnerModuleKey): IconName => (key === "eyes_dental" ? "eye" : moduleById(key as ModuleId).icon)

  async function save() {
    if (!changed || busy) return
    setBusy(true)
    try {
      onSaved(await setOwnerGroupModules(group.id, off))
      toast.success(t("modulesSaved"))
    } catch {
      toast.error(t("saveFailed"), { retry: () => void save() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title={t("modules")}
      hint={t("modulesHint")}
      footer={
        <Button onClick={() => void save()} disabled={!changed || busy}>
          {t("save")}
        </Button>
      }
    >
      <ul className="flex flex-col divide-y">
        {group.modules.map((m) => {
          const on = m.locked || !off.includes(m.key)
          return (
            <li key={m.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name={icon(m.key)} size={18} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{label(m.key)}</span>
              {m.locked && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Icon name="lock" size={14} />
                  {t("alwaysOn")}
                </span>
              )}
              <Switch
                checked={on}
                disabled={m.locked || busy}
                aria-label={label(m.key)}
                onCheckedChange={(v) => setOff((cur) => (v ? cur.filter((k) => k !== m.key) : [...cur, m.key]))}
              />
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** Card Maintenance: Run updates (the group database's migrations, queued). The old Seed button is not offered. */
function MaintenanceCard({ group, task, onTask }: { group: OwnerGroupDetail; task: OwnerTask | null; onTask: (t: OwnerTask) => void }) {
  const t = useTranslations("owner.group")
  const format = useFormatter()
  const running = taskOpen(task)

  useTaskPoll(group.id, task, onTask, React.useCallback(() => undefined, []))

  let status: React.ReactNode = null
  if (running) status = <StatusBadge tone="info">{t("updatesRunning")}</StatusBadge>
  else if (task?.state === "done") status = <StatusBadge tone="success">{task.ran > 0 ? t("updatesDone", { n: format.number(task.ran) }) : t("updatesUpToDate")}</StatusBadge>
  else if (task?.state === "failed") status = <StatusBadge tone="destructive">{task.step ? t("updatesFailedAt", { step: task.step }) : t("updatesFailed")}</StatusBadge>

  return (
    <Card
      title={t("maintenance")}
      hint={t("maintenanceHint")}
      footer={
        <Button variant="outline" disabled={running} onClick={() => void startTask(group.id, "migrations", onTask, t("updatesStartFailed"))}>
          <Icon name="refresh" size={18} />
          {t("runUpdates")}
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
        {status ?? <span className="text-muted-foreground">{t("updatesNone")}</span>}
      </div>
    </Card>
  )
}

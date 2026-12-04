"use client"

import * as React from "react"
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl"

import { getOwnerDashboard, type OwnerDashboard as Dashboard, type OwnerGroup } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge } from "@/components/ds/status-badge"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: Dashboard }

/**
 * OWN-02 · Owner dashboard. Four cards (Groups, Active, Suspended, Staff accounts), the Plans card (one line per plan with its
 * groups) and the five newest groups. One request. A newest group links to its group page (OWN-04), which is not built yet,
 * so the link is switched off and says so (D49).
 */
export function OwnerDashboard() {
  const t = useTranslations("owner.dashboard")
  const tg = useTranslations("owner.groups")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const format = useFormatter()
  const now = useNow()
  const [load, setLoad] = React.useState<Load>({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getOwnerDashboard(ctl.signal).then(
      (data) => setLoad({ state: "ready", data }),
      () => {
        if (!ctl.signal.aborted) setLoad({ state: "error" })
      }
    )
    return () => ctl.abort()
  }, [attempt])

  const retry = () => {
    setLoad({ state: "loading" })
    setAttempt((n) => n + 1)
  }
  const n = (v: number) => format.number(v, "integer")
  const nameOf = (g: OwnerGroup) => (locale === "ar" ? g.name_ar : g.name_en)

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-foreground">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>

      {load.state === "error" ? (
        <EmptyState icon="danger" title={t("error")} description={t("errorHint")} actions={<Button onClick={retry}>{tc("tryAgain")}</Button>} />
      ) : load.state === "loading" ? (
        <div role="status" aria-busy="true" aria-label={t("loading")} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-56 rounded-xl xl:col-span-2" />
          </div>
        </div>
      ) : load.data.totals.groups === 0 ? (
        <EmptyState
          icon="hospital"
          title={t("none")}
          description={t("noneHint")}
          actions={
            <Button asChild>
              <Link href="/owner/groups?add=1">
                <Icon name="add" size={20} />
                {tg("add")}
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon="hospital" label={t("groups")} value={n(load.data.totals.groups)} />
            <StatCard icon="tick-circle" tile="success" label={t("active")} value={n(load.data.totals.active)} />
            <StatCard icon="pause-circle" tile="warning" label={t("suspended")} value={n(load.data.totals.suspended)} />
            <StatCard icon="people" tile="info" label={t("staff")} value={n(load.data.totals.staff)} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="flex flex-col gap-4 rounded-xl border bg-card p-6">
              <h2 className="text-base font-semibold text-card-foreground">{t("plans")}</h2>
              <ul className="flex flex-col divide-y">
                {load.data.plans.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                    <span className="text-foreground">{tg(`plan.${p.id}`)}</span>
                    <span className="font-semibold tabular-nums">{n(p.groups)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-4 rounded-xl border bg-card p-6 xl:col-span-2">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-card-foreground">{t("newest")}</h2>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/owner/groups">{t("all")}</Link>
                </Button>
              </div>
              <ul className="flex flex-col divide-y">
                {load.data.newest.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium text-foreground">{nameOf(g)}</span>
                      <a
                        href={`https://${g.address}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        aria-label={tg("openAddress", { address: g.address })}
                        className="w-fit max-w-full truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {g.address}
                      </a>
                    </div>
                    <StatusBadge tone={g.status === "active" ? "success" : "warning"}>{tg(`status.${g.status}`)}</StatusBadge>
                    <span className="text-xs text-muted-foreground tabular-nums">{t("staffCount", { n: n(g.staff) })}</span>
                    <span className="text-xs whitespace-nowrap text-muted-foreground">{t("added", { when: format.relativeTime(new Date(g.created_at), now) })}</span>
                    <UnavailableTip>
                      <Button variant="outline" size="sm" disabled aria-label={`${tg("open")} ${nameOf(g)}`}>
                        {tg("open")}
                      </Button>
                    </UnavailableTip>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

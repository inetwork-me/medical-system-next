"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { listBillingInsurers, type ApiInsurerCard, type ApiInsurerList, type ApiInsurerStatus } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { InsurerStatus } from "./data"
import { BillingFrame } from "./frame"
import { APPROVAL_GOOD, FactRow } from "./insurers"
import { sortInsurers } from "./insurers-rules"
import { useMoney } from "./money"
import { InitialsTile, InsurerStatusBadge, ltrRun } from "./parts"

const BADGE: Record<ApiInsurerStatus, InsurerStatus> = { active: "active", ending: "ending", unsigned: "awaitingSignature", ended: "ended" }

/** May this session start an insurer agreement, at a branch where Contracts is on? The page to do it on is not built yet, so both ways in are switched off. */
const mayStartAgreement = () => holdsPermission("billing.contracts.create") && isTabEnabled("billing", "contracts")

function InsurerCard({ ins }: { ins: ApiInsurerCard }) {
  const t = useTranslations("billing.insurers")
  const na = useTranslations("common.availability")("notAvailable")
  const ar = useLocale() === "ar"
  const dates = useDates()
  const money = useMoney()
  const pct = ins.approved_pct
  return (
    <article className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <header className="flex items-center gap-2.5">
        <InitialsTile initials={ins.initials} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="truncate text-sm text-foreground">{ar ? ins.name.ar : ins.name.en}</h3>
          <p className="truncate text-xs text-muted-foreground">
            <bdi>{t("agreement", { no: ltrRun(ins.agreement_no) })}</bdi>
          </p>
        </div>
      </header>
      <div>
        <InsurerStatusBadge status={BADGE[ins.status]} days={ins.days_left ?? undefined} />
      </div>
      <div className="flex flex-col">
        <FactRow label={t("validUntil")}>{ins.valid_to ? `${dates.dayMonth(ins.valid_to)} ${dates.year(ins.valid_to)}` : "—"}</FactRow>
        <FactRow label={t("discount")}>
          <bdi>{ltrRun(`${ins.discount_pct}%`)}</bdi>
        </FactRow>
        <FactRow label={t("paysWithin")}>{t("days", { n: ins.payment_days })}</FactRow>
        <FactRow label={t("owed")} last>
          {ins.owed === null ? <span className="text-muted-foreground">{na}</span> : money(ins.owed, { whole: true })}
        </FactRow>
      </div>
      {pct !== null && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-foreground">
            <bdi>{t("approved", { pct: ltrRun(`${pct}%`) })}</bdi>
          </span>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
            <div className={cn("h-full rounded-full", pct >= APPROVAL_GOOD ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      <Unavailable reason="notAvailable" className="mt-auto">
        <Button variant="outline" size="sm" className="w-full" disabled>
          {t("open")}
        </Button>
      </Unavailable>
    </article>
  )
}

/** The dashed last tile, switched off until the New contract page is on the API. */
function AddInsurerTile() {
  const t = useTranslations("billing.insurers")
  const na = useTranslations("common.availability")("notAvailable")
  return (
    <button type="button" disabled className="flex min-h-40 cursor-not-allowed flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed bg-muted p-4 text-center">
      <Icon name="add" size={24} className="text-muted-foreground" />
      <span className="text-sm font-medium text-muted-foreground">{t("add")}</span>
      <span className="text-xs text-muted-foreground">{t("addText")}</span>
      <span className="text-xs text-muted-foreground">{na}</span>
    </button>
  )
}

function CardSkeletons() {
  return (
    <div role="status" aria-busy className="grid gap-4 @4xl/ig:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-72 w-full rounded-xl" />
      ))}
    </div>
  )
}

/** One request brings every insurer of the group. What claims will give (owed, approval rate) is null until they are on the API and says so (D49). */
function InsurersGridLive() {
  const t = useTranslations("billing.insurers")
  const tl = useTranslations("billing.insurers.live")
  const locale = useLocale()
  const money = useMoney()
  const [list, setList] = React.useState<ApiInsurerList | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listBillingInsurers(ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setList(res)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [attempt])

  const rows = React.useMemo(() => (list ? sortInsurers(list.data, locale) : []), [list, locale])
  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }

  return (
    <section aria-labelledby="bill-insurers" className="@container/ig flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ig:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="bill-insurers" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        {list && (
          <p className="text-xs text-muted-foreground">
            {list.meta.owed_total === null ? tl("subtitle", { n: list.meta.agreements }) : t("subtitle", { n: list.meta.agreements, amount: money(list.meta.owed_total, { whole: true }) })}
          </p>
        )}
      </header>
      {failed ? (
        <EmptyState
          icon="shield-tick"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={retry}>
              {tl("retry")}
            </Button>
          }
        />
      ) : !list ? (
        <CardSkeletons />
      ) : (
        <div className="grid gap-4 @4xl/ig:grid-cols-3">
          {rows.map((i) => (
            <InsurerCard key={i.id} ins={i} />
          ))}
          {mayStartAgreement() && <AddInsurerTile />}
        </div>
      )}
    </section>
  )
}

/**
 * Billing > Insurers on the real API, for who holds `billing.insurers.view`; anyone else sees the no-access state and no request is sent.
 * New agreement shows to who holds `billing.contracts.create`, switched off until the New contract page is on the API.
 */
export function InsurersTabLive() {
  const t = useTranslations("billing.actions")
  const allowed = holdsPermission("billing.insurers.view")
  return (
    <BillingFrame
      tab="insurers"
      denied={!allowed}
      actions={
        allowed && mayStartAgreement() ? (
          <Unavailable reason="notAvailable" className="max-md:flex-1">
            <Button disabled className="max-md:w-full">
              <Icon name="add" size={18} />
              {t("newAgreement")}
            </Button>
          </Unavailable>
        ) : undefined
      }
    >
      {allowed && <InsurersGridLive />}
    </BillingFrame>
  )
}

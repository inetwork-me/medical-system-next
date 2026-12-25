"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { getIntegrations, type ApiIntegrationsPage } from "@/lib/api"
import { can, holdsPermission } from "@/lib/permissions"
import { isTabEnabled } from "@/lib/modules"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { BrandMark } from "@/modules/messages/parts"
import { CONNECTIONS, SMS_ACCOUNT } from "@/modules/messages/data"
import { canEditSection, canOpenSection } from "./access"
import { daysBetween, expiringUnits } from "./checks"
import { INTEGRATION_FACTS, SET_TODAY } from "./data"
import { SettingsFrame } from "./frame"
import { cardAction, cardFact } from "./integrations-live-data"
import { SetCard, useUserText } from "./parts"
import { SERVICES, type IntegrationId, type TestResult } from "./services/integrations"
import { markChecked, useBranches, useChecked, useZatcaUnits } from "./store"

const MARKS: Record<IntegrationId, { icon: IconName } | { brand: "m365" | "whatsapp" }> = {
  nphies: { icon: "shield-tick" },
  zatca: { icon: "receipt-2" },
  seha: { icon: "health" },
  yakeen: { icon: "personalcard" },
  nafath: { icon: "finger-scan" },
  m365: { brand: "m365" },
  sms: { brand: "whatsapp" },
  mada: { icon: "card" },
  hl7: { icon: "glass" },
}

type Card = {
  id: IntegrationId
  status: "ok" | "expiring" | "offline"
  detail: string
  warn?: boolean
  action: "test" | "manage" | "open"
}

/** Runs health checks through the service stubs; returns the runner and which ones are running. */
export function useHealthCheck() {
  const { t, b } = useUserText()
  const [busy, setBusy] = React.useState<IntegrationId[]>([])
  const run = async (ids: IntegrationId[], all = false) => {
    const testable = ids.filter((id): id is Exclude<IntegrationId, "m365" | "sms"> => id in SERVICES)
    setBusy(testable)
    const results: [IntegrationId, TestResult][] = await Promise.all(testable.map(async (id) => [id, await SERVICES[id].test()] as [IntegrationId, TestResult]))
    setBusy([])
    markChecked(testable)
    const warned = results.filter(([, r]) => r.warning)
    if (all) {
      const okN = results.filter(([, r]) => r.ok && !r.warning).length + ids.length - testable.length
      if (warned.length) toast.warning(t("integrations.testAll", { ok: okN, warn: warned.length }), { description: b(warned[0][1].warning!) })
      else toast.success(t("toasts.testOk"), { description: t("integrations.allOk", { n: okN }) })
      return
    }
    const [, r] = results[0]
    if (r.warning) toast.warning(t("integrations.answeredWarn"), { description: b(r.warning) })
    else toast.success(t("toasts.testOk"), { description: t("toasts.testOkText", { s: r.seconds }) })
  }
  return { run, busy }
}

/**
 * Settings · Integrations: cards for NPHIES, ZATCA · Fatoora, Seha, Yakeen, Nafath, Microsoft 365, SMS and WhatsApp, mada
 * terminals and lab analyzers (HL7) — icon, status badge (Connected / Certificate expiring / 1 offline), what it's for, a live
 * detail line, and Test (Manage for ZATCA → its page; Open for mail and SMS → Messages › Mail accounts). Warning cards have an
 * amber border. Header: Test all.
 */
export function IntegrationsPage() {
  return useAuthMode() === "api" ? <LiveIntegrations /> : <SampleIntegrations />
}

const GRID = "grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 xl:grid-cols-3"

/** One service: icon or brand mark, status badge, name, what it's for, detail line, and the button (children). */
function ServiceCard({ id, badge, detail, warn, children }: { id: IntegrationId; badge: React.ReactNode; detail: React.ReactNode; warn?: boolean; children: React.ReactNode }) {
  const { t } = useUserText()
  const mark = MARKS[id]
  return (
    <div className={cn("flex flex-col gap-1 rounded-xl border bg-card p-4", warn && "border-warning")}>
      <div className="flex items-start justify-between gap-2 pb-2">
        {"brand" in mark ? (
          <BrandMark kind={mark.brand} size={32} />
        ) : (
          <span className="flex size-9 items-center justify-center rounded-md bg-accent text-primary">
            <Icon name={mark.icon} size={20} />
          </span>
        )}
        {badge}
      </div>
      <span className="text-sm font-medium text-foreground">{t(`integrations.names.${id}`)}</span>
      <span className="text-xs text-muted-foreground">{t(`integrations.for.${id}`)}</span>
      <span className={cn("pb-2 text-xs", warn ? "text-warning-soft-foreground" : "text-muted-foreground")}>{detail}</span>
      <div className="mt-auto">{children}</div>
    </div>
  )
}

/**
 * The page on the real session: one GET for the nine cards. Nothing connects a service (D223), so every card reads "Third-party
 * service, not connected yet", Test and Test all are switched off, and a detail shows only what the centre really stores. Manage
 * waits for the ZATCA page (SET-13).
 */
function LiveIntegrations() {
  const { t, l } = useUserText()
  const tc = useTranslations("common")
  const third = tc("availability.thirdParty")
  const soon = tc("availability.notAvailable")
  const allowed = canOpenSection("integrations")
  const [page, setPage] = React.useState<ApiIntegrationsPage["data"] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (!allowed) return
    const ctl = new AbortController()
    getIntegrations(ctl.signal).then(
      (res) => setPage(res.data),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [allowed, attempt])

  const factText = (id: IntegrationId) => {
    const fact = page && cardFact(id, page.facts)
    if (!fact) return null
    switch (fact.kind) {
      case "sender":
        return t("integrations.sender", { name: l(fact.name) })
      case "terminals":
        return t("integrations.terminals", { n: fact.n })
      case "analyzers":
        return t("integrations.analyzers", { n: fact.n })
      default:
        return t("integrations.inMessages")
    }
  }
  // Mail accounts opens for the people who manage it, when the tab is on; everyone else reads where it is managed.
  const mailOk = isTabEnabled("messages", "accounts") && holdsPermission("messages.account.manage")

  return (
    <SettingsFrame
      section="integrations"
      actions={
        <>
          <span className="self-center text-xs text-muted-foreground max-md:flex-1">{third}</span>
          <Button variant="outline" disabled title={third}>
            <Icon name="refresh" size={20} />
            {t("integrations.testAllBtn")}
          </Button>
        </>
      }
    >
      <SetCard title={t("pageTitles.integrations")} sub={t("integrations.sub")}>
        {failed ? (
          <EmptyState
            icon="danger"
            title={t("integrations.loadError")}
            actions={
              <Button
                onClick={() => {
                  setFailed(false)
                  setAttempt((k) => k + 1)
                }}
              >
                {tc("actions.tryAgain")}
              </Button>
            }
          />
        ) : !page ? (
          <div className={GRID} role="status" aria-busy="true" aria-label={t("integrations.loading")}>
            {Object.keys(MARKS).map((id) => (
              <SkeletonCard key={id} />
            ))}
          </div>
        ) : (
          <div className={GRID}>
            {page.services.map(({ id }) => {
              const action = cardAction(id)
              return (
                <ServiceCard key={id} id={id} badge={<StatusBadge tone="neutral">{t("integrations.notConnected")}</StatusBadge>} detail={[factText(id), third].filter(Boolean).join(" · ")}>
                  {action === "manage" ? (
                    <div className="flex flex-col gap-1">
                      <Button size="sm" variant="outline" className="w-full" data-flow="se-zatca-manage" disabled title={soon}>
                        {t("integrations.manage")}
                      </Button>
                      <span className="text-center text-xs text-muted-foreground">{soon}</span>
                    </div>
                  ) : action === "test" ? (
                    <Button size="sm" variant="outline" className="w-full" disabled title={third}>
                      {t("integrations.test")}
                    </Button>
                  ) : mailOk ? (
                    <Button size="sm" variant="outline" className="w-full" asChild>
                      <Link href="/messages/accounts">{t("integrations.open")}</Link>
                    </Button>
                  ) : (
                    <p className="py-1.5 text-center text-xs text-muted-foreground">{t("integrations.inMessagesOnly")}</p>
                  )}
                </ServiceCard>
              )
            })}
          </div>
        )}
      </SetCard>
    </SettingsFrame>
  )
}

/** The page of the sample build, on the design's sample data. */
function SampleIntegrations() {
  const x = useUserText()
  const { t, b, n } = x
  const units = useZatcaUnits()
  const branches = useBranches()
  const checked = useChecked()
  const edit = canEditSection("integrations")
  const { run, busy } = useHealthCheck()
  const expiring = expiringUnits(units).sort((a, z) => a.certUntil.localeCompare(z.certUntil))[0]
  const branchName = (k: string) => {
    const br = branches.find((y) => y.key === k)
    return br ? b(br.name) : k
  }
  const m365 = CONNECTIONS.find((c) => c.provider === "m365")
  const offline = INTEGRATION_FACTS.mada.offline

  const cards: Card[] = [
    { id: "nphies", status: "ok", detail: t("integrations.checked", { when: x.agoInline(checked.nphies ?? INTEGRATION_FACTS.nphiesChecked) }), action: "test" },
    {
      id: "zatca",
      status: expiring ? "expiring" : "ok",
      detail: expiring ? t("integrations.zatcaLeft", { branch: branchName(expiring.branch), n: daysBetween(SET_TODAY, expiring.certUntil) }) : t("integrations.zatcaOk", { n: units.length }),
      warn: !!expiring,
      action: "manage",
    },
    { id: "seha", status: "ok", detail: t("integrations.month", { n: n(INTEGRATION_FACTS.sehaMonth) }), action: "test" },
    { id: "yakeen", status: "ok", detail: t("integrations.checksMonth", { n: n(INTEGRATION_FACTS.yakeenMonth) }), action: "test" },
    { id: "nafath", status: "ok", detail: t("integrations.keyRenewed", { when: x.agoInline(INTEGRATION_FACTS.nafathKeyRenewed) }), action: "test" },
    { id: "m365", status: m365?.status === "connected" ? "ok" : "offline", detail: t("integrations.inMessages"), action: "open" },
    { id: "sms", status: SMS_ACCOUNT.status === "connected" ? "ok" : "offline", detail: t("integrations.sender", { name: x.l(SMS_ACCOUNT.sender) }), action: "open" },
    {
      id: "mada",
      status: offline.length ? "offline" : "ok",
      detail: offline.length
        ? t("integrations.terminalsOff", { n: INTEGRATION_FACTS.mada.terminals, names: offline.map((o) => b(o.name)).join(", ") })
        : t("integrations.terminals", { n: INTEGRATION_FACTS.mada.terminals }),
      warn: offline.length > 0,
      action: "test",
    },
    { id: "hl7", status: "ok", detail: t("integrations.analyzers", { n: INTEGRATION_FACTS.analyzers }), action: "test" },
  ]
  // Mail and SMS are managed in Messages › Mail accounts: the link shows when that tab is on and the user may open it.
  const mailOk = isTabEnabled("messages", "accounts") && can("messages", "edit")
  const testable = cards.filter((c) => c.action !== "open").map((c) => c.id)

  return (
    <SettingsFrame
      section="integrations"
      actions={
        <Button variant="outline" onClick={() => void run(testable, true)} disabled={busy.length > 0}>
          <Icon name="refresh" size={20} className={cn(busy.length > 1 && "animate-spin")} />
          {busy.length > 1 ? t("integrations.testing") : t("integrations.testAllBtn")}
        </Button>
      }
    >
      <SetCard title={t("pageTitles.integrations")} sub={t("integrations.sub")}>
        <div className={GRID}>
          {cards.map((c) => (
            <ServiceCard
              key={c.id}
              id={c.id}
              warn={c.warn}
              detail={c.detail}
              badge={
                c.status === "ok" ? (
                  <StatusBadge tone="success">{t("integrations.connected")}</StatusBadge>
                ) : c.status === "expiring" ? (
                  <StatusBadge tone="warning">{t("integrations.expiring")}</StatusBadge>
                ) : (
                  <StatusBadge tone="warning">{t("integrations.offline", { n: c.id === "mada" ? offline.length : 1 })}</StatusBadge>
                )
              }
            >
              {c.action === "manage" ? (
                <Button size="sm" className="w-full" variant={c.warn ? "default" : "outline"} data-flow="se-zatca-manage" asChild>
                  <Link href="/settings/integrations/zatca">{t("integrations.manage")}</Link>
                </Button>
              ) : c.action === "open" ? (
                mailOk ? (
                  <Button size="sm" variant="outline" className="w-full" asChild>
                    <Link href="/messages/accounts">{t("integrations.open")}</Link>
                  </Button>
                ) : (
                  <p className="py-1.5 text-center text-xs text-muted-foreground">{t("integrations.inMessagesOnly")}</p>
                )
              ) : (
                <Button size="sm" variant="outline" className="w-full" disabled={!edit || busy.includes(c.id)} onClick={() => void run([c.id])}>
                  {busy.includes(c.id) ? t("integrations.testing") : t("integrations.test")}
                </Button>
              )}
            </ServiceCard>
          ))}
        </div>
      </SetCard>
    </SettingsFrame>
  )
}

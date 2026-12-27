"use client"

import * as React from "react"
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { ApiError, getLabOrderPage, type ApiOrderPage, type ApiOrderPageTest } from "@/lib/api"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { orderHref } from "../href"
import { useLabText } from "../text"
import { EntryLive } from "./entry-live"
import { OrderActionsLive, OrderDialogsLive, OrderResultsLive, type OrderDialog } from "./results-live"
import { OrderSampleLive, SampleActionsLive, usePrintLabels } from "./sample-live"

const TABS = ["results", "sample", "report"] as const
type OrderTab = (typeof TABS)[number]

type Loaded = { key: string; order: ApiOrderPage | null; problem: "missing" | "failed" | null }

/** The order of `?no=`, asked once per number; `retry` asks again. */
function useOrderPage(no: string, wanted: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<Loaded | null>(null)
  const key = `${no}|${attempt}`
  React.useEffect(() => {
    if (!wanted || !no) return
    const ctl = new AbortController()
    getLabOrderPage(no, ctl.signal).then(
      (res) => setData({ key, order: res.data, problem: null }),
      (e) => {
        if (!ctl.signal.aborted) setData({ key, order: null, problem: e instanceof ApiError && e.status === 404 ? "missing" : "failed" })
      }
    )
    return () => ctl.abort()
  }, [no, wanted, key])
  const current = data?.key === key ? data : null
  /** Put the answer of a saved draft into the order, without asking for it again. */
  const patch = (code: string, change: (t: ApiOrderPageTest) => ApiOrderPageTest) =>
    setData((d) => (d?.key === key && d.order ? { ...d, order: { ...d.order, tests: d.order.tests.map((t) => (t.code === code ? change(t) : t)) } } : d))
  /** Ask again with the page still on the screen, after something was saved. A failure shows the "try again" page, never the old order. */
  const reload = () =>
    getLabOrderPage(no).then(
      (res) => setData((d) => (d?.key === key ? { key, order: res.data, problem: null } : d)),
      () => setData((d) => (d?.key === key ? { key, order: null, problem: "failed" } : d))
    )
  return { reload, order: current?.order ?? null, problem: no ? (current?.problem ?? null) : ("missing" as const), retry: () => setAttempt((n) => n + 1), patch }
}

/**
 * Lab order page frame on the real API (`/lab/order?no=LAB-261116-0142`): one call gives the Results page, the Sample tab
 * (`/lab/order/sample`) and the form of Enter results (`/lab/order/entry`). Report is not on the API yet: its tab is switched off, and its
 * own address says so.
 */
export function OrderFrameLive() {
  const t = useTranslations("labs.order")
  const tw = useTranslations("labs.worklist")
  const tc = useTranslations("common.actions")
  const tav = useTranslations("common.availability")
  const tn = useTranslations("shell.nav")
  const { ar } = useLabText()
  const no = useSearchParams().get("no") ?? ""
  const segment = useSelectedLayoutSegment()
  const entry = segment === "entry"
  const sample = segment === "sample"
  const [dialog, setDialog] = React.useState<OrderDialog>(null)
  const { order, problem, retry, reload, patch } = useOrderPage(no, !segment || entry || sample)
  const print = usePrintLabels(order)

  const title = (text: string) => <PageTitle title={text} crumbs={[{ label: tn("lab"), href: "/lab" }]} back="/lab" />
  const backToList = (
    <Button variant="outline" asChild>
      <Link href="/lab">
        <Icon name="arrow-left" size={16} />
        {t("backToList")}
      </Link>
    </Button>
  )

  if (!no || problem === "missing") {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="glass" title={t("notFound")} description={t("notFoundText")} className="py-16" actions={backToList} />
        </div>
      </PageContainer>
    )
  }

  if (segment && !entry && !sample) {
    const tab = (TABS as readonly string[]).includes(segment) ? (segment as OrderTab) : null
    return (
      <>
        {title(no)}
        <MobileBarLive no={no} />
        <PageContainer>
          <PageHeader mobileTabsFirst className="md:flex-row md:items-center md:*:last:ms-auto" tabs={<OrderTabsLive active={tab} no={no} />} />
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="glass"
              title={tav("notAvailable")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={orderHref(no)}>
                    <Icon name="arrow-left" size={16} />
                    {t("tabs.results")}
                  </Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }

  if (problem === "failed") {
    return (
      <>
        {title(no)}
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="glass"
              title={tw("loadFailed")}
              description={tw("loadFailedText")}
              className="py-16"
              actions={
                <Button variant="outline" onClick={retry}>
                  {tc("tryAgain")}
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }

  if (entry && order) {
    return (
      <EntryLive order={order} onDrafted={patch} onLeave={retry}>
        {(body, actions) => (
          <>
            {title(t("title", { no: order.no, name: ar ? order.patient.name_ar : order.patient.name_en }))}
            <MobileBarLive no={no} />
            <PageContainer className={actions ? "max-md:pb-24" : undefined}>
              <PageHeader
                mobileTabsFirst
                className="md:flex-row md:items-center md:*:last:ms-auto"
                tabs={<OrderTabsLive active="results" no={no} />}
                actions={actions && <div className="hidden gap-2 md:flex">{actions}</div>}
              />
              {body}
              {actions && <MobileActionBar>{actions}</MobileActionBar>}
            </PageContainer>
          </>
        )}
      </EntryLive>
    )
  }

  return (
    <>
      {title(order ? t("title", { no: order.no, name: ar ? order.patient.name_ar : order.patient.name_en }) : no)}
      <MobileBarLive no={no} />
      <PageContainer>
        <PageHeader
          mobileTabsFirst
          className="md:flex-row md:items-center md:*:last:ms-auto"
          tabs={<OrderTabsLive active={sample ? "sample" : "results"} no={no} />}
          actions={order && (sample ? <SampleActionsLive order={order} print={print} onReject={() => setDialog("reject")} /> : <OrderActionsLive order={order} onOpen={setDialog} />)}
        />
        {order && sample ? (
          <OrderSampleLive order={order} print={print} />
        ) : order ? (
          <OrderResultsLive order={order} onOpen={setDialog} />
        ) : (
          <div aria-busy className="flex flex-col gap-4 md:gap-6">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )}
        {order && dialog && <OrderDialogsLive order={order} dialog={dialog} onOpen={setDialog} reload={() => void reload()} />}
      </PageContainer>
    </>
  )
}

function MobileBarLive({ no }: { no: string }) {
  const t = useTranslations("labs.order")
  const tav = useTranslations("common.availability")
  const items: ActionItem[] = [
    { key: "results", icon: "glass", label: t("tabs.results"), href: orderHref(no) },
    { key: "sample", icon: "drop", label: t("tabs.sample"), href: orderHref(no, "sample") },
    ...(["report"] as const).map((k): ActionItem => ({
      key: k,
      icon: "document-text",
      disabled: true,
      label: (
        <span className="flex flex-col items-start">
          {t(`tabs.${k}`)}
          <span className="text-xs text-muted-foreground">{tav("notAvailable")}</span>
        </span>
      ),
    })),
  ]
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href="/lab" aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={no}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[items]}
      />
    </div>
  )
}

const TAB = "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow]"

/** Order tabs Results · Sample · Report as the design; Report is switched off until its page is on the API. */
function OrderTabsLive({ active, no }: { active: OrderTab | null; no: string }) {
  const t = useTranslations("labs.order.tabs")
  return (
    <nav aria-label={t("label")}>
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {(["results", "sample"] as const).map((key) => (
          <Link
            key={key}
            href={orderHref(no, key)}
            aria-current={active === key ? "page" : undefined}
            data-state={active === key ? "active" : "inactive"}
            className={cn(TAB, "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs")}
          >
            {t(key)}
          </Link>
        ))}
        {(["report"] as const).map((key) => (
          <UnavailableTip key={key}>
            <span aria-disabled="true" aria-current={active === key ? "page" : undefined} className={cn(TAB, "opacity-50")}>
              {t(key)}
            </span>
          </UnavailableTip>
        ))}
      </div>
    </nav>
  )
}

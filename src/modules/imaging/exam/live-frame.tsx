"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { IMAGING_HREF, examHref } from "../href"

const TABS = ["images", "prep", "report"] as const
type Tab = (typeof TABS)[number]
/** The pages of the exam that are on the API; the tabs of the others are off and say so. */
const READY: Record<Tab, boolean> = { images: true, prep: true, report: true }

/** Page body of an exam page on the real API: the tabs row with the page's actions, and the content. `prep` is false for a reader without the clinical part: Prep and Printed report are not for them. */
export function LivePage({ no, active = "images", prep = true, actions, children }: { no: string; active?: Tab; prep?: boolean; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst className="md:flex-row md:items-center md:*:last:ms-auto" tabs={<ExamTabsLive no={no} active={active} prep={prep} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

export function LiveSkeleton({ no, active }: { no: string; active?: Tab }) {
  return (
    <LivePage no={no} active={active}>
      <div aria-busy className="flex flex-col gap-4 md:gap-6">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </LivePage>
  )
}

/** The order is not there for this user, or the read failed. */
export function LiveProblem({ missing, failedTitle, onRetry }: { missing: boolean; failedTitle: string; onRetry: () => void }) {
  const t = useTranslations("imaging.exam")
  const tw = useTranslations("imaging.write")
  const tc = useTranslations("common.actions")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="scan"
          title={missing ? t("notFound") : failedTitle}
          description={missing ? t("notFoundText") : tw("loadFailedText")}
          className="py-16"
          actions={
            missing ? (
              <Button variant="outline" asChild>
                <Link href={IMAGING_HREF}>
                  <Icon name="arrow-left" size={16} />
                  {t("backToList")}
                </Link>
              </Button>
            ) : (
              <Button variant="outline" onClick={onRetry}>
                {tc("tryAgain")}
              </Button>
            )
          }
        />
      </div>
    </PageContainer>
  )
}

export function MobileBarLive({ no, prep = true, more = [] }: { no: string; prep?: boolean; more?: ActionItem[] }) {
  const t = useTranslations("imaging.exam")
  const tav = useTranslations("common.availability")
  const items = TABS.filter((k) => prep || k === "images").map((k): ActionItem => {
    const icon = k === "images" ? "gallery" : k === "prep" ? "shield-tick" : "document-text"
    if (READY[k]) return { key: k, icon, label: t(`tabs.${k}`), href: examHref(no, k) }
    return {
      key: k,
      icon,
      disabled: true,
      label: (
        <span className="flex flex-col items-start">
          {t(`tabs.${k}`)}
          <span className="text-xs text-muted-foreground">{tav("notAvailable")}</span>
        </span>
      ),
    }
  })
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={IMAGING_HREF} aria-label={t("back")}>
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
        groups={[items, more]}
      />
    </div>
  )
}

/** Exam tabs as the design; Write report belongs to Images & findings. */
function ExamTabsLive({ no, active, prep }: { no: string; active: Tab; prep: boolean }) {
  const t = useTranslations("imaging.exam.tabs")
  const cls = "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap"
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {TABS.filter((k) => prep || k === "images").map((key) => {
          const on = key === active
          return READY[key] ? (
            <Link
              key={key}
              href={examHref(no, key)}
              aria-current={on ? "page" : undefined}
              className={cn(
                cls,
                "outline-none transition-[color,background-color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                on ? "bg-card text-primary shadow-xs" : "text-muted-foreground"
              )}
            >
              {t(key)}
            </Link>
          ) : (
            <UnavailableTip key={key}>
              <span aria-disabled="true" className={cn(cls, "text-muted-foreground opacity-50")}>
                {t(key)}
              </span>
            </UnavailableTip>
          )
        })}
      </div>
    </nav>
  )
}

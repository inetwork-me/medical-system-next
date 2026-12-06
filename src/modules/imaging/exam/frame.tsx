"use client"

import * as React from "react"
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { CriticalCallDialog } from "../dialogs/critical-call"
import { RescanDialog } from "../dialogs/rescan"
import { SendDialog } from "../dialogs/send"
import { SignDialog } from "../dialogs/sign"
import { StartScanDialog } from "../dialogs/start-scan"
import { ViewerDialog } from "../dialogs/viewer"
import { IMAGING_HREF, examHref } from "../href"
import { useImagingOrder } from "../store"
import { useImgText } from "../text"
import type { ImagingOrder } from "../types"

const TABS = ["images", "prep", "report"] as const
type ExamTab = (typeof TABS)[number]

export type DialogKind = "sign" | "call" | "rescan" | "send" | "viewer" | "start"
type Ctx = { order: ImagingOrder; tab: ExamTab; open: (kind: DialogKind, examId?: string) => void }
const Context = React.createContext<Ctx | null>(null)

export function useExam(): Ctx {
  const c = React.useContext(Context)
  if (!c) throw new Error("useExam outside ExamFrame")
  return c
}

function useSegmentTab(): ExamTab {
  const seg = useSelectedLayoutSegment()
  if (seg === "write") return "images"
  return (TABS as readonly string[]).includes(seg ?? "") ? (seg as ExamTab) : "images"
}

/**
 * Imaging exam page frame (`/imaging/exam[/write|/prep|/report]?no=IMG-0142`): header "Imaging" over
 * "IMG-0142 · Abdullah Al-Shammari" (Arabic: name first, code last); mobile: Back · "Exam" · ⋯. Hosts the exam
 * dialogs (Sign & send, Log critical call, Ask to rescan, Send report, Start scan, viewer) for every tab.
 */
export function ExamFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations("imaging.exam")
  const tn = useTranslations("shell.nav")
  const { b } = useImgText()
  const order = useImagingOrder(useSearchParams().get("no") ?? "")
  const tab = useSegmentTab()
  const [dialog, setDialog] = React.useState<{ kind: DialogKind; examId?: string } | null>(null)
  const open = React.useCallback((kind: DialogKind, examId?: string) => setDialog({ kind, examId }), [])
  const value = React.useMemo(() => (order ? { order, tab, open } : null), [order, tab, open])

  if (!order || !value) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="scan"
            title={t("notFound")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={IMAGING_HREF}>
                  <Icon name="arrow-left" size={16} />
                  {t("backToList")}
                </Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  const close = (o: boolean) => !o && setDialog(null)
  return (
    <Context.Provider value={value}>
      <PageTitle title={t("title", { no: order.id, name: b(order.patient.name) })} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} back={IMAGING_HREF} />
      <MobileBar order={order} />
      {children}
      {dialog?.kind === "sign" && <SignDialog orderId={order.id} onOpenChange={close} onLogCall={() => setDialog({ kind: "call" })} />}
      {dialog?.kind === "call" && <CriticalCallDialog orderId={order.id} onOpenChange={close} />}
      {dialog?.kind === "rescan" && <RescanDialog orderId={order.id} examId={dialog.examId} onOpenChange={close} />}
      {dialog?.kind === "send" && <SendDialog orderId={order.id} onOpenChange={close} />}
      {dialog?.kind === "start" && <StartScanDialog orderId={order.id} onOpenChange={close} />}
      {dialog?.kind === "viewer" && <ViewerDialog exams={order.exams.filter((e) => !dialog.examId || e.id === dialog.examId)} onOpenChange={close} />}
    </Context.Provider>
  )
}

/** Page body of an exam tab: tabs row (+ the tab's actions) and the content. */
export function ExamPage({ actions, className, children }: { actions?: React.ReactNode; className?: string; children: React.ReactNode }) {
  const { order, tab } = useExam()
  return (
    <PageContainer className={className}>
      <PageHeader mobileTabsFirst className="md:flex-row md:items-center md:*:last:ms-auto" tabs={<ExamTabs active={tab} no={order.id} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

function MobileBar({ order }: { order: ImagingOrder }) {
  const t = useTranslations("imaging.exam")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={IMAGING_HREF} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={order.id}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[TABS.map((k) => ({ key: k, icon: k === "images" ? "gallery" : k === "prep" ? "shield-tick" : "document-text", label: t(`tabs.${k}`), href: examHref(order.id, k) }))]}
      />
    </div>
  )
}

/** Exam tabs Images & findings · Prep & safety · Report: muted track, active = card pill + shadow-xs. */
function ExamTabs({ active, no }: { active: ExamTab; no: string }) {
  const t = useTranslations("imaging.exam.tabs")
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {TABS.map((key) => {
          const on = key === active
          return (
            <Link
              key={key}
              href={examHref(no, key)}
              aria-current={on ? "page" : undefined}
              data-state={on ? "active" : "inactive"}
              className={cn(
                "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow]",
                "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
              )}
            >
              {t(key)}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

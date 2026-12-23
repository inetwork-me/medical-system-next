"use client"

import { useTranslations } from "next-intl"
import * as React from "react"

import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { usePageTitle } from "@/components/shell/page-title"
import { moduleById } from "@/config/modules"
import { usePathname } from "@/i18n/navigation"
import { activeTab } from "@/lib/modules"
import { HOME_CARE_HREF } from "./href"
import { Button } from "@/components/ui/button"
import { AssignDialog } from "./dialogs/assign"
import { CancelDialog } from "./dialogs/cancel"
import { NewRequestDialog } from "./dialogs/new-request"
import { SendLinkDialog } from "./dialogs/send-link"
import { useDelayWatch } from "./rows"
import { useVisits } from "./store"

type Dialog = { kind: "assign" | "send" | "cancel"; visitId: string } | { kind: "new" } | null
const Ctx = React.createContext<(d: Dialog) => void>(() => {})
/** Open a Home care overlay from anywhere in the module: Assign, Send tracking link, Cancel a visit, New request. */
export const useHcDialog = () => React.useContext(Ctx)

/** The visit "Send tracking link" goes to from a tab header: the next ambulance arrival. */
function useNextArrival() {
  const visits = useVisits()
  return visits.filter((v) => v.status === "onTheWay" && v.etaAt !== undefined).sort((a, b) => a.etaAt! - b.etaAt!)[0]
}

/**
 * The tab header's actions on Live map and Requests: New request (primary) · Send tracking link. Passed as a component,
 * so it lists its buttons primary FIRST (AGENTS.md); the header lays the primary out rightmost in both languages.
 */
export function DefaultActions() {
  const t = useTranslations("homeCare")
  const open = useHcDialog()
  const next = useNextArrival()
  return (
    <>
      <Button onClick={() => open({ kind: "new" })} className="gap-1.5" data-flow="hc-new-request">
        <Icon name="add" size={20} />
        {t("newRequest.button")}
      </Button>
      <Button variant="outline" onClick={() => next && open({ kind: "send", visitId: next.id })} disabled={!next} className="gap-1.5" data-flow="hc-send-link">
        <Icon name="routing-2" size={20} />
        {t("sendLink")}
      </Button>
    </>
  )
}

/** Dialog host + the Delayed auto-notify; wraps every Home care page (tabs and the ambulance page). */
export function HomeCareDialogs({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = React.useState<Dialog>(null)
  useDelayWatch()
  const close = (o: boolean) => {
    if (!o) setDialog(null)
  }
  return (
    <Ctx.Provider value={setDialog}>
      {children}
      {dialog?.kind === "assign" && <AssignDialog visitId={dialog.visitId} onOpenChange={close} />}
      {dialog?.kind === "send" && <SendLinkDialog visitId={dialog.visitId} onOpenChange={close} />}
      {dialog?.kind === "cancel" && <CancelDialog visitId={dialog.visitId} onOpenChange={close} />}
      {dialog?.kind === "new" && <NewRequestDialog onOpenChange={close} />}
    </Ctx.Provider>
  )
}

/**
 * App header on the module tabs: "Home care / <tab>" over "Home care", as drawn (the shell's default would read
 * "Home / Home care"). Same pattern as Pharmacy's frame.
 */
function useHomeCareTitle() {
  const t = useTranslations("homeCare")
  const pathname = usePathname()
  const tab = activeTab(moduleById("homeCare"), pathname)
  usePageTitle(tab ? { title: t("title"), crumbs: [{ label: t("title"), href: HOME_CARE_HREF }, { label: t(`tabs.${tab.key as "map" | "ambulances" | "requests" | "history"}`), href: tab.href }] } : null)
}

/**
 * HomeCare module frame (every module tab, v16.0): the module tabs row with the tab's actions at the end. Mobile: the tabs
 * (scrolling), then the actions. Pass `counts` keyed by tab key to show a count pill on a tab.
 */
export function HomeCareFrame({ actions, counts, children }: { actions?: React.ReactNode; counts?: Partial<Record<string, number>>; children?: React.ReactNode }) {
  useHomeCareTitle()
  return (
    <HomeCareDialogs>
      <PageContainer>
        <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="homeCare" counts={counts} />} actions={actions} />
        {children}
      </PageContainer>
    </HomeCareDialogs>
  )
}

/** Stand-in for a screen that isn't built yet (shared plumbing step). */
export function HomeCarePlaceholder() {
  const t = useTranslations("homeCare")
  return <EmptyState icon="ambulance" title={t("title")} description={t("placeholder")} />
}

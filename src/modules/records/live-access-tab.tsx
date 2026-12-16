"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiAccessEvent } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { RecordsFrame } from "./frame"
import { LiveAccessList, useExportLiveLog, type AccessView } from "./live-access"
import { LiveReviewAccessDialog } from "./live-access-dialogs"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/**
 * Access log on the API: header "Medical records / Access log"; Export (records.access.export) takes the filter and search in view and
 * the server builds the CSV; the read-only log, with Review on the flagged rows nobody has reviewed (records.access.approve).
 */
export function LiveAccessTab() {
  const t = useTranslations("records")
  const tn = useTranslations("shell.nav")
  const exportLog = useExportLiveLog()
  const canExport = useHolds("records.access.export")
  const [view, setView] = React.useState<AccessView | null>(null)
  const [reviewing, setReviewing] = React.useState<ApiAccessEvent | null>(null)
  const [changed, setChanged] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  usePageTitle({ title: t("accessTitle"), mobileTitle: true, crumbs: [{ label: tn("records"), href: "/records" }] })
  const run = async () => {
    if (!view) return
    setBusy(true)
    try {
      // The export is itself an event of the log: read the list again afterwards.
      await exportLog({ filter: view.filter, q: view.q }, () => setChanged((n) => n + 1))
    } finally {
      setBusy(false)
    }
  }
  return (
    <RecordsFrame
      tab="access"
      actions={
        canExport ? (
          <Button variant="outline" onClick={() => void run()} disabled={!view || !view.total || busy}>
            <Icon name="export" size={18} />
            {t("actions.export")}
          </Button>
        ) : undefined
      }
    >
      <LiveAccessList onReview={setReviewing} onView={setView} changed={changed} />
      {reviewing && <LiveReviewAccessDialog row={reviewing} onOpenChange={(o) => !o && setReviewing(null)} onSaved={() => setChanged((n) => n + 1)} />}
    </RecordsFrame>
  )
}

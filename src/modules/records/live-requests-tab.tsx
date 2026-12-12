"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiRequestCounts, ApiRequestRow } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { RecordsFrame } from "./frame"
import { LiveNewRequestDialog, LiveReleaseDialog } from "./live-req-dialogs"
import { LiveRequestsList, type RequestChange } from "./live-requests"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/**
 * New request on the API (Overview, Requests): opens the dialog for the records office. The page of one request (REC-12) is not built,
 * so after saving the user stays where they are; the Requests list shows the new request at its top.
 */
export function LiveNewRequestButton({ primary, onSaved }: { primary?: boolean; onSaved?: (row: ApiRequestRow, counts: ApiRequestCounts) => void }) {
  const t = useTranslations("records.actions")
  const [open, setOpen] = React.useState(false)
  const canLog = useHolds("records.request.edit")
  if (!canLog || !isTabEnabled("records", "requests")) return null
  return (
    <>
      <Button variant={primary ? "default" : "outline"} onClick={() => setOpen(true)}>
        <Icon name="add" size={18} />
        {t("newRequest")}
      </Button>
      {open && <LiveNewRequestDialog onOpenChange={setOpen} onSaved={onSaved} />}
    </>
  )
}

/** Requests on the API: header "Medical records / Requests for records"; New request; the list (Release opens the release dialog). */
export function LiveRequestsTab() {
  const t = useTranslations("records")
  const tn = useTranslations("shell.nav")
  const [releasing, setReleasing] = React.useState<ApiRequestRow | null>(null)
  const [change, setChange] = React.useState<RequestChange | null>(null)
  const serial = React.useRef(0)
  const canRelease = useHolds("records.request.approve")
  usePageTitle({ title: t("requestsTitle"), mobileTitle: true, crumbs: [{ label: tn("records"), href: "/records" }] })
  const tell = (kind: RequestChange["kind"]) => (row: ApiRequestRow, counts: ApiRequestCounts) => setChange({ kind, row, counts, id: ++serial.current })
  return (
    <RecordsFrame tab="requests" actions={<LiveNewRequestButton primary onSaved={tell("created")} />}>
      <LiveRequestsList onRelease={setReleasing} canRelease={canRelease} change={change} />
      {releasing && <LiveReleaseDialog row={releasing} onOpenChange={(o) => !o && setReleasing(null)} onReleased={tell("released")} />}
    </RecordsFrame>
  )
}

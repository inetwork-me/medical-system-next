"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { RecordsFrame } from "./frame"
import { LiveCompletionList, RemindHint, useLiveCompletion } from "./live-completion"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/**
 * Chart completion on the API (REC-13): header "Medical records / Chart completion"; Remind all (needs records.completion.edit, off with
 * nothing to remind or while sending); the list. It goes to the open items of other doctors that have no reminder yet, one reminder a doctor.
 */
export function LiveCompletionTab() {
  const t = useTranslations("records.actions")
  const data = useLiveCompletion()
  const canRemind = useHolds("records.completion.edit")
  const none = !data.tiles || data.tiles.remindable === 0
  return (
    <RecordsFrame
      tab="completion"
      actions={
        canRemind && (
          <RemindHint>
            <Button variant="outline" disabled={none || data.busy} onClick={() => void data.remind()}>
              <Icon name="notification" size={18} />
              {t("remindAll")}
            </Button>
          </RemindHint>
        )
      }
    >
      <LiveCompletionList data={data} />
    </RecordsFrame>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { RecordsFrame } from "./frame"
import { noteHref } from "./href"
import { LiveNewNoteDialog } from "./live-note-dialogs"
import { LiveNotesList } from "./live-notes"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/**
 * Visit notes on the API (REC-06): header "Medical records / Visit notes"; New visit note (needs records.note.create); the list. Create
 * opens the page of the new note (REC-07).
 */
export function LiveNotesTab() {
  const t = useTranslations("records.actions")
  const router = useRouter()
  const [creating, setCreating] = React.useState(false)
  const canCreate = useHolds("records.note.create")
  return (
    <RecordsFrame
      tab="notes"
      actions={
        canCreate && (
          <Button onClick={() => setCreating(true)}>
            <Icon name="add" size={18} />
            {t("newNote")}
          </Button>
        )
      }
    >
      {creating && <LiveNewNoteDialog onOpenChange={setCreating} onCreated={(row) => router.push(noteHref(String(row.id)))} />}
      <LiveNotesList />
    </RecordsFrame>
  )
}

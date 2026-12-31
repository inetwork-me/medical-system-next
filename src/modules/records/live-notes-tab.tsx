"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { RecordsFrame } from "./frame"
import { LiveNewNoteDialog } from "./live-note-dialogs"
import { LiveNotesList, type NoteChange } from "./live-notes"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/**
 * Visit notes on the API (REC-06): header "Medical records / Visit notes"; New visit note (needs records.note.create); the list. After
 * Create the user stays here and the list shows the new draft on top of Mine; its Open goes to the note page (REC-07).
 */
export function LiveNotesTab() {
  const t = useTranslations("records.actions")
  const [creating, setCreating] = React.useState(false)
  const [change, setChange] = React.useState<NoteChange | null>(null)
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
      {creating && <LiveNewNoteDialog onOpenChange={setCreating} onCreated={(row) => setChange({ id: row.id })} />}
      <LiveNotesList change={change} />
    </RecordsFrame>
  )
}

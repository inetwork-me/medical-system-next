"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiInboxCounts, ApiInboxMailbox, ApiMailLink, ApiMailRow } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useLive } from "./chat-live"
import { LogoTile, MiniChip, Note, PersonAvatar } from "./parts"

/* Small parts shared by the list, the reading pane and the dialogs of the inbox on the API (MSG-04). */

/** A switched-off control with its label as visible text, not only a tooltip. */
export function Off({ children, label, className }: { children: React.ReactNode; label: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {children}
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

export function LoadFailed({ title, onRetry, className }: { title: string; onRetry: () => void; className?: string }) {
  const t = useTranslations("messages")
  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      <Note tone="destructive" icon="danger">
        <span className="font-medium">{title}</span> · {t("inboxLive.failedText")}
      </Note>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("actions.tryAgain")}
      </Button>
    </div>
  )
}

export function SenderMark({ sender, size = 32 }: { sender: ApiMailRow["sender"]; size?: 32 | 36 }) {
  return sender.person ? <PersonAvatar initials={sender.initials} /> : <LogoTile initials={sender.initials} size={size} />
}

/** "cardiology@" (Latin, isolated in Arabic). */
export function BoxChip({ counts, id }: { counts: ApiInboxCounts | null; id: number }) {
  const m = counts?.mailboxes.find((x) => x.id === id)
  return m ? <BoxMark box={m} /> : null
}

export function BoxMark({ box }: { box: Pick<ApiInboxMailbox, "kind" | "provider" | "short"> }) {
  const { l } = useLive()
  return <MiniChip icon={box.kind === "linked" && box.provider === "google" ? "google" : "direct-inbox"}>{l(box.short)}</MiniChip>
}

/** "Fahad · MRN-17654" for a patient, the number for everything else; a claim without a number is named by its invoice. */
export function useLinkChip() {
  const { t, l, personName } = useLive()
  return (x: ApiMailLink) => {
    if (x.patient) return `${personName(x.patient).split(" ")[0]} · ${l(x.ref)}`
    return x.ref.startsWith("draft:") ? t("inboxLive.claimOf", { no: x.ref.slice(6) }) : l(x.ref)
  }
}

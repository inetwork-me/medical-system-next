"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { ApiError, onSessionEnded } from "@/lib/api"
import { EmptyState } from "@/components/ds/states"
import type { IconName } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import type { Bi } from "@/lib/mock/bi"
import { HELP_HREF } from "./parts"

/** What the Help pages share on a real session (HLP-01): reading, the failed state and the "not available" state. */

export const both = (en: string, ar: string | null): Bi => ({ en, ar: ar || en })

export type HelpRead<T> = { state: "loading"; data: null } | { state: "ready"; data: T } | { state: "error" | "missing"; data: null }

/** Read `load` for `key` (null = nothing to read, so "missing"). A 404 is "missing", every other failure "error". */
export function useHelpRead<T>(key: string | null, load: (key: string, signal: AbortSignal) => Promise<T>): HelpRead<T> & { reload: () => void; set: (data: T) => void } {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; attempt: number; read: HelpRead<T> } | null>(null)
  const loadRef = React.useRef(load)
  React.useEffect(() => {
    loadRef.current = load
  })
  React.useEffect(() => {
    if (key === null) return
    const abort = new AbortController()
    loadRef.current(key, abort.signal).then(
      (data) => !abort.signal.aborted && setGot({ key, attempt, read: { state: "ready", data } }),
      (e: unknown) => !abort.signal.aborted && setGot({ key, attempt, read: { state: e instanceof ApiError && e.status === 404 ? "missing" : "error", data: null } })
    )
    return () => abort.abort()
  }, [key, attempt])
  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const set = React.useCallback((data: T) => key !== null && setGot({ key, attempt, read: { state: "ready", data } }), [key, attempt])
  const read: HelpRead<T> = key === null ? { state: "missing", data: null } : got?.key === key && got.attempt === attempt ? got.read : { state: "loading", data: null }
  return { ...read, reload, set }
}

/** One answer kept for the session, so moving between Help pages does not ask again. A failed read is not kept. */
export function keepForSession<T>(load: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | null = null
  if (typeof window !== "undefined") onSessionEnded(() => (kept = null))
  return () => {
    if (!kept) {
      const now = load()
      kept = now
      now.catch(() => {
        if (kept === now) kept = null
      })
    }
    return kept
  }
}

export function HelpLoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("help.load")
  const tc = useTranslations("common.actions")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon="danger" title={t("error")} description={t("errorText")} className="py-16" actions={<Button onClick={onRetry}>{tc("tryAgain")}</Button>} />
    </div>
  )
}

export function HelpMissing({ icon = "document-text", title, description }: { icon?: IconName; title: string; description?: string }) {
  const ta = useTranslations("help.actions")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon={icon}
        title={title}
        description={description}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href={HELP_HREF}>{ta("helpHome")}</Link>
          </Button>
        }
      />
    </div>
  )
}

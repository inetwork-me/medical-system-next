"use client"

import * as React from "react"

import { ApiError, createHelpGuide, removeHelpGuidePicture, saveHelpDraft, type ApiHelpBlock, type ApiHelpDraft, type ApiHelpDraftBody } from "@/lib/api"
import { uuid } from "@/lib/request-key"

export type GuideForm = Omit<ApiHelpDraftBody, "editor">
export type GuideConflict = NonNullable<ApiError["draftChanged"]>
export type SaveState = "idle" | "waiting" | "saving" | "failed" | "refused" | "gone" | "conflict"

export const MAX_BLOCKS = 60
export const MAX_STEPS = 40

/** The wait after the last key. With the save itself the draft is on the server within two seconds. */
const PAUSE = 1000
const RETRY = 5000

const formOf = (d: ApiHelpDraft): GuideForm => ({
  title: d.title,
  summary: d.summary,
  branches: d.branches,
  roles: d.roles,
  screens: d.screens,
  owner: d.owner,
  review_months: d.review_months,
  blocks: d.blocks,
})

/** Is this block ready for readers? Empty step lines are left out when it is published. */
export function blockReady(b: ApiHelpBlock): boolean {
  switch (b.kind) {
    case "steps":
      return b.items.some((i) => i.trim() !== "")
    case "picture":
      return b.picture !== null
    case "link":
      return b.label.trim() !== "" && b.screen !== ""
    default:
      return b.text.trim() !== ""
  }
}

const pictures = (blocks: ApiHelpBlock[]) => blocks.flatMap((b) => (b.kind === "picture" && b.picture !== null ? [b.picture] : []))
const hasText = (f: GuideForm) =>
  [f.title, f.summary, ...f.blocks.flatMap((b) => (b.kind === "steps" ? b.items : b.kind === "link" ? [b.label] : b.kind === "picture" ? [b.caption] : [b.text]))].some((x) => x.trim() !== "")

/**
 * The draft on the screen and its saves (HLP-07). A change is saved after a short pause; two saves never run at once, a failed one is tried again and
 * nothing typed is lost. A new guide is created with its first text.
 */
export function useGuideDraft(start: ApiHelpDraft, locale: "en" | "ar", onCreated: (id: number) => void) {
  const [form, setForm] = React.useState(() => formOf(start))
  const [id, setId] = React.useState(start.id)
  const [state, setState] = React.useState<SaveState>("idle")
  const [savedAt, setSavedAt] = React.useState(start.saved_at)
  const [conflict, setConflict] = React.useState<GuideConflict | null>(null)

  const editor = React.useRef("")
  const idNow = React.useRef(start.id)
  const revision = React.useRef(start.revision)
  const latest = React.useRef(form)
  const sent = React.useRef(form)
  const stopped = React.useRef(false)
  const running = React.useRef<Promise<boolean> | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const dropped = React.useRef<Set<number>>(new Set())
  /** A picture needs a guide to belong to, so it may create one without text. */
  const forced = React.useRef(false)
  const retry = React.useRef<() => void>(() => {})
  const created = React.useRef(onCreated)
  React.useEffect(() => {
    created.current = onCreated
  })

  /** Save until the server has what is on the screen. True when it does. */
  const save = React.useCallback(
    (force = false): Promise<boolean> => {
      clearTimeout(timer.current)
      if (force) forced.current = true
      if (running.current) return running.current
      const todo = () => latest.current !== sent.current || (forced.current && idNow.current === null)
      const work = async (): Promise<boolean> => {
        while (!stopped.current && todo()) {
          const now = latest.current
          if (idNow.current === null && !forced.current && !hasText(now)) {
            setState("idle")
            return true
          }
          setState("saving")
          if (!editor.current) editor.current = uuid()
          try {
            const body = { editor: editor.current, ...now }
            const res = idNow.current === null ? await createHelpGuide({ ...body, language: locale, request: start.request?.id ?? null }) : await saveHelpDraft(idNow.current, { ...body, revision: revision.current })
            sent.current = now
            revision.current = res.data.revision
            setSavedAt(res.data.saved_at)
            if (idNow.current === null) {
              idNow.current = res.data.id
              setId(res.data.id)
              created.current(res.data.id)
            }
            // A picture taken out leaves the disk once the saved draft no longer shows it. The daily clean-up catches one that fails.
            const shown = pictures(now.blocks)
            for (const p of [...dropped.current].filter((x) => !shown.includes(x))) {
              dropped.current.delete(p)
              removeHelpGuidePicture(res.data.id, p).catch(() => {})
            }
          } catch (e) {
            const err = e instanceof ApiError ? e : null
            if (err?.draftChanged) {
              stopped.current = true
              setConflict(err.draftChanged)
              setState("conflict")
            } else if (err && (err.status === 404 || err.status === 403)) {
              stopped.current = true
              setState("gone")
            } else if (err?.status === 422) {
              // The same text would be refused again: the next change tries again.
              setState("refused")
            } else {
              setState("failed")
              // Signed out: the sign-in page takes over.
              if (err?.status !== 401) timer.current = setTimeout(() => retry.current(), RETRY)
            }
            return false
          }
        }
        if (stopped.current) return false
        setState("idle")
        return true
      }
      running.current = work().finally(() => {
        running.current = null
      })
      return running.current
    },
    [locale, start.request]
  )

  React.useEffect(() => {
    retry.current = () => void save()
  }, [save])

  const change = React.useCallback(
    (to: (f: GuideForm) => GuideForm) => {
      const before = latest.current
      const next = to(before)
      latest.current = next
      const shown = pictures(next.blocks)
      for (const p of pictures(before.blocks)) if (!shown.includes(p)) dropped.current.add(p)
      setForm(next)
      if (stopped.current) return
      setState((s) => (s === "saving" ? s : "waiting"))
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void save(), PAUSE)
    },
    [save]
  )

  /** Overwrite what a colleague saved with what is on the screen. */
  const keepMine = React.useCallback(() => {
    if (!conflict) return
    revision.current = conflict.revision
    stopped.current = false
    setConflict(null)
    // Also when nothing changed since the refused save.
    latest.current = { ...latest.current }
    setForm(latest.current)
    void save()
  }, [conflict, save])

  /** Another save or publish was refused because a colleague was faster. */
  const refused = React.useCallback((c: GuideConflict) => {
    stopped.current = true
    setConflict(c)
    setState("conflict")
  }, [])

  // Leaving the page saves what is still waiting; closing the tab asks first.
  React.useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!stopped.current && latest.current !== sent.current && (idNow.current !== null || hasText(latest.current))) e.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => {
      window.removeEventListener("beforeunload", warn)
      if (latest.current !== sent.current && !stopped.current) void save()
      clearTimeout(timer.current)
    }
  }, [save])

  const lastRevision = React.useCallback(() => revision.current, [])
  const lastId = React.useCallback(() => idNow.current, [])
  /** Published or deleted: nothing more is saved. */
  const stop = React.useCallback(() => {
    stopped.current = true
    clearTimeout(timer.current)
  }, [])

  return { form, id, state, savedAt, conflict, change, save, keepMine, refused, lastRevision, lastId, stop }
}

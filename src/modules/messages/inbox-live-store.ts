"use client"

import * as React from "react"

import { ApiError, getInboxCounts, type ApiInboxCounts } from "@/lib/api"

/*
 * Messages > Inbox on the API (MSG-04): the counts and mailboxes kept in one place, so the badge on every tab, the left pane and the
 * filters show the same numbers. While a part of the screen uses them and the browser tab is visible they are read again every
 * COUNTS_POLL_MS. There is no live push for the medical app yet, so new mail is noticed by this poll (the list then reads its first page).
 */

export const COUNTS_POLL_MS = 60_000

/** `sign` is written only by a read: when it changes, the mail on the server changed and the list reads its first page again. */
type Snapshot = { counts: ApiInboxCounts | null; sign: string | null; failed: boolean }

const EMPTY: Snapshot = { counts: null, sign: null, failed: false }
const signOf = (c: ApiInboxCounts) => [c.unread, c.mine, c.flagged, c.sent, c.drafts, ...c.mailboxes.map((m) => `${m.id}:${m.unread}`)].join("/")
let snap: Snapshot = EMPTY
const listeners = new Set<() => void>()
let users = 0
let timer: ReturnType<typeof setInterval> | null = null
let latest = 0

function set(next: Snapshot) {
  snap = next
  for (const l of listeners) l()
}

/** Read the counts now. Only the newest answer counts; a failed read keeps the numbers already shown. */
export async function reloadInboxCounts(): Promise<void> {
  const mine = ++latest
  try {
    const { data } = await getInboxCounts()
    if (mine === latest) set({ counts: data, sign: signOf(data), failed: false })
  } catch (e) {
    if (mine !== latest || (e instanceof ApiError && e.status === 401)) return
    set({ ...snap, failed: true })
  }
}

/** An unread email of this mailbox was opened or archived: the numbers follow at once, the next read confirms them. */
export function countOneRead(mailboxId: number) {
  const c = snap.counts
  if (!c) return
  set({ ...snap, counts: { ...c, unread: Math.max(0, c.unread - 1), mailboxes: c.mailboxes.map((m) => (m.id === mailboxId ? { ...m, unread: Math.max(0, m.unread - 1) } : m)) } })
}

function tick() {
  if (document.visibilityState === "visible") void reloadInboxCounts()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The counts. `enabled` false (no permission, or the sample build) reads nothing and never polls. */
export function useInboxCounts(enabled = true) {
  const s = React.useSyncExternalStore(
    subscribe,
    () => snap,
    () => EMPTY
  )
  React.useEffect(() => {
    if (!enabled) return
    users += 1
    if (users === 1) {
      void reloadInboxCounts()
      timer = setInterval(tick, COUNTS_POLL_MS)
    }
    return () => {
      users -= 1
      if (users > 0) return
      if (timer) clearInterval(timer)
      timer = null
      // The next person on this computer must not see these numbers for a moment.
      latest += 1
      snap = EMPTY
    }
  }, [enabled])
  return enabled ? s : EMPTY
}

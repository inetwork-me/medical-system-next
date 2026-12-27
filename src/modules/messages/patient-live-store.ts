"use client"

import * as React from "react"

import { getPatientMsgCounts, type ApiPatientMsgCounts } from "@/lib/api"

/*
 * Messages > Patient messages on the API (MSG-11): the numbers of the tab badge, read again every POLL_MS while a part of the module uses
 * them and the browser tab is visible. There is no live push yet, so a new reply is noticed by this poll (the list then reads its first page).
 */

const POLL_MS = 30_000

/** `sign` changes when a conversation changed on the server; `sender` is the sender name the list came with, for the message window. */
type Snapshot = { counts: ApiPatientMsgCounts | null; sign: string | null; sender: string | null }

const EMPTY: Snapshot = { counts: null, sign: null, sender: null }
let snap: Snapshot = EMPTY
const listeners = new Set<() => void>()
let users = 0
let timer: ReturnType<typeof setInterval> | null = null
let latest = 0

function set(next: Snapshot) {
  snap = next
  for (const l of listeners) l()
}

/** Only the newest answer counts; a failed read keeps the numbers already shown. */
async function reload(): Promise<void> {
  const mine = ++latest
  try {
    const { data } = await getPatientMsgCounts()
    if (mine === latest) set({ ...snap, counts: { replies: data.replies, failed: data.failed }, sign: `${data.replies}/${data.failed}/${data.latest}` })
  } catch {
    // The numbers already shown stay; the next read tries again. The list shows its own failure.
  }
}

/** After a message was written or tried again: the badge and the list follow at once, not at the next poll. */
export function patientMsgsChanged() {
  if (users > 0) void reload()
}

export function keepPatientMsgSender(sender: string | null) {
  if (sender !== snap.sender) set({ ...snap, sender })
}

function tick() {
  if (document.visibilityState === "visible") void reload()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The counts. `enabled` false (no permission, or the sample build) reads nothing and never polls. */
export function usePatientMsgCounts(enabled = true) {
  const s = React.useSyncExternalStore(
    subscribe,
    () => snap,
    () => EMPTY
  )
  React.useEffect(() => {
    if (!enabled) return
    users += 1
    if (users === 1) {
      void reload()
      timer = setInterval(tick, POLL_MS)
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

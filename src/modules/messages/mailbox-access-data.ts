"use client"

import * as React from "react"

import { ApiError, getMailboxAccess, type ApiMailboxAccess } from "@/lib/api"

/**
 * Mailbox access on the API (MSG-02): the whole page is one read (`GET /api/messages/mailboxes/{id}`): the mailbox, the people with
 * current access, the role rules and the latest 8 access changes. After a save, a removal or an export the page reads again, so what the
 * cards show is what the server holds. There is no polling: nothing here changes by itself.
 */
export type MailboxAccessState = "loading" | "ready" | "notFound" | "forbidden" | "failed"

export type MailboxAccessData = {
  state: MailboxAccessState
  data: ApiMailboxAccess | null
  /** Read again, keeping what is on screen until the answer arrives. */
  refresh: () => void
  /** Read again after a failure (back to the skeleton). */
  retry: () => void
}

/** The id of the mailbox from `?id=`: digits only; anything else is "not found" without a request. */
export const mailboxIdFrom = (raw: string | null): number | null => (raw && /^\d{1,12}$/.test(raw) ? Number(raw) : null)

export function useMailboxAccess(id: number | null): MailboxAccessData {
  const [data, setData] = React.useState<ApiMailboxAccess | null>(null)
  const [state, setState] = React.useState<MailboxAccessState>(id === null ? "notFound" : "loading")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (id === null) return
    const ctl = new AbortController()
    getMailboxAccess(id, ctl.signal).then(
      (res) => {
        setData(res.data)
        setState("ready")
      },
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        if (e instanceof ApiError && e.status === 404) {
          setData(null)
          setState("notFound")
          return
        }
        if (e instanceof ApiError && e.status === 403) {
          setData(null)
          setState("forbidden")
          return
        }
        setState((s) => (s === "ready" ? s : "failed"))
      }
    )
    return () => ctl.abort()
  }, [id, attempt])

  return {
    state: id === null ? "notFound" : state,
    data,
    refresh: React.useCallback(() => setAttempt((n) => n + 1), []),
    retry: React.useCallback(() => {
      setState("loading")
      setAttempt((n) => n + 1)
    }, []),
  }
}

"use client"

import * as React from "react"

import { ApiError, getMailAccounts, type ApiMailAccounts, type ApiMailPolicies, type ApiSharedMailbox } from "@/lib/api"

/**
 * Mail accounts on the API (MSG-01): the whole page is one read (`GET /api/messages/accounts`). The page keeps it in one place so the
 * cards, the header and the dialogs read the same numbers; a rule saved or a mailbox created changes the copy at once and the answer of
 * the server confirms it. There is no polling: nothing on this page changes by itself.
 */
export type AccountsData = {
  data: ApiMailAccounts | null
  failed: boolean
  reload: () => void
  setPolicies: (p: ApiMailPolicies) => void
  addMailbox: (m: ApiSharedMailbox) => void
}

export function useAccountsData(): AccountsData {
  const [data, setData] = React.useState<ApiMailAccounts | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getMailAccounts(ctl.signal).then(
      (res) => {
        setFailed(false)
        setData(res.data)
      },
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [attempt])

  return {
    data,
    failed,
    reload: React.useCallback(() => {
      setFailed(false)
      setAttempt((n) => n + 1)
    }, []),
    setPolicies: React.useCallback((policies: ApiMailPolicies) => setData((d) => (d ? { ...d, policies, personal: { ...d.personal, allowed: policies.allow_personal, roles: policies.personal_roles, sync: policies.personal_sync } } : d)), []),
    addMailbox: React.useCallback((m: ApiSharedMailbox) => setData((d) => (d ? { ...d, mailboxes: [...d.mailboxes, m].sort((a, b) => a.address.localeCompare(b.address)) } : d)), []),
  }
}

"use client"

import * as React from "react"

import { getOwner, type OwnerUser } from "@/lib/api"

type State = { status: "loading" } | { status: "error" } | { status: "ready"; owner: OwnerUser }

const Ctx = React.createContext<{ state: State; retry: () => void } | null>(null)

/** Loads the signed-in owner once (GET /api/admin/user). A 401 is sent to the owner sign-in by the API client. */
export function OwnerSessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<State>({ status: "loading" })
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    let live = true
    getOwner().then(
      (owner) => {
        if (live) setState({ status: "ready", owner })
      },
      () => {
        if (live) setState({ status: "error" })
      }
    )
    return () => {
      live = false
    }
  }, [attempt])

  const retry = React.useCallback(() => {
    setState({ status: "loading" })
    setAttempt((n) => n + 1)
  }, [])

  const value = React.useMemo(() => ({ state, retry }), [state, retry])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useOwnerSession() {
  const v = React.useContext(Ctx)
  if (!v) throw new Error("useOwnerSession needs OwnerSessionProvider")
  return v
}

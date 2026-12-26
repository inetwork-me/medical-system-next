"use client"

import * as React from "react"

import { getContractClauseLibrary, type ApiContractClauseLibrary, type ApiContractTemplateKind } from "@/lib/api"

/** The clauses of a type, asked for the first time `on` is true and kept while the page is open. */
export function useClauseLibrary(kind: ApiContractTemplateKind | null, on: boolean) {
  const [state, setState] = React.useState<{ kind: ApiContractTemplateKind; data: ApiContractClauseLibrary | null } | null>(null)
  const [tick, setTick] = React.useState(0)
  const have = state !== null && state.kind === kind

  React.useEffect(() => {
    if (!on || kind === null || have) return
    const c = new AbortController()
    getContractClauseLibrary(kind, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setState({ kind, data: res.data })
      },
      () => {
        if (!c.signal.aborted) setState({ kind, data: null })
      }
    )
    return () => c.abort()
  }, [kind, on, have, tick])

  return {
    data: have ? state.data : null,
    failed: have && state.data === null,
    reload: () => {
      setState(null)
      setTick((n) => n + 1)
    },
  }
}

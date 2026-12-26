"use client"

import * as React from "react"

/**
 * Row selection for a list or table (design v9.5, shared): a set of selected ids, or "all matching the current
 * filter". The selection survives paging and filtering within the page, clears when the page unmounts (leaving it)
 * and on Esc (unless a dialog or menu is open, where Esc closes that first).
 *
 *   const sel = useRowSelection(rows.map((r) => r.id))
 *   sel.toggle(id, on) · sel.togglePage(pageIds, on) · sel.selectAll() · sel.clear()
 *   sel.selectAll(ids) when the page does not hold every matching id (a list paged on the server): those ids are the selection, and
 *   it no longer follows the filter.
 *   sel.ids (the selected ids, in `matching` order first) · sel.count · sel.all · sel.pageState(pageIds)
 */
export function useRowSelection(matching: string[]) {
  // `all` = everything matching, live; `picked` = the given ids are everything that matched when Select all was pressed.
  const [state, setState] = React.useState<{ ids: Set<string>; all: boolean; picked?: boolean }>(() => ({ ids: new Set(), all: false }))

  const clear = React.useCallback(() => setState({ ids: new Set(), all: false }), [])

  const toggle = React.useCallback(
    (id: string, on: boolean) =>
      setState((s) => {
        // Unticking one row while "all matching" is on keeps the others, as an explicit set.
        const next = new Set(s.all ? matching : s.ids)
        if (on) next.add(id)
        else next.delete(id)
        return { ids: next, all: false }
      }),
    [matching]
  )

  const togglePage = React.useCallback(
    (pageIds: string[], on: boolean) =>
      setState((s) => {
        const next = new Set(s.all ? matching : s.ids)
        for (const id of pageIds) {
          if (on) next.add(id)
          else next.delete(id)
        }
        return { ids: next, all: false }
      }),
    [matching]
  )

  const selectAll = React.useCallback((given?: string[]) => setState(given ? { ids: new Set(given), all: false, picked: true } : { ids: new Set(), all: true }), [])

  const ids = React.useMemo(() => (state.all ? matching : [...matching.filter((id) => state.ids.has(id)), ...(matching.length ? [...state.ids].filter((id) => !matching.includes(id)) : state.ids)]), [state, matching])
  const has = React.useCallback((id: string) => (state.all ? matching.includes(id) : state.ids.has(id)), [state, matching])
  const count = ids.length

  // Esc clears, unless an overlay is open (it closes first and consumes the key).
  React.useEffect(() => {
    if (!count) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [data-vaul-drawer][data-state="open"]')) return
      clear()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [count, clear])

  /** The header checkbox for the rows on this page: false · "indeterminate" · true. */
  const pageState = (pageIds: string[]): boolean | "indeterminate" => {
    const n = pageIds.filter(has).length
    return n === 0 ? false : n === pageIds.length ? true : "indeterminate"
  }

  return { ids, count, all: state.all || !!state.picked, has, toggle, togglePage, selectAll, clear, pageState }
}

export type RowSelection = ReturnType<typeof useRowSelection>

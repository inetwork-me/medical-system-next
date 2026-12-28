"use client"

import * as React from "react"

/**
 * The words of the search page (HLP-11). They stand behind the "#" of the address: going back or reloading keeps them, and the browser never
 * sends that part to a server, because the words may hold a patient's name (D470).
 */
const SEARCH_PATH = "/help/search"

export const wordsHref = (q: string) => (q.trim() ? `${SEARCH_PATH}#q=${encodeURIComponent(q)}` : SEARCH_PATH)

const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener("hashchange", listener)
  window.addEventListener("popstate", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("hashchange", listener)
    window.removeEventListener("popstate", listener)
  }
}

const read = () => new URLSearchParams(window.location.hash.slice(1)).get("q") ?? ""

/** The words in the address, "" while the page is made on the server. */
export const useSearchWords = () => React.useSyncExternalStore(subscribe, read, () => "")

/** Change the words of the search page that is open. No request goes to the server of the app. */
export function setSearchWords(q: string) {
  const { pathname, search } = window.location
  window.history.replaceState(null, "", `${pathname}${search}${q.trim() ? `#q=${encodeURIComponent(q)}` : ""}`)
  listeners.forEach((l) => l())
}

import * as React from "react"

/** A random UUID v4. `crypto.randomUUID` exists on https and localhost only, so the bytes are the fallback. */
export function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The key of a save that must happen once: the same body keeps its key, so trying again after a lost answer repeats nothing. A changed body gets a new key. */
export function useRequestKey(): (body: unknown) => string {
  const last = React.useRef<{ body: string; key: string } | null>(null)
  return React.useCallback((body: unknown) => {
    const text = JSON.stringify(body)
    if (last.current?.body !== text) last.current = { body: text, key: uuid() }
    return last.current.key
  }, [])
}

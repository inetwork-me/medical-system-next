"use client"

import * as React from "react"

import { useLabText } from "../text"

/** The name in the language of the screen. */
export function useName() {
  const { ar } = useLabText()
  return (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
}

/** The clock of the call deadline, moved every 30 seconds. */
export function useNow() {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

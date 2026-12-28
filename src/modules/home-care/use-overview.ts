"use client"

import * as React from "react"

import { getHomecareOverview, type ApiHomecareOverviewData } from "@/lib/api"

const EVERY_MS = 30_000

/**
 * The overview in one request. While the page is open and visible it asks every 30 seconds whether something changed, and at once when the user comes
 * back to it. When a read fails, the page keeps what it shows and `lost` is true.
 */
export function useOverview() {
  const [data, setData] = React.useState<ApiHomecareOverviewData | null>(null)
  const [readAt, setReadAt] = React.useState<string | null>(null)
  const [lost, setLost] = React.useState(false)
  const version = React.useRef<string | null>(null)
  const ctl = React.useRef<AbortController | null>(null)

  const read = React.useCallback(() => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    getHomecareOverview(version.current, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        version.current = res.meta.version
        if (res.data) setData(res.data)
        // Also without a change: the minutes on the page are counted again.
        setReadAt(res.meta.read_at)
        setLost(false)
      },
      () => {
        if (!c.signal.aborted) setLost(true)
      }
    )
  }, [])

  React.useEffect(() => {
    read()
    const visible = () => {
      if (document.visibilityState === "visible") read()
    }
    const timer = window.setInterval(visible, EVERY_MS)
    document.addEventListener("visibilitychange", visible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", visible)
      ctl.current?.abort()
    }
  }, [read])

  const retry = () => {
    setLost(false)
    read()
  }
  /** A request that was just assigned leaves the card at once; the counts follow with the next read. */
  const drop = (number: string) => setData((d) => (d ? { ...d, waiting: d.waiting.filter((v) => v.number !== number) } : d))
  return { data, readAt, lost, read, retry, drop }
}

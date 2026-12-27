"use client"

import * as React from "react"

import { ApiError, getImagingReport, saveImagingReport, submitImagingReport, type ApiImagingReportInput, type ApiImagingReportPage, type ApiImagingReportSaved } from "@/lib/api"

/** Data of Write report on the real API. What is typed lives in the page only: nothing clinical is kept in the browser. */

type Loaded = { key: string; page: ApiImagingReportPage | null; problem: "missing" | "failed" | null }

/** The report of `?exam=`, asked once per number; `retry` asks again. */
export function useImagingReport(examNo: string, wanted: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<Loaded | null>(null)
  const key = `${examNo}|${attempt}`
  React.useEffect(() => {
    if (!wanted || !examNo) return
    const ctl = new AbortController()
    getImagingReport(examNo, ctl.signal).then(
      (res) => setData({ key, page: res.data, problem: null }),
      (e) => {
        if (!ctl.signal.aborted) setData({ key, page: null, problem: e instanceof ApiError && e.status === 404 ? "missing" : "failed" })
      }
    )
    return () => ctl.abort()
  }, [examNo, wanted, key])
  const current = data?.key === key ? data : null
  return { page: current?.page ?? null, problem: examNo ? (current?.problem ?? null) : ("missing" as const), retry: () => setAttempt((n) => n + 1) }
}

type Text = Omit<ApiImagingReportInput, "version" | "lock_version">
type Token = { version: number; lock_version: number }

/**
 * Saves with the version the page holds. When an answer is lost the save may still have landed; the next save repeats that same text first,
 * which changes nothing if it did, so the user's own save is never taken for somebody else's.
 */
export function useReportSaver(examNo: string, start: Token) {
  const token = React.useRef<Token>(start)
  const lost = React.useRef<Text | null>(null)

  const once = async (text: Text, submit: boolean): Promise<ApiImagingReportSaved> => {
    const { data } = await (submit ? submitImagingReport : saveImagingReport)(examNo, { ...token.current, ...text })
    token.current = { version: data.version, lock_version: data.lock_version }
    return data
  }

  return async (text: Text, submit: boolean): Promise<ApiImagingReportSaved> => {
    try {
      if (lost.current) {
        await once(lost.current, false)
        lost.current = null
      }
      return await once(text, submit)
    } catch (e) {
      const unanswered = !(e instanceof ApiError) || e.code === "network" || e.code === "server"
      // A repeat that is lost as well stays the one to repeat.
      lost.current = unanswered ? (lost.current ?? text) : null
      throw e
    }
  }
}

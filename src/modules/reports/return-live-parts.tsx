"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { downloadReturnFile, getReturnFile, type ApiReturnPeriod } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { toast } from "@/components/ds/toast"
import { periodNumber, periodYear } from "./returns-live"

/* What the list of official returns and one return share on the real session: the period texts and the PDF. */

/** A return's months are Gregorian, the authorities' reporting period. */
export function useReturnPeriod() {
  const t = useTranslations("reports.returns.live")
  const dates = useDates()
  const week = (p: ApiReturnPeriod) => t("week", { n: periodNumber(p.code) })
  const quarter = (p: ApiReturnPeriod) => ({ n: periodNumber(p.code), year: periodYear(p.code), from: dates.g.month(p.from), to: dates.g.month(p.to) })
  return {
    /** "Week 47" / "November" / "Q4 · Oct to Dec". */
    short: (p: ApiReturnPeriod) => (p.kind === "month" ? dates.g.monthName(p.from) : p.kind === "week" ? week(p) : t("quarter", quarter(p))),
    /** "Week 47" / "November 2026" / "Q4 2026": the page title. */
    title: (p: ApiReturnPeriod) => (p.kind === "month" ? dates.g.monthLong(p.from) : p.kind === "week" ? week(p) : t("quarterShort", quarter(p))),
    /** "Week 47 · 16–22 Nov 2026" / "November 2026" / "Q4 2026 · Oct to Dec": the dialog. */
    long: (p: ApiReturnPeriod) => (p.kind === "month" ? dates.g.monthLong(p.from) : p.kind === "week" ? `${week(p)} · ${dates.dayRange(p.from, p.to)}` : t("quarterLong", quarter(p))),
  }
}

/** Asks for the PDF until the queue has made it (about 90 seconds at most), then saves it. The server logs the download. */
async function fetchReturn(id: number, lang: "en" | "ar", alive: () => boolean) {
  for (let i = 0; i < 60 && alive(); i++) {
    const { data } = await getReturnFile(id, lang)
    if (data.status === "ready" && data.url) return { blob: await downloadReturnFile(data.url), name: data.file_name ?? `return-${id}.pdf` }
    if (data.status === "failed") break
    await new Promise((r) => setTimeout(r, i < 5 ? 500 : 1500))
  }
  throw new Error("return file not ready")
}

/** Download a return as a PDF in the page's language, one at a time: `making` is the return whose file is being made. */
export function useReturnFile() {
  const t = useTranslations("reports.returns")
  const tl = useTranslations("reports.returns.live")
  const lang = useLocale() === "ar" ? "ar" : "en"
  const [making, setMaking] = React.useState<number | null>(null)
  const mounted = React.useRef(true)
  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const download = async (id: number) => {
    if (making !== null) return
    setMaking(id)
    try {
      const { blob, name } = await fetchReturn(id, lang, () => mounted.current)
      if (!mounted.current) return
      saveBlob(blob, name)
      toast.success(t("downloaded"), { description: t("downloadedText") })
    } catch {
      if (mounted.current) toast.error(tl("failed"), { description: tl("errorText"), retry: () => void download(id) })
    } finally {
      if (mounted.current) setMaking(null)
    }
  }
  return { making, download }
}

"use client"

import { useLocale, useTranslations } from "next-intl"

import type { ApiSupportReplyTime, ApiSupportStatus } from "@/lib/api"
import { bi } from "@/lib/mock/bi"
import { dateFormatter } from "@/i18n/dates"
import { StatusBadge } from "@/components/ds/status-badge"
import { AREAS, type ReqStatus } from "./data"
import { ReqBadge } from "./parts"

/** What the support request pages share on a real session (HLP-08). */

const DRAWN: Partial<Record<ApiSupportStatus, ReqStatus>> = { waiting: "waiting", in_progress: "inProgress", planned: "planned", solved: "solved" }

/** The status chips as drawn; Sent (nobody opened it yet) and Closed use the same chip in grey (D469). */
export function SupportStatus({ status }: { status: ApiSupportStatus }) {
  const t = useTranslations("help.status.req")
  const drawn = DRAWN[status]
  if (drawn) return <ReqBadge status={drawn} />
  return <StatusBadge tone="neutral">{t(status === "closed" ? "closed" : "sent")}</StatusBadge>
}

const plain = (key: string) => key.replace(/[_-]/g, "").toLowerCase()

export function useSupportText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const t = useTranslations("help")
  const f = dateFormatter(locale)
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(d)
  const time = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d)
  const area = (key: string) => {
    const found = AREAS.find((a) => plain(a.module) === plain(key))
    return found ? bi(found.name, locale) : key
  }
  return {
    ar,
    /** The API's area key as its name; an unknown key shows as it is. */
    area,
    /** The page of the technical details ("billing/claims") as "Billing › claims". */
    page: (key: string) => {
      const [first, ...rest] = key.split("/")
      return [area(first).split(" › ")[0], ...rest.map((x) => `⁦${x.replace(/-/g, " ")}⁩`)].join(" › ")
    },
    /** "4 hours", and with `full` "30 min · any time". */
    replyTime: (r: ApiSupportReplyTime, full: boolean) => `${t(`times.${r.unit}`, { n: r.value })}${full && r.any_time ? ` · ${t("times.anyTime")}` : ""}`,
    person: (p: { name: string; name_ar: string | null } | null) => (p ? (ar && p.name_ar) || p.name : ""),
    /** "Today 09:30", "Yesterday", "12 Nov", Saudi time. */
    when: (iso: string) => {
      const at = new Date(iso)
      const now = new Date()
      if (day(at) === day(now)) return t("todayAt", { time: time(at) })
      if (day(at) === day(new Date(now.getTime() - 86_400_000))) return t("yesterday")
      return f.dayMonth(day(at))
    },
    /** "Sun 22 Nov 09:12", or "Today 09:30". */
    stamp: (iso: string) => {
      const at = new Date(iso)
      if (day(at) === day(new Date())) return t("todayAt", { time: time(at) })
      return `${f.weekdayShort(day(at))} ${f.dayMonth(day(at))} ${time(at)}`
    },
    /** "22 Nov 09:12" */
    dayTime: (iso: string) => {
      const at = new Date(iso)
      return `${f.dayMonth(day(at))} ${time(at)}`
    },
    date: (iso: string) => f.dayMonth(day(new Date(iso))),
  }
}

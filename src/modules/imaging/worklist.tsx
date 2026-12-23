"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { patientHref } from "@/modules/patients/href"
import { IMG_NOW, IMG_TODAY, WORKLIST_TRENDS, minsBetween, timeOf } from "./data"
import { CheckInDialog } from "./dialogs/check-in"
import { StartScanDialog } from "./dialogs/start-scan"
import { ImagingFrame } from "./frame"
import { NEW_SCAN_HREF, examHref } from "./href"
import { dayCounts, inFilter, isActive, orderStatus, uncalledCriticals, type WorklistFilter } from "./machine"
import { ImgChip, Latin, OrderStatusBadge, PriorityChip } from "./parts"
import { imgCan } from "./roles"
import { useImagingOrders } from "./store"
import { useImgText } from "./text"
import type { ImagingOrder } from "./types"

const PAGE_WIDE = 8
const PAGE_COMPACT = 6
const FILTERS: WorklistFilter[] = ["all", "toScan", "toReport", "toSign", "reported"]
const FILTERS_COMPACT: WorklistFilter[] = ["all", "toScan", "toReport"]

/** Newest order first (the design's row order). */
const byNo = (a: ImagingOrder, z: ImagingOrder) => z.id.localeCompare(a.id)

/**
 * Imaging · Worklist (module home): 4 KPIs (Exams today, To scan, To report, Critical findings), then "Today's
 * exams": search, status filter, the orders table (wide) or cards (compact), "Showing n of N" and Show more. Row
 * actions follow the status: Sign, Write report, Start scan / Check in, Rescan, View.
 */
export function Worklist() {
  const t = useTranslations("imaging.worklist")
  const { b, ar, examName, doctorName } = useImgText()
  const tr = useTranslations("imaging")
  const dates = useDates()
  const orders = useImagingOrders()
  const c = dayCounts(orders)
  const waiting = orders.filter((o) => inFilter(o, "toScan") && o.queuedAt).map((o) => minsBetween(o.queuedAt!))
  const crit = orders.flatMap(uncalledCriticals).sort((a, z) => a.deadline.localeCompare(z.deadline))
  const line = useLine()

  const exportList = () => {
    const file = `imaging-worklist-${stamp()}.xlsx`
    const head = (["order", "patient", "exams", "doctor", "priority", "status"] as const).map((k) => t(`col.${k}`))
    const body = [...orders].sort(byNo).map((o) => [
      o.id,
      `${b(o.patient.name)} · ${o.patient.mrn}`,
      o.exams.filter(isActive).map(examName).join(", "),
      doctorName(o.orderedBy),
      tr(`priority.${o.priority}`),
      `${tr(`status.${orderStatus(o)}`)} · ${line(o)}`,
    ])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: t("exportedText", { file }) })
  }

  return (
    <ImagingFrame
      actions={
        <>
          {imgCan("export") && (
            <Button data-flow="im-wl-export" variant="outline" onClick={exportList}>
              <Icon name="export" size={24} />
              {t("export")}
            </Button>
          )}
          {imgCan("order") && (
            <Button data-flow="im-new-order" asChild>
              <Link href={NEW_SCAN_HREF}>
                <Icon name="add" size={24} />
                {t("newOrder")}
              </Link>
            </Button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" data-tour="kpis">
        <StatCard
          icon="scan"
          tile="accent"
          label={t("kpi.exams")}
          value={c.all}
          delta={`+${WORKLIST_TRENDS.vsLastWeekPct}%`}
          deltaTone="info"
          caption={t("kpi.vsLast", { day: dates.weekdayShort(IMG_TODAY) })}
          className="max-md:p-4"
        />
        <StatCard
          icon="monitor"
          tile="warning"
          label={t("kpi.toScan")}
          value={c.toScan}
          delta={c.toScanStat ? t("kpi.stat", { n: c.toScanStat }) : undefined}
          deltaTone="warning"
          caption={waiting.length ? t("kpi.longest", { n: Math.max(...waiting) }) : undefined}
          className="max-md:p-4"
        />
        <StatCard
          icon="timer-1"
          tile="info"
          label={t("kpi.toReport")}
          value={c.toReport}
          delta={t("kpi.avg", { n: WORKLIST_TRENDS.avgReportMin })}
          deltaTone="info"
          caption={t("kpi.avgCaption")}
          className="max-md:p-4"
        />
        <StatCard
          icon="danger"
          tile="destructive"
          label={t("kpi.critical")}
          value={crit.length}
          delta={crit.length ? t("kpi.notCalled") : t("kpi.allCalled")}
          deltaTone={crit.length ? "destructive" : "success"}
          caption={crit.length ? <bdi>{t("kpi.callBy", { time: timeOf(crit[0].deadline) })}</bdi> : undefined}
          className="max-md:p-4"
        />
      </div>
      <TodaysExams />
    </ImagingFrame>
  )
}

/** The status line under the badge: "Reported 10:52", "Report due 12:15", "Waiting 19 min", "Motion blur · 10:20", "Sent 09:40". */
export function useLine() {
  const t = useTranslations("imaging.worklist.line")
  const tr = useTranslations("imaging.reasonShort")
  return (o: ImagingOrder) => {
    const s = orderStatus(o)
    const ex = o.exams.filter(isActive)
    if (s === "to_sign") {
      const at = ex.filter((e) => e.status === "to_sign" && e.reportedAt).map((e) => e.reportedAt!).sort().at(-1)
      return at ? t("toSign", { time: timeOf(at) }) : ""
    }
    if (s === "to_report") {
      const due = ex.filter((e) => e.status === "to_report" && e.dueAt).map((e) => e.dueAt!).sort()[0]
      return due ? t("toReport", { time: timeOf(due) }) : ""
    }
    if (s === "rescan") {
      const r = ex.find((e) => e.rescan)?.rescan
      return r ? t("rescan", { reason: tr(r.reason), time: timeOf(r.at) }) : ""
    }
    if (s === "to_scan") {
      const scanning = ex.find((e) => e.status === "scanning")
      if (scanning) return scanning.startedAt ? t("scanning", { time: timeOf(scanning.startedAt) }) : ""
      return o.queuedAt ? t("toScan", { n: minsBetween(o.queuedAt, IMG_NOW) }) : t("notHere")
    }
    if (o.sentAt) return t("sent", { time: timeOf(o.sentAt) })
    const signed = ex.map((e) => e.signedAt).filter(Boolean).sort().at(-1)
    return signed ? t("signed", { time: timeOf(signed) }) : ""
  }
}

/** Widget / Imaging Worklist ("Today's exams"). Wide from a 896px container (desktop), compact below. */
function TodaysExams() {
  const t = useTranslations("imaging.worklist")
  const dates = useDates()
  const orders = useImagingOrders()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<WorklistFilter>("all")
  const [shown, setShown] = React.useState({ wide: PAGE_WIDE, compact: PAGE_COMPACT })
  const [starting, setStarting] = React.useState<string | null>(null)
  const [checkIn, setCheckIn] = React.useState<{ mrn?: string } | null>(null)
  const c = dayCounts(orders)
  const q = query.trim().toLowerCase()
  const matches = (o: ImagingOrder) =>
    !q || [o.id, o.patient.mrn, o.patient.name.en].some((v) => v.toLowerCase().includes(q)) || o.patient.name.ar.includes(query.trim())
  const rows = orders.filter((o) => matches(o) && inFilter(o, filter)).sort(byNo)
  const totalOf: Record<WorklistFilter, number> = { all: c.all, toScan: c.toScan, toReport: c.toReport, toSign: c.toSign, reported: c.reported }
  const total = q ? rows.length : totalOf[filter]
  const print = () => toast.success(t("printed"), { description: t("printedText", { n: total }) })
  const onAction = { start: setStarting, checkIn: (mrn: string) => setCheckIn({ mrn }) }

  return (
    <section aria-labelledby="img-today" data-tour="list" className="@container/wl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/wl:p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="img-today" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("subtitle", { date: `${dates.weekdayShort(IMG_TODAY)} ${dates.dayMonth(IMG_TODAY)}` })}</p>
        </div>
        {imgCan("scan") && (
          <Button data-flow="im-check-in" variant="outline" size="sm" onClick={() => setCheckIn({})}>
            <Icon name="scan-barcode" size={20} />
            <span className="max-sm:sr-only">{t("checkIn")}</span>
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={print}>
          <Icon name="printer" size={20} />
          <span className="max-sm:sr-only">{t("print")}</span>
        </Button>
      </header>

      <div className="flex flex-col gap-2 @4xl/wl:flex-row @4xl/wl:items-center">
        <Input
          data-flow="im-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/wl:w-75"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/wl:ms-auto @4xl/wl:flex *:h-6"
          options={FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`, { n: totalOf[f] }) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 @4xl/wl:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: t(`filter.${f}`, { n: totalOf[f] }) }))}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="scan"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <OrdersTable rows={rows.slice(0, shown.wide)} on={onAction} />
          <OrderCards rows={rows.slice(0, shown.compact)} />
          <footer className="hidden items-center gap-3 @4xl/wl:flex">
            <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: Math.min(shown.wide, rows.length), total })}</span>
            {rows.length > shown.wide && (
              <Button variant="outline" size="sm" onClick={() => setShown((s) => ({ ...s, wide: s.wide + PAGE_WIDE }))}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {rows.length > shown.compact && (
            <Button variant="outline" className="w-full @4xl/wl:hidden" onClick={() => setShown((s) => ({ ...s, compact: s.compact + PAGE_COMPACT }))}>
              {t("showMoreMobile", { n: rows.length - shown.compact })}
            </Button>
          )}
        </>
      )}
      {starting && <StartScanDialog orderId={starting} onOpenChange={(o) => !o && setStarting(null)} />}
      {checkIn && <CheckInDialog initialMrn={checkIn.mrn} onOpenChange={(o) => !o && setCheckIn(null)} />}
    </section>
  )
}

/* ------------------------------------------------------------------ shared cells */

export function PatientWho({ o, sub }: { o: ImagingOrder; sub: React.ReactNode }) {
  const { b } = useImgText()
  const linked = o.patient.patientId && isModuleEnabled("patients")
  const name = <span className="truncate text-sm font-medium text-foreground">{b(o.patient.name)}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{o.patient.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {linked ? (
          <Link href={patientHref(o.patient.patientId!)} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {name}
          </Link>
        ) : (
          name
        )}
        <span className="truncate text-xs text-muted-foreground tabular-nums">{sub}</span>
      </div>
    </div>
  )
}

/** Exam chips: the first `n` exams, then "+rest". */
export function ExamChips({ o, n }: { o: ImagingOrder; n: number }) {
  const { examName } = useImgText()
  const ex = o.exams.filter(isActive)
  const more = ex.length - n
  return (
    <div className="flex flex-wrap items-center gap-1">
      {ex.slice(0, n).map((e) => (
        <ImgChip key={e.id} className="h-6">
          {examName(e)}
        </ImgChip>
      ))}
      {more > 0 && (
        <ImgChip className="h-6">
          <Latin>{`+${more}`}</Latin>
        </ImgChip>
      )}
    </div>
  )
}

type RowOn = { start: (id: string) => void; checkIn: (mrn: string) => void }

/** The row's action, by status and the user's permissions. */
function RowAction({ o, on }: { o: ImagingOrder; on: RowOn }) {
  const t = useTranslations("imaging.worklist.action")
  const s = orderStatus(o)
  if (s === "to_sign") {
    return (
      <Button size="sm" asChild>
        <Link href={examHref(o.id)}>{t(imgCan("sign") ? "sign" : "view")}</Link>
      </Button>
    )
  }
  if (s === "to_report") {
    const e = o.exams.find((x) => x.status === "to_report")
    if (!imgCan("write") || !e) return null
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={examHref(o.id, "write", { exam: e.id })}>{t("write")}</Link>
      </Button>
    )
  }
  if (s === "to_scan" || s === "rescan") {
    if (!imgCan("scan")) return null
    const arrived = o.exams.some((e) => e.status === "checked_in" || e.status === "rescan")
    if (!arrived && o.exams.some((e) => e.status === "ordered"))
      return (
        <Button size="sm" variant="outline" onClick={() => on.checkIn(o.patient.mrn)}>
          {t("checkIn")}
        </Button>
      )
    if (!arrived) return null
    return (
      <Button size="sm" variant={s === "rescan" ? "outline" : "default"} onClick={() => on.start(o.id)}>
        {t(s === "rescan" ? "rescan" : "start")}
      </Button>
    )
  }
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={examHref(o.id, "report")}>{t("view")}</Link>
    </Button>
  )
}

function CriticalMark({ size }: { size: 16 | 18 }) {
  const t = useTranslations("imaging.worklist")
  return <Icon name="danger" size={size} className="text-destructive" label={t("critical")} />
}

function OrdersTable({ rows, on }: { rows: ImagingOrder[]; on: RowOn }) {
  const t = useTranslations("imaging.worklist")
  const { age, ar, doctorName } = useImgText()
  const line = useLine()
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/wl:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[118px]" />
          <col />
          <col className="w-[236px]" />
          <col className="w-[150px]" />
          <col className="w-[84px]" />
          <col className="w-[150px]" />
          <col className="w-[128px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.order")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.exams")}</th>
            <th className={th}>{t("col.doctor")}</th>
            <th className={th}>{t("col.priority")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const critical = uncalledCriticals(o).length > 0
            const sub = ar ? (
              <>
                {age(o.patient)} · <Latin>{o.patient.mrn}</Latin>
              </>
            ) : (
              `${o.patient.mrn} · ${age(o.patient)}`
            )
            return (
              <tr key={o.id} className={cn("border-t", critical && "bg-destructive-soft")}>
                <td className={td}>
                  <Link data-flow="im-open-order" href={examHref(o.id)} dir="ltr" className="inline-flex items-center gap-1.5 rounded-sm text-xs text-foreground tabular-nums outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {critical && <CriticalMark size={16} />}
                    {o.id}
                  </Link>
                </td>
                <td className={td}>
                  <PatientWho o={o} sub={sub} />
                </td>
                <td className={td}>
                  <ExamChips o={o} n={2} />
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{doctorName(o.orderedBy)}</td>
                <td className={td}>
                  <PriorityChip priority={o.priority} />
                </td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-0.5">
                    <OrderStatusBadge status={orderStatus(o)} />
                    <span className="text-xs text-muted-foreground tabular-nums">{line(o)}</span>
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction o={o} on={on} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function OrderCards({ rows }: { rows: ImagingOrder[] }) {
  const t = useTranslations("imaging.worklist")
  const { ar } = useImgText()
  const line = useLine()
  return (
    <ul className="flex flex-col @4xl/wl:hidden">
      {rows.map((o) => {
        const critical = uncalledCriticals(o).length > 0
        const sub = ar ? (
          <>
            <Latin>{o.patient.mrn}</Latin> · <Latin>{o.id}</Latin>
          </>
        ) : (
          `${o.id} · ${o.patient.mrn}`
        )
        return (
          <li key={o.id} className="flex flex-col gap-2 border-b py-3 last:border-b-0">
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <PatientWho o={o} sub={sub} />
              </div>
              {critical && <CriticalMark size={18} />}
              <Button variant="ghost" size="icon-sm" asChild>
                <Link data-flow="im-open-order" href={examHref(o.id)} aria-label={t("openOrder", { no: o.id })}>
                  <Icon name="arrow-right-1" size={24} />
                </Link>
              </Button>
            </div>
            <ExamChips o={o} n={3} />
            <div className="flex flex-wrap items-center gap-1.5">
              <OrderStatusBadge status={orderStatus(o)} />
              <PriorityChip priority={o.priority} />
              <span className="text-xs text-muted-foreground tabular-nums">{line(o)}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

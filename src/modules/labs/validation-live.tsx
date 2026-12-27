"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { saveBlob } from "@/lib/export/files"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { exportValidationQueue, getLabOrderPage, getValidationQueue, type ApiOrderPage, type ApiValidationCritical, type ApiValidationOrder, type ApiValidationQueue } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { patientHref } from "@/modules/patients/href"
import { LabFrame } from "./frame"
import { orderHref } from "./href"
import { CallLive } from "./order/call-live"
import { numText, uncalledCriticals } from "./order/live"
import { useName, useNow } from "./order/use-live"
import { LabChip, Latin, ltrRun } from "./parts"
import { LabCard } from "./samples"
import { useRead, useVisibleTick } from "./samples-source"
import { LATE_MIN, useFlagText, useWait } from "./validation"
import { minutesSince, riyadhTime, riyadhToday, useHolds } from "./worklist-source"

const REFRESH_MS = 20_000
/** The oldest orders first; the screen has no pager, so the next ones come up as these are released. */
const PAGE_SIZE = 25

/**
 * Lab · Results to validate on the real API: the alert of the critical values nobody has called in, one at a time (D186), and the orders
 * that wait, the ones with an open critical value first and then the oldest (D185). One call gives both; it is asked again every 20
 * seconds while the page is visible, and after a call is logged.
 */
export function ResultsToValidateLive() {
  const t = useTranslations("labs.results")
  const tn = useTranslations("shell.nav")
  const locale = useLocale()
  const canExport = useHolds("lab.orders.export")
  const [tick, refresh] = useVisibleTick(REFRESH_MS)
  const [attempt, setAttempt] = React.useState(0)
  // The minutes count from the server's clock: how far this computer's clock is from it, at the last answer.
  const [ahead, setAhead] = React.useState(0)
  const read = useRead<ApiValidationQueue>(
    async (signal, again) => {
      const res = await getValidationQueue({ page: 1, perPage: PAGE_SIZE, refresh: again }, signal)
      setAhead(new Date(res.meta.now).getTime() - Date.now())
      return res
    },
    tick,
    attempt
  )
  const now = useNow() + ahead

  const exportList = async () => {
    try {
      const blob = await exportValidationQueue(locale === "ar" ? "ar" : "en")
      const file = `lab-validation-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      toast.success(t("exported"), { description: file })
    } catch {
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
    }
  }

  const data = read.data
  return (
    <LabFrame
      counts={data ? { results: data.meta.total } : undefined}
      actions={
        canExport && (
          <Button variant="outline" onClick={() => void exportList()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("pageTitle")} crumbs={[{ label: tn("lab"), href: "/lab" }]} />
      <div className="@container/vq flex min-w-0 flex-col gap-4">
        {data?.critical && <CriticalAlert count={data.critical.count} first={data.critical.first} onChanged={refresh} />}
        <LabCard title={t("title")} text={data ? t("text", { n: data.meta.total }) : undefined}>
          {read.state === "loading" ? (
            <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : !data ? (
            <EmptyState
              icon="danger"
              title={t("loadFailed")}
              description={t("loadFailedText")}
              className="py-8"
              actions={<TryAgain onClick={() => setAttempt((n) => n + 1)} />}
            />
          ) : data.data.length === 0 ? (
            <p className="flex flex-col items-center gap-1 py-6 text-center">
              <span className="text-sm font-medium">{t("empty")}</span>
              <span className="text-xs text-muted-foreground">{t("emptyText")}</span>
            </p>
          ) : (
            <>
              <QueueTable rows={data.data} now={now} />
              <QueueCards rows={data.data} now={now} />
            </>
          )}
        </LabCard>
      </div>
    </LabFrame>
  )
}

function TryAgain({ onClick }: { onClick: () => void }) {
  const tc = useTranslations("common")
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      {tc("actions.tryAgain")}
    </Button>
  )
}

/* ------------------------------------------------------------------ alert */

/** The red strip: how many critical values are not called in, and the first one to call. Log call opens the dialog for that value. */
function CriticalAlert({ count, first, onChanged }: { count: number; first: ApiValidationCritical; onChanged: () => void }) {
  const t = useTranslations("labs.results")
  const tc = useTranslations("labs.call")
  const nameOf = useName()
  const canCall = useHolds("lab.results.call")
  const [opening, setOpening] = React.useState(false)
  const [calling, setCalling] = React.useState<{ order: ApiOrderPage; test: string; analyte: string } | null>(null)

  // The dialog needs the order (file number, doctors of the clinic): it is read when Log call is pressed.
  const open = async () => {
    if (opening) return
    setOpening(true)
    try {
      const { data: order } = await getLabOrderPage(first.order_no)
      if (uncalledCriticals(order).some((c) => c.test.code === first.test && c.result.key === first.analyte.key)) {
        setCalling({ order, test: first.test, analyte: first.analyte.key })
      } else {
        // Somebody called it in, or the result changed, since the list was read.
        toast.warning(tc("changed"))
        onChanged()
      }
    } catch {
      toast.error(t("callFailed"), { description: t("callFailedText"), retry: () => void open() })
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft px-4 py-3 text-destructive-soft-foreground @4xl/vq:items-center">
        <Icon name="danger" size={20} className="shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{t("alert", { n: count })}</span>
          <span className="text-xs">
            <bdi>
              {t("alertLine", {
                analyte: nameOf(first.analyte),
                value: ltrRun(`${numText(first.value, first.decimals)} ${first.unit ?? ""}`.trim()),
                patient: nameOf(first.patient),
                doctor: first.doctor ? nameOf(first.doctor) : "—",
                time: riyadhTime(first.call_by),
              })}
            </bdi>
          </span>
        </div>
        {canCall && (
          <Button variant="destructive" size="sm" className="hidden @4xl/vq:inline-flex" onClick={() => void open()} disabled={opening}>
            <Icon name="call-calling" size={24} />
            {t("logCall")}
          </Button>
        )}
      </div>
      {canCall && (
        <Button variant="destructive" className="w-full @4xl/vq:hidden" onClick={() => void open()} disabled={opening}>
          <Icon name="call-calling" size={24} />
          {t("logCall")}
        </Button>
      )}
      {calling && (
        <CallLive
          order={calling.order}
          first={calling}
          onClose={() => setCalling(null)}
          onSaved={() => {
            setCalling(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

/** The flags badge; a dash when the values are not for this reader yet. */
function Flags({ o }: { o: ApiValidationOrder }) {
  const text = useFlagText()
  if (!o.flags) return <span className="text-xs text-muted-foreground">—</span>
  const f = text(o.flags)
  return <StatusBadge tone={f.tone}>{f.text}</StatusBadge>
}

function Who({ o }: { o: ApiValidationOrder }) {
  const nameOf = useName()
  const name = <span className="truncate text-sm font-medium text-foreground">{nameOf(o.patient)}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{o.patient.initials}</AvatarFallback>
      </Avatar>
      {isModuleEnabled("patients") && can("patients") ? (
        <Link href={patientHref(String(o.patient.id))} className="min-w-0 truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {name}
        </Link>
      ) : (
        name
      )}
    </div>
  )
}

function QueueTable({ rows, now }: { rows: ApiValidationOrder[]; now: number }) {
  const t = useTranslations("labs.results")
  const ar = useLocale() === "ar"
  const wait = useWait()
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/vq:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          {/* The real order numbers carry the date (D161), so they need more room than the sample ones. */}
          <col className="w-[136px]" />
          <col />
          <col className="w-[242px]" />
          <col className="w-[182px]" />
          <col className="w-[92px]" />
          <col className="w-[122px]" />
          <col className="w-[110px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            {(["order", "patient", "tests", "flags", "resulted", "waiting"] as const).map((k) => (
              <th key={k} className={th}>
                {t(`col.${k}`)}
              </th>
            ))}
            <th className={th}>
              <span className="sr-only">{t("review")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o, i) => {
            const w = o.resulted_at ? minutesSince(o.resulted_at, now) : null
            return (
              <tr key={o.no} className="border-t">
                <td className={cn(td, "text-xs font-medium")}>
                  <Latin>{o.no}</Latin>
                </td>
                <td className={td}>
                  <Who o={o} />
                </td>
                <td className={td}>
                  <div className="flex items-center gap-1 overflow-hidden">
                    {o.tests.map((x, k) => (
                      <LabChip key={x.code ?? k} className="h-6">
                        {(ar ? x.name_ar : x.name_en) ?? x.code}
                      </LabChip>
                    ))}
                  </div>
                </td>
                <td className={td}>
                  <Flags o={o} />
                </td>
                <td className={cn(td, "tabular-nums")}>{o.resulted_at ? riyadhTime(o.resulted_at) : ""}</td>
                <td className={cn(td, "tabular-nums", w !== null && w > LATE_MIN ? "text-destructive" : "text-foreground")}>{w === null ? "" : wait(w)}</td>
                <td className={cn(td, "text-end")}>
                  <Button size="sm" variant={i === 0 ? "default" : "outline"} asChild>
                    <Link href={orderHref(o.no)}>{t("review")}</Link>
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function QueueCards({ rows, now }: { rows: ApiValidationOrder[]; now: number }) {
  const t = useTranslations("labs.results")
  const nameOf = useName()
  const wait = useWait()
  return (
    <ul className="flex flex-col @4xl/vq:hidden">
      {rows.map((o) => (
        <li key={o.no} className="flex items-start gap-2.5 border-b py-3 last:border-b-0">
          <Avatar size="sm">
            <AvatarFallback>{o.patient.initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-sm font-medium text-foreground">{nameOf(o.patient)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              <bdi>{o.resulted_at ? t("cardLine", { no: ltrRun(o.no), wait: wait(minutesSince(o.resulted_at, now)) }) : ltrRun(o.no)}</bdi>
            </span>
            <Flags o={o} />
          </div>
          <Button variant="ghost" size="icon-sm" asChild>
            <Link href={orderHref(o.no)} aria-label={t("openOrder", { no: o.no })}>
              <Icon name="arrow-right-1" size={24} />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  )
}

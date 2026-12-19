"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { callNextPatient, type ApiQueueOrder, type ApiRejection, type ApiTrackedTube, type ApiTubeState } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CollectLive } from "./collect-live"
import { TUBES } from "./data"
import { LabFrame } from "./frame"
import { Latin, PriorityChip, TubeDot, TubeLabel } from "./parts"
import { ReceiveLive } from "./receive-live"
import { reasonKey } from "./reject-live"
import { LabCard, TubeGuide } from "./samples"
import { useSamples, type Read, type SamplesSource } from "./samples-source"
import { useLabText } from "./text"
import { minutesSince, riyadhTime, useHolds } from "./worklist-source"

type Named = { name_en: string | null; name_ar: string | null }

/** The clock the waiting minutes count from; moves every 30 seconds. */
function useNow() {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

/** The name in the page's language. */
function useName() {
  const { ar } = useLabText()
  return (p: Named | null | undefined) => (p ? ((ar ? p.name_ar : p.name_en) ?? p.name_en ?? p.name_ar ?? "") : "")
}

/** Skeleton rows while a card loads, or the try-again state when it failed. */
function CardState({ read, onRetry, rows = 3, children }: { read: Read<unknown>; onRetry: () => void; rows?: number; children: React.ReactNode }) {
  const t = useTranslations("labs.samples")
  const tc = useTranslations("common")
  if (read.state === "loading") {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  }
  if (read.state === "error") {
    return (
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        description={t("loadFailedText")}
        className="py-8"
        actions={
          <Button variant="outline" size="sm" onClick={onRetry}>
            {tc("actions.tryAgain")}
          </Button>
        }
      />
    )
  }
  return <>{children}</>
}

/* ------------------------------------------------------------------ queue */

function QueueCard({ src, onCollect }: { src: SamplesSource; onCollect: (o: ApiQueueOrder) => void }) {
  const t = useTranslations("labs.samples.queue")
  const tw = useTranslations("labs.worklist.line")
  const tav = useTranslations("common.availability")
  const { ar, list, t: tl } = useLabText()
  const name = useName()
  const now = useNow()
  const canCollect = useHolds("lab.samples.collect")
  const [calling, setCalling] = React.useState(false)
  const data = src.queue.data
  const queue = data?.data ?? []
  // No screen says which rooms are collection rooms yet: the room part reads "Not available yet" and Call next names no room.
  const roomsText = tav("notAvailable")

  const callNext = async () => {
    if (calling) return
    setCalling(true)
    try {
      const { data: c } = await callNextPatient()
      if (c) toast.success(t("called", { name: name(c.patient) }), { description: t("calledText", { ticket: c.ticket ?? "—", room: tav("notAvailable") }) })
      else toast.warning(t("nobodyToCall"))
      src.refresh()
    } catch {
      toast.error(t("callFailed"), { description: t("callFailedText"), retry: () => void callNext() })
    } finally {
      setCalling(false)
    }
  }

  const lineOf = (o: ApiQueueOrder) => {
    if (o.recollect_reason) return t("recollect", { no: o.no, reason: tl(`reject.${reasonKey(o.recollect_reason as Parameters<typeof reasonKey>[0])}`).toLowerCase() })
    return t("line", { no: o.no, tests: list(o.tests.map((x) => (ar ? x.name_ar : x.name_en) ?? x.code ?? "")) })
  }

  return (
    <LabCard
      title={t("title")}
      text={data ? t("text", { n: data.meta.total, rooms: roomsText }) : undefined}
      action={
        canCollect && (
          <Button variant="outline" size="sm" onClick={() => void callNext()} disabled={!queue.length || calling}>
            <Icon name="call-calling" size={24} />
            {t("callNext")}
          </Button>
        )
      }
      className="@container/q"
    >
      <CardState read={src.queue} onRetry={src.retry}>
        {queue.length === 0 ? (
          <p className="flex flex-col items-center gap-1 py-6 text-center">
            <span className="text-sm font-medium">{t("empty")}</span>
            <span className="text-xs text-muted-foreground">{t("emptyText")}</span>
          </p>
        ) : (
          <ul className="flex flex-col">
            {queue.map((o, i) => {
              const stat = o.priority === "stat"
              const wait = minutesSince(o.queued_at, now)
              return (
                <li key={o.no} className="flex items-start gap-3 border-b py-3 last:border-b-0 @lg/q:items-center">
                  <span
                    className={cn(
                      "flex h-9 w-13 shrink-0 items-center justify-center rounded-lg text-sm font-medium tabular-nums",
                      stat ? "bg-destructive-soft text-destructive-soft-foreground" : "bg-muted text-foreground"
                    )}
                  >
                    <Latin>{o.ticket}</Latin>
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{name(o.patient)}</span>
                      <PriorityChip priority={o.priority} statOnly />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      <bdi>{lineOf(o)}</bdi>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      {o.tubes.map((x) => (
                        <TubeLabel key={x.no} tube={x.type} gap="gap-1" />
                      ))}
                    </span>
                    <span className={cn("text-xs @lg/q:hidden", stat ? "text-destructive" : "text-muted-foreground")}>{tw("collect", { n: wait, sex: o.patient.sex })}</span>
                  </div>
                  <div className="hidden w-20 shrink-0 flex-col @lg/q:flex">
                    <span className="text-xs text-muted-foreground">{t("waiting")}</span>
                    <span className={cn("text-sm font-medium tabular-nums", stat ? "text-destructive" : "text-foreground")}>{t("mins", { n: wait })}</span>
                  </div>
                  {canCollect && (
                    <Button size="sm" variant={i === 0 ? "default" : "outline"} onClick={() => onCollect(o)}>
                      {t("collect")}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardState>
    </LabCard>
  )
}

/* ------------------------------------------------------------------ tracker */

const STATE_TONE: Record<Exclude<ApiTubeState, "pending">, StatusTone> = {
  collected: "warning",
  received: "neutral",
  analyzer: "info",
  resulted: "success",
  rejected: "destructive",
}

const stateOf = (x: ApiTrackedTube) => (x.state === "pending" ? "collected" : x.state)

function TrackerCard({ src }: { src: SamplesSource }) {
  const t = useTranslations("labs.samples.tracker")
  const { b, ar } = useLabText()
  const name = useName()
  const canReceive = useHolds("lab.samples.receive")
  const [scanning, setScanning] = React.useState(false)
  const data = src.tracker.data
  const rows = data?.data ?? []
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  const time = (at: string | null) => (at ? riyadhTime(at) : "—")

  return (
    <LabCard
      title={t("title")}
      text={data ? t("text", data.counts) : undefined}
      flow="lb-tracker"
      action={
        canReceive && (
          <Button data-flow="lb-scan" variant="outline" size="sm" onClick={() => setScanning(true)}>
            <Icon name="scan-barcode" size={24} />
            {t("scan")}
          </Button>
        )
      }
      className="@container/tr"
    >
      <CardState read={src.tracker} onRetry={src.retry} rows={4}>
        {rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border @2xl/tr:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[132px]" />
                  <col />
                  <col className="w-[116px]" />
                  <col className="w-[76px]" />
                  <col className="w-[76px]" />
                  <col className="w-[128px]" />
                </colgroup>
                <thead className="bg-muted">
                  <tr>
                    {(["barcode", "patient", "tube", "collected", "received", "status"] as const).map((k) => (
                      <th key={k} className={th}>
                        {t(`col.${k}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.barcode} className="border-t">
                      <td className={cn(td, "text-xs font-medium")}>
                        <Latin>{x.barcode}</Latin>
                      </td>
                      <td className={td}>{name(x.patient)}</td>
                      <td className={td}>
                        <TubeLabel tube={x.tube} />
                      </td>
                      <td className={cn(td, "tabular-nums")}>{time(x.collected_at)}</td>
                      <td className={cn(td, "tabular-nums", !x.received_at && "text-muted-foreground")}>{time(x.received_at)}</td>
                      <td className={td}>
                        <StatusBadge tone={STATE_TONE[stateOf(x)]}>{t(`state.${stateOf(x)}`)}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @2xl/tr:hidden">
              {rows.slice(0, 5).map((x) => {
                const code = <Latin>{x.barcode}</Latin>
                const at = time(x.collected_at)
                return (
                  <li key={x.barcode} className="flex items-center gap-2.5 border-b py-2.5 last:border-b-0">
                    <TubeDot tube={x.tube} size={14} />
                    <span className="sr-only">{b(TUBES[x.tube].name)}</span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium text-foreground">{name(x.patient)}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {ar ? (
                          <>
                            {at} · {code}
                          </>
                        ) : (
                          <>
                            {code} · {at}
                          </>
                        )}
                      </span>
                    </div>
                    <StatusBadge tone={STATE_TONE[stateOf(x)]}>{t(`state.${stateOf(x)}`)}</StatusBadge>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </CardState>
      {scanning && <ReceiveLive onOpenChange={setScanning} onChanged={src.refresh} />}
    </LabCard>
  )
}

/* ------------------------------------------------------------------ rejected */

function RejectedCard({ src }: { src: SamplesSource }) {
  const t = useTranslations("labs.samples.rejected")
  const { b, t: tl } = useLabText()
  const name = useName()
  const data = src.rejected.data
  const outcome = (r: ApiRejection): { tone: StatusTone; text: string } =>
    r.outcome === "none" ? { tone: "neutral", text: t("none") } : r.outcome === "done" && r.done_at ? { tone: "success", text: t("done", { time: riyadhTime(r.done_at) }) } : { tone: "warning", text: t("recollecting") }
  // Latin "2.1%" isolated so the percent sign stays after the number in Arabic.
  const pct = `\u2066${data?.share_pct ?? 0}%\u2069`

  return (
    <LabCard title={t("title")} text={data ? <bdi>{t("text", { n: data.meta.total, pct })}</bdi> : undefined}>
      <CardState read={src.rejected} onRetry={src.retry}>
        {!data || data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {data.data.map((x) => {
              const o = outcome(x)
              return (
                <li key={x.id} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{name(x.patient)}</span>
                    <StatusBadge tone={o.tone}>{o.text}</StatusBadge>
                  </div>
                  <span className="text-xs text-muted-foreground">{t("line", { reason: tl(`reject.${reasonKey(x.reason)}`), tube: b(TUBES[x.tube].the) })}</span>
                </li>
              )
            })}
          </ul>
        )}
      </CardState>
    </LabCard>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Lab · Samples on the real API: actions Print labels (switched off until the label printer is connected, D49) and Collect next (opens
 * Collect sample for the head of the queue). The queue, samples today and rejected today come from three reads kept current every
 * 15 seconds; the tube guide is fixed reference text.
 */
export function SamplesLive() {
  const t = useTranslations("labs.samples")
  const src = useSamples()
  const canCollect = useHolds("lab.samples.collect")
  const canPrint = useHolds("lab.labels.print")
  const [collecting, setCollecting] = React.useState<ApiQueueOrder | null>(null)
  const queue = src.queue.data?.data ?? []
  const waiting = src.queue.data?.meta.total

  return (
    <LabFrame
      counts={waiting === undefined ? undefined : { samples: waiting }}
      actions={
        <>
          {canPrint && (
            <UnavailableTip>
              <Button variant="outline" disabled>
                <Icon name="printer" size={24} />
                {t("printLabels")}
              </Button>
            </UnavailableTip>
          )}
          {canCollect && (
            <Button onClick={() => queue[0] && setCollecting(queue[0])} disabled={!queue.length}>
              <Icon name="drop" size={24} />
              {t("collectNext")}
            </Button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <QueueCard src={src} onCollect={setCollecting} />
          <TrackerCard src={src} />
        </div>
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-1">
          <RejectedCard src={src} />
          <TubeGuide />
        </div>
      </div>
      {collecting && <CollectLive order={collecting} onOpenChange={(o) => !o && setCollecting(null)} onCollected={() => src.refresh()} />}
    </LabFrame>
  )
}

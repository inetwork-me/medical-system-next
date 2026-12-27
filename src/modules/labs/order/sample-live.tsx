"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { printOrderLabels, type ApiOrderEvent, type ApiOrderPage, type ApiOrderPageTube } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Barcode } from "@/components/ds/barcode"
import { Icon } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { TUBES } from "../data"
import { Latin } from "../parts"
import { reasonKey } from "../reject-live"
import { LabCard } from "../samples"
import { useLabText } from "../text"
import { riyadhTime, useHolds } from "../worklist-source"
import { rejectTubeOf, shownTubeState, type ShownTubeState } from "./live"
import { HeaderLive } from "./results-live"
import { OrderSideLive } from "./side-live"
import { useName } from "./use-live"

const TONE: Record<ShownTubeState, StatusTone> = {
  pending: "neutral",
  collected: "warning",
  received: "neutral",
  analyzer: "info",
  resulted: "success",
  rejected: "destructive",
}

/** Print labels, for who holds the right on an order in reach. The printer is not connected: the message says so, it never says printed. */
export function usePrintLabels(o: ApiOrderPage | null) {
  const t = useTranslations("labs.sample")
  const tav = useTranslations("common.availability")
  const holds = useHolds("lab.labels.print")
  const [busy, setBusy] = React.useState(false)
  if (!o || !holds || !o.in_reach) return null
  const print = async () => {
    if (busy) return
    setBusy(true)
    try {
      const { data } = await printOrderLabels(o.no)
      toast.warning(t("printLabels"), { description: t("labelsWaiting", { n: data.labels, note: tav("thirdParty") }) })
    } catch {
      toast.error(t("printFailed"), { description: t("printFailedText"), retry: () => void print() })
    } finally {
      setBusy(false)
    }
  }
  return { print: () => void print(), busy }
}

export type PrintLabels = ReturnType<typeof usePrintLabels>

/** Reject sample and Print labels, for who holds the right. */
export function SampleActionsLive({ order: o, print, onReject }: { order: ApiOrderPage; print: PrintLabels; onReject: () => void }) {
  const t = useTranslations("labs.sample")
  const tr = useTranslations("labs.order")
  const mayReject = useHolds("lab.samples.reject")
  return (
    <>
      {mayReject && o.in_session_branch && rejectTubeOf(o) && (
        <Button variant="outline" onClick={onReject}>
          <Icon name="close-circle" size={24} />
          {tr("reject")}
        </Button>
      )}
      {print && (
        <Button onClick={print.print} disabled={print.busy}>
          <Icon name="printer" size={24} />
          {t("printLabels")}
        </Button>
      )}
    </>
  )
}

/** Lab order page · Sample on the real API: the header, the tubes with their labels, the chain of custody and the side column. */
export function OrderSampleLive({ order: o, print }: { order: ApiOrderPage; print: PrintLabels }) {
  return (
    <>
      <HeaderLive order={o} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="@container/sd flex min-w-0 flex-col gap-4 md:gap-6">
          <TubesCard order={o} print={print} />
          <CustodyCard order={o} />
        </div>
        <OrderSideLive order={o} />
      </div>
    </>
  )
}

function TubesCard({ order: o, print }: { order: ApiOrderPage; print: PrintLabels }) {
  const t = useTranslations("labs.sample")
  const { b, ar, list } = useLabText()
  const nameOf = useName()
  const first = o.tubes.filter((x) => x.collected_at).sort((a, z) => Date.parse(a.collected_at!) - Date.parse(z.collected_at!))[0]

  /** Test names in a list: lower-case words, abbreviations kept. */
  const testName = (code: string) => {
    const x = o.tests.find((v) => v.code === code)
    if (!x) return code
    const n = nameOf(x)
    return ar || /[A-Z].*[A-Z0-9]/.test(n) ? n : n.toLowerCase()
  }

  return (
    <LabCard
      title={t("tubes")}
      text={
        first
          ? t("tubesText", { n: o.tubes.length, time: riyadhTime(first.collected_at!), by: first.collected_by ? nameOf(first.collected_by) : "—" })
          : t("tubesTextNone", { n: o.tubes.length })
      }
      action={
        print && (
          <Button variant="outline" size="sm" onClick={print.print} disabled={print.busy}>
            <Icon name="printer" size={24} />
            {t("printLabels")}
          </Button>
        )
      }
    >
      <ul className="grid grid-cols-1 gap-3 @2xl/sd:grid-cols-3">
        {o.tubes.map((x) => {
          const tests = list(x.tests.map(testName))
          const state = shownTubeState(o, x)
          return (
            <li key={x.no} className={cn("flex flex-col gap-2.5 rounded-xl border bg-card p-3.5", state === "rejected" && "opacity-70")}>
              <div className="flex items-center gap-2">
                <span aria-hidden className="size-4 shrink-0 rounded-full border border-border" style={{ backgroundColor: TUBES[x.type].hex }} />
                <span className="text-sm font-medium text-foreground">{b(TUBES[x.type].full)}</span>
              </div>
              <div className="flex flex-col items-center gap-1 rounded-lg bg-muted p-2.5" role="img" aria-label={t("barcodeLabel", { code: x.barcode })}>
                <Barcode value={x.barcode} />
                <Latin className="text-xs font-medium text-foreground">{x.barcode}</Latin>
              </div>
              <span className="text-xs text-muted-foreground">
                <bdi>{x.volume_ml && x.type !== "bottle" ? t("volume", { ml: x.volume_ml, tests }) : tests}</bdi>
              </span>
              <TubeState tube={x} state={state} />
            </li>
          )
        })}
      </ul>
    </LabCard>
  )
}

function TubeState({ tube: x, state }: { tube: ApiOrderPageTube; state: ShownTubeState }) {
  const t = useTranslations("labs.sample")
  const tl = useTranslations("labs")
  const tav = useTranslations("common.availability")
  const text = () => {
    if (state === "analyzer") return tl("order.pending.analyzer")
    if (state === "resulted") return x.rack ? t("state.resultedRack", { rack: x.rack }) : t("state.resulted")
    if (state === "rejected" && x.reject_reason) return t("state.rejected", { reason: tl(`reject.${reasonKey(x.reject_reason)}`).toLowerCase() })
    return state === "rejected" ? t("event.rejected") : t(`state.${state}`)
  }
  return (
    <>
      <StatusBadge tone={TONE[state]}>
        <bdi>{text()}</bdi>
      </StatusBadge>
      {/* The analyzer is an outside device: nothing reads from it yet (D189). */}
      {state === "analyzer" && <span className="text-xs text-muted-foreground">{tav("thirdParty")}</span>}
    </>
  )
}

function CustodyCard({ order: o }: { order: ApiOrderPage }) {
  const t = useTranslations("labs.sample")
  const nameOf = useName()
  const detail = (e: ApiOrderEvent) => {
    const parts = e.kind === "ordered" ? [o.doctor && nameOf(o.doctor), o.clinic && nameOf(o.clinic)] : [e.by && nameOf(e.by), e.note && t(`note.${e.note}`)]
    return parts.filter(Boolean).join(" · ")
  }
  return (
    <LabCard title={t("custody")} text={t("custodyText")}>
      <ol className="flex flex-col gap-4">
        {o.events.map((e, i) => {
          const text = detail(e)
          return (
            <li key={`${e.kind}-${e.at}-${i}`} className="flex items-start gap-3">
              <span className="w-10 shrink-0 pt-0.5 text-xs font-medium text-muted-foreground tabular-nums">{riyadhTime(e.at)}</span>
              <span className={cn("mt-1 size-3 shrink-0 rounded-full", e.kind === "rejected" ? "bg-destructive" : i === o.events.length - 1 ? "bg-primary" : "bg-success")} aria-hidden />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{t(`event.${e.kind}`)}</span>
                {text && (
                  <span className="text-xs text-muted-foreground">
                    <bdi>{text}</bdi>
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </LabCard>
  )
}

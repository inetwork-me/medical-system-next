"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { ATTENTION, MODALITY, PREP_GUIDE, SCANNERS, SCANNER_TODAY, minsBetween, scannerOf, timeOf } from "./data"
import { StartScanDialog } from "./dialogs/start-scan"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF } from "./href"
import { examHref } from "./href"
import { isActive, scanQueue } from "./machine"
import { ImgCard, ImgChip, Latin, PriorityChip, ScannerBadge, ltrRun } from "./parts"
import { imgCan } from "./roles"
import { useImagingOrders } from "./store"
import { useImgText } from "./text"
import type { ImagingOrder } from "./types"

/**
 * Imaging · Scanners: Scan queue (checked-in patients by ticket, STAT first: prep tags, waiting time, Start scan;
 * Call next), Scanners today (who's on each scanner, model, start / end, status; Book maintenance), Needs attention
 * (rescans and today's issues) and the Prep guide. Actions: Print list · Scan next.
 */
export function Scanners() {
  const t = useTranslations("imaging.scanners")
  const orders = useImagingOrders()
  const tn = useTranslations("shell.nav")
  const queue = scanQueue(orders)
  const [starting, setStarting] = React.useState<string | null>(null)
  const print = () => toast.success(t("printed"), { description: t("printedText", { n: queue.length }) })
  return (
    <ImagingFrame
      actions={
        <>
          <Button data-flow="im-sc-print" variant="outline" onClick={print}>
            <Icon name="printer" size={24} />
            {t("print")}
          </Button>
          {imgCan("scan") && (
            <Button data-flow="im-scan-next" onClick={() => queue[0] && setStarting(queue[0].id)} disabled={!queue.length}>
              <Icon name="scan" size={24} />
              {t("scanNext")}
            </Button>
          )}
        </>
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <ScanQueue queue={queue} onStart={setStarting} />
          <ScannersToday />
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <NeedsAttention orders={orders} />
          <PrepGuide />
        </div>
      </div>
      {starting && <StartScanDialog orderId={starting} onOpenChange={(o) => !o && setStarting(null)} />}
    </ImagingFrame>
  )
}

function ScanQueue({ queue, onStart }: { queue: ImagingOrder[]; onStart: (id: string) => void }) {
  const t = useTranslations("imaging.scanners")
  const { b, examName, modality } = useImgText()
  const types = [...new Set(queue.flatMap((o) => o.exams.filter((e) => e.status === "checked_in" || e.status === "rescan").map((e) => b(MODALITY[e.modality].short))))]
  const callNext = () => {
    const o = queue[0]
    if (!o) return
    const e = o.exams.find((x) => x.status === "checked_in" || x.status === "rescan")!
    toast.success(t("called"), { description: <bdi>{t("calledText", { ticket: ltrRun(o.ticket ?? ""), name: b(o.patient.name), room: b(scannerOf(e.scannerId)?.room ?? MODALITY[e.modality].name) })}</bdi> })
  }
  return (
    <ImgCard
      flow="im-queue"
      title={t("queue")}
      text={queue.length ? t("queueText", { n: queue.length, types: types.join(" · ") }) : t("queueEmpty")}
      action={
        imgCan("scan") && (
          <Button data-flow="im-call-next" variant="outline" size="sm" onClick={callNext} disabled={!queue.length}>
            <Icon name="notification" size={20} />
            {t("callNext")}
          </Button>
        )
      }
    >
      {queue.length === 0 ? (
        <EmptyState icon="scan" title={t("queueNone")} description={t("queueNoneText")} className="py-8" />
      ) : (
        <ul className="flex flex-col">
          {queue.map((o, i) => {
            const ex = o.exams.filter((e) => e.status === "checked_in" || e.status === "rescan")
            const wait = minsBetween(o.queuedAt!)
            const rescan = ex.find((e) => e.rescan)
            return (
              <li key={o.id} className="flex flex-wrap items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg bg-accent text-sm font-semibold text-primary tabular-nums">
                  <Latin>{o.ticket}</Latin>
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Link href={examHref(o.id)} className="rounded-sm text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {b(o.patient.name)}
                    </Link>
                    <PriorityChip priority={o.priority} statOnly />
                  </span>
                  <span className="text-xs text-muted-foreground">
                    <bdi>
                      {ex.map(examName).join(" · ")}
                      {rescan ? ` · ${t("rescanLine")}` : ""} · <Latin>{o.id}</Latin>
                    </bdi>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {[...new Set(ex.map((e) => e.modality))].map((m) => (
                      <ImgChip key={m} tone="info">
                        {modality(m)}
                      </ImgChip>
                    ))}
                    {(o.prep ?? []).map((p) => (
                      <ImgChip key={p.en}>{b(p)}</ImgChip>
                    ))}
                  </span>
                </div>
                <span className={cn("text-xs font-medium tabular-nums", wait >= 15 ? "text-destructive" : "text-muted-foreground")}>{t("waiting", { n: wait })}</span>
                {imgCan("scan") && (
                  <Button data-flow={i === 0 ? "im-q-start" : undefined} size="sm" variant={i === 0 ? "default" : "outline"} onClick={() => onStart(o.id)}>
                    {t("start")}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </ImgCard>
  )
}

function ScannersToday() {
  const t = useTranslations("imaging.scanners")
  const { b } = useImgText()
  const rows = SCANNERS.filter((s) => !s.partner)
  const inUse = rows.filter((s) => s.status === "busy" || s.status === "cleaning").length
  const down = rows.filter((s) => s.status === "down").length
  const book = () => toast.success(t("booked"), { description: <bdi>{t("bookedText", { scanner: ltrRun(rows.find((s) => s.status === "down")?.id ?? rows[0].id) })}</bdi> })
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <ImgCard
      flow="im-sc-today"
      title={t("today")}
      text={t("todayText", { n: rows.length, used: inUse, down })}
      action={
        imgCan("scan") && (
          <Button data-flow="im-sc-book" variant="outline" size="sm" onClick={book}>
            <Icon name="calendar-add" size={20} />
            {t("book")}
          </Button>
        )
      }
      className="@container/sc"
    >
      <div className="hidden overflow-hidden rounded-lg border @2xl/sc:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[16%]" />
            <col />
            <col className="w-[20%]" />
            <col className="w-[11%]" />
            <col className="w-[11%]" />
            <col className="w-[15%]" />
          </colgroup>
          <thead className="bg-muted">
            <tr>
              {(["scanner", "patient", "model", "started", "ends", "status"] as const).map((k) => (
                <th key={k} className={th}>
                  {t(`col.${k}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const now = SCANNER_TODAY[s.id] ?? {}
              return (
                <tr key={s.id} className="border-t">
                  <td className={cn(td, "font-medium")}>
                    <Latin>{s.id}</Latin>
                  </td>
                  <td className={cn(td, "truncate")}>{now.patient ? b(now.patient) : <span className="text-muted-foreground">—</span>}</td>
                  <td className={cn(td, "truncate text-muted-foreground")}>
                    <Latin>{s.model}</Latin>
                  </td>
                  <td className={cn(td, "text-muted-foreground tabular-nums")}>{now.started ? timeOf(now.started) : "—"}</td>
                  <td className={cn(td, "text-muted-foreground tabular-nums")}>{now.ends && s.status === "busy" ? timeOf(now.ends) : "—"}</td>
                  <td className={td}>
                    <ScannerBadge status={s.status} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col @2xl/sc:hidden">
        {rows.map((s) => {
          const now = SCANNER_TODAY[s.id] ?? {}
          return (
            <li key={s.id} className="flex items-center gap-3 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">
                  <bdi>
                    <Latin>{s.id}</Latin> · <Latin>{s.model}</Latin>
                  </bdi>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{now.patient ? `${b(now.patient)}${now.started ? ` · ${timeOf(now.started)}` : ""}` : "—"}</bdi>
                </span>
              </div>
              <ScannerBadge status={s.status} />
            </li>
          )
        })}
      </ul>
    </ImgCard>
  )
}

function NeedsAttention({ orders }: { orders: ImagingOrder[] }) {
  const t = useTranslations("imaging.scanners")
  const tr = useTranslations("imaging.reasonShort")
  const { b, examName } = useImgText()
  const rescans = orders.flatMap((o) => o.exams.filter((e) => isActive(e) && e.status === "rescan" && e.rescan).map((e) => ({ o, e })))
  const n = rescans.length + ATTENTION.length
  return (
    <ImgCard title={t("attention")} text={t("attentionText", { n })} className="h-full">
      <ul className="flex flex-col">
        {rescans.map(({ o, e }) => (
          <li key={e.id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-destructive-soft text-destructive-soft-foreground">
              <Icon name="refresh" size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Link href={examHref(o.id)} className="truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                {b(o.patient.name)}
              </Link>
              <span className="truncate text-xs text-muted-foreground">
                <bdi>{`${tr(e.rescan!.reason)} · ${examName(e).toLowerCase()}`}</bdi>
              </span>
            </div>
            <ImgChip tone="destructive">{t("rescanning")}</ImgChip>
          </li>
        ))}
        {ATTENTION.map((a) => (
          <li key={a.name.en} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning-soft-foreground">
              <Icon name="warning-2" size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm font-medium">{b(a.name)}</span>
              <span className="truncate text-xs text-muted-foreground">{b(a.what)}</span>
            </div>
            <ImgChip tone={a.tone}>
              <bdi>{b(a.outcome)}</bdi>
            </ImgChip>
          </li>
        ))}
      </ul>
    </ImgCard>
  )
}

function PrepGuide() {
  const t = useTranslations("imaging.scanners")
  const { b } = useImgText()
  return (
    <ImgCard title={t("prep")} text={t("prepText")}>
      <ol className="flex flex-col gap-3">
        {PREP_GUIDE.map((p, i) => (
          <li key={p.what.en} className="flex items-start gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground tabular-nums">{i + 1}</span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">{b(p.what)}</span>
              <span className="text-xs text-muted-foreground">{b(p.how)}</span>
            </div>
          </li>
        ))}
      </ol>
    </ImgCard>
  )
}

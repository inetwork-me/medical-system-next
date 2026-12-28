"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, callInAppointment, finishAppointment, getBillingInvoice, undoAppointment, type ApiInvoice, type ApiWaitingCard, type ApiWaitingColumn } from "@/lib/api"
import { can, holdsPermission } from "@/lib/permissions"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { riyadhNow } from "../calendar/data"
import { useCalOverlay } from "../calendar/overlays"
import { AppointmentsFrame } from "../frame"
import { ExportListDialog } from "../list/export-dialog"
import { ListKpis } from "../list/live-list"
import { ListOverlayData } from "../list/overlay-data"
import { minutesSince } from "./timer"
import { useWaitingRoom } from "./use-waiting-room"

/** The Billing payment dialog, loaded when Collect is pressed. */
const RecordPaymentLive = dynamic(() => import("@/modules/billing/payment-live").then((m) => m.RecordPaymentLive), { ssr: false })

const COLS: ApiWaitingColumn[] = ["expected", "waiting", "withDoctor", "done"]
const TONE: Record<ApiWaitingColumn, StatusTone> = { expected: "neutral", waiting: "warning", withDoctor: "info", done: "success" }
/** Waits over this get the red timer (design: 18 min). */
const LONG_WAIT = 15
const DONE_FIRST = 3

/**
 * Appointments · Waiting room (1440 / 768 / 390) on the API. xl: KPIs + four columns — Expected · next hour (Check in), Waiting
 * (timer, Call in), With doctor (timer, Finish), Done · to pay (Collect). Below xl: the four columns become a segmented switch
 * (Waiting first) with today's average / longest wait under the cards. One read brings everything; it repeats every 30 seconds, and
 * the timers follow the server's clock.
 */
export function LiveWaitingRoom() {
  const t = useTranslations("appointments.waiting")
  const tl = useTranslations("appointments.list")
  const ta = useTranslations("common.actions")
  const dates = useDates()
  const [tab, setTab] = React.useState<ApiWaitingColumn>("waiting")
  const [allDone, setAllDone] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  const [paying, setPaying] = React.useState<ApiInvoice | null>(null)
  const { board, failed, now, loadingAll, reload } = useWaitingRoom(allDone)
  const meta = board?.meta
  const minute = Math.floor(now / 60_000)
  const clock = React.useMemo(() => riyadhNow(new Date(minute * 60_000)), [minute])

  const cards = (c: ApiWaitingColumn) =>
    board ? (
      <Cards
        col={c}
        items={board.data[c]}
        total={board.meta.counts[c]}
        now={now}
        all={allDone}
        loadingAll={loadingAll}
        onAll={() => setAllDone((v) => !v)}
        onPay={setPaying}
        onChanged={reload}
      />
    ) : failed ? null : (
      <div className="flex flex-col gap-2.5 max-xl:gap-4" aria-busy="true">
        {Array.from({ length: 3 }, (_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    )

  return (
    <ListOverlayData rows={board} reload={reload} clock={meta ? clock : undefined}>
      <AppointmentsFrame api onExport={() => setExporting(true)} counts={meta ? { calendar: meta.kpis.today, list: meta.kpis.today, waiting: meta.kpis.waiting } : undefined}>
        {/* Tablet / mobile design: no KPIs here, the switch comes first */}
        {(meta || !failed) && <ListKpis kpis={meta?.kpis} weekday={meta ? dates.weekdayLong(meta.date) : ""} className="md:hidden xl:grid" />}
        {failed && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-sm font-medium">{tl("loadFailed")}</p>
              <p className="text-xs text-muted-foreground">{tl("loadFailedText")}</p>
            </div>
            <Button variant="outline" onClick={reload}>
              {ta("tryAgain")}
            </Button>
          </div>
        )}
        <div className="hidden items-start gap-4 xl:grid xl:grid-cols-4">
          {COLS.map((c) => (
            <section key={c} data-flow={`ap-w-col-${c}`} aria-label={t(`columns.${c}`)} className="flex flex-col gap-2.5 rounded-xl bg-muted p-3">
              <header className="flex items-center gap-2">
                <h2 className="min-w-0 flex-1 text-sm font-medium">{t(`columns.${c}`)}</h2>
                {meta && <StatusBadge tone={TONE[c]}>{meta.counts[c]}</StatusBadge>}
              </header>
              {cards(c)}
            </section>
          ))}
        </div>

        <div className="flex flex-col gap-4 xl:hidden">
          <div role="tablist" aria-label={t("label")} className="flex gap-0.5 rounded-lg bg-muted p-[3px]">
            {COLS.map((c) => (
              <button
                key={c}
                type="button"
                data-flow={`ap-w-tab-${c}`}
                role="tab"
                aria-selected={tab === c}
                onClick={() => setTab(c)}
                className={cn(
                  "flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  tab === c && "bg-card text-foreground shadow-xs"
                )}
              >
                <span className="truncate">{t(`tabs.${c}`)}</span>
                {meta && <span className="text-muted-foreground tabular-nums">{meta.counts[c]}</span>}
              </button>
            ))}
          </div>
          <div role="tabpanel" data-flow={`ap-w-col-${tab}`} aria-label={t(`columns.${tab}`)} className="flex flex-col gap-4">
            {cards(tab)}
          </div>
          {meta && <p className="text-xs text-muted-foreground">{t("summary", { avg: meta.kpis.average_wait_minutes ?? "—", max: meta.longest_wait_minutes ?? "—" })}</p>}
        </div>

        {exporting && <ExportListDialog open={exporting} onOpenChange={setExporting} chip="all" place={null} count={meta?.total ?? 0} day={meta?.date ?? ""} />}
        {paying && (
          <RecordPaymentLive
            inv={paying}
            madaNote
            onOpenChange={(open) => {
              if (open) return
              setPaying(null)
              reload()
            }}
            onSaved={() => undefined}
          />
        )}
      </AppointmentsFrame>
    </ListOverlayData>
  )
}

type CardProps = { col: ApiWaitingColumn; now: number; onPay: (inv: ApiInvoice) => void; onChanged: () => void }

function Cards({ items, total, all, loadingAll, onAll, ...card }: CardProps & { items: ApiWaitingCard[]; total: number; all: boolean; loadingAll: boolean; onAll: () => void }) {
  const t = useTranslations("appointments.waiting")
  if (!items.length) return <EmptyState icon="people" title={t("empty")} className="rounded-xl border border-dashed bg-card py-8" />
  const shown = card.col === "done" && !all ? items.slice(0, DONE_FIRST) : items
  return (
    <>
      <ul className="flex flex-col gap-2.5 max-xl:gap-4">
        {shown.map((a) => (
          <Card key={`${a.id}-${a.version}`} a={a} {...card} />
        ))}
      </ul>
      {card.col === "done" && total > DONE_FIRST && (
        <Button variant="outline" size="sm" className="self-center" onClick={onAll} loading={loadingAll}>
          {all ? t("showLess") : t("showAll", { count: total })}
        </Button>
      )}
    </>
  )
}

function Card({ col, a, now, onPay, onChanged }: CardProps & { a: ApiWaitingCard }) {
  const t = useTranslations("appointments")
  const tw = useTranslations("appointments.waiting")
  const locale = useLocale()
  const overlay = useCalOverlay()
  const [busy, setBusy] = React.useState(false)
  const pick = (n: { name_en: string; name_ar: string } | null) => (n ? (locale === "ar" ? n.name_ar || n.name_en : n.name_en) : "—")
  const name = pick(a.patient)
  const doctor = pick(a.doctor)
  const mins = col === "waiting" ? minutesSince(a.arrived_at, now) : col === "withDoctor" ? minutesSince(a.called_in_at, now) : undefined
  const long = col === "waiting" && mins !== undefined && mins > LONG_WAIT
  const editable = can("appointments", "edit")

  /** Call in and Finish change the status at once; the toast offers Undo, which puts the patient back with the wait they had. */
  const move = async (run: () => Promise<unknown>, title: string, description: string) => {
    if (busy) return
    setBusy(true)
    try {
      await run()
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && (e.status === 409 || e.code === "status_not_allowed")) {
        onChanged()
        toast.warning(t("list.actionStale"))
      } else if (e instanceof ApiError && e.reason === "physio_session") toast.warning(t("list.physioSession"))
      else toast.error(t("list.actionFailed"), { description: t("list.actionFailedText"), retry: () => void move(run, title, description) })
      return
    }
    setBusy(false)
    onChanged()
    toast.success(title, {
      description,
      action: {
        label: t("list.toast.undo"),
        onClick: () => {
          undoAppointment(a.id).then(onChanged, () => {
            onChanged()
            toast.warning(t("list.undoFailed"), { description: t("list.undoFailedText") })
          })
        },
      },
    })
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => overlay.open("details", a)} className="min-w-0 flex-1 cursor-pointer truncate text-start text-sm font-medium hover:underline">
          {name}
        </button>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">{a.start}</span>
      </div>
      <span className="truncate text-xs text-muted-foreground">
        {doctor} · {pick(a.clinic)}
      </span>
      <div className="flex items-center gap-2">
        {mins !== undefined && (
          <span
            aria-label={col === "waiting" ? tw("waitedLabel", { n: mins }) : tw("withLabel", { n: mins })}
            className={cn(
              "inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-medium tabular-nums",
              long ? "bg-destructive-soft text-destructive-soft-foreground" : "bg-muted text-muted-foreground"
            )}
          >
            <Icon name="clock" size={12} />
            {tw("minutes", { n: mins })}
          </span>
        )}
        <span className="flex-1" />
        {editable && col === "expected" && (
          <Button data-flow="ap-w-checkin" size="sm" onClick={() => overlay.open("checkIn", a)}>
            {tw("checkIn")}
          </Button>
        )}
        {editable && col === "waiting" && (
          <Button data-flow="ap-w-callin" size="sm" disabled={busy} onClick={() => void move(() => callInAppointment(a.id, a.version), t("list.toast.calledIn"), t("list.toast.calledInText", { name, doctor }))}>
            {tw("callIn")}
          </Button>
        )}
        {editable && col === "withDoctor" && (
          <Button
            data-flow="ap-w-finish"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void move(() => finishAppointment(a.id, a.version), t("list.toast.finished"), tw("finishedText", { name }))}
          >
            {tw("finish")}
          </Button>
        )}
        {col === "done" && <Collect no={a.invoice_no} onPay={onPay} onChanged={onChanged} />}
      </div>
    </li>
  )
}

/**
 * Collect takes a payment on the visit's invoice through Billing (D179). It is hidden from who may not take payments, and switched off
 * while the visit has no invoice yet.
 */
function Collect({ no, onPay, onChanged }: { no: string | null; onPay: (inv: ApiInvoice) => void; onChanged: () => void }) {
  const t = useTranslations("appointments.waiting")
  const te = useTranslations("billing.invoices.live")
  const [opening, setOpening] = React.useState(false)
  if (!holdsPermission("billing.payments.create") || !holdsPermission("billing.invoices.view")) return null
  if (!no) {
    return (
      <Unavailable reason="notAvailable" className="items-end">
        <Button data-flow="ap-w-collect" size="sm" variant="outline" disabled>
          {t("collect")}
        </Button>
      </Unavailable>
    )
  }
  const open = () => {
    if (opening) return
    setOpening(true)
    getBillingInvoice(no).then(
      (res) => {
        setOpening(false)
        onPay(res.data)
      },
      (e: unknown) => {
        setOpening(false)
        const gone = e instanceof ApiError && e.status === 404
        if (gone) onChanged()
        toast.error(te("collectFailed"), { description: gone ? te("collectGone") : te("collectFailedText"), retry: open })
      }
    )
  }
  return (
    <Button data-flow="ap-w-collect" size="sm" variant="outline" onClick={open} loading={opening}>
      {t("collect")}
    </Button>
  )
}

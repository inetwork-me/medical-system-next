"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, receiveSampleAnyway, scanSample, type ApiRejectedTube, type ApiScan } from "@/lib/api"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useIsMobile } from "@/hooks/use-media-query"
import { TUBES } from "./data"
import { Latin, ltrRun, PriorityChip, TubeDot } from "./parts"
import { BARCODE_RE, CameraScanner, ScannerBox } from "./receive-dialog"
import { RejectLive } from "./reject-live"
import { useLabText } from "./text"
import { minutesSince, riyadhTime, useHolds } from "./worklist-source"

type RowKind = "received" | "already" | "unknown" | "noted" | "rejected" | "rejectedNoRecollect"

type Row = { id: number; kind: RowKind; code: string; scan?: ApiScan; at?: string }

type Named = { name_en: string | null; name_ar: string | null }

let rowId = 1

/**
 * Overlay · Receive samples on the real API (Samples · "Samples today" → Scan sample; desktop dialog 560, mobile sheet). A USB / keyboard
 * scanner types into a hidden input that stays focused (Enter ends a scan); on mobile the camera reads Code 128 and falls back to the typed
 * field; a typed barcode works on both. Each scan goes to the server, which answers received, already in lab, rejected, not in this branch's
 * orders, or "check this sample" (stability limit, missing collection info). A check pauses scanning until the tube is rejected or received
 * anyway with a note. Done closes with the "samples received" toast; Close keeps everything already received.
 */
export function ReceiveLive({ onOpenChange, onChanged }: { onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  const t = useTranslations("labs.receive")
  const mobile = useIsMobile()
  const { b } = useLabText()
  const canReject = useHolds("lab.samples.reject")
  const [rows, setRows] = React.useState<Row[]>([])
  const [check, setCheck] = React.useState<ApiScan | null>(null)
  const [received, setReceived] = React.useState<{ stat: boolean; patient: Named }[]>([])
  const [typed, setTyped] = React.useState("")
  const [typedErr, setTypedErr] = React.useState(false)
  const [rejecting, setRejecting] = React.useState<ApiScan | null>(null)
  const [camera, setCamera] = React.useState<"on" | "off">("on")
  const scanner = React.useRef<HTMLInputElement>(null)
  // Scans are sent one after the other, in the order they were read.
  const chain = React.useRef<Promise<void>>(Promise.resolve())
  const checkRef = React.useRef(check)
  React.useEffect(() => {
    checkRef.current = check
  })

  const refocus = React.useCallback(
    (force = false) => {
      if (mobile) return
      window.setTimeout(() => {
        const a = document.activeElement
        const idle = !a || a === document.body || (a instanceof HTMLElement && a.getAttribute("role") === "dialog")
        if (force || idle) scanner.current?.focus()
      }, 30)
    },
    [mobile]
  )

  const add = (r: Omit<Row, "id">) => setRows((x) => [{ id: rowId++, ...r }, ...x])
  const gotReceived = (s: ApiScan, kind: "received" | "noted") => {
    add({ kind, code: s.code, scan: s, at: s.at })
    setReceived((r) => [...r, { stat: s.order?.priority === "stat", patient: s.patient ?? { name_en: null, name_ar: null } }])
    onChanged()
  }

  const run = async (code: string): Promise<void> => {
    try {
      const { data: s } = await scanSample(code)
      if (s.result === "received") gotReceived(s, "received")
      else if (s.result === "check") setCheck(s)
      else if (s.result === "already") add({ kind: "already", code: s.code, scan: s, at: s.at })
      else if (s.result === "rejected") add({ kind: s.recollect ? "rejected" : "rejectedNoRecollect", code: s.code, scan: s })
      else add({ kind: "unknown", code })
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        setTypedErr(true)
        return
      }
      toast.error(t("scanFailed"), { description: t("scanFailedText", { code }), retry: () => scan(code) })
    }
  }

  const scan = (raw: string) => {
    const code = raw.trim().toUpperCase()
    if (!code || checkRef.current) return // paused until the check card is resolved
    chain.current = chain.current.then(() => run(code))
  }

  const onScannerKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return
    e.preventDefault()
    scan(e.currentTarget.value)
    e.currentTarget.value = ""
  }

  React.useEffect(() => {
    const id = window.setTimeout(() => refocus(true), 80)
    return () => window.clearTimeout(id)
  }, [refocus])

  const addTyped = () => {
    const v = typed.trim().toUpperCase()
    if (!BARCODE_RE.test(v)) {
      setTypedErr(true)
      return
    }
    setTypedErr(false)
    setTyped("")
    scan(v)
    refocus(true)
  }

  const done = () => {
    onOpenChange(false)
    if (!received.length) return
    const stat = received.find((r) => r.stat)
    toast.success(t("toast"), { description: stat ? t("toastStat", { name: nameOf(b, stat.patient) }) : t("toastText", { n: received.length }) })
  }

  const receiveAnyway = async (note: string): Promise<boolean> => {
    if (!check) return false
    try {
      const { data: s } = await receiveSampleAnyway(check.code, note)
      setCheck(null)
      gotReceived(s, "noted")
      refocus()
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        // Rejected or received by somebody else in the meantime.
        toast.warning(t("noLongerCheck"))
        setCheck(null)
        onChanged()
        refocus()
        return true
      }
      toast.error(t("receiveFailed"), { description: t("receiveFailedText"), retry: () => void receiveAnyway(note) })
      return false
    }
  }

  const afterReject = (res: ApiRejectedTube | null) => {
    const s = rejecting
    setRejecting(null)
    if (res && s) {
      add({ kind: res.new_tube_no !== null ? "rejected" : "rejectedNoRecollect", code: s.code, scan: s })
      setCheck(null)
      onChanged()
    }
    refocus()
  }

  return (
    <>
      <ResponsiveDialog
        open
        onOpenChange={onOpenChange}
        title={t("title")}
        description={t("text")}
        icon="scan-barcode"
        width="sm:max-w-140"
        secondary={
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        }
        primary={
          <Button data-flow="lb-rc-done" onClick={done}>
            {t("done", { n: received.length })}
          </Button>
        }
      >
        <input ref={scanner} aria-label={t("scannerLabel")} className="sr-only" autoComplete="off" onKeyDown={onScannerKey} onBlur={() => refocus()} tabIndex={-1} />

        {mobile && camera === "on" ? (
          <CameraScanner paused={!!check} onCode={scan} onUnavailable={() => setCamera("off")} />
        ) : (
          !mobile && <ScannerBox compact={!!check} paused={!!check} />
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2">
            <Input
              data-flow="lb-rc-code"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value)
                setTypedErr(false)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  addTyped()
                }
              }}
              dir="ltr"
              placeholder="S2611190…"
              aria-label={t("typed")}
              aria-invalid={typedErr || undefined}
              autoComplete="off"
              className="flex-1 tabular-nums rtl:text-right"
            />
            <Button data-flow="lb-rc-add" variant="outline" onClick={addTyped}>
              {t("add")}
            </Button>
          </div>
          {typedErr && <p className="text-xs text-destructive">{t("badFormat")}</p>}
        </div>

        {check && <CheckCard scan={check} canReject={canReject} onReject={() => setRejecting(check)} onReceive={receiveAnyway} />}

        <ScannedList rows={rows} />
      </ResponsiveDialog>

      {rejecting?.order && rejecting.tube && (
        <RejectLive
          orderNo={rejecting.order.no}
          tubeNo={rejecting.tube.no}
          tubeType={rejecting.tube.type}
          barcode={rejecting.code}
          doctor={rejecting.doctor ? nameOf(b, rejecting.doctor) : null}
          onClose={afterReject}
        />
      )}
    </>
  )
}

/** The name to show for a person's two-language name. */
function nameOf(b: (v: { en: string; ar: string }) => string, p: Named | null | undefined): string {
  if (!p) return ""
  return b({ en: p.name_en ?? p.name_ar ?? "", ar: p.name_ar ?? p.name_en ?? "" })
}

/* ------------------------------------------------------------------ check card */

function CheckCard({ scan, canReject, onReject, onReceive }: { scan: ApiScan; canReject: boolean; onReject: () => void; onReceive: (note: string) => Promise<boolean> }) {
  const t = useTranslations("labs.receive")
  const { b } = useLabText()
  const [noting, setNoting] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [noteErr, setNoteErr] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [now] = React.useState(() => Date.now())
  const tube = scan.tube
  const problem = scan.problem
  if (!tube || !scan.order) return null

  const test = scan.test ? b({ en: scan.test.name_en, ar: scan.test.name_ar }) : ""
  const age = problem?.reason === "stability" ? problem.age_min : tube.collected_at ? minutesSince(tube.collected_at, now) : 0
  const h = Math.floor(age / 60)
  const m = age % 60
  const collected = tube.collected_at
    ? t("collectedLine", { time: riyadhTime(tube.collected_at), place: t(`place.${scan.order.place}`), ago: t("ago", { h, m, both: String(h > 0 && m > 0) }) })
    : t("missingTime")
  const why = problem?.reason === "stability" ? t("stability", { analyte: problem.analyte, h: problem.hours }) : t("missingInfo")
  const row = "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0"

  const send = async () => {
    if (!note.trim()) return setNoteErr(true)
    setSaving(true)
    const ok = await onReceive(note.trim())
    if (!ok) setSaving(false)
  }

  return (
    <section role="alert" data-flow="lb-rc-check" className="flex flex-col gap-3 rounded-xl border border-warning bg-warning-soft p-4">
      <div className="flex items-start gap-2 text-warning-soft-foreground">
        <Icon name="warning-2" size={20} className="shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">{t("check")}</span>
          <span className="text-xs">
            <bdi>{t("checkLine", { code: ltrRun(scan.code), patient: nameOf(b, scan.patient), test })}</bdi>
          </span>
        </div>
      </div>
      <dl className="flex flex-col rounded-lg bg-card p-3">
        <div className={row}>
          <dt className="text-xs text-muted-foreground">{t("tube")}</dt>
          <dd className="flex items-center gap-2 text-sm text-foreground">
            <TubeDot tube={tube.type} />
            {b(TUBES[tube.type].full)}
          </dd>
        </div>
        <div className={row}>
          <dt className="text-xs text-muted-foreground">{t("collected")}</dt>
          <dd className={cn("text-sm tabular-nums", problem?.reason === "stability" || !tube.collected_at ? "text-destructive" : "text-foreground")}>
            <bdi>{collected}</bdi>
          </dd>
        </div>
        <div className={row}>
          <dt className="text-xs text-muted-foreground">{t("why")}</dt>
          <dd className="text-sm text-foreground">{why}</dd>
        </div>
      </dl>

      {noting ? (
        <div className="flex flex-col gap-2">
          <Field label={t("note")} required error={noteErr ? t("noteRequired") : undefined}>
            {(p) => (
              <Textarea
                {...p}
                data-flow="lb-rc-note"
                autoFocus
                rows={2}
                maxLength={500}
                value={note}
                placeholder={t("notePlaceholder")}
                onChange={(e) => {
                  setNote(e.target.value)
                  setNoteErr(false)
                }}
                className="bg-card"
              />
            )}
          </Field>
          <ButtonGroup stack="sm" end>
            <Button variant="outline" className="bg-card" onClick={() => setNoting(false)} disabled={saving}>
              {t("cancelNote")}
            </Button>
            <Button data-flow="lb-rc-noted" onClick={() => void send()} disabled={saving}>
              {t("receiveWithNote")}
            </Button>
          </ButtonGroup>
        </div>
      ) : (
        <ButtonGroup stack="sm" end>
          <Button data-flow="lb-rc-anyway" variant="outline" className="bg-card" onClick={() => setNoting(true)}>
            {t("receiveAnyway")}
          </Button>
          {canReject && (
            <Button variant="destructive" onClick={onReject}>
              <Icon name="close-circle" size={24} />
              {t("reject")}
            </Button>
          )}
        </ButtonGroup>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ scanned now */

const ROW_TONE: Record<RowKind, StatusTone> = {
  received: "success",
  noted: "warning",
  already: "neutral",
  unknown: "destructive",
  rejected: "destructive",
  rejectedNoRecollect: "destructive",
}
const ROW_TEXT: Record<RowKind, string> = {
  received: "text-success",
  noted: "text-warning-soft-foreground",
  already: "text-muted-foreground",
  unknown: "text-destructive",
  rejected: "text-destructive",
  rejectedNoRecollect: "text-destructive",
}

function ScannedList({ rows }: { rows: Row[] }) {
  const t = useTranslations("labs.receive")
  const { b } = useLabText()
  if (!rows.length) return null
  const label = (r: Row) =>
    r.kind === "received"
      ? t("received", { time: riyadhTime(r.at!) })
      : r.kind === "noted"
        ? t("noted", { time: riyadhTime(r.at!) })
        : r.kind === "already"
          ? t("already", { time: r.at ? riyadhTime(r.at) : "—" })
          : r.kind === "unknown"
            ? t("unknown")
            : r.kind === "rejected"
              ? t("rejected")
              : t("rejectedNoRecollect")
  return (
    <section data-flow="lb-rc-list" className="flex flex-col gap-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-medium text-foreground">{t("scanned")}</h3>
        <span className="text-xs text-muted-foreground">{t("count", { n: rows.length })}</span>
      </div>
      <ul className="flex flex-col overflow-hidden rounded-lg border">
        {rows.map((r) => {
          const s = r.scan
          const test = s?.test ? b({ en: s.test.name_en, ar: s.test.name_ar }) : ""
          return (
            <li key={r.id} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
              {s?.tube ? <TubeDot tube={s.tube.type} /> : <Icon name="danger" size={16} className="shrink-0 text-destructive" />}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{s?.order ? nameOf(b, s.patient) : t("unknownTitle")}</span>
                  {s?.order && <PriorityChip priority={s.order.priority} statOnly />}
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">{s?.order ? <bdi>{t("line", { code: ltrRun(r.code), test })}</bdi> : <Latin>{r.code}</Latin>}</span>
                <span className={cn("text-xs sm:hidden", ROW_TEXT[r.kind])}>
                  <bdi>{label(r)}</bdi>
                </span>
              </div>
              <StatusBadge tone={ROW_TONE[r.kind]} className="hidden sm:inline-flex">
                {label(r)}
              </StatusBadge>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

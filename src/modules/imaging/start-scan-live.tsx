"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  getImagingStartSheet,
  overrideImagingSafety,
  startImagingScan,
  type ApiImagingName,
  type ApiImagingSafetyKind,
  type ApiImagingStartExam,
  type ApiImagingStartSheet,
  type ApiImagingWorklistOrder,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { validTime } from "./dialogs/start-scan"
import { Notice, ltrRun } from "./parts"
import { useImgText } from "./text"

const MIN_REASON = 3

type Props = { order: Pick<ApiImagingWorklistOrder, "no" | "patient">; onOpenChange: (open: boolean) => void; onStarted: (order: ApiImagingWorklistOrder) => void; onChanged: () => void }

/**
 * Overlay · Start scan on the real API: the exams that can start with their scanners, the checks each one needs and the technologists come
 * from one call when it opens. Start stays off while a check is open; a radiologist can go on with a reason. A failed save keeps
 * everything typed.
 */
export function StartScanLive({ order, onOpenChange, onStarted, onChanged }: Props) {
  const t = useTranslations("imaging.start")
  const tp = useTranslations("imaging.priority")
  const tcm = useTranslations("common")
  const { ar } = useImgText()
  const mayOverride = useHolds("imaging.safety.override")
  const [sheet, setSheet] = React.useState<ApiImagingStartSheet | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [ids, setIds] = React.useState<string[]>([])
  const [scanners, setScanners] = React.useState<Record<string, number | null>>({})
  const [idOk, setIdOk] = React.useState(false)
  const [tech, setTech] = React.useState("")
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [timeError, setTimeError] = React.useState(false)
  const [metal, setMetal] = React.useState(false)
  const [pregnancy, setPregnancy] = React.useState(false)
  const [allergy, setAllergy] = React.useState(false)
  const [reason, setReason] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const name = (n: ApiImagingName) => (ar ? n.name_ar : n.name_en)

  // The sheet; a second read (another user was first, a scanner went busy) keeps what is still valid of the answers.
  const read = React.useRef(false)
  React.useEffect(() => {
    const ctl = new AbortController()
    getImagingStartSheet(order.no, ctl.signal).then(
      ({ data }) => {
        const again = read.current
        read.current = true
        setFailed(false)
        setSheet(data)
        setScanners((s) => Object.fromEntries(data.exams.map((e) => [e.exam_no, again && e.scanners.some((x) => x.id === s[e.exam_no] && x.free) ? s[e.exam_no] : pickScanner(e)])))
        const first = data.exams[0]
        setIds((s) => (again ? s.filter((x) => data.exams.some((e) => e.exam_no === x)) : data.exams.filter((e) => e.scanner_id === first?.scanner_id).map((e) => e.exam_no)))
        setTech((x) => x || (data.technologists[0] ? String(data.technologists[0].id) : ""))
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [order.no, attempt])

  const exams = sheet?.exams ?? []
  const picked = exams.filter((e) => ids.includes(e.exam_no))
  const left = exams.filter((e) => !ids.includes(e.exam_no))
  const needs = (k: ApiImagingSafetyKind) => picked.some((e) => e.needs.includes(k))
  const contrastAllergy = !!sheet?.allergies.some((a) => a.contrast)
  const answered: Record<ApiImagingSafetyKind, boolean> = {
    metal,
    mri_form: metal,
    pregnancy,
    allergy: allergy && !contrastAllergy,
    kidney: sheet?.kidney?.state === "ok",
  }
  const openOf = (e: ApiImagingStartExam) => e.needs.filter((k) => !answered[k] && !e.overridden.includes(k))
  const open = picked.map((e) => ({ exam: e, kinds: openOf(e) })).filter((x) => x.kinds.length > 0)
  const hard = open.some((x) => x.kinds.includes("kidney") || (contrastAllergy && x.kinds.includes("allergy")))
  const mri = picked.some((e) => e.needs.includes("metal") || e.needs.includes("mri_form"))
  const waits = picked.some((e) => e.waits_kidney_test && openOf(e).includes("kidney"))
  const chosen = sheet?.technologists.find((x) => String(x.id) === tech)
  const firstName = chosen ? name(chosen).split(" ")[0] : ""

  const parts = [...new Set(picked.map((e) => e.body_part || name(e)))]
  const partsText = new Intl.ListFormat(ar ? "ar" : "en", { type: "conjunction" }).format(parts)

  const noScanner = picked.some((e) => scanners[e.exam_no] === null)
  const filled = idOk && picked.length > 0 && validTime(time) && !!tech && !noScanner
  const goesOn = mayOverride && reason.trim().length >= MIN_REASON
  const ok = filled && (open.length === 0 || goesOn) && !saving
  const showNeed = open.length > 0 && (hard || filled)

  const start = async () => {
    if (!sheet || !ok) return
    setSaving(true)
    setTimeError(false)
    try {
      for (const x of open) await overrideImagingSafety(x.exam.exam_no, { kinds: x.kinds, reason: reason.trim() })
      const res = await startImagingScan(sheet.no, {
        identifiers: true,
        exams: picked.map((e) => ({ exam_no: e.exam_no, scanner_id: scanners[e.exam_no] ?? undefined })),
        technologist_id: Number(tech),
        time,
        metal,
        pregnancy: needs("pregnancy") && pregnancy,
        allergy: needs("allergy") && allergy && !contrastAllergy,
      })
      onOpenChange(false)
      onStarted(res.data)
      const codes = [...new Set(picked.map((e) => scannerLabel(e, scanners[e.exam_no])).filter(Boolean))].join(", ")
      toast.success(t("toast"), { description: <bdi>{t("toastText", { exams: picked.map(name).join(ar ? "، " : ", "), scanner: ltrRun(codes) })}</bdi> })
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && e.reason === "time") {
        setTimeError(true)
        return
      }
      if (e instanceof ApiError && (e.status === 409 || ["safety", "scanner_busy", "scanner", "technologist", "not_needed"].includes(e.reason ?? ""))) {
        toast.warning(t(e.reason === "scanner_busy" || e.reason === "scanner" ? "scannerTaken" : "changed"))
        setAttempt((n) => n + 1)
        onChanged()
        return
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void start() })
    }
  }

  const scannerLabel = (e: ApiImagingStartExam, id: number | null | undefined) => {
    const s = e.scanners.find((x) => x.id === id)
    return s ? (s.is_partner ? t("partner") : s.code) : ""
  }
  const toggle = (id: string, on: boolean) => setIds((s) => (on ? [...s, id] : s.filter((x) => x !== id)))

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: name(order.patient) })}
      description={sheet ? <bdi>{t("text", { no: ltrRun(sheet.no), n: exams.length, priority: sheet.priority === "stat" ? ` · ${tp("stat")}` : "" })}</bdi> : <bdi>{ltrRun(order.no)}</bdi>}
      icon="scan"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-ss-start" onClick={() => void start()} disabled={!ok}>
          <Icon name="scan" size={20} />
          {t("confirm")}
        </Button>
      }
    >
      {!sheet && failed && (
        <EmptyState
          icon="danger"
          title={t("loadFailed")}
          className="py-8"
          actions={
            <Button variant="outline" size="sm" onClick={() => (setFailed(false), setAttempt((n) => n + 1))}>
              {tcm("actions.tryAgain")}
            </Button>
          }
        />
      )}
      {!sheet && !failed && (
        <div className="flex flex-col gap-3" role="status" aria-label={t("loading")}>
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}
      {sheet && (
        <>
          <label data-flow="im-ss-id" className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm font-medium">
            <Checkbox checked={idOk} onCheckedChange={(v) => setIdOk(v === true)} />
            {t("identifiers")}
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="pb-2 text-xs font-medium text-foreground">{t("exams")}</legend>
            <ul className="flex flex-col overflow-hidden rounded-lg border">
              {exams.map((e) => (
                <li key={e.exam_no} className="flex items-center gap-2.5 border-b px-3 last:border-b-0">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-2.5 text-sm">
                    <Checkbox checked={ids.includes(e.exam_no)} onCheckedChange={(v) => toggle(e.exam_no, v === true)} />
                    <span className="min-w-0 flex-1">{t(e.contrast ? "examContrast" : "examPlain", { exam: name(e) })}</span>
                  </label>
                  {e.scanners.length === 1 && e.scanners[0].free ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{scannerLabel(e, e.scanners[0].id)}</bdi>
                    </span>
                  ) : (
                    <Select value={scanners[e.exam_no] ? String(scanners[e.exam_no]) : ""} onValueChange={(v) => setScanners((s) => ({ ...s, [e.exam_no]: Number(v) }))}>
                      <SelectTrigger size="sm" className="w-32 shrink-0" aria-label={t("scannerOf", { exam: name(e) })}>
                        <SelectValue placeholder={t("noScanner")} />
                      </SelectTrigger>
                      <SelectContent>
                        {e.scanners.map((x) => (
                          <SelectItem key={x.id} value={String(x.id)} disabled={!x.free}>
                            <bdi>{x.is_partner ? t("partner") : x.code}</bdi>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("tech")} required>
              {(p) => (
                <Select value={tech} onValueChange={setTech}>
                  <SelectTrigger {...p} data-flow="im-ss-tech" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sheet.technologists.map((s) => (
                      <SelectItem key={s.id} value={String(s.id)}>
                        {name(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("time")} required error={timeError ? t("timeError") : undefined}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="HH:MM"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value.replace(/[^\d:]/g, ""))
                    setTimeError(false)
                  }}
                  aria-invalid={timeError || !validTime(time) || undefined}
                  dir="ltr"
                  startIcon={<Icon name="clock" size={20} />}
                  className="tabular-nums rtl:text-right"
                />
              )}
            </Field>
          </div>

          <label data-flow="im-ss-metal" className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium">{partsText ? t("metal", { parts: partsText }) : t("metalNone")}</span>
              <span className="text-xs text-muted-foreground">{mri ? t("metalMri") : t("metalBy", { name: firstName })}</span>
            </span>
            <Switch checked={metal} onCheckedChange={setMetal} />
          </label>

          {needs("pregnancy") && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm font-medium">
              <Checkbox checked={pregnancy} onCheckedChange={(v) => setPregnancy(v === true)} />
              {t("pregnancy")}
            </label>
          )}
          {needs("allergy") && !contrastAllergy && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm font-medium">
              <Checkbox checked={allergy} onCheckedChange={(v) => setAllergy(v === true)} />
              {t("allergy", { name: sheet.allergies.map((a) => a.name).join(ar ? "، " : ", ") })}
            </label>
          )}

          {showNeed && (
            <Notice tone="warning" title={t("needRadiologist")}>
              <NeedText sheet={sheet} open={open.flatMap((x) => x.kinds)} contrastAllergy={contrastAllergy} waits={waits} />
            </Notice>
          )}
          {showNeed && mayOverride && (
            <Field label={t("overrideReason")} required>
              <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}

          {left.length > 0 && <Notice tone="info">{t(left.length === 1 ? "leftOne" : "leftMany", { exam: name(left[0]), n: left.length })}</Notice>}
        </>
      )}
    </ResponsiveDialog>
  )
}

/** The ordered scanner when it is free, else the first free one; null when none is. */
function pickScanner(e: ApiImagingStartExam): number | null {
  return (e.scanners.find((s) => s.free && s.id === e.scanner_id) ?? e.scanners.find((s) => s.free))?.id ?? null
}

/** Why a radiologist must decide: the kidney test and the contrast allergies on file. */
function NeedText({ sheet, open, contrastAllergy, waits }: { sheet: ApiImagingStartSheet; open: ApiImagingSafetyKind[]; contrastAllergy: boolean; waits: boolean }) {
  const t = useTranslations("imaging.start")
  const tc = useTranslations("imaging.checkIn")
  const { ar } = useImgText()
  const k = sheet.kidney
  const lines = [
    ...(open.includes("kidney") && k ? [waits ? tc("waitKidney") : k.state === "low" && k.egfr && k.limit !== null ? tc("lowKidney", { egfr: ltrRun(k.egfr), n: k.limit }) : k.state === "missing" ? tc("warnTitle") : ""] : []),
    ...(open.includes("allergy") && contrastAllergy ? [t("allergy", { name: sheet.allergies.filter((a) => a.contrast).map((a) => a.name).join(ar ? "، " : ", ") })] : []),
  ].filter(Boolean)
  if (lines.length === 0) return null
  return (
    <>
      {lines.map((x) => (
        <span key={x} className="block">
          {x}
        </span>
      ))}
    </>
  )
}

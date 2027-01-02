"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import {
  checkPhysioProgramExercise,
  getPhysioProgram,
  pickPhysioProgramExercises,
  recordPhysioProgramPrint,
  savePhysioProgram,
  type ApiPhysioAid,
  type ApiPhysioAidInput,
  type ApiPhysioHandOver,
  type ApiPhysioPrescription,
  type ApiPhysioProgram,
  type ApiPhysioProgramItem,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { UnsavedDialog, useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { useStepError } from "../dialogs/step-error"
import { decimal, numberOrNull, textOrNull, whole } from "../digits"
import { useLookup } from "../new-plan-source"
import { DotLabel, Latin, Notice, PtCard, PtChip, ltrRun } from "../parts"
import { PlanPageLive, useApiName, usePlanLive } from "./frame-live"
import { useProgramText } from "./program-text"

const AidLive = dynamic(() => import("../dialogs/aid-live").then((m) => m.AidLive), { ssr: false })
const SendProgramLive = dynamic(() => import("../dialogs/send-program-live").then((m) => m.SendProgramLive), { ssr: false })
const ProgramPaper = dynamic(() => import("./program-paper").then((m) => m.ProgramPaper), { ssr: false })

const AREA_DOT: Record<string, string> = { knee: "amber", balance: "violet", back_neck: "sky", shoulder: "amber", hip: "violet", ankle: "sky", neuro: "gray", pediatric: "amber", womens_health: "violet" }

/** An exercise while the program is edited: the dose as typed, and why a senior therapist goes on after a stop. */
type DraftItem = ApiPhysioProgramItem & { saved: boolean; typed: { sets: string; reps: string; rest: string; weight: string; perDay: string }; reason: string }
type Draft = { items: DraftItem[]; added: (ApiPhysioAidInput & { key: number })[]; ended: number[]; touched: boolean }

const draftOf = (x: ApiPhysioProgramItem, saved: boolean): DraftItem => ({
  ...x,
  saved,
  typed: { sets: String(x.sets), reps: String(x.reps), rest: x.rest_seconds === null ? "" : String(x.rest_seconds), weight: x.weight_kg === null ? "" : String(x.weight_kg), perDay: String(x.times_a_day) },
  reason: "",
})
const wanted = (v: string) => Number(v) >= 1
const itemOk = (x: DraftItem) => wanted(x.typed.sets) && wanted(x.typed.reps) && wanted(x.typed.perDay) && (x.saved || x.limits.stops.length === 0 || x.reason.trim() !== "")

/** The program with how often a day: "2", or "1–2" when the exercises differ. */
const perDayOf = (items: { times_a_day: number }[]) => {
  const n = items.map((x) => x.times_a_day)
  const [a, b] = [Math.min(...n), Math.max(...n)]
  // `times` picks the plural form: a range takes the form of its last number.
  return { perDay: ltrRun(a === b ? String(a) : `${a}–${b}`), times: a === b ? a : Math.max(b, 3) }
}

/**
 * Plan page · Prescriptions on the real API: the home program with the dose for this patient, the aids and the advice, and the medicines read
 * from Records. Everything typed stays on the page until Done, which saves the next version. The limits are checked by the API.
 */
export function PlanPrescriptionsLive() {
  const t = useTranslations("physiotherapy.rx")
  const ts = useTranslations("physiotherapy.start")
  const tl = useTranslations("physiotherapy.plan")
  const tcm = useTranslations("common")
  const { plan: p, refresh } = usePlanLive()
  const fail = useStepError()
  const [got, setGot] = React.useState<{ no: string; data: ApiPhysioProgram } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [preparing, setPreparing] = React.useState(false)
  const [paper, setPaper] = React.useState<{ program: ApiPhysioProgram; copies: number } | null>(null)
  const data = got?.no === p.no ? got.data : null
  const guard = useLeaveGuard(draft?.touched ?? false)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioProgram(p.no, ctl.signal).then(
      (res) => {
        setGot({ no: p.no, data: res.data })
        setFailed(false)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [p.no, attempt])

  const again = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }
  /** Somebody changed the plan or the program: show both as they are now. */
  const changed = () => {
    setDraft(null)
    setSending(false)
    again()
    refresh()
  }
  const edit = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch, touched: true } : d))

  const done = async () => {
    if (!data || !draft || saving) return
    if (!draft.touched) return setDraft(null)
    if (!draft.items.every(itemOk)) return setTried(true)
    setSaving(true)
    try {
      const res = await savePhysioProgram(p.no, {
        version: data.version,
        items: draft.items.map((x) => ({
          code: x.code,
          sets: Number(x.typed.sets),
          reps: Number(x.typed.reps),
          rest_seconds: numberOrNull(x.typed.rest),
          weight_kg: numberOrNull(x.typed.weight),
          times_a_day: Number(x.typed.perDay),
          override_reason: x.saved ? null : textOrNull(x.reason),
        })),
        aids_added: draft.added.map(({ kind, text, until }) => ({ kind, text, until })),
        aids_ended: draft.ended,
      })
      setGot({ no: p.no, data: res.data })
      setDraft(null)
      toast.success(t("saved"))
    } catch (e) {
      fail(e, { again: () => void done(), changed })
    } finally {
      setSaving(false)
    }
  }

  // A paused plan is not printed, so that nobody goes on with exercises after a red flag.
  const why = p.status !== "paused" ? null : p.paused_by_flag ? t("pausedPrint") : ts("paused")
  const print = async (copies: number, handOver: ApiPhysioHandOver | null) => {
    if (!data) return false
    setPreparing(true)
    try {
      await recordPhysioProgramPrint(p.no, { version: data.version, copies, hand_over: handOver })
      setPaper({ program: data, copies })
      return true
    } catch (e) {
      fail(e, { again: () => void print(copies, handOver), changed })
      return false
    } finally {
      setPreparing(false)
    }
  }

  return (
    <PlanPageLive
      side
      actions={
        data && (
          <>
            {data.can.edit && (
              <Button
                variant="outline"
                onClick={() => {
                  if (draft) return void done()
                  setTried(false)
                  setDraft({ items: data.items.map((x) => draftOf(x, true)), added: [], ended: [], touched: false })
                }}
                disabled={saving}
                aria-pressed={draft !== null}
                data-flow="pt-rx-edit"
              >
                <Icon name={draft ? "tick-circle" : "edit-2"} size={24} />
                {t(draft ? "done" : "edit")}
              </Button>
            )}
            <OffWhy why={why}>
              <Button onClick={() => void print(1, null)} disabled={why !== null || data.items.length === 0 || draft !== null || preparing || paper !== null}>
                <Icon name="printer" size={24} />
                {t("print")}
              </Button>
            </OffWhy>
          </>
        )
      }
    >
      {p.status === "paused" && (
        <Notice tone="warning" title={tl("paused")}>
          {why}
        </Notice>
      )}
      {!data ? (
        failed ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="danger"
              title={t("loadFailed")}
              description={tl("loadFailedText")}
              className="py-12"
              actions={
                <Button variant="outline" size="sm" onClick={again}>
                  {tcm("actions.tryAgain")}
                </Button>
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4 md:gap-6" role="status" aria-label={t("loading")}>
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )
      ) : (
        <>
          <ProgramCard data={data} draft={draft} tried={tried} busy={saving} why={why} onItems={(items) => edit({ items })} onSend={() => setSending(true)} />
          <AidsCard data={data} draft={draft} busy={saving} onEdit={edit} />
        </>
      )}
      {sending && data && <SendProgramLive program={data} busy={preparing} onSend={print} onClose={() => setSending(false)} />}
      {paper && <ProgramPaper plan={p} program={paper.program} copies={paper.copies} onDone={() => setPaper(null)} />}
      <UnsavedDialog guard={guard} count={(draft?.items.length ?? 0) + (draft?.added.length ?? 0) + (draft?.ended.length ?? 0)} />
    </PlanPageLive>
  )
}

/** A switched-off button that says why, with the mouse and with the keyboard. */
function OffWhy({ why, children }: { why: string | null; children: React.ReactNode }) {
  if (why === null) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{why}</TooltipContent>
    </Tooltip>
  )
}

function ProgramCard({
  data,
  draft,
  tried,
  busy,
  why,
  onItems,
  onSend,
}: {
  data: ApiPhysioProgram
  draft: Draft | null
  tried: boolean
  busy: boolean
  why: string | null
  onItems: (items: DraftItem[]) => void
  onSend: () => void
}) {
  const t = useTranslations("physiotherapy.rx")
  const items: (ApiPhysioProgramItem | DraftItem)[] = draft?.items ?? data.items
  return (
    <PtCard
      flow="pt-rx-program"
      title={t("program")}
      text={items.length ? t("programText", { n: items.length, ...perDayOf(draft ? draft.items.map((x) => ({ times_a_day: Number(x.typed.perDay) || x.times_a_day })) : data.items) }) : t("programEmpty")}
      action={
        data.items.length > 0 &&
        data.can.edit &&
        !draft && (
          <OffWhy why={why}>
            <Button variant="outline" size="sm" onClick={onSend} disabled={why !== null} data-flow="pt-rx-send">
              <Icon name="send-2" size={20} />
              {t("send")}
            </Button>
          </OffWhy>
        )
      }
    >
      {items.length === 0 && !draft ? (
        <EmptyState icon="clipboard-text" title={t("none")} description={data.can.edit ? t("noneText") : undefined} className="py-6" />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((x) => (
            <ExerciseCard
              key={x.code}
              item={x}
              draft={draft?.items.find((d) => d.code === x.code) ?? null}
              tried={tried}
              busy={busy}
              onChange={(patch) => draft && onItems(draft.items.map((d) => (d.code === x.code ? { ...d, ...patch } : d)))}
              onRemove={() => draft && onItems(draft.items.filter((d) => d.code !== x.code))}
            />
          ))}
        </ul>
      )}
      {draft && <AddExercise draft={draft} data={data} busy={busy} onAdd={(x) => onItems([...draft.items, x])} />}
    </PtCard>
  )
}

function ExerciseCard({
  item: x,
  draft: d,
  tried,
  busy,
  onChange,
  onRemove,
}: {
  item: ApiPhysioProgramItem
  draft: DraftItem | null
  tried: boolean
  busy: boolean
  onChange: (patch: Partial<DraftItem>) => void
  onRemove: () => void
}) {
  const t = useTranslations("physiotherapy.rx")
  const ta = useTranslations("physiotherapy.addEx")
  const name = useApiName()
  const text = useProgramText()
  const type = (patch: Partial<DraftItem["typed"]>) => d && onChange({ typed: { ...d.typed, ...patch } })
  const weight = d ? numberOrNull(d.typed.weight) : x.weight_kg
  const stops = text.stops(x.limits)
  const warnings = [
    ...(x.limits.warnings.includes("over_level") ? [t("overLevel")] : []),
    ...(weight !== null && x.max_weight_kg !== null && weight > x.max_weight_kg ? [`${ta("maxWeight")}: ${ltrRun(String(x.max_weight_kg))}`] : []),
  ]
  const number = (label: string, key: keyof DraftItem["typed"], clean: (v: string) => string, need: boolean) =>
    d && (
      <Field label={label} required={need}>
        <Input dir="ltr" inputMode={key === "weight" ? "decimal" : "numeric"} value={d.typed[key]} disabled={busy} aria-invalid={(tried && need && !wanted(d.typed[key])) || undefined} onChange={(e) => type({ [key]: clean(e.target.value) })} />
      </Field>
    )
  return (
    <li data-flow={x.new_today ? "pt-rx-new" : undefined} className="flex h-full flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <DotLabel tone={AREA_DOT[x.area]} className="min-w-0 flex-1 text-sm font-medium text-foreground">
          {name(x)}
        </DotLabel>
        {d && (
          <Button variant="ghost" size="icon-sm" onClick={onRemove} disabled={busy} aria-label={t("remove", { name: name(x) })}>
            <Icon name="trash" size={18} />
          </Button>
        )}
      </div>
      <span className="flex h-9 items-center justify-center rounded-md bg-muted text-xs font-medium text-foreground">
        <Latin>{x.code}</Latin>
      </span>
      {d ? (
        <div className="grid grid-cols-2 gap-3">
          {number(ta("sets"), "sets", (v) => whole(v, 50), true)}
          {number(ta("reps"), "reps", (v) => whole(v, 500), true)}
          {number(ta("rest"), "rest", (v) => whole(v, 3600), false)}
          {number(t("weightKg"), "weight", (v) => decimal(v, 100), false)}
          {number(ta("perDay"), "perDay", (v) => whole(v, 24), true)}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          <bdi>
            {text.dose(x)} · {text.perDay(x)}
          </bdi>
        </p>
      )}
      {x.pain_warning && (
        <p className="flex items-start gap-1.5 text-xs text-warning-soft-foreground">
          <Icon name="warning-2" size={16} className="shrink-0" />
          <bdi>{x.pain_warning}</bdi>
        </p>
      )}
      {(stops.length > 0 || warnings.length > 0) && (
        <ul className="flex flex-col gap-1 text-xs font-medium" role={d ? "alert" : undefined}>
          {stops.map((s) => (
            <li key={s} className="text-destructive">
              {s}
            </li>
          ))}
          {warnings.map((s) => (
            <li key={s} className="text-warning-soft-foreground">
              {s}
            </li>
          ))}
        </ul>
      )}
      {d && !d.saved && x.limits.stops.length > 0 ? (
        <Field label={t("goOnReason")} required>
          <Input value={d.reason} maxLength={200} disabled={busy} aria-invalid={(tried && !d.reason.trim()) || undefined} onChange={(e) => onChange({ reason: e.target.value })} />
        </Field>
      ) : (
        x.override_reason && (
          <p className="text-xs text-muted-foreground">
            <bdi>
              {t("goOnReason")} {x.override_reason}
            </bdi>
          </p>
        )
      )}
      <div className="mt-auto flex flex-wrap gap-1.5">
        {!x.active && <PtChip tone="warning">{t("offLibrary")}</PtChip>}
        {x.new_today ? (
          <PtChip tone="muted">{t("newToday")}</PtChip>
        ) : (
          <UnavailableTip reason="thirdParty" className="inline-flex rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <PtChip tone="muted">{t("doneDays", { n: "—" })}</PtChip>
          </UnavailableTip>
        )}
      </div>
    </li>
  )
}

/** "Add from the library...": the active exercises that match, those of the area of the plan first. A picked one is checked for this patient first. */
function AddExercise({ draft, data, busy, onAdd }: { draft: Draft; data: ApiPhysioProgram; busy: boolean; onAdd: (x: DraftItem) => void }) {
  const t = useTranslations("physiotherapy.rx")
  const tn = useTranslations("physiotherapy.newPlan")
  const { plan: p } = usePlanLive()
  const name = useApiName()
  const text = useProgramText()
  const fail = useStepError()
  const [q, setQ] = React.useState("")
  const [checking, setChecking] = React.useState(false)
  const found = useLookup(
    React.useCallback((search: string, signal: AbortSignal) => pickPhysioProgramExercises(p.no, search, signal), [p.no]),
    q
  )
  const options = (found.res?.data ?? []).filter((e) => !draft.items.some((x) => x.code === e.code)).map((e) => ({ value: e.code, label: `${name(e)} · ${ltrRun(e.code)}` }))

  const add = async (code: string) => {
    if (checking || busy) return
    setChecking(true)
    // One that was in the program and taken out by mistake comes back as it was.
    const before = data.items.find((x) => x.code === code)
    try {
      if (before) return onAdd(draftOf(before, true))
      const { data: x } = await checkPhysioProgramExercise(p.no, code)
      if (x.limits.stops.length > 0 && !data.can.override) {
        toast.warning(name(x), { description: <bdi>{text.stops(x.limits).join(" · ")}</bdi> })
        return
      }
      onAdd(draftOf({ ...x, new_today: true, override_reason: null }, false))
    } catch (e) {
      // The program stays open: what is typed is not lost for an exercise that could not be read.
      fail(e, { again: () => void add(code), changed: () => {} })
    } finally {
      setChecking(false)
      setQ("")
    }
  }

  return (
    <div data-flow="pt-rx-add" aria-busy={checking || undefined}>
      <Combobox
        flow="pt-rx-pick"
        options={options}
        value=""
        onChange={(code) => void add(code)}
        onSearch={setQ}
        placeholder={t("addFrom")}
        searchPlaceholder={t("addFrom")}
        emptyText={found.state === "loading" ? tn("loading") : found.state === "error" ? tn("loadFailed") : t("addEmpty")}
      />
    </div>
  )
}

type AidRow = { key: string; kind: ApiPhysioAid["kind"]; text: string; until: string | null; end: (() => void) | null; unsaved: boolean }

function AidsCard({ data, draft, busy, onEdit }: { data: ApiPhysioProgram; draft: Draft | null; busy: boolean; onEdit: (patch: Partial<Draft>) => void }) {
  const t = useTranslations("physiotherapy.rx")
  const [adding, setAdding] = React.useState(false)
  const next = React.useRef(0)
  const rows: AidRow[] = [
    ...data.aids
      .filter((a) => !draft?.ended.includes(a.id))
      .map((a) => ({ ...a, key: `a${a.id}`, unsaved: false, end: draft ? () => onEdit({ ended: [...draft.ended, a.id] }) : null })),
    ...(draft?.added ?? []).map((a) => ({ ...a, key: `n${a.key}`, unsaved: true, end: () => onEdit({ added: (draft?.added ?? []).filter((x) => x.key !== a.key) }) })),
  ]
  // As drawn: the aids, the medicines, then what holds for later.
  const later = (r: AidRow) => r.kind === "sport" || r.kind === "other"
  return (
    <PtCard title={t("aids")} text={t("aidsText")}>
      {rows.length === 0 && data.prescriptions.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("noAids")}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.filter((r) => !later(r)).map((r) => (
            <Aid key={r.key} row={r} busy={busy} />
          ))}
          {data.prescriptions.map((rx, i) => (
            <Medicines key={i} rx={rx} />
          ))}
          {rows.filter(later).map((r) => (
            <Aid key={r.key} row={r} busy={busy} />
          ))}
        </ul>
      )}
      {draft && (
        <Button variant="outline" size="sm" className="self-start" onClick={() => setAdding(true)} disabled={busy}>
          <Icon name="add" size={20} />
          {t("addAid")}
        </Button>
      )}
      {data.prescriptions.length > 0 && (
        <div className="flex flex-col gap-1 border-t pt-3 text-xs text-muted-foreground">
          {data.prescriptions.map((rx, i) => (
            <MedNote key={i} rx={rx} />
          ))}
        </div>
      )}
      {adding && draft && (
        <AidLive
          onClose={() => setAdding(false)}
          onAdd={(a) => {
            next.current += 1
            onEdit({ added: [...draft.added, { ...a, key: next.current }] })
            setAdding(false)
          }}
        />
      )}
    </PtCard>
  )
}

function Aid({ row: r, busy }: { row: AidRow; busy: boolean }) {
  const t = useTranslations("physiotherapy.rx")
  const dates = useDates()
  const title = t(`kinds.${r.kind}`)
  return (
    <li className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-start gap-3">
      <span className="pt-0.5 text-xs text-muted-foreground tabular-nums">{r.until ? t("untilDay", { date: dates.dayMonth(r.until) }) : "—"}</span>
      <div className="flex items-start gap-3">
        <span aria-hidden className={r.kind === "sport" ? "mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" : "mt-1.5 size-2.5 shrink-0 rounded-full bg-success"} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-foreground">{title}</span>
          <span className="text-xs text-muted-foreground">
            <bdi>{r.text}</bdi>
          </span>
        </div>
      </div>
      {r.end &&
        (r.unsaved ? (
          <Button variant="ghost" size="icon-sm" onClick={r.end} disabled={busy} aria-label={t("remove", { name: title })}>
            <Icon name="trash" size={18} />
          </Button>
        ) : (
          <Button variant="outline" size="sm" onClick={r.end} disabled={busy} aria-label={t("endAid", { name: title })}>
            {t("end")}
          </Button>
        ))}
    </li>
  )
}

/** The medicines of one prescription, read only: a therapist can't change them. */
function Medicines({ rx }: { rx: ApiPhysioPrescription }) {
  const t = useTranslations("physiotherapy.rx")
  const name = useApiName()
  const { medicine, typedDose } = useProgramText()
  return rx.medicines.map((m, i) => (
    <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3">
      <span className="pt-0.5 text-xs text-muted-foreground">—</span>
      <div className="flex items-start gap-3">
        <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full bg-success" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
            {typedDose(name(m))}
            <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <Icon name="lock" size={14} />
              {t("readOnly")}
            </span>
          </span>
          <span className="text-xs text-muted-foreground">
            <bdi>{medicine(m)}</bdi>
          </span>
        </div>
      </div>
    </li>
  ))
}

function MedNote({ rx }: { rx: ApiPhysioPrescription }) {
  const t = useTranslations("physiotherapy.rx")
  const name = useApiName()
  const doctor = rx.doctor ? name(rx.doctor) : "—"
  return (
    <p>
      <bdi>{rx.no ? t("medNote", { doctor, no: ltrRun(rx.no) }) : t("medNoteNoNumber", { doctor })}</bdi>
    </p>
  )
}

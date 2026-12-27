"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { addImagingExam, ApiError, getImagingExamOptions, listImagingExams, type ApiImagingExamOptions, type ApiImagingModality, type ApiImagingNextCodes } from "@/lib/api"
import { bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { MODALITY } from "../data"
import { Notice, ltrRun } from "../parts"
import { MODALITIES } from "../types"

type Group = { kind: "adults" | "children"; sex: "both" | "male" | "female"; from: string; to: string }
/** The server keeps at most this many groups. */
const MAX_GROUPS = 20
const CODE = /^[A-Z]{2}-\d{3}$/

/** Arabic digits typed on an Arabic keyboard count as digits. */
const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
/** Digits only, at most `max`. */
const whole = (v: string, max: number) => {
  const d = latin(v).replace(/\D/g, "")
  return d === "" ? "" : String(Math.min(Number(d), max))
}
/** Digits and one dot with one decimal, at most `max`. */
const decimal = (v: string, max: number) => {
  const m = /^\d*\.?\d?/.exec(latin(v).replace(/[^\d.]/g, ""))?.[0] ?? ""
  return Number(m) > max ? String(max) : m
}
const orNull = (v: string) => (v === "" || v === "." ? null : Number(v))
const badAge = (g: Group) => g.to !== "" && g.from !== "" && Number(g.to) < Number(g.from)

/** Chip toggle (Room choices): pill, primary when on. */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
        on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  )
}

/**
 * Add an exam on the API (2 steps). It opens empty with the next free code of the type. The code is looked up on Next and checked again when it is
 * saved; a failed save keeps the dialog open with everything typed. `options` are asked for once per visit to the page.
 */
export function AddExamLive({
  options,
  onOptions,
  billing,
  onOpenChange,
  onSaved,
}: {
  options: ApiImagingExamOptions | null
  onOptions: (o: ApiImagingExamOptions) => void
  billing: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (next: ApiImagingNextCodes) => void
}) {
  const t = useTranslations("imaging.addExam")
  const tl = useTranslations("imaging.addExam.live")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const ar = locale === "ar"
  const form = React.useRef<HTMLDivElement>(null)
  const [step, setStep] = React.useState<1 | 2>(1)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [optionsFailed, setOptionsFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  /** The code the server said is used: the message goes as soon as the code changes. */
  const [taken, setTaken] = React.useState<string | null>(null)
  const [f, setF] = React.useState({
    nameEn: "",
    nameAr: "",
    type: MODALITIES[0] as ApiImagingModality,
    /** Null until it is typed: the next free code of the type shows. */
    code: null as string | null,
    contrast: "plain" as "plain" | "contrast",
    rooms: [] as string[],
    slot: "",
    bodyPart: "",
    position: "",
    safety: false,
    routine: "",
    routineUnit: "h" as "h" | "day",
    stat: "",
    price: "",
    sbs: "",
    template: "",
    style: "structured" as "structured" | "free",
    sedation: "",
    maxWeight: "",
    repeat: "",
    orderNow: true,
  })
  const [groups, setGroups] = React.useState<Group[]>([])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))

  const loaded = options !== null
  React.useEffect(() => {
    if (loaded) return
    const c = new AbortController()
    getImagingExamOptions(c.signal).then(
      (res) => {
        if (!c.signal.aborted) onOptions(res.data)
      },
      () => {
        if (!c.signal.aborted) setOptionsFailed(true)
      }
    )
    return () => c.abort()
  }, [loaded, attempt, onOptions])

  // The first field with an error gets the focus, after its message is drawn.
  const focusError = () =>
    window.requestAnimationFrame(() => {
      const el = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')
      ;(el?.matches("div") ? el.querySelector<HTMLElement>("button") : el)?.focus()
    })

  /** A new type drops the rooms and the code that no longer fit; the partner centre takes every type. */
  const pickType = (m: ApiImagingModality) => setF((s) => ({ ...s, type: m, code: null, rooms: s.rooms.filter((r) => r === "partner"), safety: m === "mr" }))
  const code = (f.code ?? options?.next_codes[f.type] ?? "").trim().toUpperCase()
  const scanners = (options?.scanners ?? []).filter((s) => s.modality === f.type)
  const rooms = [
    ...scanners.map((s) => ({ id: String(s.id), label: s.strength ? `${s.code} · ${s.strength}` : s.code })),
    { id: "any", label: t("anyFree", { type: bi(MODALITY[f.type].short, locale) }) },
    { id: "partner", label: t("partner") },
  ]
  const codeTaken = taken !== null && taken === code
  const e1 = {
    nameEn: !f.nameEn.trim(),
    nameAr: !f.nameAr.trim(),
    code: !CODE.test(code) || codeTaken,
    rooms: f.rooms.length === 0,
    slot: !(Number(f.slot) > 0),
    routine: !(Number(f.routine) > 0),
    stat: !(Number(f.stat) > 0),
    price: billing && f.price === "",
  }
  const ok1 = !Object.values(e1).some(Boolean)
  const ok2 = !!f.template && groups.length > 0 && groups.every((g) => g.from !== "" && !badAge(g))

  const next = async () => {
    setTried(true)
    setFailed(null)
    if (!ok1) return focusError()
    setBusy(true)
    // The start of a code matches first and codes sort, so an exact match is on the first page. A failed look-up is no answer: the save checks again.
    const used = await listImagingExams({ search: code, type: null }, 1).then(
      (res) => res.data.some((x) => x.code === code),
      () => false
    )
    setBusy(false)
    if (used) {
      setTaken(code)
      return focusError()
    }
    setTried(false)
    setStep(2)
  }
  const add = async () => {
    setTried(true)
    setFailed(null)
    if (!ok1 || !ok2) return focusError()
    setBusy(true)
    try {
      const res = await addImagingExam({
        code,
        name_en: f.nameEn.trim(),
        name_ar: f.nameAr.trim(),
        modality: f.type,
        contrast: f.contrast === "contrast",
        scanner_ids: f.rooms.filter((r) => r !== "any" && r !== "partner").map(Number),
        any_scanner: f.rooms.includes("any"),
        to_partner: f.rooms.includes("partner"),
        slot_minutes: Number(f.slot),
        body_part: f.bodyPart.trim(),
        position: f.position.trim(),
        needs_safety_form: f.safety,
        routine_report_minutes: Math.round(Number(f.routine) * (f.routineUnit === "day" ? 1440 : 60)),
        stat_report_minutes: Math.round(Number(f.stat) * 60),
        ...(billing ? { price_sar: Number(f.price) } : {}),
        sbs_code: f.sbs.trim(),
        report_template_id: Number(f.template),
        report_style: f.style,
        groups: groups.map((g) => ({ kind: g.kind, sex: g.sex === "both" ? null : g.sex, from_years: Number(g.from), to_years: orNull(g.to) })),
        sedation_under_years: orNull(f.sedation),
        max_weight_kg: Number(f.maxWeight) || null,
        repeat_days: Number(f.repeat) || null,
        active: f.orderNow,
      })
      onSaved(res.meta.next_codes)
      onOpenChange(false)
      toast.success(t("toast"), { description: <bdi>{t(res.data.active ? "toastText" : "toastOff", { exam: ar ? res.data.name_ar : res.data.name_en, code: ltrRun(res.data.code) })}</bdi> })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.fieldErrors?.code) {
        setTaken(code)
        setStep(1)
        return focusError()
      }
      setFailed(tl(e instanceof ApiError && e.reason === "imaging_clinic_missing" ? "noClinic" : "saveFailed"))
    }
  }

  const err = (k: keyof typeof e1, msg: string) => (tried && e1[k] ? msg : undefined)

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title")}
      description={t(step === 1 ? "step1" : "step2")}
      icon="add-square"
      width="sm:max-w-160"
      secondary={
        step === 1 ? (
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setStep(1)} disabled={busy}>
            {t("back")}
          </Button>
        )
      }
      primary={
        step === 1 ? (
          <Button data-flow="im-ae-next" onClick={() => void next()} disabled={busy || !options}>
            {t("next")}
          </Button>
        ) : (
          <Button data-flow="im-ae-add" onClick={() => void add()} disabled={busy}>
            <Icon name="add" size={20} />
            {t("add")}
          </Button>
        )
      }
    >
      {/* No box of its own: the fields keep the dialog's spacing. */}
      <div ref={form} className="contents">
      <ol className="flex items-center gap-2 text-xs font-medium" aria-label={t("steps")}>
        {[1, 2].map((n) => (
          <li key={n} className={cn("flex items-center gap-2", n === 2 && "flex-1")} aria-current={step === n ? "step" : undefined}>
            {n === 2 && <span className="h-px w-6 bg-border" aria-hidden />}
            <span className={cn("flex size-5 items-center justify-center rounded-full tabular-nums", step >= n ? "bg-primary text-primary-foreground" : "border bg-muted text-muted-foreground")}>{n}</span>
            <span className={step === n ? "text-foreground" : "text-muted-foreground"}>{t(n === 1 ? "s1" : "s2")}</span>
          </li>
        ))}
      </ol>

      {!options ? (
        optionsFailed ? (
          <Notice
            tone="destructive"
            title={tl("optionsFailed")}
            action={
              <Button variant="outline" size="sm" onClick={() => { setOptionsFailed(false); setAttempt((n) => n + 1) }}>
                {tc("tryAgain")}
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-3" role="status" aria-label={tl("loading")}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        )
      ) : step === 1 ? (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="pb-2 text-sm font-semibold">{t("basics")}</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("nameEn")} required error={err("nameEn", t("need"))}>
                {(p) => <Input {...p} maxLength={120} data-flow="im-ae-name-en" dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} className="rtl:text-right" />}
              </Field>
              <Field label={t("nameAr")} required error={err("nameAr", t("need"))}>
                {(p) => <Input {...p} maxLength={120} data-flow="im-ae-name-ar" dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} />}
              </Field>
              <Field label={t("type")} required>
                {(p) => (
                  <Select value={f.type} onValueChange={(v) => pickType(v as ApiImagingModality)}>
                    <SelectTrigger {...p} data-flow="im-ae-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MODALITIES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {bi(MODALITY[m].type, locale)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("code")} required helper={t("codeHint", { type: bi(MODALITY[f.type].short, locale) })} error={err("code", codeTaken ? t("codeTaken") : t("codeFormat"))}>
                {(p) => <Input {...p} data-flow="im-ae-code" dir="ltr" maxLength={6} value={f.code ?? code} onChange={(e) => set("code", e.target.value.toUpperCase())} className="tabular-nums rtl:text-right" />}
              </Field>
            </div>
            <div className="flex flex-col gap-1.5">
              <span id="ae-contrast" className="text-xs font-medium">
                {t("contrast")}
              </span>
              <Segmented aria-labelledby="ae-contrast" value={f.contrast} onValueChange={(v) => set("contrast", v)} options={[{ value: "plain", label: t("plain") }, { value: "contrast", label: t("withContrast") }]} className="w-max" />
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="pb-2 text-sm font-semibold">{t("scanner")}</legend>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">
                {t("room")} <span className="text-destructive">*</span>
              </span>
              <div data-flow="im-ae-rooms" data-invalid={(tried && e1.rooms) || undefined} className="flex flex-wrap gap-1.5" role="group" aria-label={t("room")}>
                {rooms.map((r) => (
                  <Chip key={r.id} on={f.rooms.includes(r.id)} onClick={() => set("rooms", f.rooms.includes(r.id) ? f.rooms.filter((x) => x !== r.id) : [...f.rooms, r.id])}>
                    <bdi>{r.label}</bdi>
                  </Chip>
                ))}
              </div>
              {!scanners.length && <span className="text-xs text-muted-foreground">{t("noScanner")}</span>}
              {tried && e1.rooms && <span className="text-xs text-destructive">{t("needRoom")}</span>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t("slot")} required error={err("slot", t("need"))}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.slot} onChange={(e) => set("slot", whole(e.target.value, 480))} end={<span className="text-xs text-muted-foreground">{t("min")}</span>} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("bodyPart")}>{(p) => <Input {...p} maxLength={120} value={f.bodyPart} onChange={(e) => set("bodyPart", e.target.value)} />}</Field>
              <Field label={t("position")}>{(p) => <Input {...p} maxLength={120} value={f.position} onChange={(e) => set("position", e.target.value)} />}</Field>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox checked={f.safety} onCheckedChange={(v) => set("safety", v === true)} />
              {t("safety")}
            </label>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="pb-2 text-sm font-semibold">{t("timesPrice")}</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("routine")} required error={err("routine", t("need"))}>
                {(p) => (
                  <div className="flex gap-2">
                    <Input {...p} inputMode="decimal" dir="ltr" value={f.routine} onChange={(e) => set("routine", decimal(e.target.value, 60))} className="flex-1 tabular-nums rtl:text-right" />
                    <Select value={f.routineUnit} onValueChange={(v) => set("routineUnit", v as "h" | "day")}>
                      <SelectTrigger className="w-28" aria-label={t("unit")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="h">{t("unitH")}</SelectItem>
                        <SelectItem value="day">{t("unitDay")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </Field>
              <Field label={t("stat")} required error={err("stat", t("need"))}>
                {(p) => <Input {...p} inputMode="decimal" dir="ltr" value={f.stat} onChange={(e) => set("stat", decimal(e.target.value, 1440))} end={<span className="text-xs text-muted-foreground">{t("unitH")}</span>} className="tabular-nums rtl:text-right" />}
              </Field>
              {billing && (
              <Field label={t("price")} required error={err("price", t("need"))}>
                {(p) => <Input {...p} data-flow="im-ae-price" inputMode="numeric" dir="ltr" value={f.price} onChange={(e) => set("price", whole(e.target.value, 1000000))} startIcon={<span className="text-xs text-muted-foreground">SAR</span>} className="tabular-nums rtl:text-right" />}
              </Field>
              )}
              <Field label={t("sbs")}>{(p) => <Input {...p} maxLength={32} dir="ltr" value={f.sbs} onChange={(e) => set("sbs", e.target.value)} className="tabular-nums rtl:text-right" />}</Field>
            </div>
          </fieldset>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t("template")} required error={tried && !f.template ? t("need") : undefined}>
              {(p) => (
                <Select value={f.template} onValueChange={(v) => set("template", v)}>
                  <SelectTrigger {...p} data-flow="im-ae-template" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.templates.map((x) => (
                      <SelectItem key={x.id} value={String(x.id)}>
                        {ar ? x.name_ar : x.name_en}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <div className="flex flex-col gap-1.5">
              <span id="ae-style" className="text-xs font-medium">
                {t("style")}
              </span>
              <Segmented aria-labelledby="ae-style" value={f.style} onValueChange={(v) => set("style", v)} options={[{ value: "structured", label: t("structured") }, { value: "free", label: t("free") }]} className="w-max" />
            </div>
          </div>

          <fieldset data-flow="im-ae-who" className="flex flex-col gap-2">
            <legend className="pb-2 text-sm font-semibold">
              {t("who")} <span className="text-destructive">*</span>
            </legend>
            <div className="overflow-hidden rounded-lg border">
              <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_72px_72px_36px] gap-2 bg-muted px-3 py-2 text-xs font-medium text-muted-foreground sm:grid">
                <span>{t("group")}</span>
                <span>{t("sex")}</span>
                <span>{t("from")}</span>
                <span>{t("to")}</span>
                <span className="sr-only">{t("remove")}</span>
              </div>
              {groups.map((g, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 border-t px-3 py-2 first:border-t-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_72px_72px_36px] sm:first:border-t">
                  <Select value={g.kind} onValueChange={(v) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, kind: v as Group["kind"], from: v === "adults" ? "18" : "1", to: v === "adults" ? "" : "17" } : x)))}>
                    <SelectTrigger className="h-8 w-full" aria-label={t("group")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="adults">{t("adults")}</SelectItem>
                      <SelectItem value="children">{t("children")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={g.sex} onValueChange={(v) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, sex: v as Group["sex"] } : x)))}>
                    <SelectTrigger className="h-8 w-full" aria-label={t("sex")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="both">{t("both")}</SelectItem>
                      <SelectItem value="female">{t("female")}</SelectItem>
                      <SelectItem value="male">{t("male")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input aria-label={t("from")} inputMode="numeric" dir="ltr" value={g.from} aria-invalid={(tried && g.from === "") || undefined} onChange={(e) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, from: whole(e.target.value, 130) } : x)))} className="h-8 tabular-nums rtl:text-right" />
                  <Input aria-label={t("to")} inputMode="numeric" dir="ltr" value={g.to} placeholder="—" aria-invalid={(tried && badAge(g)) || undefined} onChange={(e) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, to: whole(e.target.value, 130) } : x)))} className="h-8 tabular-nums rtl:text-right" />
                  <Button variant="ghost" size="icon-sm" onClick={() => setGroups((gs) => gs.filter((_, j) => j !== i))} aria-label={t("remove")} className="justify-self-end">
                    <Icon name="trash" size={18} />
                  </Button>
                </div>
              ))}
            </div>
            <Button variant="outline" size="sm" className="self-start" disabled={groups.length >= MAX_GROUPS} data-invalid={(tried && groups.length === 0) || undefined} onClick={() => setGroups((gs) => [...gs, { kind: "adults", sex: "both", from: "18", to: "" }])}>
              <Icon name="add" size={18} />
              {t("addGroup")}
            </Button>
            {tried && groups.length === 0 && <span className="text-xs text-destructive">{t("needGroup")}</span>}
            {tried && groups.some((g) => g.from === "") && <span className="text-xs text-destructive">{t("need")}</span>}
            {tried && groups.some(badAge) && <span className="text-xs text-destructive">{t("ageOrder")}</span>}
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("sedation")}>{(p) => <Input {...p} inputMode="decimal" dir="ltr" value={f.sedation} onChange={(e) => set("sedation", decimal(e.target.value, 18))} end={<span className="text-xs text-muted-foreground">{t("years")}</span>} className="tabular-nums rtl:text-right" />}</Field>
            <Field label={t("maxWeight")}>{(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.maxWeight} onChange={(e) => set("maxWeight", whole(e.target.value, 1000))} placeholder="—" className="tabular-nums rtl:text-right" />}</Field>
            <Field label={t("repeat")} helper={t("repeatHint")}>
              {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.repeat} onChange={(e) => set("repeat", whole(e.target.value, 3650))} className="tabular-nums rtl:text-right" />}
            </Field>
          </div>

          <Notice tone="info">{t("criticalNote")}</Notice>

          <label data-flow="im-ae-order-now" className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium">{t("orderNow")}</span>
              <span className="text-xs text-muted-foreground">{t("orderNowHint")}</span>
            </span>
            <Switch checked={f.orderNow} onCheckedChange={(v) => set("orderNow", v)} />
          </label>
        </>
      )}
      {failed && <Notice tone="destructive">{failed}</Notice>}
      </div>
    </ResponsiveDialog>
  )
}

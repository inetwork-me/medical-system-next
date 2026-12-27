"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { addPhysioExercise, ApiError, getPhysioExerciseOptions, listPhysioExercises, type ApiPhysioArea, type ApiPhysioEquipment, type ApiPhysioExerciseOptions, type ApiPhysioGroupKind, type ApiPhysioLevel } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { decimal, numberOrNull, textOrNull, whole } from "../digits"
import { Notice, ltrRun } from "../parts"

const AREAS: ApiPhysioArea[] = ["knee", "back_neck", "shoulder", "balance", "hip", "ankle", "neuro", "pediatric", "womens_health"]
const LEVELS: ApiPhysioLevel[] = ["easy", "medium", "hard"]
const EQUIPMENT: { key: ApiPhysioEquipment; label: "mat" | "ankleWeight" | "band" | "ball" }[] = [
  { key: "mat", label: "mat" },
  { key: "ankle_weight", label: "ankleWeight" },
  { key: "band", label: "band" },
  { key: "ball", label: "ball" },
]
const KINDS: ApiPhysioGroupKind[] = ["adults", "children", "older"]
type Sex = "all" | "male" | "female"
type Group = { kind: ApiPhysioGroupKind; sex: Sex; from: string; to: string }

const CODE = /^EX-\d{3}$/
const LINK = /^https:\/\/[^\s/]+\.[^\s]+$/i
/** The API's highest week. */
const MAX_WEEK = 520
const badWeeks = (g: Group) => g.to !== "" && g.from !== "" && Number(g.to) < Number(g.from)

/** Chip toggle (Equipment): pill, primary when on. */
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
 * Add an exercise on the API (2 steps). It opens empty with the next free code of the area. The code is looked up on Next and checked again when it is
 * saved; a failed save keeps the dialog open with everything typed. The video link is only kept: nothing opens it.
 */
export function AddExerciseLive({ onOpenChange, onSaved }: { onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const t = useTranslations("physiotherapy.addEx")
  const tl = useTranslations("physiotherapy.addEx.live")
  const tx = useTranslations("physiotherapy.exercises")
  const ta = useTranslations("physiotherapy.area")
  const tc = useTranslations("common.actions")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const form = React.useRef<HTMLDivElement>(null)
  const [options, setOptions] = React.useState<ApiPhysioExerciseOptions | null>(null)
  const [optionsFailed, setOptionsFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [step, setStep] = React.useState<1 | 2>(1)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  /** The code the server said is used: the message goes as soon as the code changes. */
  const [taken, setTaken] = React.useState<string | null>(null)
  /** The link the server refused: the message goes as soon as the link changes. */
  const [badLink, setBadLink] = React.useState<string | null>(null)
  const [f, setF] = React.useState({
    nameAr: "",
    nameEn: "",
    area: "knee" as ApiPhysioArea,
    /** Null until it is typed: the next free code of the area shows. */
    code: null as string | null,
    level: "" as ApiPhysioLevel | "",
    shownAs: "video" as "video" | "photos",
    position: "",
    muscle: "",
    time: "",
    pain: true,
    sets: "",
    reps: "",
    rest: "",
    video: "",
    stage: "",
    progression: "",
    maxLevel: "1",
    notBefore: "",
    maxWeight: "",
    perDay: "",
    painText: "",
    prescribe: true,
  })
  const [equip, setEquip] = React.useState<ApiPhysioEquipment[]>([])
  const [groups, setGroups] = React.useState<Group[]>([])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))
  const setGroup = (i: number, v: Partial<Group>) => setGroups((s) => s.map((g, j) => (j === i ? { ...g, ...v } : g)))

  // Asked for each time the dialog opens: the free codes change with every exercise.
  React.useEffect(() => {
    const c = new AbortController()
    getPhysioExerciseOptions(c.signal).then(
      (res) => {
        if (!c.signal.aborted) setOptions(res.data)
      },
      () => {
        if (!c.signal.aborted) setOptionsFailed(true)
      }
    )
    return () => c.abort()
  }, [attempt])

  // The first field with an error gets the focus, after its message is drawn.
  const focusError = () => window.requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus())

  const code = (f.code ?? options?.next_codes[f.area] ?? "").trim().toUpperCase()
  const codeTaken = taken !== null && taken === code
  const link = f.video.trim()
  const e1 = {
    nameAr: !f.nameAr.trim(),
    nameEn: !f.nameEn.trim(),
    code: !CODE.test(code) || codeTaken,
    level: f.level === "",
    sets: !(Number(f.sets) > 0),
    reps: !(Number(f.reps) > 0),
    video: link !== "" && (!LINK.test(link) || link === badLink),
  }
  const ok1 = !Object.values(e1).some(Boolean)
  const ok2 = !!f.stage.trim() && groups.length > 0 && groups.every((g) => g.from !== "" && !badWeeks(g)) && Number(f.perDay) > 0
  const err = (k: keyof typeof e1, msg: string) => (tried && e1[k] ? msg : undefined)
  const unused = KINDS.filter((k) => !groups.some((g) => g.kind === k))

  const next = async () => {
    setTried(true)
    setFailed(false)
    if (!ok1) return focusError()
    setBusy(true)
    // The start of a code matches, so an exact match is on the first page. A failed look-up is no answer: the save checks again.
    const used = await listPhysioExercises({ search: code, area: null }, 1).then(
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
    setFailed(false)
    if (!ok1 || !ok2 || f.level === "") return focusError()
    setBusy(true)
    try {
      const { data } = await addPhysioExercise({
        name_en: f.nameEn.trim(),
        name_ar: f.nameAr.trim(),
        area: f.area,
        level: f.level,
        code,
        shown_as: f.shownAs,
        equipment: equip,
        position: textOrNull(f.position),
        muscle: textOrNull(f.muscle),
        minutes: numberOrNull(f.time),
        warn_pain: f.pain,
        sets: Number(f.sets),
        reps: Number(f.reps),
        rest_seconds: numberOrNull(f.rest),
        video_url: textOrNull(f.video),
        stage: f.stage.trim(),
        progression: textOrNull(f.progression),
        max_level: Number(f.maxLevel),
        groups: groups.map((g) => ({ kind: g.kind, sex: g.sex === "all" ? null : g.sex, from_week: Number(g.from), to_week: numberOrNull(g.to) })),
        not_before_week: numberOrNull(f.notBefore),
        max_weight_kg: numberOrNull(f.maxWeight),
        times_a_day: Number(f.perDay),
        pain_warning: textOrNull(f.painText),
        active: f.prescribe,
      })
      onSaved()
      onOpenChange(false)
      toast.success(<bdi>{t("toast", { name: ar ? data.name_ar : data.name_en })}</bdi>, { description: <bdi>{t(data.active ? "toastText" : "toastOff", { code: ltrRun(data.code) })}</bdi> })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.fieldErrors?.code) {
        setTaken(code)
        setStep(1)
        return focusError()
      }
      if (e instanceof ApiError && e.fieldErrors?.video_url) {
        setBadLink(link)
        setStep(1)
        return focusError()
      }
      setFailed(true)
    }
  }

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
          <Button onClick={() => void next()} disabled={busy || !options}>
            {t("next")}
          </Button>
        ) : (
          <Button onClick={() => void add()} disabled={busy}>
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
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setOptionsFailed(false)
                    setAttempt((n) => n + 1)
                  }}
                >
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
                <Field label={t("nameAr")} required error={err("nameAr", t("need"))}>
                  {(p) => <Input {...p} maxLength={120} dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} />}
                </Field>
                <Field label={t("nameEn")} required error={err("nameEn", t("need"))}>
                  {(p) => <Input {...p} maxLength={120} dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} className="rtl:text-right" />}
                </Field>
                <Field label={t("area")} required>
                  {(p) => (
                    <Select value={f.area} onValueChange={(v) => setF((s) => ({ ...s, area: v as ApiPhysioArea, code: null }))}>
                      <SelectTrigger {...p} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {AREAS.map((a) => (
                          <SelectItem key={a} value={a}>
                            {ta(a)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
                <Field label={t("code")} required helper={t("codeHint", { area: ta(f.area) })} error={err("code", codeTaken ? t("codeTaken") : t("codeBad"))}>
                  {(p) => <Input {...p} dir="ltr" maxLength={6} value={f.code ?? code} onChange={(e) => set("code", e.target.value.toUpperCase())} className="tabular-nums rtl:text-right" />}
                </Field>
                <Field label={t("level")} required error={err("level", t("need"))}>
                  {(p) => (
                    <Select value={f.level} onValueChange={(v) => set("level", v as ApiPhysioLevel)}>
                      <SelectTrigger {...p} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEVELS.map((l) => (
                          <SelectItem key={l} value={l}>
                            {tx(`level.${l}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              </div>
              <div className="flex flex-col gap-1.5">
                <span id="ex-shown" className="text-xs font-medium text-foreground">
                  {t("shownAs")}
                </span>
                <Segmented
                  aria-labelledby="ex-shown"
                  value={f.shownAs}
                  onValueChange={(v) => set("shownAs", v)}
                  options={[
                    { value: "video", label: t("video") },
                    { value: "photos", label: t("photos"), title: tv("notAvailable") },
                  ]}
                />
                {f.shownAs === "photos" && <span className="text-xs text-muted-foreground">{tv("notAvailable")}</span>}
              </div>
              <div className="flex flex-col gap-1.5">
                <span id="ex-equip" className="text-xs font-medium text-foreground">
                  {t("equipment")}
                </span>
                <div role="group" aria-labelledby="ex-equip" className="flex flex-wrap gap-1.5">
                  {EQUIPMENT.map((e) => (
                    <Chip key={e.key} on={equip.includes(e.key)} onClick={() => setEquip((s) => (s.includes(e.key) ? s.filter((x) => x !== e.key) : [...s, e.key]))}>
                      {t(`equip.${e.label}`)}
                    </Chip>
                  ))}
                  <Chip on={equip.length === 0} onClick={() => setEquip([])}>
                    {t("equip.none")}
                  </Chip>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t("position")}>{(p) => <Input {...p} maxLength={160} value={f.position} onChange={(e) => set("position", e.target.value)} placeholder={t("positionHint")} />}</Field>
                <Field label={t("muscle")}>{(p) => <Input {...p} maxLength={120} value={f.muscle} onChange={(e) => set("muscle", e.target.value)} placeholder={t("muscleHint")} />}</Field>
                <Field label={t("time")}>
                  {(p) => (
                    <Select value={f.time} onValueChange={(v) => set("time", v)}>
                      <SelectTrigger {...p} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["2", "5", "10", "15"].map((m) => (
                          <SelectItem key={m} value={m}>
                            {t("minutes", { n: Number(m) })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              </div>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
                <span className="min-w-0 flex-1 text-sm font-medium">{t("pain")}</span>
                <Switch checked={f.pain} onCheckedChange={(v) => set("pain", v)} aria-label={t("pain")} />
              </label>
            </fieldset>
            <fieldset className="flex flex-col gap-3">
              <legend className="pb-2 text-sm font-semibold">{t("dose")}</legend>
              <div className="grid grid-cols-3 gap-3">
                <Field label={t("sets")} required error={err("sets", t("need"))}>
                  {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.sets} onChange={(e) => set("sets", whole(e.target.value, 50))} className="tabular-nums rtl:text-right" />}
                </Field>
                <Field label={t("reps")} required error={err("reps", t("need"))}>
                  {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.reps} onChange={(e) => set("reps", whole(e.target.value, 500))} className="tabular-nums rtl:text-right" />}
                </Field>
                <Field label={t("rest")}>
                  {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.rest} onChange={(e) => set("rest", whole(e.target.value, 3600))} className="tabular-nums rtl:text-right" />}
                </Field>
              </div>
              <Field label={t("videoLink")} helper={tv("thirdParty")} error={err("video", t("linkBad"))}>
                {(p) => <Input {...p} type="url" maxLength={500} dir="ltr" value={f.video} onChange={(e) => set("video", e.target.value)} startIcon={<Icon name="link-2" size={18} />} className="rtl:text-right" />}
              </Field>
            </fieldset>
          </>
        ) : (
          <>
            <fieldset className="flex flex-col gap-3">
              <legend className="pb-2 text-sm font-semibold">{t("byStage")}</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t("stage")} required error={tried && !f.stage.trim() ? t("need") : undefined}>
                  {(p) => <Input {...p} maxLength={120} value={f.stage} onChange={(e) => set("stage", e.target.value)} placeholder={t("stageHint")} />}
                </Field>
                <Field label={t("progression")}>{(p) => <Input {...p} maxLength={200} value={f.progression} onChange={(e) => set("progression", e.target.value)} placeholder={t("progressionHint")} />}</Field>
                <Field label={t("maxLevel")}>
                  {(p) => (
                    <Select value={f.maxLevel} onValueChange={(v) => set("maxLevel", v)}>
                      <SelectTrigger {...p} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["1", "2", "3"].map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-3">
              <legend className="pb-2 text-sm font-semibold">
                {t("who")} <span className="text-destructive">*</span>
              </legend>
              <div className="overflow-hidden rounded-lg border">
                <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_84px_84px_36px] gap-2 bg-muted px-3 py-2 text-xs font-medium text-muted-foreground sm:grid">
                  <span>{t("col.group")}</span>
                  <span>{t("col.sex")}</span>
                  <span>{t("col.from")}</span>
                  <span>{t("col.to")}</span>
                  <span className="sr-only">{t("removeGroup")}</span>
                </div>
                {groups.map((g, i) => (
                  <div key={g.kind} className="grid grid-cols-2 gap-2 border-t px-3 py-2 first:border-t-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_84px_84px_36px] sm:first:border-t">
                    <Select value={g.kind} onValueChange={(v) => setGroup(i, { kind: v as ApiPhysioGroupKind })}>
                      <SelectTrigger className="h-8 w-full" aria-label={t("col.group")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {KINDS.filter((k) => k === g.kind || unused.includes(k)).map((k) => (
                          <SelectItem key={k} value={k}>
                            {t(`groups.${k}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={g.sex} onValueChange={(v) => setGroup(i, { sex: v as Sex })}>
                      <SelectTrigger className="h-8 w-full" aria-label={t("col.sex")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["all", "male", "female"] as const).map((s) => (
                          <SelectItem key={s} value={s}>
                            {t(`sex.${s}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input aria-label={t("col.from")} placeholder={t("col.from")} inputMode="numeric" dir="ltr" value={g.from} aria-invalid={(tried && g.from === "") || undefined} onChange={(e) => setGroup(i, { from: whole(e.target.value, MAX_WEEK) })} className="h-8 tabular-nums sm:placeholder:text-transparent rtl:text-right" />
                    <Input aria-label={t("col.to")} placeholder={t("col.to")} inputMode="numeric" dir="ltr" value={g.to} aria-invalid={(tried && badWeeks(g)) || undefined} onChange={(e) => setGroup(i, { to: whole(e.target.value, MAX_WEEK) })} className="h-8 tabular-nums sm:placeholder:text-transparent rtl:text-right" />
                    <Button variant="ghost" size="icon-sm" onClick={() => setGroups((s) => s.filter((_, j) => j !== i))} aria-label={t("removeGroup")} className="justify-self-end">
                      <Icon name="trash" size={18} />
                    </Button>
                  </div>
                ))}
              </div>
              {unused.length > 0 && (
                <Button variant="outline" size="sm" className="w-fit" data-invalid={(tried && groups.length === 0) || undefined} onClick={() => setGroups((s) => [...s, { kind: unused[0], sex: "all", from: "", to: "" }])}>
                  <Icon name="add" size={18} />
                  {t("addGroup")}
                </Button>
              )}
              {tried && groups.length === 0 && <span className="text-xs text-destructive">{t("needGroup")}</span>}
              {tried && groups.some((g) => g.from === "") && <span className="text-xs text-destructive">{t("need")}</span>}
              {tried && groups.some(badWeeks) && <span className="text-xs text-destructive">{t("weekOrder")}</span>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label={t("notBefore")}>
                  {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.notBefore} onChange={(e) => set("notBefore", whole(e.target.value, MAX_WEEK))} className="tabular-nums rtl:text-right" />}
                </Field>
                <Field label={t("maxWeight")}>
                  {(p) => <Input {...p} inputMode="decimal" dir="ltr" value={f.maxWeight} onChange={(e) => set("maxWeight", decimal(e.target.value, 100))} className="tabular-nums rtl:text-right" />}
                </Field>
                <Field label={t("perDay")} required error={tried && !(Number(f.perDay) > 0) ? t("need") : undefined}>
                  {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.perDay} onChange={(e) => set("perDay", whole(e.target.value, 24))} className="tabular-nums rtl:text-right" />}
                </Field>
              </div>
              <Field label={t("painWarn")}>{(p) => <Textarea {...p} rows={2} maxLength={300} value={f.painText} onChange={(e) => set("painText", e.target.value)} placeholder={t("painWarnHint")} />}</Field>
            </fieldset>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">{t("prescribe")}</span>
                <span className="text-xs text-muted-foreground">{t("prescribeText")}</span>
              </span>
              <Switch checked={f.prescribe} onCheckedChange={(v) => set("prescribe", v)} aria-label={t("prescribe")} />
            </label>
          </>
        )}
        {failed && <Notice tone="destructive">{tl("saveFailed")}</Notice>}
      </div>
    </ResponsiveDialog>
  )
}

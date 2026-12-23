"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { B } from "../data"
import { ltrRun } from "../parts"
import { ptCan } from "../roles"
import { addExercise, useExercises } from "../store"
import { usePtText } from "../text"
import type { Exercise, ExerciseArea } from "../types"

export const AREA_LIST: ExerciseArea[] = ["knee", "back_neck", "shoulder", "balance", "hip", "ankle", "neuro", "pediatric", "womens_health"]
const AREA_BASE: Record<ExerciseArea, number> = { knee: 100, back_neck: 200, balance: 210, shoulder: 300, womens_health: 400, neuro: 500, hip: 600, pediatric: 700, ankle: 800 }
const EQUIPMENT = ["mat", "ankleWeight", "band", "ball", "none"] as const
type Equip = (typeof EQUIPMENT)[number]
type Group = { group: "adults" | "children" | "older"; sex: "all" | "male" | "female"; from: number; to?: number }
const num = (v: string) => (v.trim() === "" ? NaN : Number(v))

/**
 * Overlay · Add exercise to the library, 2 steps. Step 1 · Details: name AR / EN, code (next free in the area), area,
 * shown as video or photo steps, equipment, start position, muscle, time, pain warning, dose (sets, reps, rest) and the
 * video link. Step 2 · Dose and safety: stage, progression, max level, who can do it (groups, from / to week), not
 * before week, max ankle weight, times a day, the pain warning text, and "Therapists can prescribe it now".
 */
export function AddExerciseDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.addEx")
  const ta = useTranslations("physiotherapy.area")
  const { b } = usePtText()
  const list = useExercises()
  const [step, setStep] = React.useState<1 | 2>(1)
  const [tried, setTried] = React.useState(false)
  const nextCode = React.useCallback(
    (a: ExerciseArea) => {
      const base = AREA_BASE[a]
      const used = new Set(list.map((e) => Number(e.code.replace(/\D/g, ""))))
      // The design's sample: the next free knee code is EX-142.
      let n = a === "knee" ? 142 : base + 1
      while (used.has(n)) n++
      return `EX-${String(n).padStart(3, "0")}`
    },
    [list]
  )
  const [area, setArea] = React.useState<ExerciseArea>("knee")
  const [f, setF] = React.useState({
    nameAr: "رفع الرجل على الجنب",
    nameEn: "Side-lying leg raise",
    code: nextCode("knee"),
    shownAs: "video" as "video" | "photos",
    position: "",
    muscle: "",
    time: "5",
    pain: true,
    sets: "3",
    reps: "12",
    rest: "30",
    video: "library/ex-142.mp4",
    stage: "",
    progression: "",
    maxLevel: "1",
    notBefore: "",
    maxWeight: "3",
    perDay: "",
    painText: "",
    prescribe: true,
  })
  const [equip, setEquip] = React.useState<Equip[]>(["mat", "ankleWeight"])
  const [groups, setGroups] = React.useState<Group[]>([
    { group: "adults", sex: "all", from: 12 },
    { group: "children", sex: "all", from: 10 },
  ])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))
  const pickArea = (a: ExerciseArea) => {
    setArea(a)
    setF((s) => ({ ...s, code: nextCode(a), video: `library/${nextCode(a).toLowerCase()}.mp4` }))
  }
  const toggle = (e: Equip) => setEquip((s) => (e === "none" ? ["none"] : s.includes(e) ? s.filter((x) => x !== e) : [...s.filter((x) => x !== "none"), e]))
  const codeTaken = list.some((e) => e.code === f.code.trim().toUpperCase())
  const e1 = {
    nameEn: !f.nameEn.trim(),
    nameAr: !f.nameAr.trim(),
    code: !/^EX-\d{3}$/.test(f.code.trim().toUpperCase()) || codeTaken,
    sets: !(num(f.sets) > 0),
    reps: !(num(f.reps) > 0),
  }
  const ok1 = !Object.values(e1).some(Boolean)
  const ok2 = !!f.stage.trim() && groups.length > 0
  const err = (k: keyof typeof e1, msg: string) => (tried && e1[k] ? msg : undefined)

  const next = () => {
    setTried(true)
    if (!ok1) return
    setTried(false)
    setStep(2)
  }
  const add = () => {
    setTried(true)
    if (!ok1 || !ok2 || !ptCan("library")) return
    const code = f.code.trim().toUpperCase()
    const equipment = equip.filter((x) => x !== "none").map((x) => B(t(`equipEn.${x}`), t(`equipAr.${x}`)))
    const dose = `${f.sets} × ${f.reps}`
    const ex: Exercise = {
      code,
      nameEn: f.nameEn.trim(),
      nameAr: f.nameAr.trim(),
      area,
      muscle: f.muscle.trim() ? B(f.muscle.trim(), f.muscle.trim()) : undefined,
      startPosition: f.position.trim() ? B(f.position.trim(), f.position.trim()) : undefined,
      equipment,
      shownAs: f.shownAs,
      video: f.video.trim() || undefined,
      defaultDose: { sets: num(f.sets), reps: num(f.reps), restSec: num(f.rest) || undefined, perDay: num(f.perDay) || undefined, text: B(dose, dose) },
      level: "easy",
      stages: [{ stage: B(f.stage.trim(), f.stage.trim()), notBeforeWeek: num(f.notBefore) || 0, progression: f.progression.trim() ? B(f.progression.trim(), f.progression.trim()) : undefined, maxLevel: num(f.maxLevel) || 1 }],
      groups: groups.map((g) => ({ group: B(t(`groupEn.${g.group}`), t(`groupAr.${g.group}`)), sex: g.sex, fromWeek: g.from, toWeek: g.to })),
      painWarning: f.pain,
      painText: f.painText.trim() ? B(f.painText.trim(), f.painText.trim()) : undefined,
      active: f.prescribe,
    }
    addExercise(ex)
    onOpenChange(false)
    toast.success(<bdi>{t("toast", { name: b({ en: ex.nameEn, ar: ex.nameAr }) })}</bdi>, { description: <bdi>{t(f.prescribe ? "toastText" : "toastOff", { code: ltrRun(code) })}</bdi> })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t(step === 1 ? "step1" : "step2")}
      icon="add-square"
      width="sm:max-w-160"
      secondary={
        step === 1 ? (
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setStep(1)}>
            {t("back")}
          </Button>
        )
      }
      primary={
        step === 1 ? (
          <Button onClick={next} data-flow="py-ax-next">
            {t("next")}
          </Button>
        ) : (
          <Button onClick={add} disabled={!ptCan("library")} data-flow="py-ax-save">
            <Icon name="add" size={20} />
            {t("add")}
          </Button>
        )
      }
    >
      <ol className="flex items-center gap-2 text-xs font-medium" aria-label={t("steps")}>
        {[1, 2].map((n) => (
          <li key={n} className={cn("flex items-center gap-2", n === 2 && "flex-1")} aria-current={step === n ? "step" : undefined}>
            {n === 2 && <span className="h-px w-6 bg-border" aria-hidden />}
            <span className={cn("flex size-5 items-center justify-center rounded-full tabular-nums", step >= n ? "bg-primary text-primary-foreground" : "border bg-muted text-muted-foreground")}>{n}</span>
            <span className={step === n ? "text-foreground" : "text-muted-foreground"}>{t(n === 1 ? "s1" : "s2")}</span>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="pb-2 text-sm font-semibold">{t("basics")}</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("nameAr")} required error={err("nameAr", t("need"))}>
                {(p) => <Input {...p} data-flow="py-ax-nameAr" dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} />}
              </Field>
              <Field label={t("nameEn")} required error={err("nameEn", t("need"))}>
                {(p) => <Input {...p} data-flow="py-ax-nameEn" dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} className="rtl:text-right" />}
              </Field>
              <Field label={t("area")}>
                {(p) => (
                  <Select value={area} onValueChange={(v) => pickArea(v as ExerciseArea)}>
                    <SelectTrigger {...p} data-flow="py-ax-area" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AREA_LIST.map((a) => (
                        <SelectItem key={a} value={a}>
                          {ta(a)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("code")} helper={t("codeHint", { area: ta(area) })} error={err("code", codeTaken ? t("codeTaken") : t("codeBad"))}>
                {(p) => <Input {...p} dir="ltr" value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} className="tabular-nums rtl:text-right" />}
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
                  { value: "photos", label: t("photos") },
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span id="ex-equip" className="text-xs font-medium text-foreground">
                {t("equipment")}
              </span>
              <div role="group" aria-labelledby="ex-equip" className="flex flex-wrap gap-1.5">
                {EQUIPMENT.map((e) => {
                  const on = equip.includes(e)
                  return (
                    <button
                      key={e}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(e)}
                      className={cn(
                        "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {t(`equip.${e}`)}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t("position")}>{(p) => <Input {...p} value={f.position} onChange={(e) => set("position", e.target.value)} placeholder={t("positionHint")} />}</Field>
              <Field label={t("muscle")}>{(p) => <Input {...p} value={f.muscle} onChange={(e) => set("muscle", e.target.value)} placeholder={t("muscleHint")} />}</Field>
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
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.sets} data-flow="py-ax-sets" onChange={(e) => set("sets", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("reps")} required error={err("reps", t("need"))}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.reps} data-flow="py-ax-reps" onChange={(e) => set("reps", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("rest")}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.rest} onChange={(e) => set("rest", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
              </Field>
            </div>
            <Field label={t("videoLink")}>{(p) => <Input {...p} dir="ltr" value={f.video} onChange={(e) => set("video", e.target.value)} startIcon={<Icon name="link-2" size={18} />} className="rtl:text-right" />}</Field>
          </fieldset>
        </>
      ) : (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="pb-2 text-sm font-semibold">{t("byStage")}</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t("stage")} required error={tried && !f.stage.trim() ? t("need") : undefined}>
                {(p) => <Input {...p} data-flow="py-ax-stage" value={f.stage} onChange={(e) => set("stage", e.target.value)} placeholder={t("stageHint")} />}
              </Field>
              <Field label={t("progression")}>{(p) => <Input {...p} value={f.progression} onChange={(e) => set("progression", e.target.value)} placeholder={t("progressionHint")} />}</Field>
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
            <legend className="pb-2 text-sm font-semibold">{t("who")}</legend>
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted text-xs text-muted-foreground">
                  <tr>
                    <th className="h-9 px-3 text-start font-medium">{t("col.group")}</th>
                    <th className="h-9 px-3 text-start font-medium">{t("col.sex")}</th>
                    <th className="h-9 px-3 text-start font-medium">{t("col.from")}</th>
                    <th className="h-9 px-3 text-start font-medium">{t("col.to")}</th>
                    <th className="h-9 w-10 px-1" />
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g, i) => (
                    <tr key={i} className="border-t">
                      <td className="px-3 py-2">{t(`groups.${g.group}`)}</td>
                      <td className="px-3 py-2 text-muted-foreground">{t(`sex.${g.sex}`)}</td>
                      <td className="px-3 py-2 tabular-nums">{g.from}</td>
                      <td className="px-3 py-2 text-muted-foreground tabular-nums">{g.to ?? "—"}</td>
                      <td className="px-1 py-2">
                        <Button variant="ghost" size="icon-sm" onClick={() => setGroups((s) => s.filter((_, j) => j !== i))} aria-label={t("removeGroup")}>
                          <Icon name="trash" size={18} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {groups.length < 3 && (
              <Button variant="outline" size="sm" className="w-fit" onClick={() => setGroups((s) => [...s, { group: "older", sex: "all", from: 4 }])}>
                <Icon name="add" size={18} />
                {t("addGroup")}
              </Button>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t("notBefore")}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.notBefore} onChange={(e) => set("notBefore", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("maxWeight")}>
                {(p) => <Input {...p} inputMode="decimal" dir="ltr" value={f.maxWeight} onChange={(e) => set("maxWeight", e.target.value.replace(/[^\d.]/g, ""))} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("perDay")}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.perDay} onChange={(e) => set("perDay", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
              </Field>
            </div>
            <Field label={t("painWarn")}>{(p) => <Textarea {...p} rows={2} value={f.painText} onChange={(e) => set("painText", e.target.value)} placeholder={t("painWarnHint")} />}</Field>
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
    </ResponsiveDialog>
  )
}

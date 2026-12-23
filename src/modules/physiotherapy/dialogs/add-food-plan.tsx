"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ltrRun } from "../parts"
import { ptCan } from "../roles"
import { addTemplate, useTemplates } from "../store"
import type { FoodGoal } from "../types"

export const GOALS: FoodGoal[] = ["weight", "muscle", "bone", "diabetes", "other"]
const num = (v: string) => (v.trim() === "" ? NaN : Number(v))

/**
 * Overlay · Add food plan (template): name AR / EN, code (next FP-xx), goal, calories and protein a day, and "Therapists
 * can assign it now" (Active). The dietitian fills the meals when the template is first applied to a plan.
 */
export function AddFoodPlanDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.addFood")
  const tg = useTranslations("physiotherapy.foodplans.goal")
  const list = useTemplates()
  const code = React.useMemo(() => `FP-${String(Math.max(0, ...list.map((x) => Number(x.code.replace(/\D/g, "")))) + 1).padStart(2, "0")}`, [list])
  const [tried, setTried] = React.useState(false)
  const [f, setF] = React.useState({ nameAr: "", nameEn: "", goal: "muscle" as FoodGoal, kcal: "2000", protein: "100", active: true })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))
  const kcal = num(f.kcal)
  const protein = num(f.protein)
  const errs = {
    nameAr: !f.nameAr.trim(),
    nameEn: !f.nameEn.trim(),
    kcal: !(kcal >= 800 && kcal <= 4000),
    protein: !(protein >= 20 && protein <= 250),
  }
  const save = () => {
    setTried(true)
    if (Object.values(errs).some(Boolean)) return
    addTemplate({ code, nameEn: f.nameEn.trim(), nameAr: f.nameAr.trim(), goal: f.goal, kcal, proteinG: protein, patients: 0, tags: [], active: f.active })
    onOpenChange(false)
    toast.success(t("added"), { description: <bdi>{`${f.nameEn.trim()} · ${ltrRun(code)}`}</bdi> })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="health"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={!ptCan("library")} data-flow="py-af-save">
          {t("save")}
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("nameAr")} required error={tried && errs.nameAr ? t("need") : undefined}>
          {(p) => <Input {...p} data-flow="py-af-nameAr" dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} placeholder="أكل لين بعد العملية" />}
        </Field>
        <Field label={t("nameEn")} required error={tried && errs.nameEn ? t("need") : undefined}>
          {(p) => <Input {...p} data-flow="py-af-nameEn" dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} placeholder="Soft diet after surgery" className="rtl:text-right" />}
        </Field>
        <Field label={t("code")} helper={t("codeHint")}>
          {(p) => <Input {...p} dir="ltr" value={code} readOnly className="tabular-nums rtl:text-right" />}
        </Field>
        <Field label={t("goal")}>
          {(p) => (
            <Select value={f.goal} onValueChange={(v) => set("goal", v as FoodGoal)}>
              <SelectTrigger {...p} data-flow="py-af-goal" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GOALS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {tg(g)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("kcal")} required error={tried && errs.kcal ? t("kcalRange") : undefined}>
          {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.kcal} data-flow="py-af-kcal" onChange={(e) => set("kcal", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
        </Field>
        <Field label={t("protein")} required error={tried && errs.protein ? t("proteinRange") : undefined}>
          {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.protein} data-flow="py-af-protein" onChange={(e) => set("protein", e.target.value.replace(/\D/g, ""))} className="tabular-nums rtl:text-right" />}
        </Field>
      </div>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{t("active")}</span>
          <span className="text-xs text-muted-foreground">{t("activeText")}</span>
        </span>
        <Switch checked={f.active} onCheckedChange={(v) => set("active", v)} aria-label={t("active")} />
      </label>
    </ResponsiveDialog>
  )
}

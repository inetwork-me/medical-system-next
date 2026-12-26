"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { addPhysioFoodTemplate, type ApiPhysioFoodGoal } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { whole } from "../digits"
import { Notice, ltrRun } from "../parts"

const GOALS: ApiPhysioFoodGoal[] = ["weight", "muscle", "bone", "diabetes", "other"]

/**
 * Add a food plan template on the API. It opens empty; `code` is the next free code, and the server gives the real one when it is saved, so the toast
 * says the code of the answer. A failed save keeps the dialog open with everything typed. A new template has no meals (D393).
 */
export function AddFoodPlanLive({ code, onOpenChange, onSaved }: { code: string; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const t = useTranslations("physiotherapy.addFood")
  const tg = useTranslations("physiotherapy.foodplans.goal")
  const ar = useLocale() === "ar"
  const form = React.useRef<HTMLDivElement>(null)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [f, setF] = React.useState({ nameAr: "", nameEn: "", goal: "" as ApiPhysioFoodGoal | "", kcal: "", protein: "", active: true })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))
  const kcal = Number(f.kcal)
  const protein = Number(f.protein)
  const errs = {
    nameAr: !f.nameAr.trim(),
    nameEn: !f.nameEn.trim(),
    goal: f.goal === "",
    kcal: !(kcal >= 800 && kcal <= 4000),
    protein: !(protein >= 20 && protein <= 250),
  }

  const save = async () => {
    setTried(true)
    setFailed(false)
    if (Object.values(errs).some(Boolean) || f.goal === "") {
      // The first field with an error gets the focus, after its message is drawn.
      window.requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    setBusy(true)
    try {
      const { data } = await addPhysioFoodTemplate({ name_en: f.nameEn.trim(), name_ar: f.nameAr.trim(), goal: f.goal, kcal, protein_g: protein, active: f.active })
      onSaved()
      onOpenChange(false)
      toast.success(t("added"), { description: <bdi>{`${ar ? data.name_ar : data.name_en} · ${ltrRun(data.code)}`}</bdi> })
    } catch {
      setBusy(false)
      setFailed(true)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title")}
      description={t("text")}
      icon="health"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={busy}>
          {t("save")}
        </Button>
      }
    >
      <div ref={form} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("nameAr")} required error={tried && errs.nameAr ? t("need") : undefined}>
          {(p) => <Input {...p} maxLength={120} dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} placeholder="أكل لين بعد العملية" />}
        </Field>
        <Field label={t("nameEn")} required error={tried && errs.nameEn ? t("need") : undefined}>
          {(p) => <Input {...p} maxLength={120} dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} placeholder="Soft diet after surgery" className="rtl:text-right" />}
        </Field>
        <Field label={t("code")} helper={t("codeHint")}>
          {(p) => <Input {...p} dir="ltr" value={code} readOnly className="tabular-nums rtl:text-right" />}
        </Field>
        <Field label={t("goal")} required error={tried && errs.goal ? t("need") : undefined}>
          {(p) => (
            <Select value={f.goal} onValueChange={(v) => set("goal", v as ApiPhysioFoodGoal)}>
              <SelectTrigger {...p} className="w-full">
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
          {(p) => <Input {...p} inputMode="numeric" maxLength={5} dir="ltr" value={f.kcal} onChange={(e) => set("kcal", whole(e.target.value, 99999))} className="tabular-nums rtl:text-right" />}
        </Field>
        <Field label={t("protein")} required error={tried && errs.protein ? t("proteinRange") : undefined}>
          {(p) => <Input {...p} inputMode="numeric" maxLength={4} dir="ltr" value={f.protein} onChange={(e) => set("protein", whole(e.target.value, 9999))} className="tabular-nums rtl:text-right" />}
        </Field>
      </div>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{t("active")}</span>
          <span className="text-xs text-muted-foreground">{t("activeText")}</span>
        </span>
        <Switch checked={f.active} onCheckedChange={(v) => set("active", v)} aria-label={t("active")} />
      </label>
      {failed && <Notice tone="destructive">{t("saveFailed")}</Notice>}
    </ResponsiveDialog>
  )
}

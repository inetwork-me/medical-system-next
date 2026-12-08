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
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { B, MODALITY, TEMPLATE_OPTIONS, scannersFor } from "../data"
import { Notice, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { addCatalogExam, useImagingCatalog } from "../store"
import { useImgText } from "../text"
import { MODALITIES, type CatalogExam, type Modality } from "../types"

const PREFIX: Record<Modality, string> = { xr: "XR", ct: "CT", mr: "MR", us: "US", mg: "MG", dx: "DX", fl: "FL", nm: "NM" }
type Group = NonNullable<CatalogExam["groups"]>[number]
const num = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(/[^\d.]/g, "")))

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
 * Overlay · Add exam to the catalog (2 steps). 1 · Details: names EN/AR, code (next free in the type), type,
 * plain / contrast, room, slot length, body part, position, MRI safety form, report times, price before VAT, SBS code.
 * 2 · Report and safety: template, report style, who can have it (groups by age and sex), sedation under age, max
 * weight, repeat within (days); "Doctors can order it now". Swaps to the "exam-added" toast.
 */
export function AddExamDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.addExam")
  const { b } = useImgText()
  const catalog = useImagingCatalog()
  const [step, setStep] = React.useState<1 | 2>(1)
  const [tried, setTried] = React.useState(false)
  const [type, setType] = React.useState<Modality>("mr")
  const nextCode = React.useCallback(
    (m: Modality) => {
      const nums = catalog.filter((c) => c.modality === m).map((c) => Number(c.code.replace(/\D/g, "")))
      return `${PREFIX[m]}-${nums.length ? Math.max(...nums) + 1 : (MODALITIES.indexOf(m) + 1) * 100 + 1}`
    },
    [catalog]
  )
  const [f, setF] = React.useState({
    nameEn: "MRI shoulder",
    nameAr: "رنين الكتف",
    code: nextCode("mr"),
    contrast: "plain" as "plain" | "contrast",
    rooms: ["MRI-1"] as string[],
    slot: "30",
    bodyPart: "Shoulder",
    position: "Lying on the back",
    safety: true,
    routine: "1",
    routineUnit: "day" as "h" | "day",
    stat: "1",
    price: "1300",
    sbs: "66503-00-10",
    template: "msk-shoulder",
    style: "structured" as "structured" | "free",
    sedation: "1.0",
    maxWeight: "",
    repeat: "25",
    orderNow: true,
  })
  const [groups, setGroups] = React.useState<Group[]>([
    { group: "adults", sex: "both", from: 18 },
    { group: "children", sex: "both", from: 1, to: 17 },
  ])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))

  const pickType = (m: Modality) => {
    setType(m)
    setF((s) => ({ ...s, code: nextCode(m), rooms: [scannersFor(m)[0]?.id ?? "PARTNER"], safety: m === "mr" }))
  }
  const rooms = [...scannersFor(type).map((s) => ({ id: s.id, label: s.strength ? `${s.id} · ${s.strength}` : s.id })), { id: "any", label: t("anyFree", { type: b(MODALITY[type].short) }) }, { id: "PARTNER", label: t("partner") }]
  const codeTaken = catalog.some((c) => c.code.toUpperCase() === f.code.trim().toUpperCase())
  const e1 = {
    nameEn: !f.nameEn.trim(),
    nameAr: !f.nameAr.trim(),
    code: !/^[A-Z]{2}-\d{3}$/.test(f.code.trim().toUpperCase()) || codeTaken,
    rooms: f.rooms.length === 0,
    slot: !(num(f.slot) > 0),
    routine: !(num(f.routine) > 0),
    stat: !(num(f.stat) > 0),
    price: !(num(f.price) >= 0),
  }
  const ok1 = !Object.values(e1).some(Boolean)
  const ok2 = !!f.template && groups.length > 0

  const next = () => {
    setTried(true)
    if (!ok1) return
    setTried(false)
    setStep(2)
  }
  const add = () => {
    setTried(true)
    if (!ok1 || !ok2 || !imgCan("catalog")) return
    const routineH = num(f.routine) * (f.routineUnit === "day" ? 24 : 1)
    const exam: CatalogExam = {
      code: f.code.trim().toUpperCase(),
      nameEn: f.nameEn.trim(),
      nameAr: f.nameAr.trim(),
      modality: type,
      bodyPart: B(f.bodyPart.trim() || f.nameEn.trim(), f.bodyPart.trim() || f.nameAr.trim()),
      contrast: f.contrast === "contrast",
      slotMin: num(f.slot),
      position: B(f.position, f.position),
      needsSafetyForm: f.safety,
      routineReportH: routineH,
      statReportH: num(f.stat),
      price: num(f.price),
      sbsCode: f.sbs.trim(),
      template: f.template,
      sedationUnderAge: Number.isFinite(num(f.sedation)) ? num(f.sedation) : undefined,
      maxWeightKg: Number.isFinite(num(f.maxWeight)) ? num(f.maxWeight) : undefined,
      repeatWithinDays: Number.isFinite(num(f.repeat)) ? num(f.repeat) : undefined,
      prep: f.safety ? B("Safety form", "نموذج السلامة") : f.contrast === "contrast" ? B("Kidney test", "تحليل كلى") : B("None", "ما يحتاج"),
      prepTone: f.safety ? "safety" : f.contrast === "contrast" ? "prep" : "none",
      active: f.orderNow,
      groups,
      rooms: f.rooms,
      custom: true,
    }
    addCatalogExam(exam)
    onOpenChange(false)
    toast.success(t("toast"), { description: <bdi>{t(f.orderNow ? "toastText" : "toastOff", { exam: exam.nameEn === f.nameEn ? (b({ en: exam.nameEn, ar: exam.nameAr })) : exam.nameEn, code: ltrRun(exam.code) })}</bdi> })
  }

  const err = (k: keyof typeof e1, msg: string) => (tried && e1[k] ? msg : undefined)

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
          <Button data-flow="im-ae-next" onClick={next}>
            {t("next")}
          </Button>
        ) : (
          <Button data-flow="im-ae-add" onClick={add} disabled={!imgCan("catalog")}>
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
              <Field label={t("nameEn")} required error={err("nameEn", t("need"))}>
                {(p) => <Input {...p} data-flow="im-ae-name-en" dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} className="rtl:text-right" />}
              </Field>
              <Field label={t("nameAr")} required error={err("nameAr", t("need"))}>
                {(p) => <Input {...p} data-flow="im-ae-name-ar" dir="rtl" value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} />}
              </Field>
              <Field label={t("type")} required>
                {(p) => (
                  <Select value={type} onValueChange={(v) => pickType(v as Modality)}>
                    <SelectTrigger {...p} data-flow="im-ae-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MODALITIES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {b(MODALITY[m].type)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("code")} required helper={t("codeHint", { type: b(MODALITY[type].short) })} error={err("code", codeTaken ? t("codeTaken") : t("codeFormat"))}>
                {(p) => <Input {...p} data-flow="im-ae-code" dir="ltr" value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} className="tabular-nums rtl:text-right" />}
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
              <div data-flow="im-ae-rooms" className="flex flex-wrap gap-1.5" role="group" aria-label={t("room")}>
                {rooms.map((r) => (
                  <Chip key={r.id} on={f.rooms.includes(r.id)} onClick={() => set("rooms", f.rooms.includes(r.id) ? f.rooms.filter((x) => x !== r.id) : [...f.rooms, r.id])}>
                    <bdi>{r.label}</bdi>
                  </Chip>
                ))}
              </div>
              {tried && e1.rooms && <span className="text-xs text-destructive">{t("needRoom")}</span>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t("slot")} required error={err("slot", t("need"))}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.slot} onChange={(e) => set("slot", e.target.value)} end={<span className="text-xs text-muted-foreground">{t("min")}</span>} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("bodyPart")}>{(p) => <Input {...p} value={f.bodyPart} onChange={(e) => set("bodyPart", e.target.value)} />}</Field>
              <Field label={t("position")}>{(p) => <Input {...p} value={f.position} onChange={(e) => set("position", e.target.value)} />}</Field>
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
                    <Input {...p} inputMode="numeric" dir="ltr" value={f.routine} onChange={(e) => set("routine", e.target.value)} className="flex-1 tabular-nums rtl:text-right" />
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
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.stat} onChange={(e) => set("stat", e.target.value)} end={<span className="text-xs text-muted-foreground">{t("unitH")}</span>} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("price")} required error={err("price", t("need"))}>
                {(p) => <Input {...p} data-flow="im-ae-price" inputMode="numeric" dir="ltr" value={f.price} onChange={(e) => set("price", e.target.value)} startIcon={<span className="text-xs text-muted-foreground">SAR</span>} className="tabular-nums rtl:text-right" />}
              </Field>
              <Field label={t("sbs")}>{(p) => <Input {...p} dir="ltr" value={f.sbs} onChange={(e) => set("sbs", e.target.value)} className="tabular-nums rtl:text-right" />}</Field>
            </div>
          </fieldset>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t("template")} required>
              {(p) => (
                <Select value={f.template} onValueChange={(v) => set("template", v)}>
                  <SelectTrigger {...p} data-flow="im-ae-template" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_OPTIONS.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {b(x.name)}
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
                  <Select value={g.group} onValueChange={(v) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, group: v as Group["group"], from: v === "adults" ? 18 : 1, to: v === "adults" ? undefined : 17 } : x)))}>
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
                  <Input aria-label={t("from")} inputMode="numeric" dir="ltr" value={String(g.from)} onChange={(e) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, from: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} className="h-8 tabular-nums rtl:text-right" />
                  <Input aria-label={t("to")} inputMode="numeric" dir="ltr" value={g.to === undefined ? "" : String(g.to)} placeholder="—" onChange={(e) => setGroups((gs) => gs.map((x, j) => (j === i ? { ...x, to: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : undefined } : x)))} className="h-8 tabular-nums rtl:text-right" />
                  <Button variant="ghost" size="icon-sm" onClick={() => setGroups((gs) => gs.filter((_, j) => j !== i))} aria-label={t("remove")} className="justify-self-end">
                    <Icon name="trash" size={18} />
                  </Button>
                </div>
              ))}
            </div>
            <Button variant="outline" size="sm" className="self-start" onClick={() => setGroups((gs) => [...gs, { group: "adults", sex: "both", from: 18 }])}>
              <Icon name="add" size={18} />
              {t("addGroup")}
            </Button>
            {tried && groups.length === 0 && <span className="text-xs text-destructive">{t("needGroup")}</span>}
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("sedation")}>{(p) => <Input {...p} inputMode="decimal" dir="ltr" value={f.sedation} onChange={(e) => set("sedation", e.target.value)} end={<span className="text-xs text-muted-foreground">{t("years")}</span>} className="tabular-nums rtl:text-right" />}</Field>
            <Field label={t("maxWeight")}>{(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.maxWeight} onChange={(e) => set("maxWeight", e.target.value)} placeholder="—" className="tabular-nums rtl:text-right" />}</Field>
            <Field label={t("repeat")} helper={t("repeatHint")}>
              {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={f.repeat} onChange={(e) => set("repeat", e.target.value)} className="tabular-nums rtl:text-right" />}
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
    </ResponsiveDialog>
  )
}

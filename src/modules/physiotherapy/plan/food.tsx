"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { SendToPatientDialog, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent, type SendChoice } from "@/lib/patient-send"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { B, DIETITIAN, PT_NOW } from "../data"
import { DotLabel, Notice, PtCard, PtChip, type ChipTone } from "../parts"
import { ptCan } from "../roles"
import { putFood, useFoods, useTemplates } from "../store"
import { usePtText } from "../text"
import type { FoodPlan, FoodPlanTemplate } from "../types"
import { PlanPage, usePlanPage } from "./frame"

const MEAL_DOT = ["amber", "violet", "bg-amber-200"]
const CHIP: ChipTone[] = ["info", "success", "muted"]
const fmt = (n: number) => n.toLocaleString("en-US")

/** A plan built from a template: the template's calories and protein over 3 meals (30 / 40 / 30 %), standard rules. */
function fromTemplate(planId: string, x: FoodPlanTemplate, keep?: FoodPlan): FoodPlan {
  const split = [0.3, 0.4, 0.3]
  const meals = (["breakfast", "lunch", "dinner"] as const).map((slot, i) => ({
    slot,
    kcal: Math.round((x.kcal * split[i] * 0.85) / 10) * 10,
    proteinG: Math.round(x.proteinG * split[i] * 0.85),
    items: keep?.meals[i]?.items ?? B("As the template", "حسب القالب"),
  }))
  return {
    planId,
    templateId: x.code,
    dietitianId: DIETITIAN.key,
    kcal: x.kcal,
    proteinG: x.proteinG,
    waterL: keep?.waterL ?? 2.5,
    why: B(x.nameEn, x.nameAr),
    meals,
    rules: keep?.rules ?? [
      { tag: B("Daily", "يومي"), title: B("Protein", "البروتين"), text: B(`${x.proteinG} g a day · spread over 5 meals`, `${x.proteinG} جم باليوم · على 5 وجبات`) },
      { tag: B("Daily", "يومي"), title: B("Water", "الموية"), text: B("2.5 L a day · more on gym days", "2.5 لتر باليوم · أكثر بأيام التمرين") },
    ],
    checkIns: keep?.checkIns ?? [],
    targetKg: keep?.targetKg ?? 0,
    sentToApp: false,
  }
}

/**
 * Plan page · Food plan: Daily meal plan (3 meals + 2 snacks, calories, protein, the dietitian; a card per meal with its
 * calories and protein; Send to app) and Daily targets and rules (protein, water, snacks, cut down, weight check-in),
 * with the weight check-ins plotted. Edit food plan starts from a template (FP-xx); only the dietitian signs it — with no
 * dietitian on staff a therapist can still assign a template and signing is hidden.
 */
export function PlanFood() {
  const t = useTranslations("physiotherapy.food")
  const { plan: p } = usePlanPage()
  const food = useFoods()[p.id] as FoodPlan | undefined
  const [editing, setEditing] = React.useState(false)
  const actions = (
    <>
      {ptCan("prescribe") && (
        <Button variant="outline" onClick={() => setEditing((v) => !v)} aria-pressed={editing} data-flow="py-fd-edit">
          <Icon name={editing ? "tick-circle" : "edit-2"} size={24} />
          {t(editing ? "done" : "edit")}
        </Button>
      )}
      <Button onClick={() => toast.success(t("printed"), { description: t("printedText") })} disabled={!food}>
        <Icon name="printer" size={24} />
        {t("print")}
      </Button>
    </>
  )
  return (
    <PlanPage actions={actions} side>
      {(editing || !food) && <TemplatePicker food={food} onDone={() => setEditing(false)} />}
      {food ? (
        <>
          <MealsCard food={food} />
          <RulesCard food={food} />
        </>
      ) : (
        !editing && (
          <div className="rounded-xl border bg-card">
            <EmptyState icon="health" title={t("none")} description={t("noneText")} className="py-12" />
          </div>
        )
      )}
    </PlanPage>
  )
}

function TemplatePicker({ food, onDone }: { food?: FoodPlan; onDone: () => void }) {
  const t = useTranslations("physiotherapy.food")
  const { plan: p } = usePlanPage()
  const { ar } = usePtText()
  const templates = useTemplates().filter((x) => x.active)
  const [code, setCode] = React.useState(food?.templateId ?? templates[0]?.code ?? "")
  const apply = () => {
    const x = templates.find((y) => y.code === code)
    if (!x) return
    putFood(p.id, fromTemplate(p.id, x, food))
    onDone()
    toast.success(t("applied"), { description: <bdi>{`${ar ? x.nameAr : x.nameEn} · ${x.code}`}</bdi> })
  }
  if (!ptCan("prescribe")) return null
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-end md:p-5" aria-label={t("fromTemplate")}>
      <Field label={t("fromTemplate")} className="flex-1">
        {(f) => (
          <Select value={code} onValueChange={setCode}>
            <SelectTrigger {...f} data-flow="py-fd-template" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.map((x) => (
                <SelectItem key={x.code} value={x.code}>
                  {`${ar ? x.nameAr : x.nameEn} · ${x.code}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Button onClick={apply} disabled={!code} data-flow="py-fd-apply">
        {t("apply")}
      </Button>
    </section>
  )
}

function MealsCard({ food }: { food: FoodPlan }) {
  const t = useTranslations("physiotherapy.food")
  const { plan: p } = usePlanPage()
  const { b, staffName } = usePtText()
  const dates = useDates()
  const canSign = ptCan("foodSign") && !food.signedAt
  const tt = useTranslations("send")
  const [sending, setSending] = React.useState(false)
  const reach = React.useMemo(() => reachOf(p.patient), [p.patient])
  const words = useSendWords(reach)
  const sent = (c: SendChoice) => {
    putFood(p.id, { sentToApp: c.app && reach.app, sent: sendEvent(c, PT_NOW, food.dietitianId) })
    toast.success(t("sent"), { description: `${words.cap(words.sentBy(c))} · ${t("sentText")}` })
  }
  const sign = () => {
    putFood(p.id, { signedBy: DIETITIAN.key, signedAt: PT_NOW })
    toast.success(t("signed"), { description: t("signedText", { name: staffName(DIETITIAN.key) }) })
  }
  return (
    <PtCard
      flow="py-fd-meals"
      title={t("meals")}
      text={<bdi>{`${t("mealsText", { kcal: fmt(food.kcal), protein: food.proteinG, name: staffName(food.dietitianId) })}${food.sent ? ` · ${words.sentBy(food.sent)}` : ""}`}</bdi>}
      action={
        <div className="flex flex-wrap justify-end gap-2">
          {canSign && (
            <Button variant="outline" size="sm" onClick={sign} data-flow="py-fd-sign">
              <Icon name="tick-circle" size={20} />
              {t("sign")}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setSending(true)} data-flow="py-fd-send">
            <Icon name="send-2" size={20} />
            {t("send")}
          </Button>
        </div>
      }
    >
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {food.meals.map((m, i) => (
          <li key={m.slot} className="flex h-full flex-col gap-3 rounded-lg border p-4">
            <DotLabel tone={MEAL_DOT[i % 3]} className="text-sm font-medium text-foreground">
              {t(`slot.${m.slot}`)}
            </DotLabel>
            <span className="flex h-9 items-center justify-center rounded-md bg-muted text-xs font-medium text-foreground tabular-nums">{t("kcal", { n: fmt(m.kcal) })}</span>
            <p className="text-xs text-muted-foreground">{b(m.items)}</p>
            <div className="mt-auto">
              <PtChip tone={CHIP[i % 3]}>{t("protein", { n: m.proteinG })}</PtChip>
            </div>
          </li>
        ))}
      </ul>
      {food.signedAt ? (
        <p className="text-xs text-muted-foreground">
          <bdi>{t("signedBy", { name: staffName(food.signedBy ?? food.dietitianId), date: dates.short(food.signedAt) })}</bdi>
        </p>
      ) : (
        <Notice tone="info">{ptCan("foodSign") ? t("unsigned") : t("unsignedNoDietitian")}</Notice>
      )}
      {sending && <SendToPatientDialog title={tt("food.title")} description={<bdi>{`${b(p.patient.name)} · ${t("kcal", { n: fmt(food.kcal) })}`}</bdi>} reach={reach} no={p.id} where="physiotherapy" onSent={sent} onOpenChange={setSending} flow="py-fd-sendto" />}
    </PtCard>
  )
}

function RulesCard({ food }: { food: FoodPlan }) {
  const t = useTranslations("physiotherapy.food")
  const { b, staffName } = usePtText()
  const dates = useDates()
  const last = food.checkIns.at(-1)
  const first = food.checkIns[0]
  const rules = [
    ...food.rules,
    ...(first && food.targetKg ? [{ tag: B("2 wk", "أسبوعين"), title: B("Check-in", "المتابعة"), text: null as null }] : []),
  ]
  const min = Math.min(food.targetKg || Infinity, ...food.checkIns.map((c) => c.weightKg)) - 1
  const max = Math.max(...food.checkIns.map((c) => c.weightKg), 0) + 1
  return (
    <PtCard title={t("rules")} text={<bdi>{t("why", { text: b(food.why) })}</bdi>}>
      <ul className="flex flex-col gap-4">
        {rules.map((x, i) => (
          <li key={x.title.en} className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3">
            <span className="pt-0.5 text-xs text-muted-foreground">{b(x.tag)}</span>
            <div className="flex items-start gap-3">
              <span aria-hidden className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", i === rules.length - 1 && !x.text ? "bg-primary" : "bg-success")} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{b(x.title)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{x.text ? b(x.text) : t("checkInText", { from: first!.weightKg, to: food.targetKg, name: staffName(food.dietitianId) })}</bdi>
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {food.checkIns.length > 0 && (
        <figure className="flex flex-col gap-2 border-t pt-4">
          <figcaption className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">{t("weights")}</span>
            {last && (
              <span className="text-muted-foreground tabular-nums">
                <bdi>{t("weightNow", { kg: last.weightKg, target: food.targetKg })}</bdi>
              </span>
            )}
          </figcaption>
          <ol className="flex h-24 items-end gap-3" aria-label={t("weights")}>
            {food.checkIns.map((c) => (
              <li key={c.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs font-medium text-foreground tabular-nums">{c.weightKg}</span>
                <span className="w-full max-w-12 rounded-t-md bg-primary/80" style={{ height: `${Math.max(8, ((c.weightKg - min) / (max - min)) * 56)}px` }} />
                <span className="text-xs text-muted-foreground">{dates.dayMonth(c.date)}</span>
              </li>
            ))}
            {food.targetKg > 0 && (
              <li className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs font-medium text-success tabular-nums">{food.targetKg}</span>
                <span className="w-full max-w-12 rounded-t-md border border-dashed border-success bg-success-soft" style={{ height: `${Math.max(8, ((food.targetKg - min) / (max - min)) * 56)}px` }} />
                <span className="text-xs text-muted-foreground">{t("goal")}</span>
              </li>
            )}
          </ol>
        </figure>
      )}
    </PtCard>
  )
}

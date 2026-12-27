"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import {
  getPhysioFoodPlan,
  pickPhysioFoodTemplates,
  recordPhysioFoodPrint,
  savePhysioFoodPlan,
  signPhysioFoodPlan,
  startPhysioFoodPlan,
  type ApiPhysioFoodPlan,
  type ApiPhysioFoodVersion,
  type ApiPhysioMealSlot,
} from "@/lib/api"
import type { HandOver } from "@/lib/patient-send"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { UnsavedDialog, useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { refusalOf, useStepError } from "../dialogs/step-error"
import { decimal, numberOrNull, textOrNull, whole } from "../digits"
import { useLookup } from "../new-plan-source"
import { DotLabel, Notice, PtCard, PtChip, ltrRun, type ChipTone } from "../parts"
import { MEAL_SLOTS, fmt, useFoodText } from "./food-text"
import { PlanPageLive, riyadhDay, useApiName, usePlanLive } from "./frame-live"
import { OffWhy } from "./off-why"

const SignFoodLive = dynamic(() => import("../dialogs/sign-food-live").then((m) => m.SignFoodLive), { ssr: false })
const SendFoodLive = dynamic(() => import("../dialogs/send-food-live").then((m) => m.SendFoodLive), { ssr: false })
const FoodPaper = dynamic(() => import("./food-paper").then((m) => m.FoodPaper), { ssr: false })

const MEAL_DOT = ["amber", "violet", "bg-amber-200", "sky"]
const CHIP: ChipTone[] = ["info", "success", "muted", "info"]
/** The ranges of a template (PHY-02). */
const KCAL = [800, 4000] as const
const PROTEIN = [20, 250] as const

type DraftMeal = { slot: ApiPhysioMealSlot; text: string; kcal: string; protein: string }
type Draft = {
  meals: DraftMeal[]
  kcal: string
  protein: string
  water: string
  snacks: string
  cutDown: string
  checkIn: string
  why: string
  target: string
  toTemplate: boolean
  touched: boolean
}

const draftOf = (food: ApiPhysioFoodVersion): Draft => ({
  meals: MEAL_SLOTS.map((slot) => {
    const m = food.meals.find((x) => x.slot === slot)
    return { slot, text: m?.text ?? "", kcal: m ? String(m.kcal) : "", protein: m ? String(m.protein_g) : "" }
  }),
  kcal: String(food.kcal),
  protein: String(food.protein_g),
  water: food.water ?? "",
  snacks: food.snacks ?? "",
  cutDown: food.cut_down ?? "",
  checkIn: food.check_in ?? "",
  why: food.why ?? "",
  target: food.target_weight_kg === null ? "" : String(food.target_weight_kg),
  toTemplate: false,
  touched: false,
})
/** A meal with nothing typed is left out; one that is started needs all three. */
const typed = (m: DraftMeal) => m.text.trim() !== "" || m.kcal !== "" || m.protein !== ""
const mealOk = (m: DraftMeal) => !typed(m) || (m.text.trim() !== "" && m.kcal !== "" && m.protein !== "")
const within = (v: string, [from, to]: readonly [number, number]) => v !== "" && Number(v) >= from && Number(v) <= to
const targetOk = (v: string) => numberOrNull(v) === null || Number(v) >= 1
const draftOk = (d: Draft) => d.meals.every(mealOk) && within(d.kcal, KCAL) && within(d.protein, PROTEIN) && targetOk(d.target)

/**
 * Plan page · Food plan on the real API. A therapist starts it from a template; the dietitian types the meals, targets and rules, and signs. A change after the
 * signature is a new version: the signed one counts, and is what the others read and print, until the new one is signed too.
 */
export function PlanFoodLive() {
  const t = useTranslations("physiotherapy.food")
  const tl = useTranslations("physiotherapy.plan")
  const tcm = useTranslations("common")
  const { plan: p, refresh } = usePlanLive()
  const name = useApiName()
  const fail = useStepError()
  const [got, setGot] = React.useState<{ no: string; data: ApiPhysioFoodPlan } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [picked, setPicked] = React.useState<"draft" | "signed" | null>(null)
  const [signing, setSigning] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [paper, setPaper] = React.useState<{ food: ApiPhysioFoodVersion; copies: number } | null>(null)
  const data = got?.no === p.no ? got.data : null
  const guard = useLeaveGuard(draft?.touched ?? false)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioFoodPlan(p.no, ctl.signal).then(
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
  const closeEdit = () => {
    setEditing(false)
    setDraft(null)
    setTried(false)
  }
  /** Somebody changed the plan or the food plan: show both as they are now. */
  const changed = () => {
    closeEdit()
    setSigning(false)
    setSending(false)
    again()
    refresh()
  }
  const show = (next: ApiPhysioFoodPlan) => {
    setGot({ no: p.no, data: next })
    setPicked(null)
  }

  // Who works on the food plan sees the change that waits; everybody else sees the signed one, which counts.
  const works = !!data && (data.can.start || data.can.write || data.can.sign)
  const first = works ? "draft" : "signed"
  const food = data && (data[picked ?? first] ?? data.draft ?? data.signed)
  const why = food?.status === "signed" ? null : t("needDietitian")

  const startEdit = () => {
    if (!data) return
    const latest = data.draft ?? data.signed
    setPicked(null)
    setTried(false)
    setDraft(latest && data.can.write ? draftOf(latest) : null)
    setEditing(true)
  }

  const start = async (code: string, label: string) => {
    if (!data || busy) return
    setBusy(true)
    try {
      const res = await startPhysioFoodPlan(p.no, { version: data.version, template: code })
      show(res.data)
      closeEdit()
      toast.success(t("applied"), { description: <bdi>{label}</bdi> })
    } catch (e) {
      fail(e, { again: () => void start(code, label), changed })
    } finally {
      setBusy(false)
    }
  }

  const done = async () => {
    if (!data || busy) return
    if (!draft?.touched) return closeEdit()
    if (!draftOk(draft)) return setTried(true)
    setBusy(true)
    try {
      const res = await savePhysioFoodPlan(p.no, {
        version: data.version,
        kcal: Number(draft.kcal),
        protein_g: Number(draft.protein),
        water: textOrNull(draft.water),
        snacks: textOrNull(draft.snacks),
        cut_down: textOrNull(draft.cutDown),
        check_in: textOrNull(draft.checkIn),
        why: textOrNull(draft.why),
        target_weight_kg: numberOrNull(draft.target),
        meals: draft.meals.filter(typed).map((m) => ({ slot: m.slot, text: m.text.trim(), kcal: Number(m.kcal), protein_g: Number(m.protein) })),
        save_to_template: draft.toTemplate && data.can.fill_template && draft.meals.some(typed),
      })
      show(res.data)
      closeEdit()
      toast.success(t("applied"))
    } catch (e) {
      fail(e, { again: () => void done(), changed })
    } finally {
      setBusy(false)
    }
  }

  /** "wrong": the PIN is not right and the window stays open. */
  const sign = async (confirmed: boolean, opened: ApiPhysioMealSlot[], pin: string | null): Promise<"wrong" | undefined> => {
    if (!data?.draft || busy) return
    setBusy(true)
    try {
      const res = await signPhysioFoodPlan(p.no, { version: data.draft.version, confirm_allergies: confirmed, opened, pin })
      show(res.data)
      setSigning(false)
      const by = res.data.signed?.signed_by
      toast.success(t("signed"), { description: by ? <bdi>{t("signedText", { name: name(by) })}</bdi> : undefined })
    } catch (e) {
      const code = refusalOf(e)
      if (code === "pin" && data.pin_required) return "wrong"
      fail(e, { again: () => void sign(confirmed, opened, pin), changed })
      // The file or the settings changed since the page was read: the window asks for what is needed now.
      if (code === "allergy" || code === "open_meals" || code === "pin") {
        again()
        setSigning(true)
      }
    } finally {
      setBusy(false)
    }
  }
  const askSign = () => {
    if (!data?.draft) return
    const ask = data.pin_required || data.draft.allergy_hits.length > 0 || (!data.draft.written && data.file.dietitian_only.length > 0)
    if (ask) setSigning(true)
    else void sign(false, [], null)
  }

  const print = async (copies: number, handOver: HandOver | null) => {
    if (!food || food.status !== "signed" || busy) return false
    setBusy(true)
    try {
      await recordPhysioFoodPrint(p.no, { version: food.version, copies, hand_over: handOver })
      setPaper({ food, copies })
      return true
    } catch (e) {
      fail(e, { again: () => void print(copies, handOver), changed })
      return false
    } finally {
      setBusy(false)
    }
  }

  const edit = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch, touched: true } : d))

  return (
    <PlanPageLive
      side
      actions={
        data && (
          <>
            {(data.can.start || data.can.write) && (
              <Button variant="outline" onClick={() => (editing ? void done() : startEdit())} disabled={busy} aria-pressed={editing}>
                <Icon name={editing ? "tick-circle" : "edit-2"} size={24} />
                {t(editing ? "done" : "edit")}
              </Button>
            )}
            <OffWhy why={food ? why : null}>
              <Button onClick={() => void print(1, null)} disabled={!food || why !== null || editing || busy || paper !== null}>
                <Icon name="printer" size={24} />
                {t("print")}
              </Button>
            </OffWhy>
          </>
        )
      }
    >
      {!data ? (
        failed ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="danger"
              title={t("live.loadFailed")}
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
          <div className="flex flex-col gap-4 md:gap-6" role="status" aria-label={t("live.loading")}>
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )
      ) : (
        <>
          {(editing || !food) && data.can.start && <TemplatePicker current={food?.template ?? null} busy={busy} blocked={draft?.touched ?? false} onUse={start} />}
          {food ? (
            <>
              {data.draft && data.signed && !editing && (
                <Notice
                  tone="info"
                  action={
                    <Button variant="outline" size="sm" onClick={() => setPicked(food.status === "signed" ? "draft" : "signed")}>
                      {t(food.status === "signed" ? "live.showNew" : "live.showSigned")}
                    </Button>
                  }
                >
                  {t("live.newWaits")}
                </Notice>
              )}
              <MealsCard data={data} food={food} draft={draft} tried={tried} busy={busy} why={why} onEdit={edit} onSign={askSign} onSend={() => setSending(true)} />
              <RulesCard data={data} food={food} draft={draft} tried={tried} busy={busy} onEdit={edit} />
            </>
          ) : (
            !editing && (
              <div className="rounded-xl border bg-card">
                <EmptyState icon="health" title={t("none")} description={t("noneText")} className="py-12" />
              </div>
            )
          )}
        </>
      )}
      {signing && data?.draft && <SignFoodLive key={data.draft.version} data={data} food={data.draft} busy={busy} onSign={sign} onClose={() => setSigning(false)} />}
      {sending && data && food?.status === "signed" && <SendFoodLive food={food} reach={data.reach} busy={busy} onSend={print} onClose={() => setSending(false)} />}
      {paper && <FoodPaper plan={p} food={paper.food} copies={paper.copies} onDone={() => setPaper(null)} />}
      <UnsavedDialog guard={guard} count={1} />
    </PlanPageLive>
  )
}

/** "Start from a template": the active templates that match. What is typed has to be saved first, so that a template never takes it away. */
function TemplatePicker({ current, busy, blocked, onUse }: { current: { code: string; name_en: string; name_ar: string } | null; busy: boolean; blocked: boolean; onUse: (code: string, label: string) => Promise<void> }) {
  const t = useTranslations("physiotherapy.food")
  const tn = useTranslations("physiotherapy.newPlan")
  const { plan: p } = usePlanLive()
  const name = useApiName()
  const label = (x: { code: string; name_en: string; name_ar: string }) => `${name(x)} · ${ltrRun(x.code)}`
  const [q, setQ] = React.useState("")
  const [picked, setPicked] = React.useState<{ value: string; label: string } | null>(null)
  const found = useLookup(
    React.useCallback((search: string, signal: AbortSignal) => pickPhysioFoodTemplates(p.no, search, signal), [p.no]),
    q
  )
  const rows = (found.res?.data ?? []).map((x) => ({ value: x.code, label: label(x) }))
  // As the page opens: the template of the plan while it can still be given, or the first one.
  const chosen = picked ?? (q === "" ? (rows.find((x) => x.value === current?.code) ?? rows[0] ?? null) : null)
  const options = chosen && !rows.some((x) => x.value === chosen.value) ? [chosen, ...rows] : rows
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-end md:p-5" aria-label={t("fromTemplate")}>
      <Field label={t("fromTemplate")} className="flex-1">
        <Combobox
          options={options}
          value={chosen?.value ?? ""}
          onChange={(code) => setPicked(options.find((x) => x.value === code) ?? null)}
          onSearch={setQ}
          placeholder={t("fromTemplate")}
          searchPlaceholder={t("fromTemplate")}
          emptyText={found.state === "loading" ? tn("loading") : found.state === "error" ? tn("loadFailed") : t("live.noTemplates")}
        />
      </Field>
      <OffWhy why={blocked ? t("live.saveFirst") : null}>
        <Button onClick={() => chosen && void onUse(chosen.value, chosen.label)} disabled={!chosen || busy || blocked}>
          {t("apply")}
        </Button>
      </OffWhy>
    </section>
  )
}

function MealsCard({
  data,
  food,
  draft,
  tried,
  busy,
  why,
  onEdit,
  onSign,
  onSend,
}: {
  data: ApiPhysioFoodPlan
  food: ApiPhysioFoodVersion
  draft: Draft | null
  tried: boolean
  busy: boolean
  why: string | null
  onEdit: (patch: Partial<Draft>) => void
  onSign: () => void
  onSend: () => void
}) {
  const t = useTranslations("physiotherapy.food")
  const tl = useTranslations("physiotherapy.plan")
  const tr = useTranslations("physiotherapy")
  const name = useApiName()
  const text = useFoodText()
  const dates = useDates()
  const { file } = data
  const hits = text.hits(food)
  const only = text.dietitianOnly(file)
  const list = (names: string[]) => names.join(tr("listSep"))
  const meal = (slot: ApiPhysioMealSlot, patch: Partial<DraftMeal>) => draft && onEdit({ meals: draft.meals.map((m) => (m.slot === slot ? { ...m, ...patch } : m)) })
  return (
    <PtCard
      title={t("meals")}
      text={
        <bdi>
          {text.summary(food)}
          {food.signed_by && ` · ${t("live.dietitian", { name: name(food.signed_by) })}`}
        </bdi>
      }
      action={
        !draft && (
          <div className="flex flex-wrap justify-end gap-2">
            {data.can.sign && food.status === "draft" && (
              <OffWhy why={food.meals.length === 0 ? t("live.noMeals") : null}>
                <Button variant="outline" size="sm" onClick={onSign} disabled={busy || food.meals.length === 0}>
                  <Icon name="tick-circle" size={20} />
                  {t("sign")}
                </Button>
              </OffWhy>
            )}
            <OffWhy why={why}>
              <Button variant="outline" size="sm" onClick={onSend} disabled={why !== null}>
                <Icon name="send-2" size={20} />
                {t("send")}
              </Button>
            </OffWhy>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-0.5 text-sm font-medium text-foreground">
        <p>
          <bdi>{t("allergies", { list: file.allergies.length ? list(file.allergies) : file.no_known_allergies ? tl("noneKnown") : "—" })}</bdi>
        </p>
        {file.conditions.length > 0 && (
          <p>
            <bdi>{t("live.conditions", { list: list(file.conditions) })}</bdi>
          </p>
        )}
      </div>
      {only && <Notice tone="warning">{only}</Notice>}
      {!draft && hits.length > 0 && (
        <Notice tone="warning">
          <span className="flex flex-col gap-1">
            {hits.map((h) => (
              <span key={h}>
                <bdi>{h}</bdi>
              </span>
            ))}
          </span>
        </Notice>
      )}
      {draft ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {draft.meals.map((m, i) => {
            const need = tried && !mealOk(m)
            return (
              <li key={m.slot} className="flex h-full flex-col gap-3 rounded-lg border p-4">
                <DotLabel tone={MEAL_DOT[i]} className="text-sm font-medium text-foreground">
                  {t(`slot.${m.slot}`)}
                </DotLabel>
                <Field label={t("live.what")} error={need && !m.text.trim() ? t("live.fillMeal") : undefined}>
                  <Textarea dir="auto" rows={3} maxLength={300} value={m.text} disabled={busy} onChange={(e) => meal(m.slot, { text: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("live.kcal")} error={need && !m.kcal ? t("live.fillMeal") : undefined}>
                    <Input dir="ltr" inputMode="numeric" value={m.kcal} disabled={busy} onChange={(e) => meal(m.slot, { kcal: whole(e.target.value, KCAL[1]) })} />
                  </Field>
                  <Field label={t("live.proteinG")} error={need && !m.protein ? t("live.fillMeal") : undefined}>
                    <Input dir="ltr" inputMode="numeric" value={m.protein} disabled={busy} onChange={(e) => meal(m.slot, { protein: whole(e.target.value, PROTEIN[1]) })} />
                  </Field>
                </div>
              </li>
            )
          })}
        </ul>
      ) : food.meals.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{t("live.noMeals")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {food.meals.map((m) => {
            const i = MEAL_SLOTS.indexOf(m.slot)
            return (
              <li key={m.slot} className="flex h-full flex-col gap-3 rounded-lg border p-4">
                <DotLabel tone={MEAL_DOT[i]} className="text-sm font-medium text-foreground">
                  {t(`slot.${m.slot}`)}
                </DotLabel>
                <span className="flex h-9 items-center justify-center rounded-md bg-muted text-xs font-medium text-foreground tabular-nums">{t("kcal", { n: fmt(m.kcal) })}</span>
                <p className="text-xs whitespace-pre-line text-muted-foreground">
                  <bdi>{m.text}</bdi>
                </p>
                <div className="mt-auto">
                  <PtChip tone={CHIP[i]}>{t("protein", { n: m.protein_g })}</PtChip>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {draft && data.can.fill_template && draft.meals.some(typed) && (
        <label className="flex items-center gap-2 text-sm text-foreground">
          <Checkbox checked={draft.toTemplate} disabled={busy} onCheckedChange={(on) => onEdit({ toTemplate: on === true })} />
          {t("saveToTemplate")}
        </label>
      )}
      {!draft && (food.totals.kcal_off || food.totals.protein_off) && (
        <Notice tone="warning">
          {food.totals.kcal_off && <span className="block">{t("offTarget", { n: fmt(food.totals.kcal) })}</span>}
          {food.totals.protein_off && <span className="block">{t("live.offProtein", { n: food.totals.protein_g })}</span>}
        </Notice>
      )}
      {!draft &&
        (food.signed_at && food.signed_by ? (
          <p className="text-xs text-muted-foreground">
            <bdi>{t("signedBy", { name: name(food.signed_by), date: dates.short(riyadhDay(food.signed_at)) })}</bdi>
          </p>
        ) : (
          <Notice tone="info">{data.dietitians === 0 ? t("needDietitian") : t("unsigned")}</Notice>
        ))}
    </PtCard>
  )
}

function RulesCard({ data, food, draft, tried, busy, onEdit }: { data: ApiPhysioFoodPlan; food: ApiPhysioFoodVersion; draft: Draft | null; tried: boolean; busy: boolean; onEdit: (patch: Partial<Draft>) => void }) {
  const t = useTranslations("physiotherapy.food")
  const dates = useDates()
  const { weights } = data
  const target = food.target_weight_kg
  const first = weights[0]
  const last = weights.at(-1)
  const goal = first && target !== null ? t("live.fromTo", { from: first.kg, to: target }) : null
  const checkIn = [food.check_in, goal].filter((x): x is string => !!x)
  const rules = [
    { key: "protein", tag: "daily", text: t("live.gramsADay", { n: food.protein_g }) },
    { key: "water", tag: "daily", text: food.water },
    { key: "snacks", tag: "daily", text: food.snacks },
    { key: "cutDown", tag: "weekly", text: food.cut_down },
    { key: "checkIn", tag: null, text: checkIn.length ? checkIn.join(" · ") : null },
  ] as const
  const shown = rules.filter((x) => x.text)
  const min = Math.min(target ?? Infinity, ...weights.map((c) => c.kg)) - 1
  const max = Math.max(target ?? 0, ...weights.map((c) => c.kg)) + 1
  const height = (kg: number) => `${Math.max(8, ((kg - min) / (max - min)) * 56)}px`
  const line = (label: string, key: "water" | "snacks" | "cutDown" | "checkIn" | "why", length: number) =>
    draft && (
      <Field label={label}>
        <Input dir="auto" maxLength={length} value={draft[key]} disabled={busy} onChange={(e) => onEdit({ [key]: e.target.value })} />
      </Field>
    )
  return (
    <PtCard title={t("rules")} text={!draft && food.why ? <bdi>{t("why", { text: food.why })}</bdi> : undefined}>
      {draft ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("live.targetKcal")} required error={tried && !within(draft.kcal, KCAL) ? t("live.range", { from: ltrRun(fmt(KCAL[0])), to: ltrRun(fmt(KCAL[1])) }) : undefined}>
            <Input dir="ltr" inputMode="numeric" value={draft.kcal} disabled={busy} onChange={(e) => onEdit({ kcal: whole(e.target.value, KCAL[1]) })} />
          </Field>
          <Field label={t("live.targetProtein")} required error={tried && !within(draft.protein, PROTEIN) ? t("live.range", { from: PROTEIN[0], to: PROTEIN[1] }) : undefined}>
            <Input dir="ltr" inputMode="numeric" value={draft.protein} disabled={busy} onChange={(e) => onEdit({ protein: whole(e.target.value, PROTEIN[1]) })} />
          </Field>
          {line(t("live.rule.water"), "water", 200)}
          {line(t("live.rule.snacks"), "snacks", 300)}
          {line(t("live.rule.cutDown"), "cutDown", 300)}
          {line(t("live.rule.checkIn"), "checkIn", 200)}
          {line(t("live.whyLabel"), "why", 300)}
          <Field label={t("targetWeight")} error={tried && !targetOk(draft.target) ? t("live.weightError") : undefined}>
            <Input dir="ltr" inputMode="decimal" value={draft.target} disabled={busy} onChange={(e) => onEdit({ target: decimal(e.target.value, 500) })} />
          </Field>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {shown.map((x) => (
            <li key={x.key} className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3">
              <span className="pt-0.5 text-xs text-muted-foreground">{x.tag && t(`live.${x.tag}`)}</span>
              <div className="flex items-start gap-3">
                <span aria-hidden className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", x.key === "checkIn" ? "bg-primary" : "bg-success")} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{t(`live.rule.${x.key}`)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <bdi>{x.text}</bdi>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <figure className="flex flex-col gap-2 border-t pt-4">
        <figcaption className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-medium text-foreground">{t("weights")}</span>
          <span className="text-muted-foreground tabular-nums">
            <bdi>{!last ? t("noWeight") : target === null ? t("live.weightOnly", { kg: last.kg }) : t("weightNow", { kg: last.kg, target })}</bdi>
          </span>
        </figcaption>
        {last && (
          <ol className="flex h-28 items-end gap-3 overflow-x-auto" aria-label={t("weights")}>
            {weights.map((c) => (
              <li key={c.date} className="flex h-full min-w-10 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs font-medium text-foreground tabular-nums">{c.kg}</span>
                <span className="w-full max-w-12 rounded-t-md bg-primary/80" style={{ height: height(c.kg) }} />
                <span className="text-xs whitespace-nowrap text-muted-foreground">{dates.dayMonth(c.date)}</span>
              </li>
            ))}
            {target !== null && (
              <li className="flex h-full min-w-10 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs font-medium text-success tabular-nums">{target}</span>
                <span className="w-full max-w-12 rounded-t-md border border-dashed border-success bg-success-soft" style={{ height: height(target) }} />
                <span className="text-xs text-muted-foreground">{t("goal")}</span>
              </li>
            )}
          </ol>
        )}
      </figure>
    </PtCard>
  )
}

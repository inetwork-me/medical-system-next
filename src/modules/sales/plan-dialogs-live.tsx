"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { createSalePlan, deleteSalePlan, endSalePlan, updateSalePlan, type ApiSalePlan, type ApiSalePlanInput, type ApiSalePlanRepeats } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { WIDTH, parseMoney, useDialogActions, type Open } from "./dialog-parts-live"
import { useSalesLive } from "./live"
import { KvRows, Note, num } from "./parts"
import { CheckRowLive, PlanSelect, SmsOff } from "./sub-parts-live"
import { usePlanPriceLive, useSave, useSubDay } from "./subscription-text-live"

/* The plan dialogs of Subscriptions on the API (SAL-09): new, edit, end and delete. */

type Done = { onDone: () => void }
/** The API saw something else than this screen: the lists behind the dialog are read again. */
type Stale = { onStale: () => void }

const MAX_PRICE = 99_999.99
const whole = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN)

/** New plan, or Edit plan with `plan`. The SMS reminder is not connected and says so. */
export function PlanLive({ onOpenChange, plan, onDone }: Open & Done & { plan?: ApiSalePlan }) {
  const t = useTranslations("sales.dialog.plan")
  const tt = useTranslations("sales.toast")
  const tm = useTranslations("sales.manage")
  const ta = useTranslations("common.availability")
  const { named } = useSalesLive()
  const key = useRequestKey()
  const { saving, refused, save } = useSave()
  const [f, setF] = React.useState(() =>
    plan
      ? { name: named(plan), repeats: plan.repeats, price: plan.price === null ? "" : String(plan.price), discount: String(plan.discount_pct), delivery: plan.free_delivery, open: plan.open }
      : { name: "", repeats: "month" as ApiSalePlanRepeats, price: "", discount: "10", delivery: true, open: true }
  )
  const [tried, setTried] = React.useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const price = f.price.trim() ? parseMoney(f.price.replace(/^SAR/i, "")) : null
  const discount = whole(f.discount.replace("%", "").trim())
  const errs = {
    name: !f.name.trim() ? t("errName") : undefined,
    price: price !== null && !(price > 0 && price <= MAX_PRICE) ? t("errPrice") : undefined,
    discount: !(discount >= 0 && discount <= 50) ? t("errDiscount") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const go = () => {
    setTried(true)
    if (invalid) return
    const body: ApiSalePlanInput = { name: f.name.trim(), repeats: f.repeats, price, discount_pct: discount, free_delivery: f.delivery }
    if (plan)
      return void save(
        () => updateSalePlan(plan.id, { ...body, open: f.open }),
        () => {
          toast.success(tm("toast.planUpdated"), { description: tm(plan.active ? "toast.planUpdatedText" : "toast.planUpdatedNow") })
          onDone()
        }
      )
    void save(
      () => createSalePlan({ ...body, request_key: key(body) }),
      () => {
        toast.success(tt("planCreated"), { description: `${tt("planCreatedText")} · ${ta("notAvailable")}` })
        onDone()
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: plan ? tm("edit.save") : t("create"), saving })
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon={plan ? "edit-2" : "repeat"}
      title={plan ? tm("edit.title") : t("title")}
      description={plan ? tm("edit.sub", { plan: named(plan), n: plan.active }) : `${t("sub")} · ${ta("notAvailable")}`}
      width={WIDTH}
      {...a}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("name")} required error={tried ? errs.name : undefined}>
          <Input maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("name")} />
        </Field>
        <Field label={t("repeats")} required>
          {(c) => (
            <Select value={f.repeats} onValueChange={(v) => set({ repeats: v as ApiSalePlanRepeats })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="month">{t("month")}</SelectItem>
                <SelectItem value="year">{t("year")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("price")} helper={!(tried && errs.price) ? t("priceHint") : undefined} error={tried ? errs.price : undefined}>
          <Input inputMode="decimal" dir="ltr" maxLength={14} value={f.price} onChange={(e) => set({ price: toLatinDigits(e.target.value) })} placeholder="SAR 99" />
        </Field>
        <Field label={t("discount")} error={tried ? errs.discount : undefined}>
          <Input inputMode="numeric" dir="ltr" maxLength={4} value={f.discount} onChange={(e) => set({ discount: toLatinDigits(e.target.value) })} />
        </Field>
      </div>
      <CheckRowLive checked={f.delivery} onChange={(v) => set({ delivery: v })}>
        {t("delivery")}
      </CheckRowLive>
      <SmsOff>{t("reminder")}</SmsOff>
      {plan && (
        <CheckRowLive checked={f.open} onChange={(v) => set({ open: v })}>
          {tm("edit.open")}
        </CheckRowLive>
      )}
      {refused ? (
        <Note tone="destructive">{refused}</Note>
      ) : tried && invalid ? (
        <Note tone="destructive">{t("errFix")}</Note>
      ) : (
        plan && (
          <Note>
            {plan.active ? tm("edit.note", { n: num(plan.active) }) : tm("edit.noteNone")}
            {plan.active > 0 && <span className="block font-medium">{ta("thirdParty")}</span>}
          </Note>
        )
      )}
    </ResponsiveDialog>
  )
}

/** End plan: its subscribers move to another open plan, or end, each at the next renewal. */
export function EndPlanLive({ onOpenChange, plan, others, onDone, onStale }: Open & Done & Stale & { plan: ApiSalePlan; others: ApiSalePlan[] }) {
  const t = useTranslations("sales.manage")
  const { named } = useSalesLive()
  const price = usePlanPriceLive()
  const { saving, refused, save } = useSave()
  const [how, setHow] = React.useState<"move" | "renewal">(others.length ? "move" : "renewal")
  const [picked, setPicked] = React.useState<number | null>(others[0]?.id ?? null)
  const [tried, setTried] = React.useState(false)
  const target = others.find((p) => p.id === picked)
  const errTarget = how === "move" && !target ? t("end.errTarget") : undefined
  const go = () => {
    setTried(true)
    if (errTarget) return
    void save(
      () => endSalePlan(plan.id, how === "move" && target ? { how: "move", move_to_plan_id: target.id } : { how: "renewal" }),
      ({ data }) => {
        toast.success(t("toast.planEnded"), { description: how === "move" && target ? t("toast.planEndedMoved", { n: data.active, plan: named(target) }) : t("toast.planEndedRenewal") })
        onDone()
      },
      onStale
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("end.submit"), saving, destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="close-circle" tone="destructive" title={t("end.title", { plan: named(plan) })} description={t("end.sub", { n: plan.active, price: price(plan) })} width={WIDTH} {...a}>
      <Field label={t("end.what")} required>
        {() => (
          <Segmented
            value={how}
            onValueChange={setHow}
            aria-label={t("end.what")}
            className="w-full *:flex-1"
            options={[
              { value: "move", label: t("end.move") },
              { value: "renewal", label: t("end.renewal") },
            ]}
          />
        )}
      </Field>
      {how === "move" &&
        (others.length ? (
          <Field label={t("end.moveTo")} required error={tried ? errTarget : undefined}>
            {(c) => <PlanSelect {...c} plans={others} value={target?.id ?? null} onChange={setPicked} />}
          </Field>
        ) : (
          <Note tone="warning">{t("end.noOther")}</Note>
        ))}
      <SmsOff>{t("end.sms")}</SmsOff>
      {refused || (tried && errTarget) ? <Note tone="destructive">{refused ?? errTarget}</Note> : <Note>{t("end.note")}</Note>}
    </ResponsiveDialog>
  )
}

/** Delete plan: only one nobody was ever on. */
export function DeletePlanLive({ onOpenChange, plan, onDone, onStale }: Open & Done & Stale & { plan: ApiSalePlan }) {
  const t = useTranslations("sales.manage")
  const { named } = useSalesLive()
  const day = useSubDay()
  const { saving, refused, save } = useSave()
  const made = plan.created_at ? riyadhToday(new Date(plan.created_at)) : null
  const created = !made ? "—" : made === riyadhToday() ? t("del.today") : day(made)
  const go = () =>
    void save(
      () => deleteSalePlan(plan.id),
      () => {
        toast.success(t("toast.planDeleted"), { description: t("toast.planDeletedText", { plan: named(plan) }) })
        onDone()
      },
      onStale
    )
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("del.submit"), saving, destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="trash" tone="destructive" title={t("del.title")} description={t("del.sub", { plan: named(plan) })} width={WIDTH} {...a}>
      <KvRows
        boxed
        rows={[
          [t("del.subscribers"), t("del.none")],
          [t("del.created"), plan.created_by ? t("del.createdValue", { when: created, who: named(plan.created_by) }) : created],
        ]}
      />
      <Note tone={refused ? "destructive" : "warning"}>{refused ?? t("del.warn")}</Note>
    </ResponsiveDialog>
  )
}

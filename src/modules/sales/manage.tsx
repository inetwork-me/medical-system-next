"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { HOME_BRANCH, SALES_TODAY, type Customer, type EndReason, type Plan, type Subscription } from "./data"
import { addSubscriber, changePlan, deletePlan, endPlan, endSubscription, hasLiveSub, isOpenPlan, useCustomers, usePlans, useSubscriberCounts, useSubscriptions } from "./store"
import { CheckRow } from "./dialogs"
import { KvRows, Note, num, useSalesText } from "./parts"

/**
 * v12.3 · Sales › Subscriptions: manage plans (Edit · End or Delete) and subscribers (Add · Change plan · End).
 * Plans with subscribers are ended, never deleted; subscriptions are never deleted; one live subscription per patient
 * per plan. Edit plan is the New plan dialog filled in (PlanDialog with `plan`).
 */

type Open = { onOpenChange: (open: boolean) => void }
const W = "sm:max-w-140"
const g = (c?: Customer) => (c?.sex === "f" ? "f" : "other")
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

function useDialogButtons({ onCancel, onSubmit, label, destructive, flow }: { onCancel: () => void; onSubmit: () => void; label: string; destructive?: boolean; flow?: string }) {
  const ta = useTranslations("sales.actions")
  return {
    primary: (
      <Button data-flow={flow} variant={destructive ? "destructive" : "default"} onClick={onSubmit}>
        {label}
      </Button>
    ),
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {ta("cancel")}
      </Button>
    ),
  }
}

/** "Free" / "SAR 149 a month" / "SAR 1,200 a year". */
export function usePlanPriceText() {
  const t = useTranslations("sales.subs")
  const { money } = useSalesText()
  return (p: Plan) => (p.price === null ? t("free", { pct: p.itemDiscount }) : p.repeats === "year" ? t("perYear", { amount: money(p.price, { whole: true }) }) : t("perMonth", { amount: money(p.price, { whole: true }) }))
}

/* ------------------------------------------------------------------ plan menu */

/** The plan card's ⋯ (32×32 outline): Edit plan · End plan (has subscribers) or Delete plan (none). Sheet on mobile. */
export function PlanMenu({ plan, subscribers, onEdit, onEnd, onDelete }: { plan: Plan; subscribers: number; onEdit: () => void; onEnd: () => void; onDelete: () => void }) {
  const t = useTranslations("sales.manage")
  const { b } = useSalesText()
  return (
    <ActionMenu
      title={b(plan.name)}
      width="w-55"
      trigger={
        <Button variant="outline" size="icon" className="size-8 shrink-0" aria-label={t("planMenu")}>
          <Icon name="more" size={18} />
        </Button>
      }
      groups={[
        [
          { key: "edit", icon: "edit-2", label: t("editPlan"), onSelect: onEdit },
          subscribers > 0
            ? { key: "end", icon: "close-circle", label: t("endPlan"), onSelect: onEnd, destructive: true }
            : { key: "delete", icon: "trash", label: t("deletePlan"), onSelect: onDelete, destructive: true },
        ],
      ]}
    />
  )
}

/* ------------------------------------------------------------------ Delete plan */

/** Delete plan: only for a plan with no subscribers. A hard delete (the audit log keeps the entry). */
export function DeletePlanDialog({ onOpenChange, plan }: Open & { plan: Plan }) {
  const t = useTranslations("sales.manage")
  const { b, date } = useSalesText()
  const [refused, setRefused] = React.useState(false)
  const go = () => {
    if (!deletePlan(plan.id, 0)) return setRefused(true)
    toast.success(t("toast.planDeleted"), { description: t("toast.planDeletedText", { plan: b(plan.name) }) })
    onOpenChange(false)
  }
  const created = !plan.createdAt ? t("del.seed") : plan.createdAt === SALES_TODAY ? t("del.today") : date(plan.createdAt)
  const a = useDialogButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("del.submit"), destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="trash" tone="destructive" title={t("del.title")} description={t("del.sub", { plan: b(plan.name) })} width={W} {...a}>
      <KvRows
        boxed
        rows={[
          [t("del.subscribers"), t("del.none")],
          [t("del.created"), plan.createdBy ? t("del.createdValue", { when: created, who: b(plan.createdBy) }) : created],
        ]}
      />
      <Note tone={refused ? "destructive" : "warning"}>{refused ? t("del.refused") : t("del.warn")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ End plan */

/** End plan (it has subscribers): move them to another open plan, or end each at its next renewal. */
export function EndPlanDialog({ onOpenChange, plan, subscribers }: Open & { plan: Plan; subscribers: number }) {
  const t = useTranslations("sales.manage")
  const { b } = useSalesText()
  const price = usePlanPriceText()
  const others = usePlans().filter((p) => p.id !== plan.id && isOpenPlan(p))
  const [how, setHow] = React.useState<"move" | "renewal">(others.length ? "move" : "renewal")
  const [to, setTo] = React.useState(others[0]?.id ?? "")
  const [sms, setSms] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const errTarget = how === "move" && !to ? t("end.errTarget") : undefined
  const go = () => {
    setTried(true)
    if (errTarget) return
    endPlan(plan.id, how === "move" ? { moveTo: to } : { atRenewal: true }, subscribers)
    const target = others.find((p) => p.id === to)
    toast.success(t("toast.planEnded"), {
      description: how === "move" && target ? t("toast.planEndedMoved", { n: subscribers, plan: b(target.name) }) : t("toast.planEndedRenewal"),
    })
    onOpenChange(false)
  }
  const a = useDialogButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("end.submit"), destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="close-circle" tone="destructive" title={t("end.title", { plan: b(plan.name) })} description={t("end.sub", { n: subscribers, price: price(plan) })} width={W} {...a}>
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
            {(c) => (
              <Select value={to} onValueChange={setTo}>
                <SelectTrigger {...c} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {others.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {`${b(p.name)} · ${price(p)}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        ) : (
          <Note tone="warning">{t("end.noOther")}</Note>
        ))}
      <CheckRow checked={sms} onChange={setSms}>
        {t("end.sms")}
      </CheckRow>
      {tried && errTarget ? <Note tone="destructive">{errTarget}</Note> : <Note>{t("end.note")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Add subscriber */

/**
 * Add subscriber: patient (search by name, MRN or phone, as Counter › Pick customer), plan (open plans only), starts,
 * gets it by (delivery · pick up), pays with (a card on file or the counter; free plans skip it), welcome SMS.
 * A patient can't have two live subscriptions to the same plan.
 */
export function AddSubscriberDialog({ onOpenChange, planId }: Open & { planId?: string }) {
  const t = useTranslations("sales.manage")
  const { b, branch, date } = useSalesText()
  const price = usePlanPriceText()
  const customers = useCustomers()
  const subs = useSubscriptions()
  const plans = usePlans().filter(isOpenPlan)
  const [q, setQ] = React.useState("")
  const [cid, setCid] = React.useState<string | null>(null)
  const [plan, setPlan] = React.useState(planId && plans.some((p) => p.id === planId) ? planId : (plans[0]?.id ?? ""))
  const [starts, setStarts] = React.useState(SALES_TODAY)
  const [how, setHow] = React.useState<"delivery" | "pickup">("delivery")
  const [sms, setSms] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const c = customers.find((x) => x.id === cid)
  const p = plans.find((x) => x.id === plan)
  // A card on file: the one a patient's other subscription already uses.
  const card = c ? subs.find((x) => x.customerId === c.id && /··/.test(x.paysWith.en))?.paysWith : undefined
  const [pay, setPay] = React.useState<"card" | "counter">("card")
  const payWith = card && pay === "card" ? "card" : "counter"
  const query = q.trim().toLowerCase()
  const matches = query
    ? customers.filter((x) => [x.name.en.toLowerCase(), x.name.ar, x.mrn.toLowerCase(), x.mobile].some((v) => v.includes(query) || v.includes(q.trim()))).slice(0, 5)
    : []
  const dup = c && p && hasLiveSub(subs, c.id, p.id)
  const errs = {
    patient: !c ? t("add.errPatient") : dup ? t("add.errDup", { name: b(c.name), plan: b(p!.name) }) : undefined,
    plan: !p ? t("add.errPlan") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const go = () => {
    setTried(true)
    if (invalid || !c || !p) return
    addSubscriber({
      customerId: c.id,
      planId: p.id,
      starts,
      how,
      paysWith: p.price === null ? { en: "Free plan", ar: "خطة مجانية" } : payWith === "card" && card ? card : { en: "Pay at the counter", ar: "يدفع في الكاونتر" },
      eachMonth: p.price ?? 0,
    })
    toast.success(t("toast.added"), {
      description: t("toast.addedText", { name: b(c.short), plan: b(p.name), when: starts === SALES_TODAY ? t("toast.addedToday") : t("toast.addedOn", { date: date(starts) }) }),
    })
    onOpenChange(false)
  }
  const a = useDialogButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("add.submit"), flow: "sl-as-save" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="user-add" title={t("add.title")} description={t("add.sub")} width={W} {...a}>
      <Field label={t("add.patient")} required error={tried ? errs.patient : undefined}>
        {(ctl) =>
          c ? (
            <div className="flex items-center gap-2 rounded-md border px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {b(c.name)} · <bdi dir="ltr">{c.mrn}</bdi>
              </span>
              <Button variant="outline" size="sm" onClick={() => (setCid(null), setQ(""))}>
                {t("add.change")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <Input {...ctl} data-flow="sl-as-patient" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("add.patientPh")} startIcon={<Icon name="search-normal-1" size={16} />} autoFocus />
              {query && (
                <ul data-flow="sl-as-matches" className="flex flex-col overflow-hidden rounded-md border">
                  {matches.length ? (
                    matches.map((x) => (
                      <li key={x.id}>
                        <button type="button" onClick={() => setCid(x.id)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm outline-none hover:bg-muted/60 focus-visible:bg-muted/60">
                          <span className="min-w-0 flex-1 truncate text-foreground">{b(x.name)}</span>
                          <bdi dir="ltr" className="text-xs text-muted-foreground">
                            {x.mrn}
                          </bdi>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="px-3 py-2 text-sm text-muted-foreground">{t("add.noMatch")}</li>
                  )}
                </ul>
              )}
            </div>
          )
        }
      </Field>
      {plans.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("add.plan")} required error={tried ? errs.plan : undefined}>
            {(ctl) => (
              <Select value={plan} onValueChange={setPlan}>
                <SelectTrigger {...ctl} data-flow="sl-as-plan" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {plans.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.price === null ? b(x.name) : `${b(x.name)} · ${price(x)}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label={t("add.starts")} required helper={starts === SALES_TODAY ? t("add.todayDate", { date: date(SALES_TODAY) }) : undefined}>
            {(fp) => (
              <div data-flow="sl-as-starts">
              <DatePicker
                {...fp}
                value={new Date(`${starts}T12:00`)}
                // A subscription can't start in the past: an earlier day falls back to today.
                onChange={(d) => setStarts(d && isoOf(d) >= SALES_TODAY ? isoOf(d) : SALES_TODAY)}
                placeholder={t("add.pickDate")}
                className="w-full"
              />
              </div>
            )}
          </Field>
        </div>
      ) : (
        <Note tone="warning">{t("add.noPlans")}</Note>
      )}
      <Field label={t("add.how")} required>
        {() => (
          <div data-flow="sl-as-how">
          <Segmented
            value={how}
            onValueChange={setHow}
            aria-label={t("add.how")}
            className="w-full *:flex-1"
            options={[
              { value: "delivery", label: t("add.delivery") },
              { value: "pickup", label: t("add.pickup", { branch: branch(HOME_BRANCH) }) },
            ]}
          />
          </div>
        )}
      </Field>
      {p && p.price !== null ? (
        <Field label={t("add.pays")} required>
          {(ctl) => (
            <Select value={payWith} onValueChange={(v) => setPay(v as "card" | "counter")}>
              <SelectTrigger {...ctl} data-flow="sl-as-pays" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {card && <SelectItem value="card">{t("add.card", { card: b(card) })}</SelectItem>}
                <SelectItem value="counter">{t("add.counter")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      ) : (
        p && <Note>{t("add.free")}</Note>
      )}
      <div data-flow="sl-as-sms">
        <CheckRow checked={sms} onChange={setSms}>
          {t("add.sms")}
        </CheckRow>
      </div>
      {tried && invalid && <Note tone="destructive">{errs.patient && c ? errs.patient : t("add.errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Change plan */

/** Change plan: an open plan that isn't the current one; starts at the next renewal (default) or today. */
export function ChangePlanDialog({ onOpenChange, sub, customer }: Open & { sub: Subscription; customer?: Customer }) {
  const t = useTranslations("sales.manage")
  const ts = useTranslations("sales")
  const { b, date, monthYear } = useSalesText()
  const price = usePlanPriceText()
  const all = usePlans()
  const others = all.filter((p) => p.id !== sub.planId && isOpenPlan(p))
  const current = all.find((p) => p.id === sub.planId)
  const [to, setTo] = React.useState(others[0]?.id ?? "")
  const [when, setWhen] = React.useState<"next" | "today">("next")
  const on = when === "next" ? sub.next : SALES_TODAY
  const name = customer ? b(customer.short) : sub.customerId
  const target = others.find((p) => p.id === to)
  const go = () => {
    if (!target) return
    changePlan(sub.id, target.id, on)
    toast.success(t("toast.changed"), { description: t("toast.changedText", { name, plan: b(target.short ?? target.name), date: date(on) }) })
    onOpenChange(false)
  }
  const items = sub.items.length ? (sub.rx ? ts("medicines", { n: sub.items.length }) : ts("items", { n: sub.items.length })) : ""
  const a = useDialogButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("change.submit") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="arrow-swap-horizontal" title={t("change.title", { name })} description={t("change.sub", { plan: current ? b(current.name) : "", since: monthYear(sub.since) })} width={W} {...a}>
      {others.length ? (
        <>
          <Field label={t("change.plan")} required>
            {(c) => (
              <Select value={to} onValueChange={setTo}>
                <SelectTrigger {...c} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {others.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {`${b(p.name)} · ${price(p)}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label={t("change.starts")} required>
            {() => (
              <Segmented
                value={when}
                onValueChange={setWhen}
                aria-label={t("change.starts")}
                className="w-full *:flex-1"
                options={[
                  { value: "next", label: t("change.next", { date: date(sub.next) }) },
                  { value: "today", label: t("change.today") },
                ]}
              />
            )}
          </Field>
          <Note>{items ? t("change.note", { sex: g(customer), items, date: date(on) }) : t("change.noteNone", { sex: g(customer), date: date(on) })}</Note>
        </>
      ) : (
        <Note tone="warning">{t("change.noOther")}</Note>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ End subscription */

const REASONS: EndReason[] = ["asked", "moved", "doctor", "failing", "other"]

/** End subscription: after this month (default) or today, a reason, an SMS. Never deleted; past refills stay. */
export function EndSubscriptionDialog({ onOpenChange, sub, customer }: Open & { sub: Subscription; customer?: Customer }) {
  const t = useTranslations("sales.manage")
  const { b, date } = useSalesText()
  const plan = usePlans().find((p) => p.id === sub.planId)
  const [when, setWhen] = React.useState<"next" | "today">("next")
  const [reason, setReason] = React.useState<EndReason>("asked")
  const [sms, setSms] = React.useState(true)
  const name = customer ? b(customer.short) : sub.customerId
  const sex = g(customer)
  const on = when === "next" ? sub.next : SALES_TODAY
  const go = () => {
    endSubscription(sub.id, on, reason)
    const last = sub.history[0]?.date
    toast.success(t("toast.ended"), { description: when === "next" ? t("toast.endedOn", { date: date(on) }) : last ? t("toast.endedText", { sex, date: date(last) }) : t("toast.endedNoRefill") })
    onOpenChange(false)
  }
  const a = useDialogButtons({ onCancel: () => onOpenChange(false), onSubmit: go, label: t("endSub.submit"), destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="close-circle" tone="destructive" title={t("endSub.title", { name })} description={plan ? `${b(plan.name)} · ${b(sub.detail)}` : b(sub.detail)} width={W} {...a}>
      <Field label={t("endSub.when")} required>
        {() => (
          <Segmented
            value={when}
            onValueChange={setWhen}
            aria-label={t("endSub.when")}
            className="w-full *:flex-1"
            options={[
              { value: "next", label: t("endSub.after", { date: date(sub.next) }) },
              { value: "today", label: t("endSub.today") },
            ]}
          />
        )}
      </Field>
      <Field label={t("endSub.reason")} required>
        {(c) => (
          <Select value={reason} onValueChange={(v) => setReason(v as EndReason)}>
            <SelectTrigger {...c} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`endSub.reasons.${r}`, { sex })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <CheckRow checked={sms} onChange={setSms}>
        {t("endSub.sms", { sex })}
      </CheckRow>
      <Note tone="warning">{t("endSub.note", { sex })}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ plan subscriber counts */

/** A plan card's "N active" chip: success when it has subscribers, neutral at 0 (a new plan). */
export function ActiveChip({ n, className }: { n: number; className?: string }) {
  const t = useTranslations("sales.subs")
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-sm px-2 text-xs font-medium whitespace-nowrap", n ? "bg-success-soft text-success-soft-foreground" : "bg-secondary text-muted-foreground", className)}>{t("active", { n: num(n) })}</span>
}
export { useSubscriberCounts }

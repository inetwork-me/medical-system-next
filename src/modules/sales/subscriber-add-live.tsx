"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { addSubscription, findSubscriberPatients, openSubscriberPatient, type ApiSalePlan, type ApiSubscriberFile, type ApiSubscriberHow, type ApiSubscriberPatient, type ApiSubscriptionPayment } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { WIDTH, useDialogActions, type Open } from "./dialog-parts-live"
import { useSalesLive } from "./live"
import { Latin, Note } from "./parts"
import { CheckRowLive, FeePayLive, PlanSelect, SmsOff } from "./sub-parts-live"
import { useSave, useSubDay, useSubRefusal } from "./subscription-text-live"

const MIN_SEARCH = 2
const SEARCH_WAIT = 150
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Up to five patients that match. */
function usePatientSearch(text: string) {
  const [found, setFound] = React.useState<{ q: string; rows: ApiSubscriberPatient[] } | null>(null)
  const [failed, setFailed] = React.useState("")
  const q = text.trim()
  const known = found?.q === q
  React.useEffect(() => {
    if (q.length < MIN_SEARCH || known) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      findSubscriberPatients(q, c.signal).then(
        ({ data }) => {
          if (c.signal.aborted) return
          setFound({ q, rows: data })
          setFailed("")
        },
        () => {
          if (!c.signal.aborted) setFailed(q)
        }
      )
    }, SEARCH_WAIT)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [q, known])
  return { q, rows: known ? (found?.rows ?? []) : null, failed: failed === q && !known }
}

/**
 * Add subscriber: the patient, an open plan, the first day, delivery or pick-up, the prescription items of each refill (D356) and the payment.
 * A plan with a fee starts when it is paid at the counter; no card is kept on file (D355).
 */
export function AddSubscriberLive({ onOpenChange, plans, onDone, onStale }: Open & { plans: ApiSalePlan[]; onDone: () => void; onStale: () => void }) {
  const t = useTranslations("sales.manage")
  const ts = useTranslations("sales")
  const ta = useTranslations("common.availability")
  const tv = useTranslations("sales.counter.live")
  const { ar, named, branch, money } = useSalesLive()
  const day = useSubDay()
  const key = useRequestKey()
  const refusal = useSubRefusal()
  const { saving, refused, setRefused, save } = useSave()
  const [text, setText] = React.useState("")
  const search = usePatientSearch(text)
  const [picked, setPicked] = React.useState<ApiSubscriberPatient | null>(null)
  const [file, setFile] = React.useState<ApiSubscriberFile | null>(null)
  const [fileFailed, setFileFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const [planId, setPlanId] = React.useState<number | null>(plans[0]?.id ?? null)
  const [starts, setStarts] = React.useState(riyadhToday)
  const [how, setHow] = React.useState<ApiSubscriberHow>("delivery")
  const [address, setAddress] = React.useState("")
  const [items, setItems] = React.useState<number[]>([])
  const [tried, setTried] = React.useState(false)
  const [paying, setPaying] = React.useState(false)
  const today = riyadhToday()
  const patientId = picked?.id
  // The list is read again after a refusal: the plan may be gone.
  const plan = plans.find((p) => p.id === planId) ?? plans[0]

  React.useEffect(() => {
    if (!patientId) return
    const c = new AbortController()
    openSubscriberPatient(patientId, c.signal).then(
      ({ data }) => {
        if (c.signal.aborted) return
        setFile(data)
        setFileFailed(false)
        setItems([])
        setAddress((now) => now || (ar ? data.address_ar || data.address_en : data.address_en || data.address_ar) || "")
      },
      () => {
        if (!c.signal.aborted) setFileFailed(true)
      }
    )
    return () => c.abort()
  }, [patientId, tick, ar])

  const pick = (p: ApiSubscriberPatient | null) => {
    setPicked(p)
    setFile(null)
    setFileFailed(false)
    setAddress("")
    setItems([])
    setRefused(null)
    if (!p) setText("")
  }
  const dup = !!file && !!plan && file.plan_ids.includes(plan.id)
  const errs = {
    patient: !picked ? t("add.errPatient") : dup ? t("add.errDup", { name: named(picked), plan: named(plan) }) : undefined,
    plan: !plan ? t("add.errPlan") : undefined,
    address: how === "delivery" && !address.trim() ? t("add.errAddress") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const send = (payment?: ApiSubscriptionPayment) => {
    if (!picked || !plan) return
    const body = { patient_id: picked.id, plan_id: plan.id, starts_on: starts, how, address: how === "delivery" ? address.trim() : null, items, payment }
    void save(
      () =>
        addSubscription({ ...body, request_key: key(body) }).catch((e: unknown) => {
          // A refusal is about the form, not about the payment.
          if (refusal(e)) setPaying(false)
          throw e
        }),
      () => {
        toast.success(t("toast.added"), { description: t("toast.addedText", { name: named(picked), plan: named(plan), when: starts === today ? t("toast.addedToday") : t("toast.addedOn", { date: day(starts) }) }) })
        onDone()
      },
      () => {
        onStale()
        setTick((n) => n + 1)
      }
    )
  }
  const go = () => {
    setTried(true)
    if (invalid || !file || !plan) return
    setRefused(null)
    if (plan.to_pay > 0) return setPaying(true)
    send()
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("add.submit"), saving, disabled: !plans.length || (!!picked && !file), flow: "sl-as-save" })
  if (paying && picked && plan) return <FeePayLive toPay={plan.to_pay} patient={picked} saving={saving} onPay={send} onOpenChange={(o) => !o && setPaying(false)} />
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="user-add" title={t("add.title")} description={t("add.sub")} width={WIDTH} {...a}>
      <Field label={t("add.patient")} required error={tried ? errs.patient : undefined}>
        {(ctl) =>
          picked ? (
            <div className="flex items-center gap-2 rounded-md border px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {named(picked)} · <Latin>{picked.mrn}</Latin>
              </span>
              <Button variant="outline" size="sm" onClick={() => pick(null)}>
                {t("add.change")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <Input {...ctl} data-flow="sl-as-patient" type="search" autoComplete="off" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("add.patientPh")} startIcon={<Icon name="search-normal-1" size={16} />} autoFocus />
              {search.q && (
                <ul data-flow="sl-as-matches" className="flex flex-col overflow-hidden rounded-md border">
                  {search.q.length < MIN_SEARCH ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">{t("live.typeMore")}</li>
                  ) : search.failed ? (
                    <li className="px-3 py-2 text-sm text-destructive">{t("live.searchFailed")}</li>
                  ) : !search.rows ? (
                    <li className="px-3 py-2">
                      <Skeleton className="h-5 w-2/3" />
                    </li>
                  ) : search.rows.length ? (
                    search.rows.map((x) => (
                      <li key={x.id}>
                        <button type="button" onClick={() => pick(x)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm outline-none hover:bg-muted/60 focus-visible:bg-muted/60">
                          <span className="min-w-0 flex-1 truncate text-foreground">{named(x)}</span>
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
      {plan ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("add.plan")} required error={tried ? errs.plan : undefined}>
            {(ctl) => <PlanSelect {...ctl} flow="sl-as-plan" freeBare plans={plans} value={plan.id} onChange={setPlanId} />}
          </Field>
          <Field label={t("add.starts")} required helper={starts === today ? t("add.todayDate", { date: day(today) }) : undefined}>
            {(fp) => (
              <div data-flow="sl-as-starts">
                <DatePicker
                  {...fp}
                  value={new Date(`${starts}T12:00`)}
                  // A subscription can't start in the past: an earlier day falls back to today.
                  onChange={(d) => setStarts(d && isoOf(d) >= today ? isoOf(d) : today)}
                  min={new Date(`${today}T00:00`)}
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
                { value: "pickup", label: t("add.pickup", { branch }) },
              ]}
            />
          </div>
        )}
      </Field>
      {how === "delivery" && (
        <Field label={t("add.address")} required error={tried ? errs.address : undefined}>
          <Input maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      )}
      {picked &&
        (file ? (
          // Null: this role does not see prescriptions, so it picks no items.
          file.prescriptions && (
            <div role="group" aria-label={t("add.items")} className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground">{t("add.items")}</span>
              {file.prescriptions.length ? (
                file.prescriptions.flatMap((rx) =>
                  rx.items.map((x) => (
                    <CheckRowLive key={x.id} checked={items.includes(x.id)} onChange={(v) => setItems((now) => (v ? [...now, x.id] : now.filter((i) => i !== x.id)))}>
                      {named(x)} × {x.qty} · <Latin>{rx.no}</Latin>
                    </CheckRowLive>
                  ))
                )
              ) : (
                <p className="text-sm text-muted-foreground">{t("add.noRx")}</p>
              )}
            </div>
          )
        ) : fileFailed ? (
          <div className="flex flex-wrap items-center gap-2">
            <Note tone="destructive">{t("live.patientFailed")}</Note>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFileFailed(false)
                setTick((n) => n + 1)
              }}
            >
              {tv("retry")}
            </Button>
          </div>
        ) : (
          <Skeleton className="h-16 rounded-[10px]" />
        ))}
      {plan && plan.price !== null ? (
        <Field label={t("add.pays")} required helper={t("add.feeNow", { amount: money(plan.to_pay) })}>
          {(ctl) => (
            <Select value="counter">
              <SelectTrigger {...ctl} data-flow="sl-as-pays" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="card" disabled>
                  {t("add.card", { card: ts("dialog.pay.card") })} · {ta("thirdParty")}
                </SelectItem>
                <SelectItem value="counter">{t("add.counter")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      ) : (
        plan && <Note>{t("add.free")}</Note>
      )}
      <div data-flow="sl-as-sms">
        <SmsOff>{t("add.sms")}</SmsOff>
      </div>
      {refused ? <Note tone="destructive">{refused}</Note> : tried && invalid && <Note tone="destructive">{errs.patient && picked ? errs.patient : t("add.errFix")}</Note>}
    </ResponsiveDialog>
  )
}

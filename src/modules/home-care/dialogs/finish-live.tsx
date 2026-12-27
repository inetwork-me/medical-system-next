"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  finishHomecareVisit,
  getHomecareVisitForm,
  payHomecareVisit,
  saveHomecareVisitForm,
  type ApiHomecareAction,
  type ApiHomecareBatch,
  type ApiHomecareMeasure,
  type ApiHomecareResult,
  type ApiHomecareSite,
  type ApiHomecareVisitDraft,
  type ApiHomecareVisitForm,
} from "@/lib/api"
import { bi } from "@/lib/mock/bi"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useMoney } from "@/modules/billing/money"
import { TUBES } from "@/modules/labs/data"
import { hhmm, useHcLive, validTime } from "../live-text"
import { HcNotice, Latin, ltrRun } from "../parts"
import type { StepWindow } from "./arrive-live"

const RESULTS: ApiHomecareResult[] = ["done", "partly", "refused"]
const SITES: ApiHomecareSite[] = ["left_arm", "right_arm", "left_thigh", "right_thigh"]
const ACTIONS = [
  ["doctor", "doctorCalled"],
  ["ambulance", "called997"],
  ["again", "again"],
] as const satisfies readonly (readonly [ApiHomecareAction, string])[]
/** What is possible for a person, as the server checks it. The clinic's own limits come with the form. */
const POSSIBLE: Record<ApiHomecareMeasure, [number, number]> = { bp_systolic: [40, 300], bp_diastolic: [20, 200], pulse: [20, 300], temp_c: [25, 45], spo2: [30, 100], glucose: [10, 1000] }
const MEASURES = Object.keys(POSSIBLE) as ApiHomecareMeasure[]
const NONE = "none"

type Pay = "mada" | "cash" | "later"
type Drug = { given: boolean | null; reason: string; batch: string }
type Form = {
  result: ApiHomecareResult | ""
  note: string
  measures: Record<ApiHomecareMeasure, string>
  batch: string
  site: ApiHomecareSite | ""
  watched: boolean
  drugs: Record<number, Drug>
  painBefore: string
  painAfter: string
  tubes: number[]
  action: ApiHomecareAction | ""
  doctor: string
  time: string
}

const numeric = (v: string, decimal: boolean) => {
  const s = toLatinDigits(v).replace("٫", ".")
  return (decimal ? s.match(/^\d{0,2}(\.\d?)?/)?.[0] : s.replace(/\D/g, "").slice(0, 4)) ?? ""
}
const text = (n: number | null | undefined) => (n == null ? "" : String(n))

/** The form as it opens: the draft of this visit, or empty. */
function formOf(f: ApiHomecareVisitForm): Form {
  const d = f.draft
  const measures = Object.fromEntries(MEASURES.map((m) => [m, text(d?.measures?.[m])])) as Form["measures"]
  const said = new Map((d?.drugs ?? []).map((g) => [g.item_id, g]))
  const batch = f.vaccines?.find((b) => b.id === d?.vaccine?.batch_id)
  return {
    result: d?.result ?? "",
    note: d?.note ?? "",
    measures,
    batch: batch ? String(batch.id) : "",
    site: d?.vaccine?.site ?? "",
    watched: d?.vaccine?.watched ?? false,
    drugs: Object.fromEntries(
      f.drugs.map((g) => {
        const s = said.get(g.item_id)
        const b = g.batches.find((x) => x.id === s?.batch_id)
        return [g.item_id, { given: s ? s.given : null, reason: s?.reason ?? "", batch: b ? String(b.id) : NONE }]
      })
    ),
    painBefore: text(d?.pain_before),
    painAfter: text(d?.pain_after),
    tubes: (d?.tubes ?? []).filter((n) => f.tubes?.some((x) => x.no === n)),
    action: d?.action?.kind ?? "",
    doctor: d?.action?.name ?? "",
    time: d?.action?.time ?? "",
  }
}

const bodyOf = (v: Form, vaccine: boolean): ApiHomecareVisitDraft => ({
  result: v.result || null,
  note: v.note.trim() || null,
  measures: Object.fromEntries(MEASURES.filter((m) => v.measures[m] !== "").map((m) => [m, Number(v.measures[m])])),
  ...(vaccine ? { vaccine: { batch_id: v.batch ? Number(v.batch) : null, site: v.site || null, watched: v.watched } } : {}),
  drugs: Object.entries(v.drugs)
    .filter(([, g]) => g.given !== null)
    .map(([id, g]) => ({ item_id: Number(id), given: g.given === true, reason: g.given ? null : g.reason.trim() || null, batch_id: g.given && g.batch !== NONE ? Number(g.batch) : null })),
  pain_before: v.painBefore === "" ? null : Number(v.painBefore),
  pain_after: v.painAfter === "" ? null : Number(v.painAfter),
  tubes: v.tubes,
  action: v.action ? { kind: v.action, ...(v.action === "doctor" ? { name: v.doctor.trim() || null, time: validTime(v.time) ? v.time : null } : {}) } : null,
})

/**
 * Done: the visit form. It asks for the result, the measures and a note, and by service for the vaccine, the drugs of the order, the tubes or the pain (D434). A
 * measure outside the limits of the clinic needs what the crew did (D435). The nurse or paramedic signs and the visit ends.
 */
export function FinishLive({ number, ...shared }: StepWindow & { number: string }) {
  const { t, tl, name, when } = useHcLive()
  const tc = useTranslations("common.actions")
  const [form, setForm] = React.useState<ApiHomecareVisitForm | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getHomecareVisitForm(number, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setForm(res.data)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [number, tick])
  if (form) {
    const sub = t("finish.arrivedAt", { name: name(form.patient), service: name({ name_en: form.service_en, name_ar: form.service_ar }), time: form.arrived_at ? when(form.arrived_at) : "—" })
    return <VisitForm f={form} sub={sub} {...shared} />
  }
  return (
    <ResponsiveDialog open onOpenChange={shared.onOpenChange} icon="house" title={t("finish.title")} width="sm:max-w-140">
      {failed ? (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFailed(false)
                setTick((n) => n + 1)
              }}
            >
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : (
        <div role="status" aria-label={tl("loading")}>
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      )}
    </ResponsiveDialog>
  )
}

function VisitForm({ f, sub, onOpenChange, onSaved, onStale }: { f: ApiHomecareVisitForm; sub: string } & Omit<StepWindow, "unit">) {
  const { t, tl, name, refusal } = useHcLive()
  const tv = useTranslations("appointments.home.complete")
  const ts = useTranslations("records.sign")
  const locale = useLocale()
  const money = useMoney()
  const id = React.useId()
  const [v, setV] = React.useState<Form>(() => formOf(f))
  const [reviewed, setReviewed] = React.useState(false)
  const [pin, setPin] = React.useState("")
  const [pay, setPay] = React.useState<Pay>("later")
  const [receipt, setReceipt] = React.useState("")
  const [paid, setPaid] = React.useState(f.payment?.paid ?? false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState<"draft" | "finish" | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [pinWrong, setPinWrong] = React.useState(false)
  const set = (change: Partial<Form>) => setV((old) => ({ ...old, ...change }))
  const setDrug = (item: number, change: Partial<Drug>) => setV((old) => ({ ...old, drugs: { ...old.drugs, [item]: { ...old.drugs[item], ...change } } }))

  const refused = v.result === "refused"
  const all = v.result === "done"
  const locked = f.draft !== null && !f.draft.mine
  const outside = MEASURES.filter((m) => {
    const l = f.limits[m]
    const n = Number(v.measures[m])
    return v.measures[m] !== "" && !!l && ((l[0] !== null && n < l[0]) || (l[1] !== null && n > l[1]))
  })
  const impossible = (m: ApiHomecareMeasure) => v.measures[m] !== "" && (Number(v.measures[m]) < POSSIBLE[m][0] || Number(v.measures[m]) > POSSIBLE[m][1])
  const oneBp = (v.measures.bp_systolic === "") !== (v.measures.bp_diastolic === "")
  const asksPay = f.payment !== null && !paid && !refused
  const wrong = MEASURES.some(impossible) || oneBp
  // The same rules as the server's; what the server still refuses is shown under the form.
  const bad = {
    result: v.result === "",
    note: v.note.trim() === "",
    measures: !refused && MEASURES.every((m) => v.measures[m] === ""),
    batch: all && f.vaccines !== null && v.batch === "",
    site: !refused && v.batch !== "" && v.site === "",
    watched: !refused && v.batch !== "" && !v.watched,
    pain: all && f.wound && (v.painBefore === "" || v.painAfter === ""),
    tubes: all && !!f.tubes?.length && v.tubes.length === 0,
    action: outside.length > 0 && v.action === "",
    doctor: outside.length > 0 && v.action === "doctor" && (!v.doctor.trim() || !validTime(v.time)),
    receipt: asksPay && pay === "mada" && receipt.length !== 6,
    reviewed: !reviewed,
    pin: f.pin_required && pin.length !== 4,
  }
  const drugBad = (item: number) => !refused && (v.drugs[item].given === null || (!v.drugs[item].given && !v.drugs[item].reason.trim()))
  const blocked = wrong || Object.values(bad).some(Boolean) || f.drugs.some((g) => drugBad(g.item_id))

  const problem = (e: unknown) => {
    setBusy(null)
    if (e instanceof ApiError && e.fieldErrors?.pin) setPinWrong(true)
    const why = refusal(e)
    setFailed(why ?? t("steps.notSaved"))
    if (e instanceof ApiError && (e.reason === "homecare_not_at_patient" || e.reason === "homecare_step_changed")) onStale()
  }
  const draft = async () => {
    setFailed(null)
    if (wrong) {
      setTried(true)
      return
    }
    setBusy("draft")
    try {
      await saveHomecareVisitForm(f.number, bodyOf(v, f.vaccines !== null))
      setBusy(null)
      toast.success(t("finish.draftDone"))
      onOpenChange(false)
    } catch (e) {
      problem(e)
    }
  }
  const finish = async () => {
    setTried(true)
    setFailed(null)
    setPinWrong(false)
    if (blocked || v.result === "") return
    setBusy("finish")
    try {
      // The payment first: when the visit cannot be finished after it, the form stays open and says that it is paid.
      if (asksPay && pay !== "later") {
        await payHomecareVisit(f.number, { method: pay, ...(pay === "mada" ? { receipt } : {}) })
        setPaid(true)
      }
      // A patient who refused got nothing: no dose, drug or tube goes with it.
      const body = bodyOf(refused ? { ...v, batch: "", drugs: {}, tubes: [], painBefore: "", painAfter: "" } : v, f.vaccines !== null && !refused)
      const day = await finishHomecareVisit(f.number, { ...body, result: v.result, reviewed, ...(f.pin_required ? { pin } : {}) })
      onSaved(day, f.number, t("progress.done", { name: name(f.patient) }))
      onOpenChange(false)
    } catch (e) {
      problem(e)
    }
  }

  const amount = f.payment ? money(f.payment.amount) : ""
  const batchName = (b: ApiHomecareBatch) => tv("batchOption", { name: name(b), lot: ltrRun(b.batch_no), exp: ltrRun(`${b.expires_on.slice(5, 7)}/${b.expires_on.slice(0, 4)}`) })
  const error = (show: boolean, message: string) => tried && show && <p className="text-xs text-destructive">{message}</p>
  const heading = "text-sm font-semibold text-foreground"
  const trigger = "w-full max-sm:h-11"

  const pain = (key: "painBefore" | "painAfter") => (
    <Field label={tv(key)} required={all}>
      {(p) => (
        <Select value={v[key]} onValueChange={(x) => set(key === "painBefore" ? { painBefore: x } : { painAfter: x })}>
          <SelectTrigger {...p} className={trigger}>
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 11 }, (_, n) => (
              <SelectItem key={n} value={String(n)}>
                {tv("painValue", { n })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => busy === null && onOpenChange(o)}
      icon="house"
      title={t("finish.title")}
      description={<bdi>{sub}</bdi>}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" className="max-sm:h-11" onClick={() => void draft()} loading={busy === "draft"} disabled={busy !== null || locked}>
          {t("finish.draft")}
        </Button>
      }
      primary={
        <Button className="max-sm:h-11" onClick={() => void finish()} loading={busy === "finish"} disabled={busy !== null || locked}>
          {t("finish.sign")}
        </Button>
      }
    >
      {f.patient.allergies.length > 0 ? (
        <HcNotice tone="destructive" title={t("finish.allergies")}>
          <bdi>{f.patient.allergies.join(" · ")}</bdi>
        </HcNotice>
      ) : (
        <HcNotice tone="muted" icon="info-circle">
          {t(f.patient.no_known_allergies ? "finish.noKnown" : "finish.noneOnFile")}
        </HcNotice>
      )}
      {locked && <HcNotice tone="warning">{t("finish.noteOther")}</HcNotice>}
      {f.order && (
        <p className="text-sm text-muted-foreground">
          <bdi>{t("finish.order", { no: ltrRun(f.order.number) })}</bdi>
        </p>
      )}

      <section aria-labelledby={`${id}-result`} className="flex flex-col gap-2">
        <h3 id={`${id}-result`} className={heading}>
          {t("finish.result")}
        </h3>
        <RadioGroup value={v.result} onValueChange={(x) => set({ result: x as ApiHomecareResult })} aria-labelledby={`${id}-result`} className="gap-2">
          {RESULTS.map((r) => (
            <RadioOption key={r} value={r} title={t(`finish.${r}`)} />
          ))}
        </RadioGroup>
        {error(bad.result, t("finish.resultPick"))}
      </section>

      <section aria-labelledby={`${id}-m`} className="flex flex-col gap-2">
        <h3 id={`${id}-m`} className={heading}>
          {t("finish.measures")}
        </h3>
        <div className="grid grid-cols-2 gap-3">
          {MEASURES.map((m) => (
            <Field
              key={m}
              label={t(`finish.m.${m}`)}
              error={outside.includes(m) ? t("finish.outside") : impossible(m) ? t("finish.measureBad") : tried && oneBp && m.startsWith("bp_") && v.measures[m] === "" ? t("finish.bpBoth") : undefined}
            >
              <Input value={v.measures[m]} onChange={(e) => set({ measures: { ...v.measures, [m]: numeric(e.target.value, m === "temp_c") } })} inputMode={m === "temp_c" ? "decimal" : "numeric"} dir="ltr" className="max-sm:h-11 rtl:text-right" />
            </Field>
          ))}
        </div>
        {error(bad.measures, t("finish.measureNone"))}
      </section>

      {outside.length > 0 && (
        <section aria-labelledby={`${id}-a`} className="flex flex-col gap-2">
          <h3 id={`${id}-a`} className={heading}>
            {t("finish.whatDone")}
          </h3>
          <RadioGroup value={v.action} onValueChange={(x) => set({ action: x as ApiHomecareAction, ...(x === "doctor" && !v.time ? { time: hhmm(new Date()) } : {}) })} aria-labelledby={`${id}-a`} className="gap-2">
            {ACTIONS.map(([value, key]) => (
              <RadioOption key={value} value={value} title={t(`finish.${key}`)} />
            ))}
          </RadioGroup>
          {error(bad.action, t("finish.whatDoneBad"))}
          {v.action === "doctor" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("finish.doctorName")} required>
                <Input value={v.doctor} maxLength={150} onChange={(e) => set({ doctor: e.target.value })} className="max-sm:h-11" />
              </Field>
              <Field label={t("finish.doctorTime")} required>
                <Input value={v.time} maxLength={5} placeholder="HH:MM" onChange={(e) => set({ time: toLatinDigits(e.target.value) })} inputMode="numeric" dir="ltr" className="max-sm:h-11 rtl:text-right" />
              </Field>
            </div>
          )}
          {error(bad.doctor, t("finish.doctorBad"))}
        </section>
      )}

      {f.vaccines !== null && !refused && (
        <section className="flex flex-col gap-3">
          {f.vaccines.length === 0 ? (
            <HcNotice tone="warning" title={tv("batch")}>
              {t("finish.batchNone")}
            </HcNotice>
          ) : (
            <Field label={tv("batch")} required={all} error={tried && bad.batch ? tv("batchRequired") : undefined}>
              {(p) => (
                <Select value={v.batch} onValueChange={(x) => set({ batch: x })}>
                  <SelectTrigger {...p} className={trigger}>
                    <SelectValue placeholder={tv("batchPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {f.vaccines!.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        <bdi>{batchName(b)}</bdi>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label={tv("site")} required={all} error={tried && bad.site ? tv("siteRequired") : undefined}>
            {(p) => (
              <Select value={v.site} onValueChange={(x) => set({ site: x as ApiHomecareSite })}>
                <SelectTrigger {...p} className={trigger}>
                  <SelectValue placeholder={tv("sitePlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {SITES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`finish.site.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox checked={v.watched} onCheckedChange={(x) => set({ watched: x === true })} />
            {t("finish.watched", { n: f.watch_minutes })}
          </label>
          {error(bad.watched, t("finish.watchedBad"))}
        </section>
      )}

      {f.drugs.length > 0 && !refused && (
        <section aria-labelledby={`${id}-d`} className="flex flex-col gap-2">
          <h3 id={`${id}-d`} className={heading}>
            {t("finish.drugs")}
          </h3>
          <ul className="flex flex-col rounded-lg border">
            {f.drugs.map((g) => {
              const said = v.drugs[g.item_id]
              return (
                <li key={g.item_id} className="flex flex-col gap-2 border-b p-3 last:border-b-0">
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">{name(g)}</span>
                    <span className="text-xs text-muted-foreground">
                      <bdi>{[g.dose, g.route, g.instructions].filter(Boolean).join(" · ")}</bdi>
                    </span>
                  </span>
                  <RadioGroup value={said.given === null ? "" : said.given ? "yes" : "no"} onValueChange={(x) => setDrug(g.item_id, { given: x === "yes" })} aria-label={name(g)} className="grid-cols-2 gap-2">
                    <RadioOption value="yes" title={t("finish.given")} />
                    <RadioOption value="no" title={t("finish.notGiven")} />
                  </RadioGroup>
                  {said.given === false && (
                    <Field label={t("finish.whyNot")} required>
                      <Input value={said.reason} maxLength={200} onChange={(e) => setDrug(g.item_id, { reason: e.target.value })} className="max-sm:h-11" />
                    </Field>
                  )}
                  {said.given === true && g.batches.length > 0 && (
                    <Field label={t("finish.drugBatch")}>
                      {(p) => (
                        <Select value={said.batch} onValueChange={(x) => setDrug(g.item_id, { batch: x })}>
                          <SelectTrigger {...p} className={trigger}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE}>{t("finish.drugNoBatch")}</SelectItem>
                            {g.batches.map((b) => (
                              <SelectItem key={b.id} value={String(b.id)}>
                                <bdi>{batchName(b)}</bdi>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </Field>
                  )}
                  {error(drugBad(g.item_id), t("finish.drugBad"))}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {!!f.tubes?.length && !refused && (
        <section aria-labelledby={`${id}-t`} className="flex flex-col gap-2">
          <h3 id={`${id}-t`} className={heading}>
            {t("finish.tubes")}
          </h3>
          <ul className="flex flex-col rounded-lg border">
            {f.tubes.map((x) => (
              <li key={x.no} className="border-b last:border-b-0">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 p-3 text-sm">
                  <Checkbox checked={v.tubes.includes(x.no)} onCheckedChange={(on) => set({ tubes: on === true ? [...v.tubes, x.no] : v.tubes.filter((n) => n !== x.no) })} />
                  <span aria-hidden className="size-3.5 shrink-0 rounded-full border" style={{ backgroundColor: TUBES[x.type]?.hex }} />
                  <span className="min-w-0 flex-1">{TUBES[x.type] ? bi(TUBES[x.type].full, locale) : x.type}</span>
                  {x.barcode && (
                    <span className="text-xs text-muted-foreground">
                      <Latin>{x.barcode}</Latin>
                    </span>
                  )}
                </label>
              </li>
            ))}
          </ul>
          {error(bad.tubes, t("finish.tubesBad"))}
        </section>
      )}

      {f.wound && !refused && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-3">
            {pain("painBefore")}
            {pain("painAfter")}
          </div>
          {error(bad.pain, t("finish.painBad"))}
        </div>
      )}

      <Field label={t("finish.note")} required error={tried && bad.note ? t("finish.noteBad") : undefined}>
        <Textarea value={v.note} maxLength={5000} rows={4} onChange={(e) => set({ note: e.target.value })} />
      </Field>

      {f.payment !== null && paid && <HcNotice tone="success">{t("finish.paid", { amount })}</HcNotice>}
      {asksPay && (
        <section aria-labelledby={`${id}-p`} className="flex flex-col gap-2">
          <h3 id={`${id}-p`} className={heading}>
            {t("finish.payment", { amount })}
          </h3>
          <RadioGroup value={pay} onValueChange={(x) => setPay(x as Pay)} aria-labelledby={`${id}-p`} className="gap-2">
            <RadioOption value="mada" title={t("finish.mada")} />
            <RadioOption value="cash" title={tv("pay.cashOnly")} />
            <RadioOption value="later" title={tv("pay.later")} />
          </RadioGroup>
          {pay === "mada" && (
            <Field label={t("finish.receipt")} required error={tried && bad.receipt ? t("finish.receiptBad") : undefined}>
              <Input value={receipt} onChange={(e) => setReceipt(toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 6))} inputMode="numeric" dir="ltr" className="max-sm:h-11 rtl:text-right" />
            </Field>
          )}
        </section>
      )}

      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={reviewed} onCheckedChange={(x) => setReviewed(x === true)} />
          {t("finish.reviewed")}
        </label>
        {error(bad.reviewed, ts("reviewedError"))}
      </div>
      {f.pin_required && (
        <Field label={ts("pin")} required error={pinWrong ? ts("pinWrong") : tried && bad.pin ? ts("pinError") : undefined}>
          <Input type="password" autoComplete="off" value={pin} onChange={(e) => setPin(toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 4))} inputMode="numeric" dir="ltr" className="max-sm:h-11 rtl:text-right" />
        </Field>
      )}
      {tried && blocked && <p className="text-xs text-destructive">{t("steps.formIncomplete")}</p>}
      {failed && (
        <HcNotice tone="destructive" title={paid && !f.payment?.paid ? t("finish.paidNotDone") : tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

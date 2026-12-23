"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { Input } from "@/components/ui/input"
import type { Bi } from "@/lib/mock/bi"
import { useClinics } from "@/modules/clinics/store"
import type { Contract, ContractKind, PartyCandidate, Signer } from "./data"
import { Card, NumberInput, Row, SelectField, SwitchRow, useDates } from "./contract-form-parts"
import { formatMoney } from "./money"
import { ltrRun } from "./parts"
import { LAMA_PAPERS } from "./staff-data"
import { EMPLOYMENTS, MAX_WEEK_HOURS, monthlyPay, type Employment, type StaffTerms } from "./staff-terms"
import { templateById } from "./templates-store"
import { useBillText } from "./text"

/*
 * v13.4 · New contract · Staff (design file 4 › Billing › "New contract · Staff"): the Employee card (clinic + mobile),
 * the staff Terms (template, employment, dates, probation, working hours, renews) and Monthly pay (basic, housing,
 * transport, on-call → total, annual leave, GOSI). The partner / insurer form (new-contract) hosts these cards; the
 * staff pieces stay here so they can move to an HR module later.
 */

/** The staff fields of the New contract form. */
export type StaffFields = {
  /** Clinic key (Clinics core entity) the employee works in. */
  clinic: string
  employment: Employment
  probationDays: number
  workingHours: string
  leaveDays: number
  basic: string
  housing: string
  transport: string
  onCall: string
  gosi: boolean
}

type FormLike = StaffFields & { kind: ContractKind; partyId: string | null; mobile: string; template: string; start: string; end: string; autoRenew: boolean; noticeDays: number }
type Patch = (p: Partial<FormLike>) => void
type Errors = Partial<Record<string, true>>

const toNum = (s: string) => Number(s.replace(/,/g, "")) || 0
const grouped = (n: number) => new Intl.NumberFormat("en-US").format(n)

export const BLANK_STAFF: StaffFields = {
  clinic: "",
  employment: "full",
  probationDays: 90,
  workingHours: "",
  leaveDays: 30,
  basic: "",
  housing: "",
  transport: "",
  onCall: "",
  gosi: true,
}

/** "Filled from the template": the staff terms each employment template starts with. */
export function staffTemplateDefaults(template: string, locale = "en"): Partial<FormLike> {
  const locum = !!templateById(template)?.locum
  return {
    autoRenew: true,
    noticeDays: 60,
    employment: locum ? "locum" : "full",
    probationDays: locum ? 0 : 90,
    workingHours: locale === "ar" ? "48 ساعة بالأسبوع" : "48 h a week",
    leaveDays: 30,
    gosi: true,
  }
}

/**
 * New contract · Staff as drawn: Dr. Lama Al-Saud (Pediatrics · Riyadh), 1 Dec 2026 – 30 Nov 2028, SAR 30,000 +
 * 7,500 + 3,000 + 1,500 on-call = 42,000, her offer letter and SCFHS licence; she signs first, then the center.
 * Applies when the form opens on the doctors' employment template.
 */
export function staffSample(template: string, lama: PartyCandidate | undefined): Partial<FormLike> & { papers?: PartyCandidate["papers"]; signers?: string[] } {
  if (template !== "staff-doctors" || !lama) return {}
  return {
    partyId: lama.id,
    mobile: lama.mobile,
    clinic: lama.clinic ?? "peds",
    start: "2026-12-01",
    end: "2028-11-30",
    basic: "30,000",
    housing: "7,500",
    transport: "3,000",
    onCall: "1,500",
    papers: LAMA_PAPERS,
    signers: ["party", "center"],
  }
}

/** Monthly pay from the form (basic + housing + transport + on-call). */
export const staffPay = (f: Pick<StaffFields, "basic" | "housing" | "transport" | "onCall">) =>
  monthlyPay({ basic: toNum(f.basic), housing: toNum(f.housing), transport: toNum(f.transport), allowances: [{ amount: toNum(f.onCall) }] })

/** "48 h a week" → 48 (the first number typed). */
const weeklyHours = (s: string) => Number(/(\d+(?:\.\d+)?)/.exec(s.replace(/,/g, ""))?.[1] ?? 0)

/** Required staff fields and the Labor Law's 48-hour week. */
export function validateStaff(f: StaffFields): Errors {
  const e: Errors = {}
  if (!f.clinic) e.clinic = true
  if (toNum(f.basic) <= 0) e.basic = true
  const h = weeklyHours(f.workingHours)
  if (f.workingHours.trim() && (h <= 0 || h > MAX_WEEK_HOURS)) e.hours = true
  return e
}

/** The employee as the contract's other side (signs first with Nafath). */
export function employeeSigner(p: PartyCandidate, mobile: string): Omit<Signer, "order"> {
  return {
    initials: p.initials,
    name: p.name,
    role: { en: "Employee", ar: p.female ? "الموظفة" : "الموظف" },
    female: p.female,
    side: "party",
    mobile,
    nationalId: p.contactNationalId,
    status: "waiting",
    method: "nafath",
  }
}

const EMPLOYMENT_DETAIL: Record<Employment, Bi> = {
  full: { en: "employment", ar: "عقد عمل" },
  part: { en: "part-time employment", ar: "دوام جزئي" },
  locum: { en: "locum", ar: "تعاقد مؤقت" },
}

/** The staff parts of a contract built from the form: detail line, party, department and terms. */
export function staffContractParts(f: FormLike, p: PartyCandidate, department?: Bi): Pick<Contract, "kindDetail" | "party" | "department"> & { terms: StaffTerms } {
  const onCall = toNum(f.onCall)
  return {
    kindDetail: EMPLOYMENT_DETAIL[f.employment],
    party: { kind: "employee", initials: p.initials, name: p.name, short: p.short, female: p.female, role: p.role, nationalId: p.nationalId, licence: p.licence, ref: p.ref },
    department,
    terms: {
      employment: f.employment,
      jobTitle: p.role,
      clinic: f.clinic,
      workingHours: f.workingHours,
      gosi: f.gosi,
      reminderDays: f.autoRenew ? undefined : 90,
      basic: toNum(f.basic),
      housing: toNum(f.housing),
      transport: toNum(f.transport),
      allowances: onCall ? [{ label: { en: "on-call", ar: "مناوبات" }, amount: onCall }] : [],
      probationDays: f.probationDays,
      hoursPerWeek: weeklyHours(f.workingHours) || 48,
      leaveDays: f.leaveDays,
      payDay: 27,
    },
  }
}

/** "Pediatrics · Riyadh" for the clinic key (the contract's department). */
/** "Pediatrics · Riyadh": the clinic's name and its branch city. */
const clinicLabel = (c: { name: Bi; branch: Bi }): Bi => ({
  en: `${c.name.en} · ${c.branch.en.replace(/ branch$/, "")}`,
  ar: `${c.name.ar} · ${c.branch.ar.replace(/^فرع /, "")}`,
})

export function useClinicName() {
  const clinics = useClinics()
  return (key: string): Bi | undefined => {
    const c = clinics.find((x) => x.key === key)
    return c ? clinicLabel(c) : undefined
  }
}

/* ------------------------------------------------------------------ cards */

/** Employee card · Clinic (the Clinics list) and the mobile the SMS link goes to. */
export function EmployeeFields({ f, patch, errors }: { f: FormLike; patch: Patch; errors: Errors }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { b } = useBillText()
  const clinics = useClinics()
  return (
    <Row>
      <SelectField
        label={t("clinic")}
        required
        value={f.clinic}
        onChange={(v) => patch({ clinic: v })}
        options={clinics.map((c) => ({ value: c.key, label: b(clinicLabel(c)) }))}
        error={errors.clinic ? te("clinic") : undefined}
      />
      <Field label={t("mobile")} required error={errors.mobile ? te("mobile") : undefined}>
        <Input dir="ltr" inputMode="tel" value={f.mobile} onChange={(e) => patch({ mobile: e.target.value })} startIcon={<Icon name="call" size={20} className="text-muted-foreground" />} />
      </Field>
    </Row>
  )
}

/** Terms · Staff: Template · Employment, Starts · Ends, Probation · Working hours, Renews automatically. */
export function StaffTermsFields({ f, patch, errors, template }: { f: FormLike; patch: Patch; errors: Errors; template: React.ReactNode }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { toDate, fromDate } = useDates()
  const days = (ns: number[]) => ns.map((n) => ({ value: String(n), label: t("daysUnit", { n }) }))
  return (
    <>
      <Row>
        {template}
        <SelectField
          label={t("employment")}
          required
          value={f.employment}
          onChange={(v) => patch({ employment: v as Employment, ...(v === "locum" ? { probationDays: 0 } : {}) })}
          options={EMPLOYMENTS.map((e) => ({ value: e, label: t(`employmentType.${e}`) }))}
        />
      </Row>
      <Row>
        <Field label={t("starts")} required error={errors.starts ? te("starts") : undefined}>
          {(fp) => <DatePicker {...fp} value={toDate(f.start)} onChange={(d) => patch({ start: fromDate(d) })} placeholder={t("pickDate")} className="w-full" />}
        </Field>
        <Field label={t("ends")} required error={errors.ends ? te("ends") : undefined}>
          {(fp) => <DatePicker {...fp} value={toDate(f.end)} onChange={(d) => patch({ end: fromDate(d) })} placeholder={t("pickDate")} className="w-full" />}
        </Field>
      </Row>
      <Row>
        <SelectField label={t("probation")} value={String(f.probationDays)} onChange={(v) => patch({ probationDays: Number(v) })} options={[{ value: "0", label: t("probationNone") }, ...days([90, 180])]} />
        <Field label={t("workingHours")} error={errors.hours ? te("hours") : undefined}>
          <Input value={f.workingHours} onChange={(e) => patch({ workingHours: e.target.value })} />
        </Field>
      </Row>
      <SwitchRow
        label={t("renews")}
        hint={f.autoRenew ? t("renewsText", { n: f.noticeDays }) : t("renewsOff", { n: 90 })}
        checked={f.autoRenew}
        onCheckedChange={(v) => patch({ autoRenew: v })}
      />
    </>
  )
}

/** Staff · Monthly pay: basic, housing, transport, on-call → Total a month (live), Annual leave, Register with GOSI. */
export function PaySection({ f, patch, errors }: { f: FormLike; patch: Patch; errors: Errors }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { ar } = useBillText()
  const total = staffPay(f)
  const unit = <span className="shrink-0 text-sm text-foreground ltr:-me-1 rtl:-ms-1">{ar ? "ر.س" : "SAR"}</span>
  return (
    <Card flow="bl-nc-pay" title={t("payTitle")} description={t("payText")}>
      <Row>
        <Field label={t("basic")} required error={errors.basic ? te("basic") : undefined}>
          <NumberInput value={f.basic} onChange={(v) => patch({ basic: v })} currency />
        </Field>
        <Field label={t("housing")} required>
          <NumberInput value={f.housing} onChange={(v) => patch({ housing: v })} currency />
        </Field>
      </Row>
      <Row>
        <Field label={t("transport")} required>
          <NumberInput value={f.transport} onChange={(v) => patch({ transport: v })} currency />
        </Field>
        <Field label={t("onCall")} required>
          <NumberInput value={f.onCall} onChange={(v) => patch({ onCall: v })} currency />
        </Field>
      </Row>
      <Row>
        <Field label={t("totalMonth")}>
          <Input readOnly value={grouped(total)} aria-live="polite" className="bg-muted/40 tabular-nums" startIcon={!ar ? unit : undefined} end={ar ? unit : undefined} />
        </Field>
        <SelectField
          label={t("leave")}
          value={String(f.leaveDays)}
          onChange={(v) => patch({ leaveDays: Number(v) })}
          options={[21, 30].map((n) => ({ value: String(n), label: t("daysUnit", { n }) }))}
        />
      </Row>
      <SwitchRow label={t("gosi")} hint={t("gosiText")} checked={f.gosi} onCheckedChange={(v) => patch({ gosi: v })} />
    </Card>
  )
}

/** Before you send · Staff rows: employee, term + probation, pay. */
export function useStaffSummary() {
  const t = useTranslations("billing.newContract.summary")
  const { b, locale } = useBillText()
  return (f: FormLike, p: PartyCandidate | undefined, months: number): [string, React.ReactNode][] => {
    const none = t("none")
    const length = !months ? none : months % 12 === 0 ? t("years", { n: months / 12 }) : t("months", { n: months })
    const term = !months ? none : f.probationDays ? t("termProbation", { length, n: f.probationDays }) : length
    const pay = staffPay(f)
    return [
      [t("party.staff"), p ? b(p.name) : none],
      [t("term"), term],
      [t("pay"), pay ? t("payValue", { amount: formatMoney(pay, locale, { whole: true }) }) : none],
    ]
  }
}

/** "Consultant pediatrician · SCFHS 22RM0417" under the picked employee (and in the picker). */
export function useEmployeeLine() {
  const t = useTranslations("billing.newContract")
  const { b } = useBillText()
  return (p: PartyCandidate) => t("employeeLine", { role: b(p.role), licence: ltrRun(p.licence?.no ?? "—") })
}

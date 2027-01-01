"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { showNabdiSwitch } from "@/lib/integrations/nabdi"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { hijriIsoOf, ymdOf } from "@/lib/hijri"
import type { Bi } from "@/lib/mock/bi"
import { BirthDateField, ageOn } from "@/components/ds/birth-date"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Widget } from "@/components/ds/widget"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { SPECIALTIES } from "@/modules/clinics/data"
import { SwitchCard } from "@/modules/clinics/parts"
import { useClinics } from "@/modules/clinics/store"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { OPTIONS } from "@/modules/patients/edit/form"
import { DOCTORS_TODAY, LANGUAGES, SCFHS_PATTERN, SYSTEM_ROLES, contactOf, languageKeys, languagesOf, type Doctor, type Grade, type SystemRole } from "./data"
import { doctorHref } from "./href"
import type { FormLists } from "./new-source"
import { useDoctorText } from "./text"

/* ================================================================== form model */

export type ProfileForm = {
  nameEn: string
  nameAr: string
  gender: "" | "male" | "female"
  /** ISO day + the same day in Hijri (shared birth date picker, personType "staff"). */
  birthDate: string
  birthHijri: string
  nationality: string
  languages: string[]
  specialty: string
  grade: "" | Grade
  scfhs: string
  years: string
  clinic: string
  room: string
  online: boolean
  /** v13.6 · Book through Nabdi (only while the clinic has it on). */
  nabdi: boolean
  acceptsNew: boolean
  mobile: string
  email: string
  role: SystemRole
  ext: string
  ePrescribing: boolean
}
export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>

/**
 * The form of a saved doctor on the real session (Settings, DOC-11). The SCFHS number changes through Credentials only (D97); the mobile,
 * email and roles belong to the user account (D18) and are shown, never edited, here. `readOnly` switches every control off.
 */
export type ProfileView = {
  doctorKey: string
  readOnly: boolean
  /** A nurse or a therapist (DOC-12): gender, specialty, grade and clinic may be empty, and what is for bookings is switched off (D268). */
  member?: boolean
  /** Null for a viewer who may not edit doctors: the API does not send the account. */
  account: { mobile: string; email: string; roles: string } | null
}

const GRADES: Grade[] = ["consultant", "specialist", "resident"]
const stripDr = (s: string) => s.replace(/^(Dr\.|د\.)\s*/, "").trim()

/** The form for a saved doctor; the specialty defaults to the main clinic's. */
export function profileOf(d: Doctor, clinicSpecialty?: Bi): ProfileForm {
  const c = contactOf(d)
  return {
    nameEn: stripDr(d.name.en),
    nameAr: stripDr(d.name.ar),
    gender: d.female ? "female" : "male",
    birthDate: d.birthDate ?? "",
    birthHijri: d.birthHijri ?? hijriIsoOf(d.birthDate ?? ""),
    nationality: c.nationality,
    languages: languageKeys(d.languages),
    specialty: (d.specialty ?? clinicSpecialty)?.en ?? "",
    grade: d.grade,
    scfhs: d.credentials.find((x) => x.type === "scfhs")?.number ?? "",
    years: String(d.yearsExp),
    clinic: d.clinic,
    room: d.room,
    online: d.booking.online,
    nabdi: d.booking.nabdi,
    acceptsNew: d.booking.acceptsNew,
    mobile: c.mobile,
    email: c.email,
    role: c.role,
    ext: d.ext,
    ePrescribing: c.ePrescribing,
  }
}

export const EMPTY_PROFILE: ProfileForm = {
  nameEn: "",
  nameAr: "",
  gender: "",
  birthDate: "",
  birthHijri: "",
  nationality: "",
  languages: ["ar"],
  specialty: "",
  grade: "",
  scfhs: "",
  years: "",
  clinic: "",
  room: "",
  online: false,
  nabdi: true,
  acceptsNew: true,
  mobile: "",
  email: "",
  role: "doctor",
  ext: "",
  ePrescribing: false,
}

const REQUIRED = ["nameEn", "nameAr", "gender", "birthDate", "specialty", "grade", "scfhs", "clinic"] as const
/** A nurse or a therapist may lack the rest. */
const REQUIRED_MEMBER = ["nameEn", "nameAr", "birthDate"] as const

export function validateProfile(f: ProfileForm, t: (k: "required" | "scfhsInvalid" | "extInvalid" | "emailInvalid") => string, member = false): ProfileErrors {
  const e: ProfileErrors = {}
  for (const k of member ? REQUIRED_MEMBER : REQUIRED) if (!f[k].trim()) e[k] = t("required")
  if (f.scfhs.trim() && !SCFHS_PATTERN.test(f.scfhs.trim().toUpperCase())) e.scfhs = t("scfhsInvalid")
  if (f.ext && !/^\d{4}$/.test(f.ext)) e.ext = t("extInvalid")
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = t("emailInvalid")
  return e
}

/** The doctor fields a valid form writes (title follows grade + specialty when either changed). */
export function profileFields(f: ProfileForm, base: Doctor, gradeLabel: (g: Grade, female: boolean) => Bi): Partial<Doctor> {
  const female = f.gender === "female"
  const spec = SPECIALTIES.find((s) => s.en === f.specialty)
  const grade = (f.grade || base.grade) as Grade
  const scfhs = f.scfhs.trim().toUpperCase()
  const credentials = base.credentials.some((c) => c.type === "scfhs")
    ? base.credentials.map((c) => (c.type === "scfhs" ? { ...c, number: scfhs } : c))
    : base.credentials
  const nameEn = `Dr. ${f.nameEn.trim()}`
  const nameAr = `د. ${f.nameAr.trim()}`
  const changedTitle = grade !== base.grade || (spec && spec.en !== base.specialty?.en)
  const g = gradeLabel(grade, female)
  return {
    name: { en: nameEn, ar: nameAr },
    initials: f.nameEn.trim().split(/\s+/).map((w) => w[0]?.toUpperCase() ?? "").filter(Boolean).slice(0, 2).join("") || base.initials,
    female,
    birthDate: f.birthDate,
    birthHijri: f.birthHijri,
    nationality: f.nationality || undefined,
    languages: f.languages.length ? languagesOf(f.languages) : base.languages,
    ...(spec ? { specialty: spec } : {}),
    grade,
    ...(changedTitle && spec ? { title: { en: `${g.en} · ${spec.en}`, ar: `${g.ar} · ${spec.ar}` } } : {}),
    credentials,
    yearsExp: Number(f.years) || 0,
    clinic: f.clinic,
    room: f.room,
    booking: { ...base.booking, online: f.online, nabdi: f.nabdi, acceptsNew: f.acceptsNew },
    mobile: f.mobile.trim(),
    email: f.email.trim(),
    role: f.role,
    ext: f.ext,
    ePrescribing: f.ePrescribing,
  }
}

/** Form state + "tried" (errors show after the first Save / Create). */
export function useProfileForm(initial: () => ProfileForm) {
  const [form, setForm] = React.useState<ProfileForm>(initial)
  const [tried, setTried] = React.useState(false)
  const set = <K extends keyof ProfileForm>(k: K, v: ProfileForm[K]) =>
    setForm((f) => ({ ...f, [k]: v, ...(k === "clinic" ? { room: "" } : {}) }))
  return { form, setForm, set, tried, setTried }
}

/** Form validation never toasts (DS sheet 12): field errors + an Alert on top, focus goes to the first bad field. */
export const focusInvalid = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus())

/* ================================================================== Widget / Doctor Profile Form · New Doctor Form */

/**
 * Sections: Personal details · Professional · Clinic & booking · Contact & system access · [Deactivate doctor].
 * Two columns when the card is wide (≥ 36rem), one on mobile — the same recipe as the Clinics settings form.
 */
export function DoctorProfileForm({
  form,
  set,
  errors,
  danger,
  lists,
  failure,
  view,
}: {
  form: ProfileForm
  set: <K extends keyof ProfileForm>(k: K, v: ProfileForm[K]) => void
  errors: ProfileErrors
  danger?: React.ReactNode
  /** The lists of the real session (Add doctor on the API); without it the form uses the sample lists. */
  lists?: FormLists
  /** The text of a save that failed as a whole (not a field): shown in the alert on top; the form keeps what was typed. */
  failure?: string
  /** A saved doctor on the real session: see `ProfileView`. */
  view?: ProfileView
}) {
  const t = useTranslations("doctors.profile")
  const tb = useTranslations("common.birth")
  const tg = useTranslations("doctors.credTab")
  const tav = useTranslations("common.availability")
  const na = tav("notAvailable")
  const tc = useTranslations("common")
  const { b } = useDoctorText()
  const sampleClinics = useClinics().filter((c) => !c.archived)
  const live = lists !== undefined
  const ro = view?.readOnly ?? false
  const member = view?.member ?? false
  // Add doctor on the real session: online booking and e-prescribing are not connected, so both switches stay off (D49).
  const adding = live && !view
  // The day the date of birth counts from: today in Saudi Arabia, or the design's fixed date in the sample build.
  const today = live ? riyadhToday() : DOCTORS_TODAY
  const loading = lists?.status === "loading"
  const clinics = live ? lists.clinics.map((c) => ({ value: c.value, label: b(c.label) })) : sampleClinics.map((c) => ({ value: c.key, label: b(c.name) }))
  const specialties = live ? lists.specialties.map((s) => ({ value: s.value, label: b(s.label) })) : SPECIALTIES.map((s) => ({ value: s.en, label: b(s) }))
  const nationalities = live ? lists.nationalities.map((n) => ({ value: n.value, label: b(n.label) })) : OPTIONS.nationality.map((o) => ({ value: o.value, label: b(o.label) }))
  const languages = live ? lists.languages : LANGUAGES
  // Rooms of the chosen clinic. The real session has no Rooms source yet, so the Room list is switched off and says so (D49).
  const noRooms = live && lists.clinics.every((c) => c.rooms === null)
  // v13.6: Nabdi works clinic first; the clinic chosen in the form decides whether the doctor can be on it (sample build).
  const clinic = live ? undefined : sampleClinics.find((c) => c.key === form.clinic)
  const roomsOf = live ? (lists.clinics.find((c) => c.value === form.clinic)?.rooms ?? []) : (sampleClinics.find((c) => c.key === form.clinic)?.rooms.map((r) => r.number) ?? [])
  const rooms = [...new Set([...roomsOf, ...(form.room ? [form.room] : [])])]

  const select = (
    k: "gender" | "nationality" | "specialty" | "grade" | "clinic" | "room" | "role",
    label: string,
    options: { value: string; label: string }[],
    opts: { required?: boolean; ph?: string; loading?: boolean; off?: boolean; unavailable?: string[] } = {}
  ) => (
    <Field label={label} required={opts.required} error={errors[k]} helper={opts.off ? na : undefined}>
      {(p) => {
        if (opts.loading) return <Skeleton className="h-9 w-full rounded-md" aria-busy="true" />
        const box = (
          <Select value={(form[k] as string) || undefined} onValueChange={(v) => set(k, v as never)} disabled={opts.off || ro}>
            <SelectTrigger {...p} className="w-full">
              <SelectValue placeholder={opts.ph ?? t("choose")} />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value} disabled={opts.unavailable?.includes(o.value)}>
                  {opts.unavailable?.includes(o.value) ? `${o.label} · ${na}` : o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
        return opts.off ? (
          <UnavailableTip className="flex w-full cursor-not-allowed rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{box}</UnavailableTip>
        ) : (
          box
        )
      }}
    </Field>
  )
  const text = (
    k: "nameEn" | "nameAr" | "scfhs" | "years" | "mobile" | "email" | "ext",
    label: string,
    opts: { required?: boolean; ph?: string; dir?: "ltr" | "rtl"; inputMode?: "numeric" | "tel" | "email"; locked?: boolean; value?: string; helper?: React.ReactNode } = {}
  ) => (
    <Field label={label} required={opts.required && !opts.locked} error={errors[k]} helper={opts.helper}>
      <Input
        value={opts.value ?? form[k]}
        onChange={(e) => set(k, e.target.value)}
        placeholder={opts.ph}
        dir={opts.dir}
        inputMode={opts.inputMode}
        disabled={ro || opts.locked}
      />
    </Field>
  )
  // What the account holds (Settings > Users), shown here and never changed here.
  const acct = view?.account
  const accountNote = t("accountManaged")
  const section = (title: string, desc: string, children: React.ReactNode, extra?: React.ReactNode) => (
    <Widget title={title} description={desc} className="gap-4 p-4 md:p-6">
      <div className="@container/form">
        <div className="grid grid-cols-1 gap-4 @xl/form:grid-cols-2">{children}</div>
      </div>
      {extra}
    </Widget>
  )
  const langLabel = languages
    .filter((l) => form.languages.includes(l.key))
    .map((l) => b(l.name))
    .join(b({ en: ", ", ar: "، " }))

  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      {(failure || Object.keys(errors).length > 0) && (
        <Alert variant="destructive">
          <Icon name="danger" />
          <AlertTitle>{failure ?? t("fixErrors")}</AlertTitle>
        </Alert>
      )}
      {lists?.status === "failed" && (
        <Alert variant="destructive" className="flex items-center justify-between gap-3">
          <Icon name="danger" />
          <AlertTitle>{t("listsFailed")}</AlertTitle>
          <Button type="button" variant="outline" size="sm" onClick={lists.reload}>
            {tc("actions.tryAgain")}
          </Button>
        </Alert>
      )}
      {section(
        t("personal"),
        t("personalText"),
        <>
          {text("nameEn", t("nameEn"), { required: true, ph: t("nameEnPh"), dir: "ltr" })}
          {text("nameAr", t("nameAr"), { required: true, ph: t("nameArPh") })}
          {select("gender", t("gender"), [{ value: "male", label: t("male") }, { value: "female", label: t("female") }], { required: !member })}
          {/* v9.2: date of birth is required. */}
          <Field
            label={t("birthDate")}
            required
            error={errors.birthDate}
            helper={form.birthDate ? tb("age", { age: ageOn(ymdOf(form.birthDate), today) }) : tb("idCard")}
          >
            {(p) => (
              <fieldset disabled={ro} className="contents">
                <BirthDateField
                  {...p}
                  personType="staff"
                  today={today}
                  value={{ birthDate: form.birthDate, birthHijri: form.birthHijri, birthEstimated: false }}
                  onChange={(v) => {
                    set("birthDate", v.birthDate)
                    set("birthHijri", v.birthHijri)
                  }}
                  placeholder={t("birthPh")}
                />
              </fieldset>
            )}
          </Field>
          {select("nationality", t("nationality"), nationalities, { loading })}
          <Field label={t("languages")} className="@xl/form:col-span-2">
            {(p) =>
              loading ? (
                <Skeleton className="h-9 w-full rounded-md" aria-busy="true" />
              ) : (
              <DropdownMenu>
                <DropdownMenuTrigger
                  {...p}
                  disabled={ro}
                  className={cn(
                    "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-sm whitespace-nowrap shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    !langLabel && "text-muted-foreground"
                  )}
                >
                  <span className="truncate">{langLabel || t("choose")}</span>
                  <Icon name="arrow-down" size={16} className="text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
                  {languages.map((l) => (
                    <DropdownMenuCheckboxItem
                      key={l.key}
                      checked={form.languages.includes(l.key)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(on) => set("languages", on ? [...form.languages, l.key] : form.languages.filter((x) => x !== l.key))}
                    >
                      {b(l.name)}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              )
            }
          </Field>
        </>
      )}
      {section(
        t("professional"),
        t("professionalText"),
        <>
          {select("specialty", t("specialty"), specialties, { required: !member, ph: t("specialtyPh"), loading })}
          {select("grade", t("grade"), GRADES.map((g) => ({ value: g, label: tg(`${form.gender === "female" ? "gradeF" : "grade"}.${g}`) })), { required: !member })}
          {text(
            "scfhs",
            t("scfhs"),
            view
              ? {
                  ph: "XX-00-0000000",
                  dir: "ltr",
                  locked: true,
                  helper: member ? (
                    na
                  ) : (
                    <>
                      {t("scfhsLocked")}{" "}
                      <Link href={doctorHref(view.doctorKey, "credentials")} className="font-medium text-primary underline-offset-2 hover:underline">
                        {t("scfhsLink")}
                      </Link>
                    </>
                  ),
                }
              : { required: true, ph: "XX-00-0000000", dir: "ltr" }
          )}
          {text("years", t("years"), { ph: "0", dir: "ltr", inputMode: "numeric" })}
        </>
      )}
      {section(
        t("clinicBooking"),
        t("clinicBookingText"),
        <>
          {select("clinic", t("mainClinic"), clinics, { required: !member, ph: t("mainClinicPh"), loading })}
          {select("room", t("room"), rooms.map((r) => ({ value: r, label: t("roomValue", { n: r }) })), { ph: t("roomPh"), loading, off: noRooms })}
        </>,
        <>
          <SwitchCard label={t("online")} hint={live ? `${t("onlineText")} · ${na}` : t("onlineText")} checked={form.online} onCheckedChange={(v) => set("online", v)} disabled={ro || member || adding} />
          {showNabdiSwitch() && (
            <SwitchCard
              label={t("nabdi")}
              hint={live ? `${t(form.gender === "female" ? "nabdiTextF" : "nabdiText")} · ${tav("thirdParty")}` : clinic && !clinic.rules.nabdi ? t("nabdiClinicOff") : t(form.gender === "female" ? "nabdiTextF" : "nabdiText")}
              checked={!live && form.nabdi && (!clinic || clinic.rules.nabdi)}
              disabled={ro || live || (!!clinic && !clinic.rules.nabdi)}
              onCheckedChange={(v) => set("nabdi", v)}
            />
          )}
          <SwitchCard label={t("acceptsNew")} hint={member ? na : undefined} checked={form.acceptsNew} onCheckedChange={(v) => set("acceptsNew", v)} disabled={ro || member} />
        </>
      )}
      {section(
        t("contact"),
        t("contactText"),
        <>
          {view ? (
            <>
              {text("mobile", t("mobile"), { dir: "ltr", locked: true, value: acct?.mobile ?? "", ph: "—", helper: accountNote })}
              {text("email", t("email"), { dir: "ltr", locked: true, value: acct?.email ?? "", ph: "—", helper: accountNote })}
              <Field label={t("role")} helper={accountNote}>
                <Input value={acct?.roles ?? ""} placeholder="—" disabled readOnly />
              </Field>
            </>
          ) : (
            <>
              {text("mobile", t("mobile"), { ph: "+966…", dir: "ltr", inputMode: "tel" })}
              {text("email", t("email"), { ph: "name@clinic.sa", dir: "ltr", inputMode: "email" })}
              {select("role", t("role"), SYSTEM_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) })), { unavailable: live ? SYSTEM_ROLES.filter((r) => r !== "doctor") : undefined })}
            </>
          )}
          {text("ext", t("ext"), { ph: t("extPh"), dir: "ltr", inputMode: "numeric" })}
        </>,
        <SwitchCard label={t("ePrescribing")} hint={live ? `${t("ePrescribingText")} · ${tav("thirdParty")}` : t("ePrescribingText")} checked={form.ePrescribing} onCheckedChange={(v) => set("ePrescribing", v)} disabled={ro || member || adding} />
      )}
      {danger}
    </div>
  )
}

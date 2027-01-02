"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { getClinic, getClinicPlanRun, resumeClinic, type ApiClinicWriteResult } from "@/lib/api"
import { Link, useRouter } from "@/i18n/navigation"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { isNabdiEnabled, showNabdiCatalogue, showNabdiSwitch, syncNabdi } from "@/lib/integrations/nabdi"
import type { Bi } from "@/lib/mock/bi"
import { Icon } from "@/components/ds/icon"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ReassignBookings, type ReassignChoice } from "@/components/ds/reassign-bookings"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ds/button-group"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HomeVisitsCard } from "@/modules/settings/home-visits"
import { ClinicPage, useApplyClinic, useCurrentClinic } from "./clinic/frame"
import {
  ALL_DOCTORS,
  BRANCHES,
  CHECKLIST,
  CLINICS_TODAY,
  WEEKDAYS,
  blankClinic,
  checklistOf,
  type ChecklistKey,
  type Clinic,
} from "./data"
import { addToWaitlist } from "@/modules/appointments/waitlist"
import { ltr } from "@/modules/doctors/text"
import { clinicHref, type ClinicTab } from "./href"
import { nabdiSwitched } from "./nabdi"
import { NOT_ON_NABDI, NabdiSpecialtySelect } from "./nabdi-specialty-select"
import { nabdiSpecialty } from "@/lib/data/nabdi-specialties"
import { nextOpenDays, siteCandidates, type SiteCover } from "./reassign"
import { SwitchCard } from "./parts"
import { saveClinic, saveSettings, useClinicFormLists, type ClinicFormLists, type FieldProblem } from "./new-source"
import { isPausedNow, LiveArchiveDialog, LivePauseDialog, undoArchive, useClinicHolds } from "./settings-live"
import { usePlanOutcome } from "@/modules/doctors/plan-outcome"
import { addClinic, updateClinic, useClinics } from "./store"
import { useClinicText } from "./text"

/* ================================================================== form model */

type Ages = "all" | "kids" | "teens" | "adults"
const AGES: Record<Ages, [number, number] | null> = { all: null, kids: [0, 14], teens: [15, 120], adults: [18, 120] }
const agesKey = (a: [number, number] | null): Ages => (!a ? "all" : a[0] === 0 ? "kids" : a[0] === 15 ? "teens" : "adults")

type Form = {
  nameEn: string
  nameAr: string
  /** v15.2 · Nabdi specialty code, NOT_ON_NABDI, or "" (not chosen yet). */
  specialty: string
  head: string
  ages: Ages
  branch: string
  place: string
  ext: string
  whatsapp: string
  online: boolean
  /** v13.6 · Book through Nabdi. */
  nabdi: boolean
  walkIns: boolean
  /** v13.2: "Offers home visits" (visit type Home visit; Physiotherapy has it on). */
  home: boolean
  eyes: boolean
  dental: boolean
}

const GROUND = /\bground\b|[أا]رضي/i
const floorIn = (s: string) => {
  const n = s.match(/\d+/)?.[0]
  return n !== undefined ? Number(n) : GROUND.test(s) ? 0 : null
}
/**
 * "Floor 2 · Wing B" / "الدور 2 · الجناح B" / "2 B" → floor 2, wing B (null / "" when it can't be read). "Ground floor" /
 * "الدور الأرضي" is floor 0 (D570). The wing is a letter that
 * stands on its own at the end, never the last letter of a word ("Ground floor · Home visits desk" has no wing).
 */
const parsePlace = (s: string): { floor: number | null; wing: string } => ({ floor: floorIn(s), wing: s.match(/(?:^|[\s\d·.,/-])([A-Za-z])\s*$/)?.[1]?.toUpperCase() ?? "" })

/** The text the place box starts with: empty when no floor is stored. Floor 0 of a clinic from the API is the ground floor; in the sample it is no floor. */
const startPlaceOf = (c: Clinic, place: (c: Clinic) => string) => ((c.live ? c.live.floor !== null : c.floor > 0) ? place(c) : "")

function formOf(c: Clinic, placeText: string): Form {
  return {
    nameEn: c.name.en,
    nameAr: c.name.ar,
    specialty: c.specialtyCode ?? (c.specialty.en ? NOT_ON_NABDI : ""),
    head: c.head.en,
    ages: agesKey(c.ages),
    branch: BRANCHES.find((b) => b.name.en === c.branch.en)?.key ?? BRANCHES[0].key,
    place: placeText,
    ext: c.ext,
    whatsapp: c.whatsapp,
    online: c.rules.online,
    nabdi: c.rules.nabdi,
    walkIns: c.rules.walkIns,
    home: c.visitTypes.includes("home"),
    eyes: c.specialtyTools.eyes,
    dental: c.specialtyTools.dental,
  }
}

/** The form of a clinic on the real session: the head and the branch are ids (the lists of the form hold them). */
function liveFormOf(c: Clinic, placeText: string, branch: string): Form {
  return { ...formOf(c, placeText), head: c.live?.pickedHeadId ? String(c.live.pickedHeadId) : "", branch }
}

type Errors = Partial<Record<keyof Form, string>>

function validate(f: Form, t: (k: "required" | "extInvalid") => string): Errors {
  const e: Errors = {}
  if (!f.nameEn.trim()) e.nameEn = t("required")
  if (!f.nameAr.trim()) e.nameAr = t("required")
  if (!f.specialty) e.specialty = t("required")
  if (f.ext && !/^\d{4}$/.test(f.ext)) e.ext = t("extInvalid")
  return e
}

/** The clinic fields a saved form writes. */
function fieldsOf(f: Form, list: Clinic[], base: Clinic): Partial<Clinic> {
  const spec = nabdiSpecialty(f.specialty)
  const head = ALL_DOCTORS(list).find((d) => d.name.en === f.head)
  const name = { en: f.nameEn.trim(), ar: f.nameAr.trim() }
  const { floor, wing } = parsePlace(f.place)
  return {
    name: { en: f.nameEn.trim(), ar: f.nameAr.trim() },
    short: base.short.en ? base.short : { en: f.nameEn.trim(), ar: f.nameAr.trim() },
    // Not on Nabdi: the clinic keeps its own specialty text (Orthopedics), or its name when it's new.
    specialty: spec ? { en: spec.nameEn, ar: spec.nameAr } : !base.specialtyCode && base.specialty.en ? base.specialty : name,
    specialtyCode: spec?.code ?? null,
    ...(head ? { head: head.name, headInitials: head.initials } : {}),
    ages: AGES[f.ages],
    branch: BRANCHES.find((b) => b.key === f.branch)?.name ?? base.branch,
    floor: floor ?? 0,
    wing,
    ext: f.ext,
    whatsapp: f.whatsapp,
    // Only a clinic with a Nabdi specialty can be listed on Nabdi.
    rules: { ...base.rules, online: f.online, nabdi: f.nabdi && !!spec, walkIns: f.walkIns },
    visitTypes: [...base.visitTypes.filter((v) => v !== "home"), ...(f.home ? (["home"] as const) : [])],
    specialtyTools: { eyes: f.eyes, dental: f.dental },
  }
}

/* ================================================================== Widget / Clinic Settings · New Clinic Form */

/**
 * Sections: Basics · Location & contact · Booking · Specialty tools (the switches turn the patient Eyes / Dental tabs
 * on; hidden when the branch has those tabs off) · [Pause or archive]. Two columns when wide (≥ 40rem), one on mobile.
 */
function ClinicForm({
  form,
  set,
  errors,
  heads,
  lists,
  failure,
  lockBranch,
  danger,
  prefill,
  onlineOff,
  homeOff = "form",
}: {
  form: Form
  set: <K extends keyof Form>(k: K, v: Form[K]) => void
  errors: Errors
  heads: { name: Bi; initials: string }[]
  /** The lists of the real session (New clinic on the API); without it the form uses the sample lists. */
  lists?: ClinicFormLists
  /** A failed save: shown in the red alert on top, the form stays filled. */
  failure?: string
  /** Settings of a clinic on the real session: the branch of a clinic is fixed. */
  lockBranch?: boolean
  danger?: React.ReactNode
  /** New clinic: picking a Nabdi specialty fills the names that are empty (still editable); a name the person typed stays. */
  prefill?: boolean
  /** Real session: online booking is not connected, so the switch shows off whatever is saved, is disabled and says so (D49, D562). */
  onlineOff?: boolean
  /** Why "Offers home visits" is switched off on the real session: a new clinic ("form"), the branch has home visits off, or this kind of clinic does not switch them here. Null = it can be used. */
  homeOff?: "form" | "branch" | "clinic" | null
}) {
  const t = useTranslations("clinics.settings")
  const tn = useTranslations("clinics.newClinic")
  const tc = useTranslations("common")
  const nabdiOn = showNabdiCatalogue()
  // On the real session the picker lists the catalogue of the API (`lists`, CLN-12); the sample build has its own copy.
  const api = !!lists
  const onNabdi = !!nabdiSpecialty(form.specialty)
  const pickSpecialty = (code: string) => {
    const find = (c: string) => (lists ? lists.specialties.find((x) => x.code === c) : nabdiSpecialty(c))
    const s = find(code)
    if (prefill && s) {
      // A name still holding the text of the specialty picked before was filled here, not typed, so it follows the new pick.
      const last = find(form.specialty)
      if (!form.nameEn.trim() || form.nameEn === last?.nameEn) set("nameEn", s.nameEn)
      if (!form.nameAr.trim() || form.nameAr === last?.nameAr) set("nameAr", s.nameAr)
    }
    set("specialty", code)
    // Not on Nabdi turns "Book through Nabdi" off (and the switch is disabled until a Nabdi specialty is picked).
    if (!s) set("nabdi", false)
  }
  const { b } = useClinicText()
  const eyesOn = isTabEnabled("patients", "eyes")
  const dentalOn = isTabEnabled("patients", "dental")
  const select = (k: "head" | "ages" | "branch", label: string, options: { value: string; label: string }[], opts: { required?: boolean; ph?: string; wide?: boolean; disabled?: boolean } = {}) => (
    <Field label={label} required={opts.required} error={errors[k]} className={cn(opts.wide && "@xl/form:col-span-2")}>
      {(p) => (
        <Select value={form[k] || undefined} onValueChange={(v) => set(k, v as never)} disabled={opts.disabled}>
          <SelectTrigger {...p} data-flow={`cl-f-${k}`} className="w-full">
            <SelectValue placeholder={opts.ph} />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
  const text = (k: "nameEn" | "nameAr" | "place" | "ext" | "whatsapp", label: string, opts: { required?: boolean; ph?: string; dir?: "ltr" | "rtl"; icon?: React.ReactNode; inputMode?: "numeric" | "tel" } = {}) => (
    <Field label={label} required={opts.required} error={errors[k]}>
      <Input
        data-flow={`cl-f-${k}`}
        value={form[k]}
        onChange={(e) => set(k, e.target.value)}
        placeholder={opts.ph}
        dir={opts.dir}
        inputMode={opts.inputMode}
        startIcon={opts.icon}
      />
    </Field>
  )
  const section = (title: string, desc: string, children: React.ReactNode) => (
    <Widget title={title} description={desc} className="gap-4 p-4 md:p-6">
      <div className="@container/form">
        <div className="grid grid-cols-1 gap-4 @xl/form:grid-cols-2">{children}</div>
      </div>
    </Widget>
  )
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
          <AlertTitle>{tn("listsFailed")}</AlertTitle>
          <Button type="button" variant="outline" size="sm" onClick={lists.reload}>
            {tc("actions.tryAgain")}
          </Button>
        </Alert>
      )}
      {section(
        t("basics"),
        nabdiOn ? t("basicsTextNabdi") : t("basicsText"),
        <>
          {text("nameEn", t("nameEn"), { required: true, ph: t("nameEnPh"), dir: "ltr" })}
          {text("nameAr", t("nameAr"), { required: true, ph: t("nameArPh"), dir: "rtl" })}
          <div className="flex flex-col gap-1.5">
            <Field label={nabdiOn ? t("nabdiSpecialty") : t("specialty")} required error={errors.specialty}>
              {(p) => (
                <div data-flow="cl-f-specialty">
                  <NabdiSpecialtySelect
                    value={form.specialty}
                    onChange={pickSpecialty}
                    placeholder={nabdiOn ? t("nabdiSpecialtyPh") : t("specialtyPh")}
                    label={nabdiOn ? t("nabdiSpecialty") : t("specialty")}
                    control={p}
                    list={lists?.specialties}
                    loading={lists?.status === "loading"}
                    disabled={lists?.status === "failed"}
                  />
                </div>
              )}
            </Field>
            {nabdiOn && (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Icon name="info-circle" size={16} className="shrink-0" />
                {/* D49: the text says the clinic shows up on Nabdi, which is not connected yet. */}
                {api ? `${t("nabdiNote")} · ${tc("availability.thirdParty")}` : t("nabdiNote")}
              </p>
            )}
          </div>
          {select("head", t("head"), lists ? lists.doctors.map((d) => ({ value: d.value, label: b(d.label) })) : heads.map((d) => ({ value: d.name.en, label: b(d.name) })), { ph: t("headPh") })}
          {select("ages", t("ages"), (["all", "kids", "teens", "adults"] as const).map((a) => ({ value: a, label: t(`ageOptions.${a}`) })), { wide: true })}
        </>
      )}
      {section(
        t("location"),
        t("locationText"),
        <>
          {select("branch", t("branch"), lists ? lists.branches.map((br) => ({ value: br.value, label: b(br.label) })) : BRANCHES.map((br) => ({ value: br.key, label: b(br.name) })), { required: true, disabled: lockBranch })}
          {text("place", t("place"), { ph: t("placePh") })}
          {text("ext", t("ext"), { ph: t("extPh"), dir: "ltr", inputMode: "numeric" })}
          {text("whatsapp", t("whatsapp"), { ph: "+966…", dir: "ltr", inputMode: "tel", icon: <Icon name="message" size={16} /> })}
        </>
      )}
      <div data-flow="cl-f-booking">
        <Widget title={t("booking")} description={t("bookingText")} className="gap-4 p-4 md:p-6">
          <SwitchCard
            label={t("online")}
            hint={onlineOff ? `${t("onlineText")} · ${tc("availability.thirdParty")}` : t("onlineText")}
            checked={!onlineOff && form.online}
            disabled={onlineOff}
            onCheckedChange={(v) => set("online", v)}
          />
          {showNabdiSwitch() && (
            // D107: on the real session Nabdi is a third-party service that is not connected yet: the switch stays, switched off.
            <SwitchCard
              label={t("nabdi")}
              hint={api ? `${t("nabdiText")} · ${tc("availability.thirdParty")}` : onNabdi ? t("nabdiText") : t("nabdiNeedsSpecialty")}
              checked={!api && form.nabdi && onNabdi}
              disabled={api || !onNabdi}
              onCheckedChange={(v) => set("nabdi", v)}
            />
          )}
          <SwitchCard label={t("walkIns")} checked={form.walkIns} onCheckedChange={(v) => set("walkIns", v)} />
          {/* The switch of a saved clinic works while its branch has home visits on; a new clinic sets it on its own page. */}
          <SwitchCard
            label={t("home")}
            hint={!api || !homeOff ? t("homeText") : homeOff === "branch" ? t("homeBranchOff") : `${t("homeText")} · ${tc("availability.notAvailable")}`}
            checked={api && homeOff ? false : form.home}
            disabled={api && !!homeOff}
            onCheckedChange={(v) => set("home", v)}
          />
        </Widget>
      </div>
      {isModuleEnabled("patients") && (eyesOn || dentalOn) && (
        <Widget title={t("tools")} description={t("toolsText")} className="gap-4 p-4 md:p-6">
          {eyesOn && <SwitchCard label={t("eyes")} hint={t("eyesText")} checked={form.eyes} onCheckedChange={(v) => set("eyes", v)} />}
          {dentalOn && <SwitchCard label={t("dental")} hint={t("dentalText")} checked={form.dental} onCheckedChange={(v) => set("dental", v)} />}
        </Widget>
      )}
      {danger}
    </div>
  )
}

/** Form validation never toasts (DS sheet 12): the fields show their errors, an Alert tops the form, focus goes to the first one. */
const focusInvalid = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus())

function useForm(initial: () => Form) {
  const [form, setForm] = React.useState<Form>(initial)
  const [tried, setTried] = React.useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  return { form, setForm, set, tried, setTried }
}

/* ================================================================== Clinic page · Settings */

/** Clinic page · Settings: Discard (→ Overview) · Save changes (toast); mobile: fixed action bar instead of the bottom nav. */
export function ClinicSettingsPage() {
  const c = useCurrentClinic()
  const t = useTranslations("clinics.settings")
  const tn = useTranslations("clinics.newClinic")
  const tp = useTranslations("clinics.pause")
  const ta = useTranslations("clinics.archive")
  const tc = useTranslations("common.availability")
  const { place, b } = useClinicText()
  const router = useRouter()
  const clinics = useClinics()
  const live = !!c.live
  const lists = useClinicFormLists()
  const holds = useClinicHolds()
  const applyClinic = useApplyClinic()
  // The page shows clinics of the session branch only, and a clinic keeps its branch.
  const ownBranch = lists?.branch ?? ""
  const [startPlace] = React.useState(() => startPlaceOf(c, place))
  const { form, set: setValue, setForm, tried, setTried } = useForm(() => (live ? liveFormOf(c, startPlaceOf(c, place), "") : formOf(c, startPlaceOf(c, place))))
  const [saving, setSaving] = React.useState(false)
  const [failure, setFailure] = React.useState<string>()
  // What the server refused (a name used twice in the branch, a value it does not accept); it clears when the field changes.
  const [refused, setRefused] = React.useState<Partial<Record<keyof Form, FieldProblem>>>({})
  const set: typeof setValue = (k, v) => {
    setValue(k, v)
    setRefused((r) => (k in r ? Object.fromEntries(Object.entries(r).filter(([key]) => key !== k)) : r))
  }
  React.useEffect(() => {
    if (live && ownBranch) setForm((f) => (f.branch === ownBranch ? f : { ...f, branch: ownBranch }))
  }, [live, ownBranch, setForm])
  const errors: Errors = tried ? validate(form, t) : {}
  for (const [k, p] of Object.entries(refused) as [keyof Form, FieldProblem][]) {
    if (!errors[k]) errors[k] = p === "taken" ? tn("nameTaken") : tn("fieldInvalid")
  }
  const [dialog, setDialog] = React.useState<null | "pause" | "archive">(null)
  // A long plan runs in the queue: the outcome dialog polls it and reads the clinic again when it is done.
  const refresh = React.useCallback(async () => {
    const res = await getClinic(c.key)
    applyClinic(res.data)
  }, [c.key, applyClinic])
  const outcome = usePlanOutcome(c.key, refresh, getClinicPlanRun)

  const discard = () => {
    setForm(live ? liveFormOf(c, startPlaceOf(c, place), ownBranch) : formOf(c, startPlaceOf(c, place)))
    setTried(false)
    setRefused({})
    setFailure(undefined)
    router.push(clinicHref(c.key))
  }
  const save = async () => {
    setTried(true)
    if (Object.keys(validate(form, t)).length) return focusInvalid()
    if (!live) {
      updateClinic(c.key, fieldsOf(form, clinics, c))
      const nabdi = form.nabdi && !!nabdiSpecialty(form.specialty)
      if (nabdi !== c.rules.nabdi) nabdiSwitched({ kind: "clinic", id: c.key }, c.name, nabdi, nabdiSpecialty(form.specialty)?.code)
      toast.success(t("saved"), { description: t("savedText") })
      return
    }
    if (saving || !holds.edit) return
    setSaving(true)
    setFailure(undefined)
    // The place box is one text; when it was not touched the stored floor and wing go back as they are.
    const { floor, wing } = parsePlace(form.place)
    const untouched = form.place === startPlace
    const ages = AGES[form.ages]
    const res = await saveSettings(c.key, {
      name_en: form.nameEn.trim(),
      name_ar: form.nameAr.trim(),
      specialty_code: form.specialty,
      head_doctor_id: form.head ? Number(form.head) : null,
      ages_from: ages ? ages[0] : null,
      ages_to: ages ? ages[1] : null,
      floor: untouched ? (c.live?.floor ?? null) : floor,
      wing: untouched ? (c.live?.wing ?? null) : wing || null,
      ext: form.ext || null,
      whatsapp: form.whatsapp.trim() || null,
      // The saved value goes back as it is: the switch shows off but changes nothing (D562).
      online_booking: form.online,
      walk_ins: form.walkIns,
      eyes_tool: form.eyes,
      dental_tool: form.dental,
      ...(c.live && !c.live.homeOff ? { offers_home_visits: form.home } : {}),
    })
    setSaving(false)
    if (res.ok) {
      applyClinic(res.clinic)
      toast.success(t("saved"), { description: t("savedText") })
      return
    }
    if (res.kind === "fields") {
      setRefused(res.fields)
      return focusInvalid()
    }
    setFailure(t("saveFailed"))
    requestAnimationFrame(() => document.querySelector("[role=alert]")?.scrollIntoView({ block: "center", behavior: "smooth" }))
  }
  const paused = live ? isPausedNow(c) : c.status === "paused" || (!!c.pausedFrom && !!c.pausedUntil && c.pausedUntil > CLINICS_TODAY)
  const resume = async () => {
    if (live) {
      try {
        applyClinic((await resumeClinic(c.key)).data.clinic)
      } catch {
        toast.error(tp("resumeFailed"), { retry: () => void resume() })
        return
      }
    } else {
      updateClinic(c.key, { status: "open", pausedFrom: undefined, pausedUntil: undefined, pauseNote: undefined })
      const listing = nabdiSpecialty(c.specialtyCode)
      if (c.rules.nabdi && listing && isNabdiEnabled())
        void syncNabdi({ kind: "clinic", id: c.key }, true, { id: c.key, name: c.name, specialtyCode: listing.code, categorySlug: listing.categorySlug })
    }
    toast.success(t("resumed"), { description: t("resumedText", { clinic: b(c.name) }) })
  }
  const onPaused = (r: ApiClinicWriteResult, range: string) => {
    setDialog(null)
    if (r.clinic) applyClinic(r.clinic)
    outcome.report(r)
    const parts = [r.moved > 0 && tp("liveMoved", { n: r.moved }), r.cancelled > 0 && tp("liveCancelled", { n: r.cancelled }), r.unplaced && r.unplaced.total > 0 && tp("liveLeft", { n: r.unplaced.total })].filter(Boolean)
    toast.success(tp("toast", { clinic: b(c.name), range }), { description: r.total > 0 && !r.plan_run ? parts.join(" · ") : undefined })
  }
  const onArchived = (r: ApiClinicWriteResult) => {
    setDialog(null)
    router.replace("/clinics")
    const undo = async () => {
      const bad = await undoArchive(c.key, { failed: ta("undoFailed"), taken: ta("undoTaken") })
      if (bad) toast.error(bad, { retry: () => void undo() })
    }
    toast.success(ta("toast", { clinic: b(c.name) }), {
      description: r.cancelled > 0 ? ta("toastCancelled", { n: r.cancelled }) : ta("toastText"),
      action: { label: ta("undo"), onClick: () => void undo() },
    })
  }
  const canSave = !live || holds.edit
  const showPause = !live || holds.pause
  const showArchive = !live || holds.archive
  const actions = (
    <>
      <Button variant="outline" onClick={discard}>
        {t("discard")}
      </Button>
      <Button onClick={() => void save()} disabled={!canSave || saving} aria-busy={saving || undefined} title={canSave ? undefined : t("noEdit")}>
        <Icon name="tick-circle" size={24} />
        {t("save")}
      </Button>
    </>
  )
  const danger =
    showPause || showArchive ? (
      <div data-flow="cl-danger">
        <Widget title={t("danger")} description={t("dangerText")} className="gap-4 p-4 md:p-6">
          {live && <p className="-mt-2 text-xs text-muted-foreground">{tc("thirdParty")}</p>}
          <ButtonGroup stack="md">
            {showPause &&
              (paused ? (
                <Button variant="outline" onClick={() => void resume()}>
                  <Icon name="refresh" size={24} />
                  {t("resume")}
                </Button>
              ) : (
                <Button data-flow="cl-pause" variant="outline" onClick={() => setDialog("pause")}>
                  <Icon name="pause-circle" size={24} />
                  {t("pause")}
                </Button>
              ))}
            {showArchive && (
              <Button variant="destructive" onClick={() => setDialog("archive")}>
                <Icon name="archive" size={24} />
                {t("archive")}
              </Button>
            )}
          </ButtonGroup>
        </Widget>
      </div>
    ) : undefined
  const dialogs = (
    <>
      {dialog === "pause" && (live ? <LivePauseDialog clinic={c} moves={holds.moves} onOpenChange={(o) => !o && setDialog(null)} onDone={onPaused} /> : <PauseDialog clinic={c} onOpenChange={(o) => !o && setDialog(null)} />)}
      {dialog === "archive" && (live ? <LiveArchiveDialog clinic={c} moves={holds.moves} onOpenChange={(o) => !o && setDialog(null)} onDone={onArchived} /> : <ArchiveDialog clinic={c} onOpenChange={(o) => !o && setDialog(null)} />)}
      {outcome.node}
    </>
  )
  // v13.2: Home care's settings are the branch's Home visits settings (area, fee bands, buffer, staff and services).
  if (c.kind === "homecare")
    return (
      <ClinicPage>
        <div className="flex flex-col gap-6">
          <HomeVisitsCard branches={(lists?.branches ?? []).filter((x) => x.value === ownBranch).map((x) => ({ id: Number(x.value), name: x.label }))} loading={lists?.status === "loading"} />
          {danger}
        </div>
        {dialogs}
      </ClinicPage>
    )
  return (
    <ClinicPage
      actions={
        <>
          <Button variant="outline" className="max-md:hidden" onClick={discard}>
            {t("discard")}
          </Button>
          <Button className="max-md:hidden" onClick={() => void save()} disabled={!canSave || saving} aria-busy={saving || undefined} title={canSave ? undefined : t("noEdit")}>
            <Icon name="tick-circle" size={24} />
            {t("save")}
          </Button>
        </>
      }
      className="max-md:pb-28"
    >
      <ClinicForm
        form={form}
        set={set}
        errors={errors}
        heads={c.doctors.map((d) => ({ name: d.name, initials: d.initials }))}
        lists={live ? lists : undefined}
        failure={failure}
        lockBranch={live}
        onlineOff={live}
        homeOff={c.live?.homeOff ?? null}
        danger={danger}
      />
      <MobileActionBar>{actions}</MobileActionBar>
      {dialogs}
    </ClinicPage>
  )
}

/* ================================================================== Pause clinic */

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const fromIso = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** Booked visits in a date range: the clinic's daily bookings on its open days (design: Pediatrics 20–24 Nov = 23). */
export function bookedIn(c: Clinic, from: string, to: string) {
  let days = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (c.hours[WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()]].length) days++
  return Math.round(days * c.today.booked * 0.103)
}
const REASONS = ["leave", "renovation", "training", "other"] as const
const REASON_TEXT: Record<(typeof REASONS)[number], Bi> = {
  leave: { en: "Doctor on leave", ar: "الطبيب في إجازة" },
  renovation: { en: "Renovation", ar: "صيانة وتجديد" },
  training: { en: "Staff training", ar: "تدريب الموظفين" },
  other: { en: "Other", ar: "سبب ثاني" },
}

/**
 * Overlay · Pause clinic: warning with the booked visits in the dates · From | Until · Reason · move bookings to the
 * clinic's next doctor / cancel them · text patients → toast "Pediatrics paused 20–24 Nov". Closes those days for
 * booking (Appointments slots too).
 */
function PauseDialog({ clinic: c, onOpenChange }: { clinic: Clinic; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("clinics.pause")
  const tr = useTranslations("common.reassign")
  const { b, dates, locale } = useClinicText()
  const [from, setFrom] = React.useState<Date | undefined>(() => fromIso("2026-11-20"))
  const [until, setUntil] = React.useState<Date | undefined>(() => fromIso("2026-11-24"))
  const [reason, setReason] = React.useState<(typeof REASONS)[number]>("leave")
  const [choice, setChoice] = React.useState<ReassignChoice>("date")
  const [picked, setPicked] = React.useState<string>()
  const [sms, setSms] = React.useState(true)
  const f = from ? isoOf(from) : ""
  const u = until ? isoOf(until) : ""
  const bad = !f || !u || u < f
  const n = bad ? 0 : bookedIn(c, f, u)
  const name = b(c.name)
  const next = bad ? null : nextOpenDays(c, u, n, CLINICS_TODAY)
  const sites = bad ? [] : siteCandidates(c, f, u, n)
  const open = sites.filter((s) => s.state !== "unavailable")
  const pick = picked && open.some((s) => s.site.key === picked) ? picked : open[0]?.site.key
  const ar = locale === "ar"
  const dayLabel = (d: string) => (ar ? dates.weekday(d) : `${dates.weekdayShort(d)} ${dates.dayMonth(d)}`)
  // "25–26 Nov" / "ليوم 25 و26 نوفمبر" (design toast); longer runs as a range.
  const daysText = (days: string[]) => {
    if (!days.length) return ""
    const a = days[0]
    const z = days[days.length - 1]
    if (a === z) return ar ? `ليوم ${dates.dayMonth(a)}` : dates.dayMonth(a)
    if (a.slice(0, 7) !== z.slice(0, 7)) return ar ? `من ${dates.dayMonth(a)} لين ${dates.dayMonth(z)}` : `${dates.dayMonth(a)}–${dates.dayMonth(z)}`
    if (ar) return days.length === 2 ? `ليوم ${Number(a.slice(8))} و${dates.dayMonth(z)}` : `من ${Number(a.slice(8))} لين ${dates.dayMonth(z)}`
    return `${Number(a.slice(8))}–${dates.dayMonth(z)}`
  }
  const siteSub = (s: SiteCover) =>
    s.state === "unavailable" && s.paused
      ? t("sitePaused", { range: `${Number(s.paused[0].slice(8))}–${dates.dayMonth(s.paused[1])}` })
      : s.site.floor !== undefined
        ? t("siteHere", { n: s.site.floor })
        : t("siteAway", { n: s.site.minutesAway ?? 0 })

  const confirm = () => {
    if (bad) return
    // Design: "Pediatrics paused 20–24 Nov" (one month) / "28 Nov–02 Dec".
    const range = f.slice(0, 7) === u.slice(0, 7) ? `${Number(f.slice(8))}–${dates.dayMonth(u)}` : `${dates.dayMonth(f)}–${dates.dayMonth(u)}`
    const enRange = `${f.slice(8)}–${u.slice(8)}`
    updateClinic(c.key, {
      pausedFrom: f,
      pausedUntil: addDays(u, 1),
      ...(f <= CLINICS_TODAY ? { status: "paused" as const } : {}),
      pauseNote: {
        en: `Paused ${enRange} · ${REASON_TEXT[reason].en}`,
        ar: `موقفة ${enRange} · ${REASON_TEXT[reason].ar}`,
      },
    })
    // A paused clinic keeps its Nabdi switch but isn't listed on Nabdi while paused (v13.6).
    if (c.rules.nabdi && isNabdiEnabled()) void syncNabdi({ kind: "clinic", id: c.key }, false)
    let description: string
    if (choice === "cancel") description = t("toastCancelled", { n, notified: sms ? t("notified") : t("notNotified") })
    else {
      const site = sites.find((s) => s.site.key === pick)
      const moved = choice === "date" ? (next?.moved ?? 0) : site && site.state !== "unavailable" ? site.covered : 0
      const waiting = n - moved
      addToWaitlist({ count: waiting, source: "pause", clinic: c.key, from: f, to: u })
      const after = waiting ? tr("waitingAfter", { n: waiting }) : ""
      description = !moved
        ? t("toastNone") + after
        : (choice === "date" ? t("toastNextDays", { n: moved, days: daysText(next!.days.map((d) => d.date)) }) : t("toastSite", { n: moved, clinic: b(site!.site.name) })) + after
    }
    onOpenChange(false)
    toast.success(t("toast", { clinic: name, range }), { description: ltr(description) })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { clinic: name })}
      description={t("text")}
      icon="pause-circle"
      tone="warning"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="cl-p-confirm" onClick={confirm} disabled={bad}>
          {t("confirm")}
        </Button>
      }
    >
      <div className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs font-medium text-warning-soft-foreground" role="status">
        <Icon name="warning-2" size={18} className="shrink-0" />
        <span>{t("warning", { n })}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 md:gap-3">
        <Field label={t("from")}>
          {(p) => (
            <div data-flow="cl-p-from">
              <DatePicker {...p} value={from} onChange={setFrom} placeholder="dd/mm/yyyy" />
            </div>
          )}
        </Field>
        <Field label={t("until")} error={f && u && u < f ? t("untilError") : undefined}>
          {(p) => (
            <div data-flow="cl-p-until">
              <DatePicker {...p} value={until} onChange={setUntil} placeholder="dd/mm/yyyy" />
            </div>
          )}
        </Field>
      </div>
      <Field label={t("reason")}>
        {(p) => (
          <Select value={reason} onValueChange={(v) => setReason(v as typeof reason)}>
            <SelectTrigger {...p} data-flow="cl-p-reason" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`reasons.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {!bad && (
        <div data-flow="cl-p-move">
          <ReassignBookings
            target="clinic"
            count={n}
            department={{ name, short: b(c.short) }}
            value={choice}
            onValueChange={setChoice}
            picked={pick}
            onPick={setPicked}
            candidates={sites.map((s) => ({
              key: s.site.key,
              name: b(s.site.name),
              sub: siteSub(s),
              coverage: s.state === "unavailable" ? { state: "unavailable" } : { state: s.state, covered: s.covered, total: s.total },
            }))}
            preview={next ? { days: next.days.map((d) => ({ key: d.date, label: dayLabel(d.date), n: d.n })), waiting: next.waiting } : undefined}
          />
        </div>
      )}
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={sms} onCheckedChange={(v) => setSms(v === true)} />
        {t("notify")}
      </label>
    </ResponsiveDialog>
  )
}

/* ================================================================== Archive clinic (not in the design) */

function ArchiveDialog({ clinic: c, onOpenChange }: { clinic: Clinic; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("clinics.archive")
  const { b } = useClinicText()
  const router = useRouter()
  const name = b(c.name)
  const confirm = () => {
    updateClinic(c.key, { archived: true })
    onOpenChange(false)
    router.replace("/clinics")
    toast.success(t("toast", { clinic: name }), {
      description: t("toastText"),
      action: { label: t("undo"), onClick: () => updateClinic(c.key, { archived: false }) },
    })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { clinic: name })}
      description={t("text")}
      icon="archive"
      tone="destructive"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={confirm}>
          {t("confirm")}
        </Button>
      }
    />
  )
}

/* ================================================================== Widget / New Clinic Checklist */

const STEP_TAB: Partial<Record<ChecklistKey, ClinicTab>> = { hours: "schedule", services: "services", doctor: "doctors", name: "settings", location: "settings" }

/** "Before you open it": progress, the 5 steps (done = green tick) and the note. On a clinic page the open steps link to their tab. */
export function Checklist({ done, clinicKey, unavailable, className }: { done: Record<ChecklistKey, boolean>; clinicKey?: string; unavailable?: boolean; className?: string }) {
  const t = useTranslations("clinics.checklist")
  const n = CHECKLIST.filter((k) => done[k]).length
  return (
    <Widget title={t("title")} description={t("done", { n, total: CHECKLIST.length })} className={cn("gap-4 p-5", className)}>
      <Progress value={(n / CHECKLIST.length) * 100} className="h-1.5" aria-label={t("done", { n, total: CHECKLIST.length })} />
      <ul data-flow="cl-checklist" className="flex flex-col gap-3">
        {CHECKLIST.map((k) => {
          const ok = done[k]
          const label = <span className={cn("text-sm", ok ? "text-foreground" : "text-muted-foreground")}>{t(k)}</span>
          return (
            <li key={k} className="flex items-center gap-2">
              <Icon name={ok ? "tick-circle" : "record-circle"} size={18} className={ok ? "text-success" : "text-muted-foreground"} />
              {clinicKey && !ok && STEP_TAB[k] && unavailable ? (
                // The tab that fixes this step is not on the API yet: the step stays visible and switched off (D49).
                <UnavailableTip className="inline-flex cursor-not-allowed rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <span aria-disabled="true" className="text-sm text-primary opacity-60">
                    {t(k)}
                  </span>
                </UnavailableTip>
              ) : clinicKey && !ok && STEP_TAB[k] ? (
                <Link href={clinicHref(clinicKey, STEP_TAB[k])} className="text-sm text-primary underline-offset-2 hover:underline">
                  {t(k)}
                </Link>
              ) : (
                label
              )}
            </li>
          )
        })}
      </ul>
      <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="shrink-0" />
        {t("note")}
      </p>
    </Widget>
  )
}

/* ================================================================== New clinic */

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "clinic"

/**
 * Clinics · New clinic: Cancel (→ list) · Create clinic (→ the new clinic's page + toast). Desktop: the form beside the
 * 280px checklist; tablet / mobile: checklist above the form; mobile: fixed action bar.
 */
export function NewClinicPage() {
  const t = useTranslations("clinics.newClinic")
  const ts = useTranslations("clinics.settings")
  const tn = useTranslations("shell.nav")
  const clinics = useClinics()
  const router = useRouter()
  // The branch picked on the real session; empty until the person changes it.
  const [picked, setPicked] = React.useState("")
  const lists = useClinicFormLists(picked)
  const empty = blankClinic("", {})
  const { form, setForm, set: setValue, tried, setTried } = useForm(() => ({ ...formOf(empty, ""), online: true, nabdi: true, walkIns: true, ages: "all" as Ages, head: "" }))
  const [saving, setSaving] = React.useState(false)
  const [failure, setFailure] = React.useState<string>()
  // What the server refused (a name used twice in the branch, a value it does not accept); it clears when the field changes.
  const [refused, setRefused] = React.useState<Partial<Record<keyof Form, FieldProblem>>>({})
  const set: typeof setValue = (k, v) => {
    setValue(k, v)
    setRefused((r) => (k in r ? Object.fromEntries(Object.entries(r).filter(([key]) => key !== k)) : r))
  }
  // On the real session the doctors, and the names already taken, are those of the branch: picking another branch clears the head picked before.
  const change: typeof setValue = (k, v) => {
    if (lists && k === "branch" && v !== form.branch) {
      setPicked(String(v))
      setValue("head", "")
      setRefused({})
    }
    set(k, v)
  }
  // On the real session the branch box lists the branches the person reaches and starts on the session branch; the sample build starts on its sample branch.
  const branch = lists ? picked || lists.branch : ""
  React.useEffect(() => {
    if (branch) setForm((f) => (f.branch === branch ? f : { ...f, branch }))
  }, [branch, setForm])
  const errors: Errors = tried ? validate(form, ts) : {}
  for (const [k, p] of Object.entries(refused) as [keyof Form, FieldProblem][]) {
    if (!errors[k]) errors[k] = p === "taken" ? t("nameTaken") : t("fieldInvalid")
  }
  const heads = ALL_DOCTORS(clinics)
  const draft: Clinic = { ...empty, ...fieldsOf(form, clinics, empty) }
  const headDoc = clinics.flatMap((c) => c.doctors).find((d) => d.name.en === form.head)
  const done = lists
    ? {
        name: !!form.nameEn.trim() && !!form.nameAr.trim() && !!form.specialty,
        location: !!form.branch && parsePlace(form.place).floor !== null,
        hours: false,
        services: false,
        doctor: !!form.head,
      }
    : checklistOf({ ...draft, doctors: headDoc ? [headDoc] : [] })

  const create = async () => {
    setTried(true)
    if (Object.keys(validate(form, ts)).length) return focusInvalid()
    if (lists) {
      if (saving) return
      setSaving(true)
      setFailure(undefined)
      const { floor, wing } = parsePlace(form.place)
      const ages = AGES[form.ages]
      const res = await saveClinic({
        branch_id: Number(form.branch),
        name_en: form.nameEn.trim(),
        name_ar: form.nameAr.trim(),
        specialty_code: form.specialty,
        head_doctor_id: form.head ? Number(form.head) : null,
        ages_from: ages ? ages[0] : null,
        ages_to: ages ? ages[1] : null,
        floor,
        wing: wing || null,
        ext: form.ext || null,
        whatsapp: form.whatsapp.trim() || null,
        // Online booking is not connected yet (D562): a new clinic starts with it off.
        online_booking: false,
        walk_ins: form.walkIns,
        eyes_tool: form.eyes,
        dental_tool: form.dental,
      })
      if (res.ok) {
        // The button stays switched off until the page changes, so a second press cannot save twice.
        toast.success(t("toast"), { description: t("toastText") })
        // The clinic's own page is not on the API yet, so the real session goes back to the list.
        router.push("/clinics")
        return
      }
      setSaving(false)
      if (res.kind === "fields") {
        setRefused(res.fields)
        return focusInvalid()
      }
      setFailure(t("saveFailed"))
      requestAnimationFrame(() => document.querySelector("[role=alert]")?.scrollIntoView({ block: "center", behavior: "smooth" }))
      return
    }
    let key = slug(form.nameEn)
    while (clinics.some((c) => c.key === key)) key += "-2"
    const doctors = headDoc
      ? [
          {
            ...headDoc,
            role: { en: "Consultant · head of clinic", ar: "استشاري · رئيس العيادة" },
            today: { tone: "neutral" as const, label: { en: "Starts tomorrow", ar: "يبدأ بكرة" } },
            month: 0,
          },
        ]
      : []
    addClinic(blankClinic(key, { ...fieldsOf(form, clinics, empty), doctors, doctorCount: doctors.length }))
    if (form.nabdi && nabdiSpecialty(form.specialty) && isNabdiEnabled()) nabdiSwitched({ kind: "clinic", id: key }, { en: form.nameEn.trim(), ar: form.nameAr.trim() }, true, form.specialty)
    toast.success(t("toast"), { description: t("toastText") })
    router.push(clinicHref(key))
  }
  const cancel = (
    <Button variant="outline" asChild>
      <Link href="/clinics">{t("cancel")}</Link>
    </Button>
  )
  const submit = (
    <Button data-flow="cl-create" onClick={create} disabled={saving} aria-busy={saving || undefined}>
      <Icon name="tick-circle" size={24} />
      {t("create")}
    </Button>
  )

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("clinics"), href: "/clinics" }]} back="/clinics" />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/clinics" aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
      </div>
      <PageContainer className="max-md:pb-28">
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {cancel}
              {submit}
            </>
          }
        />
        <div className="@container/new">
          <div className="flex flex-col gap-4 md:gap-6 @5xl/new:flex-row @5xl/new:items-start">
            <Checklist done={done} className="@5xl/new:order-2 @5xl/new:w-70 @5xl/new:shrink-0" />
            <div className="min-w-0 flex-1 @5xl/new:order-1">
              <ClinicForm form={form} set={change} errors={errors} heads={heads} lists={lists} failure={failure} prefill onlineOff={!!lists} />
            </div>
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>
        {cancel}
        {submit}
      </MobileActionBar>
    </>
  )
}

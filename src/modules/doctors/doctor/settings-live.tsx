"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  getDoctorFormListsWithRooms,
  getDoctorProfile,
  onSessionEnded,
  saveDoctorProfile,
  type ApiDoctorProfile,
  type DoctorProfileInput,
} from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { MobileActionBar } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { DeactivateLive } from "../deactivate-live"
import { usePlanOutcome } from "../plan-outcome"
import { useSignedInPermission } from "../permissions"
import { toLists, type FormLists } from "../new-source"
import { DoctorProfileForm, focusInvalid, useProfileForm, validateProfile, type ProfileErrors, type ProfileForm } from "../profile-form"
import { useWriteError } from "../schedule-shared"
import { useDoctorText } from "../text"
import { DoctorPage, LiveDoctorHeader, useDoctorKey } from "./frame"
import { useRouter } from "@/i18n/navigation"
import { doctorHref } from "../href"

/* ================================================================== data */

type Source = { state: "loading" | "error" | "missing" | "ready"; data: ApiDoctorProfile | null; reload: () => void; refresh: () => Promise<void>; replace: (p: ApiDoctorProfile) => void }

/** One GET fills the page. `refresh` loads again without clearing it (after a deactivation or a queued plan). */
function useLiveProfile(id: string): Source {
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<ApiDoctorProfile | null>(null)
  const [failed, setFailed] = React.useState<"error" | "missing" | null>(null)
  const numeric = /^\d+$/.test(id) ? Number(id) : null

  React.useEffect(() => {
    if (numeric === null) return
    const ctl = new AbortController()
    getDoctorProfile(numeric, ctl.signal)
      .then((r) => {
        setFailed(null)
        setData(r.data)
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setFailed(e instanceof ApiError && e.status === 404 ? "missing" : "error")
      })
    const off = onSessionEnded(() => setData(null))
    return () => {
      ctl.abort()
      off()
    }
  }, [numeric, attempt])

  const reload = React.useCallback(() => {
    setFailed(null)
    setAttempt((n) => n + 1)
  }, [])
  const refresh = React.useCallback(async () => {
    if (numeric === null) return
    try {
      setData((await getDoctorProfile(numeric)).data)
    } catch {
      /* the page keeps what it shows; a reload fetches it again */
    }
  }, [numeric])

  if (numeric === null) return { state: "missing", data: null, reload, refresh, replace: setData }
  return { state: failed ?? (data ? "ready" : "loading"), data: failed ? null : data, reload, refresh, replace: setData }
}

/** The form's lists with each clinic's rooms (the Room list needs them). */
function useLists(): FormLists {
  const [attempt, setAttempt] = React.useState(0)
  const [state, setState] = React.useState<{ status: FormLists["status"]; lists: Omit<FormLists, "status" | "reload"> | null }>({ status: "loading", lists: null })
  React.useEffect(() => {
    const ctl = new AbortController()
    getDoctorFormListsWithRooms(ctl.signal).then(
      (r) => setState({ status: "ready", lists: toLists(r.data) }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setState({ status: "failed", lists: null })
      }
    )
    return () => ctl.abort()
  }, [attempt])
  const reload = React.useCallback(() => {
    setState({ status: "loading", lists: null })
    setAttempt((n) => n + 1)
  }, [])
  return React.useMemo(() => ({ status: state.status, specialties: [], nationalities: [], languages: [], clinics: [], ...(state.lists ?? {}), reload }), [state, reload])
}

/* ================================================================== form <-> API */

const stripDr = (s: string) => s.replace(/^(Dr\.|د\.)\s*/, "").trim()

const formOf = (p: ApiDoctorProfile): ProfileForm => ({
  nameEn: stripDr(p.name_en),
  nameAr: stripDr(p.name_ar),
  gender: p.female === null ? "" : p.female ? "female" : "male",
  nationality: p.nationality ?? "",
  languages: p.languages,
  specialty: p.specialty ? String(p.specialty.id) : "",
  grade: p.grade ?? "",
  scfhs: p.scfhs ?? "",
  years: p.years_experience === null ? "" : String(p.years_experience),
  clinic: p.clinic ? String(p.clinic.id) : "",
  room: p.room ?? "",
  online: p.accepts_online,
  acceptsNew: p.accepts_new,
  mobile: p.account?.mobile ?? "",
  email: p.account?.email ?? "",
  role: "doctor",
  ext: p.ext ?? "",
  ePrescribing: p.e_prescribing,
  // Empty for whoever was added before the date was asked for (D111), and for a viewer who may not edit: the API does not send it.
  birthDate: p.birth_date ?? "",
  birthHijri: p.birth_hijri ?? "",
  nabdi: false,
})

/** The body of the save. Online booking and e-prescribing are not connected: they are not sent, so the saved values stay (D562). The SCFHS number, mobile, email and role are never sent: they are not changed here (D97, D18). A nurse or a therapist may have no gender, specialty, grade or clinic. */
const inputOf = (f: ProfileForm, member: boolean): DoctorProfileInput => ({
  name_en: f.nameEn.trim(),
  name_ar: f.nameAr.trim(),
  gender: f.gender || undefined,
  birth_date: f.birthDate,
  nationality: f.nationality || null,
  languages: f.languages,
  specialty_id: member && !f.specialty ? null : Number(f.specialty),
  grade: f.grade || (member ? null : "specialist"),
  years_experience: f.years.trim() === "" ? null : Number(f.years.trim()),
  main_clinic_id: member && !f.clinic ? null : Number(f.clinic),
  room: f.room || null,
  accepts_new: f.acceptsNew,
  ext: f.ext || null,
})

/** API field -> form field. */
const FIELD: Record<string, keyof ProfileForm> = {
  name_en: "nameEn",
  name_ar: "nameAr",
  gender: "gender",
  birth_date: "birthDate",
  nationality: "nationality",
  languages: "languages",
  specialty_id: "specialty",
  grade: "grade",
  years_experience: "years",
  main_clinic_id: "clinic",
  room: "room",
  ext: "ext",
}

/* ================================================================== page */

/**
 * Doctor page · Settings on the real session (DOC-11): the profile and the Deactivate action on the API. The SCFHS number, mobile,
 * email and roles are shown and not changed here. Without the doctors edit permission the form is read-only and Save, Discard and
 * Deactivate are hidden; Deactivate also needs its own permission (D17).
 */
export function LiveSettings() {
  const id = useDoctorKey()
  const src = useLiveProfile(id)
  const data = src.data
  return (
    <>
      {data && <LiveDoctorHeader name={{ en: data.name_en, ar: data.name_ar }} doctorKey={id} />}
      {src.state === "ready" && data ? (
        <Editor key={data.id} id={id} profile={data} source={src} />
      ) : (
        <DoctorPage>{src.state === "loading" ? <Loading /> : src.state === "error" ? <LoadFailed onRetry={src.reload} /> : <NotFound />}</DoctorPage>
      )}
    </>
  )
}

function Editor({ id, profile, source }: { id: string; profile: ApiDoctorProfile; source: Source }) {
  const router = useRouter()
  const t = useTranslations("doctors.settings")
  const tp = useTranslations("doctors.profile")
  const ts = useTranslations("doctors.scheduleTab")
  const writeError = useWriteError()
  const canEdit = useSignedInPermission(["doctors.edit", "doctors.edit.own"])
  const canDeactivate = useSignedInPermission(["doctors.deactivate"])
  const { b, dates } = useDoctorText()
  const td = useTranslations("doctors.deactivate")
  const na = useTranslations("common.availability")("notAvailable")
  const member = profile.staff_role !== "doctor"
  const lists = useLists()
  const outcome = usePlanOutcome(id, source.refresh)
  const { form, set: setValue, setForm, tried, setTried } = useProfileForm(() => formOf(profile))
  const [saving, setSaving] = React.useState(false)
  const [failure, setFailure] = React.useState<string>()
  // What the server refused (a used extension, a value it does not accept); it clears when the field changes.
  const [refused, setRefused] = React.useState<Partial<Record<keyof ProfileForm, "taken" | "invalid">>>({})
  const [deactivating, setDeactivating] = React.useState(false)

  const set: typeof setValue = (k, v) => {
    setValue(k, v)
    setRefused((r) => (k in r ? Object.fromEntries(Object.entries(r).filter(([key]) => key !== k)) : r))
  }
  // The clinic the doctor holds stays in the list even if it was archived since.
  const withCurrent = React.useMemo<FormLists>(() => {
    const c = profile.clinic
    if (!c || lists.status !== "ready" || lists.clinics.some((x) => x.value === String(c.id))) return lists
    return { ...lists, clinics: [...lists.clinics, { value: String(c.id), label: { en: c.name_en, ar: c.name_ar }, rooms: profile.room ? [profile.room] : [] }] }
  }, [lists, profile.clinic, profile.room])

  const check = (): ProfileErrors => {
    // The SCFHS number and the account's email are not edited here, so they are not checked here.
    const { scfhs: _scfhs, email: _email, ...errs } = validateProfile(form, tp, member)
    void _scfhs
    void _email
    if (form.years.trim() && !/^\d+$/.test(form.years.trim())) errs.years = tp("fieldInvalid")
    return errs
  }
  const errors: ProfileErrors = tried ? check() : {}
  for (const [k, p] of Object.entries(refused) as [keyof ProfileForm, "taken" | "invalid"][]) if (!errors[k]) errors[k] = p === "taken" ? tp("extTaken") : tp("fieldInvalid")

  const discard = () => {
    setForm(formOf(profile))
    setTried(false)
    setRefused({})
    setFailure(undefined)
    router.push(doctorHref(id))
  }
  const save = async () => {
    setTried(true)
    if (Object.keys(check()).length) return focusInvalid()
    if (saving) return
    setSaving(true)
    setFailure(undefined)
    try {
      const saved = (await saveDoctorProfile(id, inputOf(form, member))).data
      source.replace(saved)
      setForm(formOf(saved))
      setTried(false)
      toast.success(t("saved"), { description: t("savedText") })
    } catch (e) {
      const fields: Partial<Record<keyof ProfileForm, "taken" | "invalid">> = {}
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors) {
        for (const key of Object.keys(e.fieldErrors)) {
          const field = FIELD[key.split(".")[0]]
          if (field) fields[field] = field === "ext" ? "taken" : "invalid"
        }
      }
      if (Object.keys(fields).length) {
        setRefused(fields)
        focusInvalid()
      } else {
        setFailure(e instanceof ApiError ? writeError(e) : tp("saveFailed"))
      }
    } finally {
      setSaving(false)
    }
  }

  const buttons = canEdit ? (
    <>
      <Button variant="outline" onClick={discard} disabled={saving}>
        {t("discard")}
      </Button>
      <Button onClick={() => void save()} disabled={saving} aria-busy={saving || undefined}>
        <Icon name="tick-circle" size={24} />
        {t("save")}
      </Button>
    </>
  ) : null

  const gone = profile.deactivation
  const account = profile.account ? { mobile: profile.account.mobile ?? "", email: profile.account.email ?? "", roles: profile.account.roles.map((r) => b({ en: r.name_en, ar: r.name_ar })).join(", ") } : null
  return (
    <DoctorPage role={profile.staff_role} actions={buttons ? <div className="flex gap-2 max-md:hidden">{buttons}</div> : undefined} className={canEdit ? "max-md:pb-28" : undefined}>
      <DoctorProfileForm
        form={form}
        set={set}
        errors={errors}
        lists={withCurrent}
        failure={failure}
        view={{ doctorKey: id, readOnly: !canEdit, member, account }}
        danger={
          canDeactivate ? (
            <Widget
              title={t("danger")}
              description={gone?.last_working_day ? t("deactivatedText", { date: dates.short(gone.last_working_day) }) : member ? `${t("dangerText")} · ${na}` : t("dangerText")}
              className="gap-4 p-4 md:p-6"
            >
              <Button variant="destructive" className="max-md:w-full md:self-start" disabled={!!gone || member} title={member ? na : undefined} onClick={() => setDeactivating(true)}>
                <Icon name="user-remove" size={24} />
                {t("deactivate")}
              </Button>
            </Widget>
          ) : undefined
        }
      />
      {buttons && <MobileActionBar>{buttons}</MobileActionBar>}
      {deactivating && (
        <DeactivateLive
          profile={profile}
          onOpenChange={(o) => !o && setDeactivating(false)}
          onDone={(r) => {
            source.replace(r.doctor)
            outcome.report(r)
            toast.success(td("toast", { name: b({ en: profile.name_en, ar: profile.name_ar }) }), r.cancelled || r.moved || r.kept ? { description: ts("planSummary", { moved: r.moved ?? 0, cancelled: r.cancelled ?? 0, kept: r.kept ?? 0 }) } : undefined)
          }}
        />
      )}
      {outcome.node}
    </DoctorPage>
  )
}

/* ================================================================== states */

function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      {[5, 4, 3].map((rows, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-6">
          <Skeleton className="h-5 w-48" />
          {Array.from({ length: rows }).map((_, j) => (
            <Skeleton key={j} className="h-9 w-full" />
          ))}
        </div>
      ))}
    </div>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("doctors.settings")
  const tr = useTranslations("common.actions")("tryAgain")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        description={t("loadFailedText")}
        className="py-10"
        actions={
          <Button variant="outline" onClick={onRetry}>
            {tr}
          </Button>
        }
      />
    </div>
  )
}

function NotFound() {
  const t = useTranslations("doctors.page")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon="people" title={t("notFoundTitle")} description={t("notFoundText")} className="py-16" />
    </div>
  )
}

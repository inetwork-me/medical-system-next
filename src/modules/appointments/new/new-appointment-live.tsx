"use client"

import { withNotConnected } from "../calendar/notes"
import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import { can, holdsPermission } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import {
  ApiError,
  bookAppointment,
  createHomecareRequest,
  type ApiBookingPatient,
  type ApiBookingService,
  type ApiHomecareRequestInput,
  type ApiSlot,
} from "@/lib/api"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { IfCan } from "@/components/shell/permissions"
import { Segmented } from "@/components/ds/segmented"
import { StatusBadge } from "@/components/ds/status-badge"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { fieldDay, hhmm, isoDay, useHcLive } from "@/modules/home-care/live-text"
import { HcNotice, ltrRun } from "@/modules/home-care/parts"
import { useLookups } from "@/modules/home-care/use-requests"
import { nextHour, openWindows } from "@/modules/home-care/windows"
import { UnsavedDialog, useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { addMonths, monthCells } from "../data"
import { bookFailure, otherBranchName, riyadhToday, useBookingOptions, useDoctorDay, usePatientSearch, usePrefilledPatient, weekdayOf, type BookFailure } from "./booking-source"
import { HomeStep, useHomePart } from "./home-step"
import { Step, type NewAppointmentInitial } from "./new-appointment"

/** The day `n` days after an API day. */
const addDays = (iso: string, n: number) => {
  const d = fieldDay(iso)
  d.setDate(d.getDate() + n)
  return isoDay(d)
}

/** The name of a bilingual API row in the page language. */
const pick = (o: { name_en: string | null; name_ar: string | null }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar) ?? ""

const insuranceOf = (p: ApiBookingPatient, locale: string) =>
  p.insurance ? [locale === "ar" ? p.insurance.insurer_ar : p.insurance.insurer_en, locale === "ar" ? p.insurance.class_ar : p.insurance.class_en].filter(Boolean).join(" ") : null

/** Why the booking was refused; a taken time, or one kept for the way, shows on the time itself. */
const FAILURE_TEXT = {
  forbidden: "error.forbidden",
  plan_first: "error.planFirst",
  several_plans: "error.severalPlans",
  plan_paused: "error.planPaused",
  plan_full: "error.planFull",
  failed: "error.failed",
} as const satisfies Record<Exclude<BookFailure, "taken" | "travel">, string>

/**
 * Appointments · New appointment on the real session (APT-03): the same four cards and summary as the design, filled from the
 * API: patient search, the branch's doctors and the clinic's services, the doctor's free times for the day, the refused-slot and
 * double-book flow, and the booking itself. The server decides what a time is worth: it refuses a time taken a moment ago (409).
 * Visit type "Home visit" (HOM-06) books a nurse or therapist who goes to the patient. A service that needs an ambulance becomes a request of Home care (D415).
 */
export function NewAppointmentLive({ initial }: { initial: NewAppointmentInitial }) {
  if (!can("appointments", "create")) return <NoAccess />
  return <Form initial={initial} />
}

function NoAccess() {
  const t = useTranslations("appointments.new")
  const tn = useTranslations("shell.nav")
  return (
    <>
      <PageTitle title={t("title")} back="/appointments" crumbs={[{ label: tn("appointments"), href: "/appointments" }]} />
      <PageContainer>
        <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} actions={
            <Button variant="outline" asChild>
              <Link href="/appointments">{tn("appointments")}</Link>
            </Button>
          } />
      </PageContainer>
    </>
  )
}

function Form({ initial }: { initial: NewAppointmentInitial }) {
  const t = useTranslations("appointments.new")
  const th = useTranslations("appointments.home")
  const ta = useTranslations("common.availability")
  const tn = useTranslations("shell.nav")
  const locale = useLocale()
  const dates = useDates()
  const router = useRouter()

  const today = React.useState(() => riyadhToday())[0]
  const startDoctor = initial.doctor && /^\d{1,12}$/.test(initial.doctor) ? Number(initial.doctor) : undefined
  const [wanted, setWanted] = React.useState<number | undefined>(startDoctor)
  const [visit, setVisit] = React.useState<"inPerson" | "telehealth" | "home">("inPerson")
  const home = visit === "home"
  const options = useBookingOptions(wanted, home)

  const prefilled = usePrefilledPatient(initial.patient)
  const [chosen, setChosen] = React.useState<ApiBookingPatient | null | undefined>(undefined)
  const patient = chosen === undefined ? prefilled.patient : chosen

  const [serviceId, setServiceId] = React.useState<number | null>(null)
  const [date, setDate] = React.useState(initial.date && initial.date >= today ? initial.date : today)
  const [time, setTime] = React.useState<string | null>(null)
  const [urgent, setUrgent] = React.useState(false)
  const [urgentReason, setUrgentReason] = React.useState("")
  const [sms, setSms] = React.useState(true)
  const [whatsapp, setWhatsapp] = React.useState(true)
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<BookFailure | null>(null)

  const doctors = React.useMemo(() => options.doctors ?? [], [options.doctors])
  // An unknown ?doctor= falls back to the API's own pick, then to the first doctor; `wanted` only drives the request.
  const doctorId = (wanted !== undefined && doctors.some((d) => d.id === wanted) ? wanted : (options.data?.doctor_id ?? doctors[0]?.id)) ?? null
  const doctor = doctors.find((d) => d.id === doctorId) ?? null
  // The services of the ambulances are offered next to those of the staff, to whoever may create a request while Home care is on.
  const mayRequest = isModuleEnabled("homeCare") && holdsPermission("homecare.requests.create")
  const lookups = useLookups(mayRequest && options.homeVisits !== null && (home || !options.homeVisits.on))
  const units = mayRequest ? lookups.res : null
  const homeReady = !!options.homeVisits?.on || !!units?.data.length
  const [clinicPick, setClinicPick] = React.useState<number | null>(null)
  const clinics = React.useMemo(() => {
    const out: { id: number | null; name: string }[] = []
    for (const d of doctors) if (!out.some((c) => c.id === d.clinic.id)) out.push({ id: d.clinic.id, name: pick(d.clinic, locale) })
    const own = units?.data.length ? units.meta.clinic_id : null
    if (own !== null && !out.some((c) => c.id === own)) out.push({ id: own, name: tn("homeCare") })
    return out
  }, [doctors, units, locale, tn])
  const clinicId = clinics.some((c) => c.id === clinicPick) ? clinicPick : (doctor?.clinic.id ?? clinics[0]?.id ?? null)
  const staff = home ? doctors.filter((d) => d.clinic.id === clinicId) : doctors

  const own: ApiBookingService[] = home && !staff.length ? [] : (options.data?.services ?? [])
  const rides = home && units && clinicId === units.meta.clinic_id ? units.data.filter((s) => !own.some((o) => o.id === s.id)) : []
  const services = [...own, ...rides.map((s) => ({ ...s, code: null }))]
  const service: ApiBookingService | null = services.find((s) => s.id === serviceId) ?? services[0] ?? null
  /** The service goes with an ambulance: no staff is asked, and the time is a window of one hour. */
  const ride = rides.find((s) => s.id === service?.id) ?? null
  const day = useDoctorDay(doctor && !ride ? doctor.id : null, date, service ? service.minutes : null, home)
  const windows = ride && units ? openWindows(units.meta, date, today, hhmm(new Date())) : []
  const slots: ApiSlot[] = ride ? windows.map((w) => ({ start: w, end: nextHour(w), held: false, past: false, taken: false, conflict: null })) : (day.day?.slots ?? [])
  const slot: ApiSlot | undefined = slots.find((s) => s.start === time)
  const clash = slot?.taken ? slot.conflict : null
  const docName = doctor ? pick(doctor, locale) : "—"
  const forStaff = locale === "ar" ? `ل${docName.startsWith("ال") ? docName.slice(1) : docName}` : docName
  const role = doctor?.role === "nurse" ? "nurse" : "therapist"
  const part = useHomePart(patient, home, options.homeVisits?.fee_bands ?? [])
  const { t: hc, tl, name: hcName, when, refusal } = useHcLive()
  const keyOf = useRequestKey()
  /** Another visit of the patient around this time; the next press creates the request anyway. */
  const [overlap, setOverlap] = React.useState<string | null>(null)
  const [why, setWhy] = React.useState<string | null>(null)

  const dirty = !!patient || time !== null || !!note.trim()
  const guard = useLeaveGuard(dirty)

  const reset = () => {
    setTime(null)
    setUrgent(false)
    setFailure(null)
    setOverlap(null)
    setWhy(null)
  }
  const pickDoctor = (id: number) => {
    setWanted(id)
    setServiceId(null)
    reset()
  }
  const pickClinic = (id: number | null) => {
    setClinicPick(id)
    const first = doctors.find((d) => d.clinic.id === id)
    if (first) return pickDoctor(first.id)
    setServiceId(null)
    reset()
  }
  const pickVisit = (v: typeof visit) => {
    // The people of a home visit are others than those of the clinic; in person and telehealth share theirs.
    if ((v === "home") !== home) {
      setWanted(undefined)
      setClinicPick(null)
      setServiceId(null)
      reset()
    }
    setVisit(v)
  }
  const pickDate = (d: string) => {
    setDate(d)
    reset()
  }

  const errors = {
    patient: !patient ? t("patient.required") : undefined,
    time: time === null ? t("when.required") : undefined,
    reason: clash && urgent && !urgentReason.trim() ? t("when.reasonRequired") : undefined,
  }
  // A home visit is never booked over another appointment.
  const blocked = home ? !!slot?.taken : !!clash && !urgent

  /** An ambulance service: a request of Home care, which picks the ambulance. */
  const askForUnit = async () => {
    if (!patient || !ride || !part.address || time === null) return
    const body: ApiHomecareRequestInput = {
      patient_id: patient.id,
      service_id: ride.id,
      priority: "routine",
      date,
      from: time,
      address_id: part.address.id,
      source: "appointments",
      phone: part.phone.trim(),
      access: part.access.trim() || undefined,
      fee_km: part.band?.max_km,
      confirm_overlap: overlap !== null || undefined,
    }
    try {
      const { data } = await createHomecareRequest(body, keyOf(body))
      guard.allow()
      toast.success(hc("newRequest.done"), { description: <bdi>{`${ltrRun(data.number)} · ${hcName(data.patient)}${data.status === "waiting_order" ? ` · ${hc("requests.waitingOrder")}` : ""}`}</bdi> })
      router.push(can("homeCare", "view") ? "/home-care/requests" : "/appointments")
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.reason === "homecare_overlap") return setOverlap(typeof e.details?.at === "string" ? e.details.at : "")
      const said = refusal(e)
      setWhy(said)
      setFailure(said === null && e instanceof ApiError && e.status === 403 ? "forbidden" : "failed")
    }
  }

  const submit = async () => {
    setTried(true)
    if (errors.patient || errors.time || errors.reason || blocked || !patient || !service || time === null || busy) return
    if (home && (!part.ok || !part.address)) return
    if (!ride && !doctor) return
    setBusy(true)
    setFailure(null)
    setWhy(null)
    if (ride || !doctor) return askForUnit()
    try {
      const res = await bookAppointment({
        patient_id: patient.id,
        doctor_id: doctor.id,
        service_id: service.id,
        date,
        start: time,
        telehealth: visit === "telehealth",
        sms_reminder: sms,
        whatsapp_reminder: whatsapp,
        note: note.trim() || null,
        double_book_reason: !home && clash && urgent ? urgentReason.trim() : null,
        ...(home && part.address && part.band ? { home: { address_id: part.address.id, phone: part.phone.trim(), access: part.access.trim() || null, fee_km: part.band.max_km } } : {}),
      })
      guard.allow()
      toast.success(t("booked"), {
        description: withNotConnected(t("bookedText", {
          name: pick(res.data.patient, locale).split(" ")[0] ?? "",
          date: `${dates.weekdayShort(res.data.date)} ${dates.dayMonth(res.data.date)}`,
          time: res.data.start,
          doctor: pick(res.data.doctor, locale),
          reminder: sms || whatsapp ? "yes" : "no",
        }), sms || whatsapp, ta("thirdParty")),
      })
      router.push(res.data.date === today ? "/appointments" : `/appointments?date=${res.data.date}`)
    } catch (e) {
      const reason = bookFailure(e)
      setFailure(reason)
      if (reason === "taken" || reason === "travel") {
        // Someone took the time first: keep everything typed, drop the time and read the day again.
        setTime(null)
        setUrgent(false)
        setTried(false)
        day.refresh()
      } else if (home) {
        // The fee bands, the staff or the services may have changed in Settings.
        options.reload()
      }
      setBusy(false)
    }
  }

  const fee = service ? t("summary.feeValue", { n: service.fee_sar }) : "—"
  const plan = patient ? insuranceOf(patient, locale) : null
  const visitFee = part.band?.fee ?? null
  const rows: [string, string][] = home
    ? [
        [t("summary.patient"), patient ? pick(patient, locale) : "—"],
        [th("summary.staff"), ride ? tn("homeCare") : docName],
        [t("summary.date"), `${dates.weekdayShort(date)} ${dates.short(date)}`],
        [t("summary.time"), slot ? `${slot.start}–${slot.end}` : "—"],
        [t("summary.service"), service ? pick(service, locale) : "—"],
        [th("summary.where"), part.address ? th("summary.whereValue", { label: th(`label.${part.address.label}`), district: part.address.district }) : "—"],
        [t("summary.fee"), fee],
        [th("summary.homeFee"), visitFee !== null ? t("summary.feeValue", { n: visitFee }) : "—"],
        // The plan is named, not what it pays: the visit fee is always the patient's.
        [t("summary.insurance"), !patient ? "—" : visitFee === null ? (plan ?? t("summary.selfPay")) : plan ? th("details.insured", { plan, fee: visitFee }) : th("details.selfPay", { fee: visitFee })],
      ]
    : [
        [t("summary.patient"), patient ? pick(patient, locale) : "—"],
        [t("summary.doctor"), docName],
        [t("summary.date"), `${dates.weekdayShort(date)} ${dates.short(date)}`],
        [t("summary.time"), slot ? `${slot.start}–${slot.end}` : "—"],
        [t("summary.service"), service ? t("summary.serviceValue", { name: pick(service, locale), n: service.minutes }) : "—"],
        [t("summary.fee"), fee],
        [t("summary.insurance"), !patient ? "—" : plan ? t("summary.insuredUnknown", { plan, na: ta("notAvailable") }) : t("summary.selfPay")],
      ]
  const summary = (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6" aria-labelledby="summary-title">
      <header className="flex flex-col gap-1">
        <h2 id="summary-title" className="text-lg font-semibold">
          {t("summary.title")}
        </h2>
        <span className="text-xs text-muted-foreground">{t("summary.text")}</span>
      </header>
      <dl className="flex flex-col divide-y divide-card overflow-hidden rounded-lg bg-muted text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start gap-3 px-3 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{k}</dt>
            <dd className="min-w-0 flex-1 text-end font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {blocked && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          {t("summary.conflict")}
        </p>
      )}
      {overlap !== null && (
        <HcNotice tone="warning" title={hc("newRequest.overlap", { name: patient ? pick(patient, locale) : "", time: overlap ? when(overlap) : "—" })}>
          {tl("req.overlapText")}
        </HcNotice>
      )}
      {failure && failure !== "taken" && failure !== "travel" && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          {why !== null ? why : t(FAILURE_TEXT[failure])}
        </p>
      )}
      <Button className="h-10 w-full" onClick={submit} disabled={blocked || options.state !== "ready" || (home && !service)} loading={busy}>
        <Icon name="tick-circle" size={20} />
        {overlap !== null ? tl("req.anyway") : t("summary.book")}
      </Button>
    </section>
  )

  if (options.state === "error" && !options.doctors) {
    return (
      <>
        <PageTitle title={t("title")} back="/appointments" crumbs={[{ label: tn("appointments"), href: "/appointments" }]} />
        <PageContainer>
          <EmptyState
            icon="danger"
            title={t("error.load")}
            description={t("error.loadText")}
            actions={
              <Button variant="outline" onClick={options.reload}>
                {t("error.retry")}
              </Button>
            }
          />
        </PageContainer>
      </>
    )
  }

  return (
    <>
      <PageTitle title={t("title")} back="/appointments" crumbs={[{ label: tn("appointments"), href: "/appointments" }]} />
      <span data-mobile-action-bar hidden />
      <PageContainer className="gap-4 md:gap-6">
        <div className="flex flex-col gap-1 md:hidden">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon-sm" className="-ms-1.5" aria-label={tn("appointments")} onClick={() => guard.leave(`/${locale}/appointments`)}>
              <Icon name="arrow-left" size={24} />
            </Button>
            <h1 className="min-w-0 flex-1 truncate text-xl font-semibold">{t("title")}</h1>
            <Button variant="outline" onClick={() => guard.leave(`/${locale}/appointments`)}>
              <Icon name="close-circle" size={20} />
              {t("cancel")}
            </Button>
          </div>
          <nav className="text-xs" aria-label={tn("appointments")}>
            <Link href="/appointments" className="text-primary hover:underline">
              {tn("appointments")}
            </Link>
            <span className="text-muted-foreground"> / {t("title")}</span>
          </nav>
        </div>
        <div className="hidden justify-end md:flex">
          <Button variant="outline" onClick={() => guard.leave(`/${locale}/appointments`)}>
            <Icon name="close-circle" size={20} />
            {t("cancel")}
          </Button>
        </div>

        <div className="grid items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* 1 · Patient */}
            <Step n={1} title={t("patient.title")} text={t("patient.text")}>
              <PatientPicker value={patient} loading={chosen === undefined && prefilled.loading} onChange={(p) => {
                  setChosen(p)
                  setOverlap(null)
                }} error={tried ? errors.patient : undefined} />
            </Step>

            {/* 2 · Service */}
            <Step n={2} title={t("service.title")} text={t("service.text")}>
              <div className="@container/svc">
                {options.state === "loading" && !options.doctors && !home ? (
                  <div className="grid gap-4 @min-[30rem]/svc:grid-cols-2">
                    {[0, 1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-14 w-full" />
                    ))}
                  </div>
                ) : !doctors.length && !home ? (
                  <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">{t("service.noDoctors")}</p>
                ) : (
                  <div className="grid gap-4 @min-[30rem]/svc:grid-cols-2">
                    <Field label={t("service.clinic")} required>
                      {(p) =>
                        home ? (
                          <Select value={clinicId === null ? "" : String(clinicId)} onValueChange={(v) => pickClinic(Number(v))} disabled={!clinics.length}>
                            <SelectTrigger {...p} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {clinics
                                .filter((c) => c.id !== null)
                                .map((c) => (
                                  <SelectItem key={c.id} value={String(c.id)}>
                                    {c.name}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Select value={doctorId === null ? "" : String(doctorId)} onValueChange={(v) => pickDoctor(Number(v))}>
                            <SelectTrigger {...p} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {doctors.map((d) => (
                                <SelectItem key={d.id} value={String(d.id)}>
                                  {pick(d.clinic, locale)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )
                      }
                    </Field>
                    {ride ? (
                      <p className="self-end rounded-lg bg-muted p-3 text-xs text-muted-foreground">{th("toAmbulance")}</p>
                    ) : (
                      <Field label={home ? th("staff") : t("service.doctor")} required>
                        {(p) => (
                          <Select value={doctorId === null ? "" : String(doctorId)} onValueChange={(v) => pickDoctor(Number(v))} disabled={!staff.length}>
                            <SelectTrigger {...p} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {staff.map((d) => (
                                <SelectItem key={d.id} value={String(d.id)}>
                                  {pick(d, locale)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </Field>
                    )}
                    <Field label={t("service.service")} required>
                      {(p) =>
                        options.state === "loading" ? (
                          <Skeleton className="h-9 w-full" />
                        ) : options.state === "error" ? (
                          <p role="alert" className="flex items-center gap-2 text-xs text-destructive">
                            {t("service.loadFailed")}
                            <Button variant="link" size="sm" onClick={options.reload}>
                              {t("error.retry")}
                            </Button>
                          </p>
                        ) : (
                          <Select
                            value={service ? String(service.id) : ""}
                            onValueChange={(v) => {
                              setServiceId(Number(v))
                              reset()
                            }}
                          >
                            <SelectTrigger {...p} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {services.map((s) => (
                                <SelectItem key={s.id} value={String(s.id)}>
                                  {t("service.serviceOption", { name: pick(s, locale), n: s.minutes, fee: s.fee_sar })}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )
                      }
                    </Field>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium" id="visit-type">
                        {t("service.visitType")}
                      </span>
                      <Segmented<"inPerson" | "telehealth" | "home">
                        aria-labelledby="visit-type"
                        value={visit}
                        onValueChange={pickVisit}
                        options={[
                          { value: "inPerson", label: t("service.inPerson") },
                          { value: "telehealth", label: t("service.telehealth") },
                          // Off while the branch has no home visits and no ambulance services (Settings > Branches).
                          { value: "home", label: th("visit"), disabled: !homeReady && !home, title: homeReady ? undefined : ta("notAvailable") },
                        ]}
                      />
                      {options.homeVisits && !homeReady && lookups.state !== "loading" && (
                        <p className="text-xs text-muted-foreground">
                          {th("visit")} · {ta("notAvailable")}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </Step>

            {/* 3 · Home visit: where we go and how to reach them */}
            {home && <HomeStep part={part} patient={patient} first={patient ? (pick(patient, locale).split(" ")[0] ?? "") : ""} tried={tried} />}

            {/* 3 / 4 · Date & time */}
            <Step n={home ? 4 : 3} title={t("when.title")} text={ride ? th("toAmbulance") : home ? th("slots", { staff: forStaff }) : t("when.text", { doctor: docName })}>
              <div className="@container/when flex flex-col gap-4">
                <div className="grid gap-5 @min-[36rem]/when:grid-cols-[17.5rem_minmax(0,1fr)]">
                  <LiveMonthPicker
                    date={date}
                    today={today}
                    weekdays={ride && units ? Object.keys(units.meta.week).filter((d) => units.meta.week[d].length).map(Number) : (options.data?.working_weekdays ?? null)}
                    last={ride && units ? addDays(units.meta.today, units.meta.days_ahead) : (options.data?.last_date ?? null)}
                    onPick={pickDate}
                  />
                  <LiveSlots
                    label={`${dates.weekdayShort(date)} ${dates.dayMonth(date)}`}
                    state={ride ? "ready" : day.state}
                    slots={slots}
                    reason={ride ? "closed" : (day.day?.reason ?? null)}
                    windows={!!ride}
                    doctor={docName}
                    value={time}
                    onRetry={day.refresh}
                    onPick={(s) => {
                      setTime(s)
                      setUrgent(false)
                      setFailure(null)
                      setOverlap(null)
                      setWhy(null)
                    }}
                    error={tried ? errors.time : undefined}
                  />
                </div>
                {(failure === "taken" || failure === "travel") && (
                  <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
                    <Icon name="danger" size={18} className="shrink-0" />
                    {failure === "travel" ? th("buffer") : t("when.taken")}
                  </p>
                )}
                {!home && clash && (
                  <>
                    <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
                      <Icon name="danger" size={18} className="shrink-0" />
                      {t("when.conflict", {
                        doctor: docName,
                        patient: (locale === "ar" ? clash.patient_name_ar : clash.patient_name_en) || clash.patient_name_en || clash.patient_name_ar || "—",
                        time: clash.start,
                        date: dates.dayMonth(date),
                      })}
                    </p>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium">{t("when.doubleBook")}</span>
                        <span className="text-xs text-muted-foreground">{t("when.doubleBookText")}</span>
                      </span>
                      <Switch checked={urgent} onCheckedChange={setUrgent} />
                    </label>
                    {urgent && (
                      <Field label={t("when.reason")} required error={tried ? errors.reason : undefined}>
                        <Input value={urgentReason} onChange={(e) => setUrgentReason(e.target.value)} placeholder={t("when.reasonPlaceholder")} maxLength={255} />
                      </Field>
                    )}
                  </>
                )}
              </div>
            </Step>

            {/* 4 / 5 · Reminders & notes */}
            <Step n={home ? 5 : 4} title={t("reminders.title")} text={t("reminders.text")}>
              <div className="@container/rem flex flex-col gap-4">
                <div className="grid gap-4 @min-[30rem]/rem:grid-cols-2">
                  <SwitchCard label={t("reminders.sms")} hint={t("reminders.smsText")} note={ta("thirdParty")} checked={sms} onChange={setSms} />
                  <SwitchCard label={t("reminders.whatsapp")} hint={t("reminders.whatsappText")} note={ta("thirdParty")} checked={whatsapp} onChange={setWhatsapp} />
                </div>
                {/* A request of Home care has no note of its own. */}
                <Field label={home ? th("noteFor", { role: ride ? "nurse" : role }) : t("reminders.note")} helper={ride ? ta("notAvailable") : undefined}>
                  <Textarea value={ride ? "" : note} onChange={(e) => setNote(e.target.value)} placeholder={home ? th("notePlaceholder", { role: ride ? "nurse" : role }) : t("reminders.notePlaceholder")} className="min-h-16" maxLength={2000} disabled={!!ride} />
                </Field>
              </div>
            </Step>
          </div>
          <div className="xl:sticky xl:top-24">{summary}</div>
        </div>
      </PageContainer>
      <UnsavedDialog guard={guard} count={[patient, time !== null, note.trim()].filter(Boolean).length} />
    </>
  )
}

/* ================================================================== pieces */

/** A reminder switch: stored with the booking, nothing is sent yet, so the card says the sending service is not connected (D49). */
function SwitchCard({ label, hint, note, checked, onChange }: { label: string; hint: string; note: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-not-allowed items-center gap-3 rounded-lg border p-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
        <span className="text-xs text-muted-foreground">{note}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled />
    </label>
  )
}

/** Patient search: results while typing; the picked patient shows as an accent card (MRN · age · guardian · plan · balance). */
function PatientPicker({ value, loading, onChange, error }: { value: ApiBookingPatient | null; loading: boolean; onChange: (p: ApiBookingPatient | null) => void; error?: string }) {
  const t = useTranslations("appointments.new.patient")
  const locale = useLocale()
  const [q, setQ] = React.useState("")
  const find = usePatientSearch(value ? "" : q)

  return (
    <div className="flex flex-col gap-3">
      <Field label={t("find")} error={error}>
        {(p) => (
          <div className="relative">
            <Icon name="search-normal-1" size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              {...p}
              value={value ? pick(value, locale) : q}
              onChange={(e) => {
                if (value) {
                  onChange(null)
                  setQ("")
                  return
                }
                setQ(e.target.value)
              }}
              placeholder={t("placeholder")}
              className="ps-9"
              autoComplete="off"
              maxLength={100}
            />
          </div>
        )}
      </Field>
      {loading ? (
        <Skeleton className="h-16 w-full" />
      ) : value ? (
        <PatientCard p={value} selected onClick={() => onChange(null)} label={t("change")} />
      ) : find.state === "loading" ? (
        <div className="flex flex-col gap-2" role="status" aria-label={t("searching")}>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : find.state === "error" ? (
        <p role="alert" className="flex items-center gap-2 text-xs text-destructive">
          {t("searchFailed")}
          <Button variant="link" size="sm" onClick={find.retry}>
            {t("retry")}
          </Button>
        </p>
      ) : find.state === "ready" ? (
        find.rows.length ? (
          <ul aria-label={t("results")} className="flex flex-col gap-2">
            {find.rows.map((p) => (
              <li key={p.id}>
                <PatientCard
                  p={p}
                  onClick={() => {
                    onChange(p)
                    setQ("")
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">{t("none", { q: q.trim() })}</p>
        )
      ) : null}
      <IfCan module="patients" action="create">
        <Link href="/patients/new" className="flex w-fit items-center gap-2 text-sm text-primary hover:underline">
          <Icon name="user-add" size={24} className="text-foreground" />
          {t("notRegistered")}
        </Link>
      </IfCan>
    </div>
  )
}

function PatientCard({ p, selected, onClick, label }: { p: ApiBookingPatient; selected?: boolean; onClick: () => void; label?: string }) {
  const t = useTranslations("appointments.new.patient")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const plan = insuranceOf(p, locale)
  const branch = otherBranchName(p, locale)
  // The label already says MRN; the API number carries the prefix too.
  const mrn = p.mrn.replace(/^MRN-?/, "")
  const meta = [p.age === null ? t("metaMrn", { mrn }) : t("meta", { mrn, age: p.age }), p.guardian && t("guardian", { name: p.guardian.name }), plan]
    .filter(Boolean)
    .join(" · ")
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label ? `${pick(p, locale)} · ${label}` : undefined}
      className={cn(
        "flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:px-4",
        selected ? "border-primary bg-accent" : "bg-card hover:bg-muted/60"
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-medium text-accent-foreground", !selected && "bg-accent")}>{p.initials}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{pick(p, locale)}</span>
          {branch && <StatusBadge tone="info">{t("otherBranch", { branch })}</StatusBadge>}
        </span>
        <span className="text-xs text-muted-foreground">{meta}</span>
        {selected && (
          <span className="text-xs text-muted-foreground">
            {t("balanceLabel")}: {ta("notAvailable")}
          </span>
        )}
      </span>
    </button>
  )
}

/** Month for booking (a Gregorian month, header and days): today outlined, picked = primary; past days, the doctor's days off and other months greyed. */
function LiveMonthPicker({ date, today, weekdays, last, onPick }: { date: string; today: string; weekdays: number[] | null; last: string | null; onPick: (d: string) => void }) {
  const t = useTranslations("appointments.calendar")
  const dates = useDates()
  const [month, setMonth] = React.useState(date.slice(0, 7))
  const cells = monthCells(`${month}-01`)
  const names = t("weekdays").split(",")
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <span className="flex-1 text-sm font-medium" aria-live="polite">
          {dates.g.monthLong(`${month}-01`)}
        </span>
        <Button variant="ghost" size="icon-sm" aria-label={t("prevMonth")} disabled={month <= today.slice(0, 7)} onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))}>
          <Icon name="arrow-left-1" size={20} />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t("nextMonth")} disabled={last !== null && addMonths(`${month}-01`, 1).slice(0, 7) > last.slice(0, 7)} onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))}>
          <Icon name="arrow-right-1" size={20} />
        </Button>
      </div>
      <div role="grid" className="grid grid-cols-7 gap-1 text-center text-xs">
        {names.map((w, i) => (
          <span key={i} role="columnheader" className="pb-1 text-muted-foreground">
            {w}
          </span>
        ))}
        {cells.map((d) => {
          const out = !d.startsWith(month)
          const off = d < today || (last !== null && d > last) || (weekdays !== null && !weekdays.includes(weekdayOf(d)))
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              disabled={off || out}
              aria-selected={d === date}
              aria-current={d === today ? "date" : undefined}
              aria-label={dates.full(d)}
              onClick={() => onPick(d)}
              className={cn(
                "flex h-9 items-center justify-center rounded-lg tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                d === date ? "bg-primary font-medium text-primary-foreground" : d === today ? "border border-primary" : "hover:bg-muted",
                (off || out) && d !== date && "text-muted-foreground/60 hover:bg-transparent"
              )}
            >
              {Number(d.slice(8, 10))}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function LiveSlots({
  label,
  state,
  slots,
  reason,
  windows,
  doctor,
  value,
  onPick,
  onRetry,
  error,
}: {
  label: string
  state: "loading" | "error" | "ready"
  slots: ApiSlot[]
  reason: "not_working" | "leave" | "closed" | "too_far" | null
  /** The times of an ambulance are windows of one hour: both ends are shown. */
  windows?: boolean
  doctor: string
  value: string | null
  onPick: (start: string) => void
  onRetry: () => void
  error?: string
}) {
  const t = useTranslations("appointments.new.when")
  const th = useTranslations("appointments.home")
  if (state === "loading")
    return (
      <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
        <Skeleton className="h-5 w-32" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-14" />
          ))}
        </div>
      </div>
    )
  if (state === "error")
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-4 text-sm text-muted-foreground">
        {t("loadFailed")}
        <Button variant="link" size="sm" onClick={onRetry}>
          {t("retry")}
        </Button>
      </p>
    )
  if (!slots.length) {
    const empty = reason === "leave" ? t("onLeave", { doctor }) : reason === "closed" ? t("closedDay") : reason === "too_far" ? t("tooFar") : t("noSlots", { doctor })
    return <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">{empty}</p>
  }
  const groups = [
    { title: t("morning", { date: label }), list: slots.filter((s) => s.start < "12:00") },
    { title: t("afternoon"), list: slots.filter((s) => s.start >= "12:00") },
  ].filter((g) => g.list.length)
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label={label} aria-invalid={!!error || undefined}>
      {groups.map((g) => (
        <React.Fragment key={g.title}>
          <span className="text-sm font-medium">{g.title}</span>
          <div className="flex flex-wrap gap-2">
            {g.list.map((s) => {
              const off = s.held || s.past || !!s.travel
              const on = value === s.start
              return (
                <button
                  key={s.start}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={off}
                  title={s.held ? t("held") : s.past ? t("past") : s.travel ? th("buffer") : undefined}
                  onClick={() => onPick(s.start)}
                  className={cn(
                    "h-8 min-w-14 rounded-md border px-3 text-xs font-medium tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                    off && "border-border/60 text-muted-foreground/50 hover:bg-card"
                  )}
                >
                  {windows ? <bdi dir="ltr">{`${s.start}–${s.end}`}</bdi> : s.start}
                </button>
              )
            })}
          </div>
        </React.Fragment>
      ))}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import type { ApiClinicDoctor, ApiClinicDoctorDays, ApiClinicDoctorHours, ApiClinicDoctorRole } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import type { Bi } from "@/lib/mock/bi"
import { DoctorName } from "@/modules/doctors/link"
import { doctorHref } from "@/modules/doctors/href"
import { clinicName, type Clinic, type ClinicDoctor, type DoctorTone } from "../data"
import { arFor } from "../parts"
import { useCanEditClinics, useClinicRooms } from "../rooms-source"
import { updateClinic, useClinics } from "../store"
import { useClinicText } from "../text"
import { useClinicDoctors, useDoctorCandidates, type ClinicDoctorsState } from "./doctors-source"
import { ClinicPage, useCurrentClinic } from "./frame"

/** Clinic page · Doctors: Widget / Clinic Doctors — table when wide (≥ 48rem), compact rows otherwise; Add doctor. */
export function ClinicDoctors() {
  const c = useCurrentClinic()
  return (
    <ClinicPage>
      <DoctorsCard clinic={c} />
    </ClinicPage>
  )
}

const ROLE_KEYS = ["specialist", "consultant", "resident"] as const
const DAY_OF: Record<ApiClinicDoctorDays, (typeof DAYS)[number]> = { sun_tue_thu: "sunTueThu", sun_thu: "sunThu", sat_wed: "satWed", mon_wed: "monWed" }
const DAYS = ["sunTueThu", "sunThu", "satWed", "monWed"] as const
const DAY_VALUE: Record<(typeof DAYS)[number], ApiClinicDoctorDays> = { sunTueThu: "sun_tue_thu", sunThu: "sun_thu", satWed: "sat_wed", monWed: "mon_wed" }
const HOUR_VALUES: ApiClinicDoctorHours[] = ["16:00-22:00", "08:00-16:00", "14:00-22:00", "08:00-14:00"]
const showHours = (h: string) => h.replace("-", "–")

/** One table row, from the sample store or from the API. A null part has no source yet and says "Not available yet" (D49). */
type Row = {
  key: string
  initials: string
  name: Bi
  role: Bi
  days: Bi | null
  hours: string | null
  today: { tone: DoctorTone; label: Bi } | null
  month: number | null
  rating: string | null
  /** Set on the real session: the doctor's id, for the link and the request. */
  api?: ApiClinicDoctor
  sample?: ClinicDoctor
}

function DoctorsCard({ clinic: c }: { clinic: Clinic }) {
  const t = useTranslations("clinics.doctors")
  const tc = useTranslations("common.actions")
  const na = useTranslations("common.availability")("notAvailable")
  const { b } = useClinicText()
  const [adding, setAdding] = React.useState(false)
  // On the real session (CLN-06) the doctors come from the API; in the sample build they stay in the Clinics store.
  const live = !!c.live
  const src = useClinicDoctors(c.key, live)
  const canEdit = useCanEditClinics()
  const td = useTranslations("clinics.addDoctor")

  const rows: Row[] = live
    ? src.rows.map((d) => ({
        key: String(d.id),
        initials: d.initials,
        name: { en: d.name_en, ar: d.name_ar },
        role: d.staff_role !== "doctor" ? { en: d.title_en ?? "", ar: d.title_ar ?? d.title_en ?? "" } : d.visiting_head ? { en: t("headRole"), ar: t("headRole") } : { en: td(`roles.${d.role}`), ar: td(`roles.${d.role}`) },
        days: d.days ? { en: td(`dayOptions.${DAY_OF[d.days]}`), ar: td(`dayOptions.${DAY_OF[d.days]}`) } : null,
        hours: d.hours ? showHours(d.hours) : null,
        today: d.starts_tomorrow ? { tone: "neutral", label: { en: t("startsTomorrow"), ar: t("startsTomorrow") } } : null,
        month: d.month_visits,
        rating: d.rating === null ? null : String(d.rating),
        api: d,
      }))
    : c.doctors.map((d) => ({ key: d.name.en, initials: d.initials, name: d.name, role: d.role, days: d.days, hours: d.hours, today: d.today, month: d.month, rating: d.rating, sample: d }))
  const loading = live && src.state === "loading"
  const failed = live && src.state === "error"
  const count = live ? src.rows.length : c.doctors.length

  const undo = async (d: ApiClinicDoctor) => {
    if (!(await src.undo(d))) toast.error(t("undoFailed"), { retry: () => void undo(d) })
  }
  const remove = async (r: Row) => {
    if (r.api) {
      const d = r.api
      if (!(await src.remove(d))) {
        toast.error(t("removeFailed"), { retry: () => void remove(r) })
        return
      }
      toast.success(t("removed"), {
        description: t("removedText", { name: b(r.name), clinic: b(c.name) }),
        action: {
          label: t("undo"),
          onClick: () => void undo(d),
        },
      })
      return
    }
    const before = c.doctors
    updateClinic(c.key, { doctors: before.filter((x) => x !== r.sample), doctorCount: before.length - 1 })
    toast.success(t("removed"), {
      description: t("removedText", { name: b(r.name), clinic: b(c.name) }),
      action: { label: t("undo"), onClick: () => updateClinic(c.key, { doctors: before, doctorCount: before.length }) },
    })
  }
  const menu = !live || canEdit
  // A head with another main clinic, or none, is not a member here, so there is nothing to remove (D249, D253).
  // Nurses and therapists are placed in their clinic from Settings > Users, not here.
  const removable = (r: Row) => menu && !r.api?.visiting_head && (r.api?.staff_role ?? "doctor") === "doctor"
  return (
    <Widget
      title={t("title")}
      description={
        loading || failed ? undefined : live ? (
          <>
            {t("textLive", { n: count })} · {t("nurseTeam")}: {na}
          </>
        ) : (
          t("text", { n: count })
        )
      }
      className="gap-4 p-4 md:p-5"
      action={
        menu ? (
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => setAdding(true)} disabled={loading || failed}>
            <Icon name="add" size={16} />
            {t("add")}
          </Button>
        ) : undefined
      }
    >
      {loading ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : failed ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{t("failed")}</p>
          <Button variant="outline" size="sm" onClick={src.reload}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon="people" title={t("empty")} description={t("emptyText")} className="py-10" />
      ) : (
        <div className="@container/doc">
          {/* Wide: table */}
          <div className="hidden overflow-hidden rounded-lg border @3xl/doc:block">
            <table className="w-full table-fixed text-sm">
              <thead className="bg-muted text-xs text-muted-foreground">
                <tr className="h-10">
                  <th scope="col" className="ps-4 text-start font-medium">{t("col.doctor")}</th>
                  <th scope="col" className="w-34.5 px-3 text-start font-medium">{t("col.days")}</th>
                  <th scope="col" className="w-30.5 px-3 text-start font-medium">{t("col.hours")}</th>
                  <th scope="col" className="w-53 px-3 text-start font-medium">{t("col.today")}</th>
                  <th scope="col" className="w-28 px-3 text-start font-medium">{t("col.month")}</th>
                  <th scope="col" className="w-20.5 px-3 text-start font-medium">{t("col.rating")}</th>
                  <th scope="col" className="w-14 pe-4">
                    <span className="sr-only">{t("col.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((d) => (
                  <tr key={d.key}>
                    <td className="py-3 ps-4">
                      <Who d={d} />
                    </td>
                    <td className="px-3">{d.days ? b(d.days) : <Missing />}</td>
                    <td className="px-3 tabular-nums">{d.hours ? <bdi dir="ltr">{d.hours}</bdi> : <Missing />}</td>
                    <td className="px-3">
                      <Today d={d} />
                    </td>
                    <td className="px-3 tabular-nums">{d.month === null ? <Missing /> : d.month}</td>
                    <td className="px-3 tabular-nums">{d.rating === null ? <Missing /> : <bdi dir="ltr">★ {d.rating}</bdi>}</td>
                    <td className="pe-4 text-end">{removable(d) && <RowMenu d={d} onRemove={() => remove(d)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Compact: rows */}
          <ul className="flex flex-col divide-y @3xl/doc:hidden">
            {rows.map((d) => (
              <li key={d.key} className="flex items-start gap-2.5 py-3">
                <Avatar size="sm">
                  <AvatarFallback>{d.initials}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span className="text-sm font-medium">{b(d.name)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {d.days ? b(d.days) : <Missing />} · {d.hours ? <bdi dir="ltr">{d.hours}</bdi> : <Missing />}
                  </span>
                  <Today d={d} />
                </div>
                {removable(d) && <RowMenu d={d} onRemove={() => remove(d)} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      {adding && <AddDoctorDialog clinic={c} live={live} src={src} onOpenChange={setAdding} />}
    </Widget>
  )
}

/** A figure with no source yet: a dash that says "Not available yet" on hover and focus (D49). */
function Missing() {
  const na = useTranslations("common.availability")("notAvailable")
  return (
    <UnavailableTip className="inline-flex cursor-not-allowed rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span aria-hidden>—</span>
      <span className="sr-only">{na}</span>
    </UnavailableTip>
  )
}

function Today({ d }: { d: Row }) {
  const { b } = useClinicText()
  const na = useTranslations("common.availability")("notAvailable")
  return d.today ? <StatusBadge tone={d.today.tone}>{b(d.today.label)}</StatusBadge> : <StatusBadge tone="neutral">{na}</StatusBadge>
}

function Who({ d }: { d: Row }) {
  const { b } = useClinicText()
  const name = b(d.name)
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{d.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {d.api ? (
          isModuleEnabled("doctors") ? (
            <Link href={doctorHref(String(d.api.id))} className="truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {name}
            </Link>
          ) : (
            <span className="truncate font-medium">{name}</span>
          )
        ) : (
          <DoctorName en={d.name.en} className="truncate font-medium">
            {name}
          </DoctorName>
        )}
        <span className="truncate text-xs text-muted-foreground">{b(d.role)}</span>
      </div>
    </div>
  )
}

function RowMenu({ d, onRemove }: { d: Row; onRemove: () => void }) {
  const t = useTranslations("clinics.doctors")
  const { b } = useClinicText()
  return (
    <ActionMenu
      title={b(d.name)}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={t("menu")}>
          <Icon name="more" size={16} />
        </Button>
      }
      groups={[[{ key: "remove", icon: "trash", label: t("remove"), destructive: true, onSelect: onRemove }]]}
    />
  )
}

/* ================================================================== Add doctor */

type Candidate = { id: string; initials: string; name: Bi; specialty: Bi }
/** Doctors on the branch's staff who can join a clinic (sample build; design: Dr. Rana Al-Mutlaq · Pediatrics first). */
const CANDIDATES: Candidate[] = [
  { id: "RA", initials: "RA", name: { en: "Dr. Rana Al-Mutlaq", ar: "د. رنا المطلق" }, specialty: clinicName("peds") },
  { id: "HA", initials: "HA", name: { en: "Dr. Hatem Al-Juhani", ar: "د. حاتم الجهني" }, specialty: clinicName("fm") },
  { id: "SA", initials: "SA", name: { en: "Dr. Sara Al-Otaibi", ar: "د. سارة العتيبي" }, specialty: clinicName("fm") },
  { id: "MA", initials: "MA", name: { en: "Dr. Mazen Al-Ahmadi", ar: "د. مازن الأحمدي" }, specialty: clinicName("internal") },
]
const SAMPLE_HOURS = ["16:00–22:00", "08:00–16:00", "14:00–22:00", "08:00–14:00"]
const DAY_TEXT: Record<(typeof DAYS)[number], Bi> = {
  sunTueThu: { en: "Sun, Tue, Thu", ar: "الأحد، الثلاثاء، الخميس" },
  sunThu: { en: "Sun–Thu", ar: "الأحد–الخميس" },
  satWed: { en: "Sat–Wed", ar: "السبت–الأربعاء" },
  monWed: { en: "Mon, Wed", ar: "الاثنين، الأربعاء" },
}
const ROLE_TEXT: Record<(typeof ROLE_KEYS)[number], Bi> = {
  specialist: { en: "Specialist", ar: "أخصائي" },
  consultant: { en: "Consultant", ar: "استشاري" },
  resident: { en: "Resident", ar: "طبيب مقيم" },
}

/** Overlay · Add doctor (dialog / mobile sheet): Doctor* · Role | Room · Days | Hours → toast "Doctor added". */
function AddDoctorDialog({
  clinic: c,
  live,
  src,
  onOpenChange,
}: {
  clinic: Clinic
  live: boolean
  src: ClinicDoctorsState
  onOpenChange: (o: boolean) => void
}) {
  const t = useTranslations("clinics.addDoctor")
  const tc = useTranslations("common.actions")
  const { b, locale } = useClinicText()
  const all = useClinics()
  const api = useDoctorCandidates(c.key, live)
  const apiRooms = useClinicRooms(c.key, live)

  const taken = new Set(all.flatMap((x) => x.doctors.map((d) => d.name.en)))
  const pool: Candidate[] = live
    ? api.rows.map((d) => ({
        id: String(d.id),
        initials: d.initials,
        name: { en: d.name_en, ar: d.name_ar },
        specialty: d.specialty ? { en: d.specialty.name_en, ar: d.specialty.name_ar } : { en: "", ar: "" },
      }))
    : CANDIDATES.filter((x) => !taken.has(x.name.en))
  const roomNumbers = live ? apiRooms.rooms.map((r) => r.number) : c.rooms.map((r) => r.number)
  const freeRoom = live ? (apiRooms.rooms.find((r) => r.status === "free")?.number ?? apiRooms.rooms[0]?.number ?? "") : (c.rooms.find((r) => r.status === "free")?.number ?? c.rooms[0]?.number ?? "")

  const [doctorPick, setDoctor] = React.useState<string | null>(null)
  const [role, setRole] = React.useState<(typeof ROLE_KEYS)[number]>("specialist")
  const [roomPick, setRoom] = React.useState<string | null>(null)
  const [days, setDays] = React.useState<(typeof DAYS)[number]>("sunTueThu")
  const [hours, setHours] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)

  const doctor = doctorPick ?? pool[0]?.id ?? ""
  const room = roomPick ?? freeRoom
  const pick = pool.find((x) => x.id === doctor)
  const waiting = live && (api.state === "loading" || apiRooms.state === "loading")
  const broken = live && (api.state === "error" || apiRooms.state === "error")

  const confirm = async () => {
    if (!pick) return
    if (live) {
      setBusy(true)
      setFailed(false)
      const ok = await src.add({ doctor_id: Number(pick.id), role: role as ApiClinicDoctorRole, room: room || null, days: DAY_VALUE[days], hours: HOUR_VALUES[hours] })
      setBusy(false)
      if (!ok) {
        setFailed(true)
        return
      }
    } else {
      const d: ClinicDoctor = {
        initials: pick.initials,
        name: pick.name,
        role: ROLE_TEXT[role],
        days: DAY_TEXT[days],
        hours: SAMPLE_HOURS[hours],
        today: { tone: "neutral", label: { en: "Starts tomorrow", ar: "يبدأ بكرة" } },
        month: 0,
        rating: "—",
      }
      updateClinic(c.key, (x) => ({ doctors: [...x.doctors, d], doctorCount: x.doctors.length + 1 }))
    }
    onOpenChange(false)
    toast.success(t("toast"), { description: t("toastText", { name: b(pick.name) }) })
  }
  const name = b(c.name)
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { clinic: locale === "ar" ? arFor(name) : name })}
      description={t("text")}
      icon="people"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={confirm} disabled={!pick || busy || waiting || broken}>
          {t("confirm")}
        </Button>
      }
    >
      {waiting ? (
        <Skeleton className="h-28 w-full rounded-xl" />
      ) : broken ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (api.state === "error") api.reload()
              if (apiRooms.state === "error") apiRooms.reload()
            }}
          >
            {tc("tryAgain")}
          </Button>
        </div>
      ) : pool.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noneLeft")}</p>
      ) : (
        <>
          <Field label={t("doctor")} required>
            {(p) => (
              <Select value={doctor} onValueChange={setDoctor}>
                <SelectTrigger {...p} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pool.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {b(x.name)}
                      {b(x.specialty) ? ` · ${b(x.specialty)}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <div className="grid gap-4 md:grid-cols-2 md:gap-3">
            <Field label={t("role")}>
              {(p) => (
                <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_KEYS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {t(`roles.${r}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("room")}>
              {(p) => (
                <Select value={room || "none"} onValueChange={(v) => setRoom(v === "none" ? "" : v)}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {roomNumbers.map((n) => (
                      <SelectItem key={n} value={n}>
                        {t("roomValue", { n })}
                      </SelectItem>
                    ))}
                    <SelectItem value="none">{t("noRoom")}</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("days")}>
              {(p) => (
                <Select value={days} onValueChange={(v) => setDays(v as typeof days)}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DAYS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {t(`dayOptions.${d}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("hours")}>
              {(p) => (
                <Select value={String(hours)} onValueChange={(v) => setHours(Number(v))}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SAMPLE_HOURS.map((h, i) => (
                      <SelectItem key={h} value={String(i)}>
                        <bdi dir="ltr">{h}</bdi>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {t("failed")}
            </p>
          )}
        </>
      )}
    </ResponsiveDialog>
  )
}

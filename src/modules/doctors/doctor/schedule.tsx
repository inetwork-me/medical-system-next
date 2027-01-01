"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SwitchCard } from "@/modules/clinics/parts"
import { useClinics } from "@/modules/clinics/store"
import { nabdiSwitched } from "@/modules/clinics/nabdi"
import { showNabdiSwitch } from "@/lib/integrations/nabdi"
import { WEEKDAYS, assignmentsOn, type Doctor, type DoctorBooking, type Shift, type Weekday } from "../data"
import { EditHoursDialog } from "../edit-hours"
import { updateDoctor } from "../store"
import { ltr, useDoctorText } from "../text"
import { DoctorPage, useCurrentDoctor } from "./frame"
import { LeaveCard, shiftHours } from "./overview"

/**
 * Doctor page · Schedule: Weekly hours (per day: switch · shift chips · clinic/room · booked; Fri/Sat off), Booking
 * settings and Leave. Wide: hours beside a 360 column (booking settings, leave); tablet: hours, then settings | leave;
 * mobile: stacked. Everything feeds the Appointments slots (../booking.ts).
 */
export function SampleSchedule() {
  const d = useCurrentDoctor()
  return (
    <DoctorPage>
      <div className="@container/sc">
        {/* Equal-height rows: Weekly hours and the right column stretch to the taller one (the Leave card takes the slack). */}
        <div className="grid grid-cols-1 gap-4 @xl/sc:grid-cols-2 @5xl/sc:grid-cols-[minmax(0,1fr)_22.5rem] @5xl/sc:gap-6">
          <WeekHours doctor={d} className="@xl/sc:col-span-2 @5xl/sc:col-span-1" />
          <div className="contents @5xl/sc:flex @5xl/sc:flex-col @5xl/sc:gap-6">
            <BookingSettings doctor={d} />
            <LeaveCard doctor={d} className="@5xl/sc:flex-1" />
          </div>
        </div>
      </div>
    </DoctorPage>
  )
}

/* ================================================================== weekly hours */

const DEFAULT_DAY: Shift[] = [{ from: "08:00", to: "16:00" }]
const totalHours = (week: Record<Weekday, Shift[]>) => WEEKDAYS.reduce((n, w) => n + week[w].reduce((m, s) => m + shiftHours(s), 0), 0)

/**
 * Widget / Doctor Week Hours. Day switches apply at once. Edit hours opens Overlay · Edit hours (design v4.8): shifts
 * per day with Start / End / Location, Applies from, copy Sunday, conflicts, and a new hours version on save.
 */
function WeekHours({ doctor: d, className }: { doctor: Doctor; className?: string }) {
  const t = useTranslations("doctors.hours")
  const { clinicName } = useDoctorText()
  const [editing, setEditing] = React.useState(false)
  const last = React.useRef<Partial<Record<Weekday, Shift[]>>>({})
  const week = d.week

  const toggle = (day: Weekday, on: boolean) => {
    if (!on) last.current[day] = week[day]
    updateDoctor(d.key, { week: { ...week, [day]: on ? (last.current[day]?.length ? last.current[day]! : DEFAULT_DAY) : [] } })
    const name = t(`days.${day}`)
    toast.success(on ? t("dayOn", { day: name }) : t("dayOff", { day: name }), { description: on ? t("dayOnText", { day: name }) : t("dayOffText", { day: name }) })
  }
  // Shifts in other clinics (Assign clinic): read-only chips with the clinic's name; edited from Works in, not here.
  const extraChips = (day: Weekday) =>
    assignmentsOn(d, day).map((a) => <OtherClinicChip key={`${a.clinic}-${a.from}`} from={a.from} to={a.to} clinic={clinicName(a.clinic)} />)

  return (
    <WeekHoursView
      week={week}
      booked={d.booked}
      clinic={clinicName(d.clinic)}
      room={d.room}
      extra={extraChips}
      hasExtra={(day) => assignmentsOn(d, day).length > 0}
      onToggle={toggle}
      onEdit={() => setEditing(true)}
      className={className}
    >
      {editing && <EditHoursDialog doctor={d} onOpenChange={(o) => !o && setEditing(false)} />}
    </WeekHoursView>
  )
}

/** A shift in another clinic, drawn dashed beside the day's own shifts. */
export function OtherClinicChip({ from, to, clinic }: { from: string; to: string; clinic: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-dashed bg-card px-2.5 text-xs font-medium tabular-nums">
      <Icon name="hospital" size={14} className="text-muted-foreground" />
      <bdi dir="ltr">{`${from}–${to}`}</bdi>
      <span className="text-muted-foreground">· {clinic}</span>
    </span>
  )
}

export type WeekHoursViewProps = {
  week: Record<Weekday, Shift[]>
  /** The day saved hours start that are not in the week yet, as shown. */
  coming?: string
  booked: Partial<Record<Weekday, number>>
  /** The clinic's name, as shown. */
  clinic: string
  /** The doctor's own room, for shifts with none. */
  room: string
  /** Chips for shifts in other clinics (sample build only). */
  extra?: (day: Weekday) => React.ReactNode
  hasExtra?: (day: Weekday) => boolean
  onToggle: (day: Weekday, on: boolean) => void
  onEdit: () => void
  /** The user cannot change hours: the switches are off and Edit hours is not shown. */
  readOnly?: boolean
  /** A day whose switch is saving. */
  pending?: Weekday | null
  className?: string
  /** The dialog, drawn inside the card. */
  children?: React.ReactNode
}

/** The weekly hours card, shared by the sample build and the real session. */
export function WeekHoursView({ week, coming, booked: bookedBy, clinic, room, extra, hasExtra, onToggle, onEdit, readOnly, pending, className, children }: WeekHoursViewProps) {
  const t = useTranslations("doctors.hours")
  return (
    <Widget
      title={t("title")}
      description={coming ? `${t("text", { h: totalHours(week) })} · ${ltr(t("coming", { date: coming }))}` : t("text", { h: totalHours(week) })}
      className={cn("gap-2 p-4 md:p-5", className)}
      action={
        readOnly ? null : (
          <Button data-flow="dr-edit-hours" variant="outline" size="sm" className="shrink-0" onClick={onEdit}>
            <Icon name="edit-2" size={16} />
            {t("edit")}
          </Button>
        )
      }
    >
      <ul data-flow="dr-weekly" className="flex flex-col divide-y">
        {WEEKDAYS.map((day) => {
          const shifts = week[day]
          const open = shifts.length > 0
          const label = t(`days.${day}`)
          const tele = shifts.some((s) => s.telehealth)
          const n = bookedBy[day] ?? 0
          const booked = open && n > 0 && <span className="text-xs text-muted-foreground tabular-nums">{t("booked", { n })}</span>
          return (
            <li key={day} className="flex flex-col gap-2 py-3 @lg/widget:flex-row @lg/widget:items-center @lg/widget:gap-3">
              <div className="flex items-center gap-2.5 @lg/widget:w-37.5 @lg/widget:shrink-0">
                <Switch checked={open} disabled={readOnly || pending === day} onCheckedChange={(v) => onToggle(day, v)} aria-label={t("dayToggle", { day: label })} />
                <span className={cn("flex-1 text-sm font-medium", !open && "text-muted-foreground")}>{label}</span>
                <span className="@lg/widget:hidden">{booked}</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {open ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {shifts.map((s) => {
                        const range = `${s.from}–${s.to}`
                        return (
                          <span key={range} className="inline-flex h-7 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium tabular-nums">
                            <Icon name="clock" size={14} className="text-muted-foreground" />
                            <bdi dir="ltr">{range}</bdi>
                          </span>
                        )
                      })}
                      {extra?.(day)}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {ltr(t("where", { clinic, room: shifts.find((s) => !s.telehealth)?.room ?? room }))}
                      {tele && t("plusTele")}
                    </span>
                  </>
                ) : hasExtra?.(day) ? (
                  <div className="flex flex-wrap items-center gap-1.5">{extra?.(day)}</div>
                ) : (
                  <span className="text-sm text-muted-foreground">{t("off")}</span>
                )}
              </div>
              <div className="hidden w-27.5 shrink-0 text-end @lg/widget:block">{booked}</div>
            </li>
          )
        })}
      </ul>
      {children}
    </Widget>
  )
}

/* ================================================================== booking settings */

export const VISIT = [10, 15, 20, 25, 30, 40, 45, 60]
export const MAX = [12, 16, 20, 24, 28, 32, 40]

/** Widget / Doctor Booking Settings: visit length · max per day; online booking, new patients, telehealth visits. Applies at once. */
function BookingSettings({ doctor: d, className }: { doctor: Doctor; className?: string }) {
  const clinic = useClinics().find((c) => c.key === d.clinic)
  const set = (patch: Partial<DoctorBooking>) => updateDoctor(d.key, (x) => ({ booking: { ...x.booking, ...patch } }))
  return (
    <BookingSettingsView
      female={d.female}
      booking={d.booking}
      rule={clinic?.rules.slotMin ?? 15}
      teleDays={WEEKDAYS.filter((w) => d.week[w].some((s) => s.telehealth))}
      onChange={set}
      nabdi={{ clinicOn: clinic?.rules.nabdi ?? false, onChange: (v) => nabdiSwitched({ kind: "doctor", id: d.key }, d.name, v) }}
      className={className}
    />
  )
}

export type BookingSettingsViewProps = {
  female: boolean
  /** `maxPerDay` is null while no maximum is saved (none is enforced): the select shows its empty state. */
  booking: Omit<DoctorBooking, "maxPerDay"> & { maxPerDay: number | null }
  /** The clinic's visit length, shown on the "clinic rule" choice. */
  rule: number
  teleDays: Weekday[]
  onChange: (patch: Partial<DoctorBooking>) => void
  /** v13.6: Nabdi works clinic first. Left out on the real session: the row shows switched off, "Third-party service, not connected yet". */
  nabdi?: { clinicOn: boolean; onChange: (on: boolean) => void }
  readOnly?: boolean
  /** A refusal to show under the cards (the clinic's booking rules, D91). */
  notice?: React.ReactNode
  /** The real session: online booking is not connected, so the switch shows off, is disabled and says so (D49). */
  onlineOff?: boolean
  className?: string
}

/** The booking settings card, shared by the sample build and the real session. */
export function BookingSettingsView({ female, booking: bk, rule, teleDays, onChange: set, nabdi, readOnly, notice, onlineOff, className }: BookingSettingsViewProps) {
  const t = useTranslations("doctors.bookingSettings")
  const ta = useTranslations("common.availability")
  const { dates, locale } = useDoctorText()
  const sun = (w: Weekday) => `2026-11-${String(15 + WEEKDAYS.indexOf(w)).padStart(2, "0")}`
  const teleLabel = teleDays.map((w) => dates.weekdayShort(sun(w))).join(locale === "ar" ? " و" : " and ")
  const select = (label: string, value: string, set: (v: string) => void, items: { value: string; label: string }[]) => (
    <Field label={label}>
      {(p) => (
        <Select value={value} onValueChange={set} disabled={readOnly}>
          <SelectTrigger {...p} className="w-full">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {items.map((it) => (
              <SelectItem key={it.value} value={it.value}>
                {it.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
  const withCurrent = (list: number[], now: number | null) => (now === null || list.includes(now) ? list : [...list, now].sort((a, z) => a - z))
  return (
    <Widget title={t("title")} description={t("text")} className={cn("gap-4 p-4 md:p-5", className)}>
      <div className="grid grid-cols-2 gap-3">
        {select(t("visit"), bk.visitMin === null ? "clinic" : String(bk.visitMin), (v) => set({ visitMin: v === "clinic" ? null : Number(v) }), [
          { value: "clinic", label: t("clinicRule", { n: rule }) },
          ...withCurrent(VISIT, bk.visitMin).map((n) => ({ value: String(n), label: t("minutes", { n }) })),
        ])}
        {select(t("max"), bk.maxPerDay === null ? "" : String(bk.maxPerDay), (v) => set({ maxPerDay: Number(v) }), withCurrent(MAX, bk.maxPerDay).map((n) => ({ value: String(n), label: t("patients", { n }) })))}
      </div>
      <SwitchCard label={t("online")} hint={onlineOff ? `${t("onlineText")} · ${ta("notAvailable")}` : t("onlineText")} checked={!onlineOff && bk.online} onCheckedChange={(v) => set({ online: v })} disabled={readOnly || onlineOff} />
      {showNabdiSwitch() && (
        <SwitchCard
          label={t("nabdi")}
          hint={!nabdi ? ta("thirdParty") : nabdi.clinicOn ? t(female ? "nabdiTextF" : "nabdiText") : t("nabdiClinicOff")}
          checked={!!nabdi && nabdi.clinicOn && bk.nabdi}
          disabled={readOnly || !nabdi || !nabdi.clinicOn}
          onCheckedChange={(v) => {
            set({ nabdi: v })
            nabdi?.onChange(v)
          }}
        />
      )}
      <SwitchCard label={t(female ? "acceptsNewF" : "acceptsNew")} checked={bk.acceptsNew} onCheckedChange={(v) => set({ acceptsNew: v })} disabled={readOnly} />
      <SwitchCard
        label={t("telehealth")}
        hint={teleDays.length ? t("teleText", { days: teleLabel }) : t("teleNone")}
        checked={bk.telehealth}
        onCheckedChange={(v) => set({ telehealth: v })}
        disabled={readOnly}
      />
      {notice}
    </Widget>
  )
}

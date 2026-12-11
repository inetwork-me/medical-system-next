"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, assignDoctor, type ApiAssignRole, type ApiDoctorOverview, type ApiOverviewWeekday } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ASSIGN_ROLES } from "../data"
import { startOn } from "../assign-dialog"
import { ltr, useDoctorText } from "../text"

const WORKDAYS: ApiOverviewWeekday[] = ["sun", "mon", "tue", "wed", "thu"]
const HOURS = ["08:00–12:00", "13:00–16:00", "16:00–20:00", "20:00–22:00"]
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const split = (range: string) => range.split("–") as [string, string]
const overlaps = (a: [string, string], b: [string, string]) => minutes(a[0]) < minutes(b[1]) && minutes(b[0]) < minutes(a[1])

/**
 * Overlay · Assign clinic on the real session (Works in → Assign): the clinics and their rooms come from the overview, the clash is
 * shown as the screen always did (the doctor's own hours and the clinics already assigned that day), and the API checks it again and
 * saves the weekly shift, bookable from the first such day a week away.
 */
export function AssignClinicLive({ data, refresh, onOpenChange }: { data: ApiDoctorOverview; refresh: () => Promise<void>; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("doctors.assign")
  const { b, dates } = useDoctorText()
  const d = data.doctor
  const clinics = data.assignable_clinics
  const [clinicId, setClinicId] = React.useState(() => String(clinics[0]?.id ?? ""))
  const clinic = clinics.find((c) => String(c.id) === clinicId)
  const [role, setRole] = React.useState<ApiAssignRole>("visiting")
  const [room, setRoom] = React.useState(() => clinics[0]?.rooms.at(-1) ?? "")
  const own = (day: ApiOverviewWeekday): [string, string][] => (data.works_in.shifts[day] ?? []).map((s) => [s.from, s.to])
  const assigned = (day: ApiOverviewWeekday) => data.works_in.assignments.filter((a) => a.day === day)
  const busy = (day: ApiOverviewWeekday) => [...own(day), ...assigned(day).map((a) => [a.from, a.to] as [string, string])]
  // Default day: the lightest working day, then the first hours that are free.
  const [day, setDay] = React.useState<ApiOverviewWeekday>(() => [...WORKDAYS].reverse().sort((a, z) => busyMinutes(own(a)) - busyMinutes(own(z)))[0] ?? "thu")
  const [hours, setHours] = React.useState(() => HOURS.find((h) => !busy(day).some((x) => overlaps(split(h), x))) ?? HOURS[1])
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)

  const range = split(hours)
  const clashOwn = own(day).some((s) => overlaps(range, s))
  const clashAssigned = assigned(day).find((a) => overlaps(range, [a.from, a.to]))
  const clash = clashOwn || !!clashAssigned
  const main = d.clinic ? b({ en: d.clinic.name_en, ar: d.clinic.name_ar }) : ""
  const female = String(d.female)
  const note = clinics.length === 0
    ? t("noClinics")
    : clashAssigned
      ? t("taken", { clinic: b({ en: clashAssigned.clinic.name_en, ar: clashAssigned.clinic.name_ar }) })
      : clashOwn
        ? t("clash", { day, hours, female, clinic: main })
        : t("free", { day, hours, female, clinic: main })
  const warn = clash || clinics.length === 0

  const pickClinic = (v: string) => {
    setClinicId(v)
    setRoom(clinics.find((x) => String(x.id) === v)?.rooms.at(-1) ?? "")
  }
  const assign = async () => {
    if (clash || !clinic || saving) return
    setSaving(true)
    setFailed(false)
    try {
      await assignDoctor(d.id, { clinic_id: clinic.id, role, room: room || null, day, from: range[0], to: range[1] })
      await refresh()
      onOpenChange(false)
      const start = startOn(day, data.week.today)
      toast.success(t("toast", { clinic: b({ en: clinic.name_en, ar: clinic.name_ar }) }), { description: ltr(t("toastText", { day, date: dates.dayMonth(start), female })) })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return
      setFailed(true)
      setSaving(false)
    }
  }

  const pick = (label: string, value: string, set: (v: string) => void, items: { value: string; label: string }[], opts: { required?: boolean; wide?: boolean } = {}) => (
    <Field label={label} required={opts.required} className={cn(opts.wide && "sm:col-span-2")}>
      {(p) => (
        <Select value={value || undefined} onValueChange={set}>
          <SelectTrigger {...p} className="w-full">
            <SelectValue />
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

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="hospital"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void assign()} disabled={clash || !clinic || saving}>
          {t("confirm")}
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {pick(t("clinic"), clinicId, pickClinic, clinics.map((x) => ({ value: String(x.id), label: b({ en: x.name_en, ar: x.name_ar }) })), { required: true, wide: true })}
        {pick(t("role"), role, (v) => setRole(v as ApiAssignRole), ASSIGN_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`, { grade: d.grade }) })))}
        {pick(t("room"), room, setRoom, (clinic?.rooms ?? []).map((r) => ({ value: r, label: b({ en: `Room ${r}`, ar: `غرفة ${r}` }) })))}
        {pick(t("days"), day, (v) => setDay(v as ApiOverviewWeekday), WORKDAYS.map((w) => ({ value: w, label: t("day", { day: w }) })))}
        <Field label={t("hours")}>
          {(p) => (
            <Select value={hours} onValueChange={setHours}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOURS.map((h) => (
                  <SelectItem key={h} value={h}>
                    <bdi dir="ltr" className="tabular-nums">
                      {h}
                    </bdi>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <p
        role={warn ? "alert" : undefined}
        className={cn("flex items-start gap-2.5 rounded-lg p-3 text-xs tabular-nums", warn ? "bg-warning-soft text-warning-soft-foreground" : "bg-info-soft text-info-soft-foreground")}
      >
        <Icon name={warn ? "warning-2" : "info-circle"} size={16} className="mt-px shrink-0" />
        <span>{ltr(note)}</span>
      </p>
      {failed && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={16} className="mt-px shrink-0" />
          <span>
            {t("failed")}. {t("failedText")}
          </span>
        </p>
      )}
    </ResponsiveDialog>
  )
}

const busyMinutes = (ranges: [string, string][]) => ranges.reduce((n, r) => n + minutes(r[1]) - minutes(r[0]), 0)

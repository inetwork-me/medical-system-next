"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { Icon } from "@/components/ds/icon"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { shiftRange } from "../booking"
import { showNabdiSwitch } from "@/lib/integrations/nabdi"
import { nabdiSwitched } from "../nabdi"
import { WEEKDAYS, type BookingRules, type Closure, type Weekday } from "../data"
import { SwitchCard } from "../parts"
import { useClinicText } from "../text"
import { ClinicPage, useCurrentClinic, useMarkHoursDone } from "./frame"
import { useSchedule, type ScheduleSource } from "./schedule-source"

/**
 * Clinic page · Schedule: Opening hours (per day: switch · shift chips · Add shift; Copy to all days), Booking rules
 * and Closures & holidays. Wide: hours beside a 360 column (rules, closures); tablet: hours, then rules | closures;
 * mobile: stacked. Every change applies at once and feeds the Appointments slots (see ../booking.ts).
 */
export function ClinicSchedule() {
  const c = useCurrentClinic()
  const src = useSchedule(c, useMarkHoursDone())
  const t = useTranslations("clinics.schedule")
  const tc = useTranslations("common.actions")
  return (
    <ClinicPage>
      {src.state === "loading" ? (
        <div className="grid gap-4" role="status" aria-label={t("loading")}>
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : src.state === "error" ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-10"
            actions={
              <Button variant="outline" size="sm" onClick={src.reload}>
                {tc("tryAgain")}
              </Button>
            }
          />
        </div>
      ) : (
        <div className="@container/sc">
          {/* Wide: Opening hours and Booking rules share the first row (equal height), Closures sits under Booking rules. */}
          <div className="grid grid-cols-1 gap-4 @xl/sc:grid-cols-2 @5xl/sc:grid-cols-[minmax(0,1fr)_22.5rem] @5xl/sc:gap-6">
            <Hours src={src} className="@xl/sc:col-span-2 @5xl/sc:col-span-1" />
            <Rules src={src} />
            <Closures src={src} className="@5xl/sc:col-start-2 @5xl/sc:self-start" />
          </div>
        </div>
      )}
    </ClinicPage>
  )
}

/** A change that the API refused: the control is already back at its saved value. */
function useSaveFailed() {
  const t = useTranslations("clinics.schedule")
  return React.useCallback((retry: () => void) => toast.error(t("saveFailed"), { description: t("saveFailedText"), retry }), [t])
}

/* ================================================================== opening hours */

const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
const TIMES = Array.from({ length: 36 }, (_, i) => 6 * 60 + i * 30) // 06:00 → 23:30
const DEFAULT_SHIFTS = ["08:00–14:00", "16:00–22:00"]

function Hours({ src, className }: { src: ScheduleSource; className?: string }) {
  const t = useTranslations("clinics.hours")
  const failed = useSaveFailed()
  const edit = src.canEdit
  const setDay = async (day: Weekday, shifts: string[]) => {
    if (!(await src.setDay(day, shifts))) failed(() => void setDay(day, shifts))
  }
  const copyAll = async () => {
    const source = await src.copyAll()
    if (source === false) failed(() => void copyAll())
    else if (source) toast.success(t("copied"), { description: t("copiedText", { day: t(`days.${source}`) }) })
  }
  return (
    <Widget
      title={t("title")}
      description={t("text")}
      className={cn("gap-2 p-4 md:p-5", className)}
      action={
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => void copyAll()} disabled={!edit}>
          <Icon name="copy" size={16} />
          {t("copy")}
        </Button>
      }
    >
      <ul className="flex flex-col divide-y">
        {WEEKDAYS.map((day) => {
          const shifts = src.hours[day]
          const open = shifts.length > 0
          const label = t(`days.${day}`)
          return (
            <li key={day} className="flex flex-col gap-3 py-3 @lg/widget:flex-row @lg/widget:items-center">
              <div className="flex items-center gap-2.5 @lg/widget:w-42.5 @lg/widget:shrink-0">
                <Switch checked={open} onCheckedChange={(v) => void setDay(day, v ? DEFAULT_SHIFTS : [])} disabled={!edit} aria-label={t("dayToggle", { day: label })} />
                <span className={cn("text-sm font-medium", !open && "text-muted-foreground")}>{label}</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                {open ? (
                  <>
                    {shifts.map((s) => (
                      <span key={s} className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-card ps-2.5 pe-1 text-xs font-medium tabular-nums">
                        <Icon name="clock" size={14} className="text-muted-foreground" />
                        <bdi dir="ltr">{s}</bdi>
                        {edit ? (
                        <button
                          type="button"
                          onClick={() => void setDay(day, shifts.filter((x) => x !== s))}
                          aria-label={t("removeShift", { shift: s })}
                          className="flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          <Icon name="close-circle" size={14} />
                        </button>
                        ) : (
                          <span className="w-1" />
                        )}
                      </span>
                    ))}
                    {edit && <AddShift shifts={shifts} onAdd={(s) => void setDay(day, [...shifts, s])} />}
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">{t("closed")}</span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </Widget>
  )
}

/** Add shift: small popover with From / To (30-min steps); overlapping shifts are refused. */
function AddShift({ shifts, onAdd }: { shifts: string[]; onAdd: (s: string) => void }) {
  const t = useTranslations("clinics.hours")
  const [open, setOpen] = React.useState(false)
  const defaults = () => {
    const last = shifts.length ? Math.max(...shifts.map((s) => shiftRange(s)[1])) : 7 * 60
    return [Math.min(last + 60, 21 * 60), Math.min(last + 4 * 60, 23 * 60 + 30)] as const
  }
  const [from, setFrom] = React.useState(() => defaults()[0])
  const [to, setTo] = React.useState(() => defaults()[1])
  const overlap = shifts.some((s) => {
    const [a, b] = shiftRange(s)
    return from < b && to > a
  })
  const add = () => {
    if (to <= from || overlap) return
    onAdd(`${fmt(from)}–${fmt(to)}`)
    setOpen(false)
  }
  const select = (value: number, set: (n: number) => void, label: string, min = 0) => (
    <Field label={label}>
      {(p) => (
        <Select value={String(value)} onValueChange={(v) => set(Number(v))}>
          <SelectTrigger {...p} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TIMES.filter((m) => m > min || min === 0).map((m) => (
              <SelectItem key={m} value={String(m)}>
                <bdi dir="ltr">{fmt(m)}</bdi>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          const [a, z] = defaults()
          setFrom(a)
          setTo(z)
        }
        setOpen(o)
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Icon name="add" size={16} />
          {t("addShift")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-3 shadow-md">
        <div className="grid grid-cols-2 gap-2">
          {select(from, setFrom, t("from"))}
          {select(to, setTo, t("to"), from)}
        </div>
        {overlap && <p className="text-xs text-destructive">{t("overlap")}</p>}
        <Button size="sm" onClick={add} disabled={to <= from || overlap}>
          {t("add")}
        </Button>
      </PopoverContent>
    </Popover>
  )
}

/* ================================================================== booking rules */

const VISIT = [10, 15, 20, 25, 30, 40, 45, 60]
const GAP = [0, 5, 10, 15]
const AHEAD = [7, 14, 30, 60, 90]

function Rules({ src, className }: { src: ScheduleSource; className?: string }) {
  const t = useTranslations("clinics.rules")
  const ta = useTranslations("common.availability")
  const failed = useSaveFailed()
  const set = async (patch: Partial<BookingRules>) => {
    if (!(await src.setRules(patch))) failed(() => void set(patch))
  }
  const c = useCurrentClinic()
  const r = src.rules
  const pick = (label: string, value: number, options: number[], text: (n: number) => string, key: keyof BookingRules) => (
    <Field label={label}>
      {(p) => (
        <Select value={String(value)} onValueChange={(v) => void set({ [key]: Number(v) })} disabled={!src.canEdit}>
          <SelectTrigger {...p} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(options.includes(value) ? options : [...options, value].sort((a, b) => a - b)).map((n) => (
              <SelectItem key={n} value={String(n)}>
                {text(n)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
  return (
    <Widget title={t("title")} description={t("text")} className={cn("gap-4 p-4 md:p-5", className)}>
      <div className="grid grid-cols-2 gap-3">
        {pick(t("visit"), r.slotMin, VISIT, (n) => t("minutes", { n }), "slotMin")}
        {pick(t("gap"), r.gapMin, GAP, (n) => t("minutes", { n }), "gapMin")}
      </div>
      {pick(t("ahead"), r.maxDaysAhead, AHEAD, (n) => t("aheadValue", { n }), "maxDaysAhead")}
      {/* On the real session online booking is not connected yet: the switch shows off whatever is saved, and cannot be changed (D49, D562). */}
      <SwitchCard label={t("online")} hint={src.live ? `${t("onlineText")} · ${ta("thirdParty")}` : t("onlineText")} checked={!src.live && r.online} onCheckedChange={(v) => void set({ online: v })} disabled={src.live || !src.canEdit} />
      {showNabdiSwitch() && (
        // v15.2: only a clinic with a Nabdi specialty can be listed on Nabdi (Orthopedics: off and disabled, with the hint).
        // On the real session the switch stays visible and switched off: Nabdi is a third-party service, not connected yet (D107).
        <SwitchCard
          label={t("nabdi")}
          hint={src.live ? `${t("nabdiText")} · ${ta("thirdParty")}` : c.specialtyCode ? t("nabdiText") : t("nabdiNeedsSpecialty")}
          checked={!src.live && r.nabdi && !!c.specialtyCode}
          disabled={src.live || !c.specialtyCode || !src.canEdit}
          onCheckedChange={(v) => {
            void set({ nabdi: v })
            nabdiSwitched({ kind: "clinic", id: c.key }, c.name, v, c.specialtyCode)
          }}
        />
      )}
      <SwitchCard
        label={t("walkIns")}
        hint={r.walkIns ? t("walkInsText", { n: r.walkInsPerHour }) : t("walkInsOff")}
        checked={r.walkIns}
        onCheckedChange={(v) => void set({ walkIns: v })}
        disabled={!src.canEdit}
      />
    </Widget>
  )
}

/* ================================================================== closures */

function Closures({ src, className }: { src: ScheduleSource; className?: string }) {
  const t = useTranslations("clinics.closures")
  const { b, dates } = useClinicText()
  const [adding, setAdding] = React.useState(false)
  const list = src.closures
  return (
    <Widget
      title={t("title")}
      description={t("text")}
      className={cn("gap-2 p-4 md:p-5", className)}
      action={
        src.canEdit ? (
          <Button variant="ghost" size="sm" className="-me-2 shrink-0" onClick={() => setAdding(true)}>
            <Icon name="add" size={16} />
            {t("add")}
          </Button>
        ) : undefined
      }
    >
      {list.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {list.map((x) => (
            <li key={x.date} className="flex items-center gap-3 py-2.5">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium tabular-nums">{dates.short(x.date)}</span>
                <span className="text-xs text-muted-foreground">{b(x.reason)}</span>
              </div>
              <StatusBadge tone={x.kind === "halfDay" ? "info" : "neutral"}>{x.kind === "halfDay" ? t("halfDay") : t("holiday")}</StatusBadge>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddClosureDialog src={src} onOpenChange={setAdding} />}
    </Widget>
  )
}

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Add closure (not in the design; built on the DS dialog): date · reason · whole / half day. */
function AddClosureDialog({ src, onOpenChange }: { src: ScheduleSource; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("clinics.closures")
  const { dates } = useClinicText()
  const [date, setDate] = React.useState<Date | undefined>()
  const [reason, setReason] = React.useState("")
  const [kind, setKind] = React.useState<Closure["kind"]>("holiday")
  const failed = useSaveFailed()
  const [tried, setTried] = React.useState(false)
  const [taken, setTaken] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const iso = date ? isoOf(date) : ""
  const exists = !!iso && (src.closures.some((x) => x.date === iso) || taken === iso)
  const error = tried && !date ? t("required") : exists ? t("exists") : undefined
  const confirm = async () => {
    setTried(true)
    if (!date || exists || busy) return
    const text = reason.trim() || (kind === "halfDay" ? t("halfDay") : t("holiday"))
    setBusy(true)
    const res = await src.addClosure({ date: iso, reason: { en: text, ar: text }, kind })
    setBusy(false)
    if (res === "exists") return setTaken(iso)
    if (res === "failed") return failed(() => void confirm())
    onOpenChange(false)
    toast.success(t("toast"), { description: t("toastText", { date: dates.short(iso) }) })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("dialogTitle")}
      description={t("dialogText")}
      icon="calendar-2"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={busy}>
          {t("confirm")}
        </Button>
      }
    >
      <Field label={t("date")} required error={error}>
        {(p) => <DatePicker {...p} value={date} onChange={setDate} placeholder="dd/mm/yyyy" />}
      </Field>
      <Field label={t("reason")}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} />
      </Field>
      <Field label={t("type")}>
        {() => (
          <RadioGroup value={kind} onValueChange={(v) => setKind(v as Closure["kind"])} className="gap-2" aria-label={t("type")}>
            <RadioOption value="holiday" title={t("full")} />
            <RadioOption value="halfDay" title={t("half")} />
          </RadioGroup>
        )}
      </Field>
    </ResponsiveDialog>
  )
}

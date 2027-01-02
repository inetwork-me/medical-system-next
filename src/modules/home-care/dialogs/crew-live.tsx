"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { pickHomecareCrew, setHomecareCrew, setHomecareCrewLicence, ApiError, type ApiHomecareCrewPick, type ApiHomecareCrewRole, type ApiHomecareLicence, type ApiHomecareUnit } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { HcNotice, Initials, Latin, ltrRun } from "../parts"
import { dayOf, fieldDay, hhmm, initials, isoDay, useHcLive, validTime } from "../live-text"
import { TimeInput } from "./time-input"

/** How far ahead a shift can be set. */
const DAYS_AHEAD = 60
const MAX_CREW = 6
/** Who may do what on the ambulance, and the licence each job needs. */
const JOBS: Record<ApiHomecareCrewRole, ApiHomecareCrewRole[]> = { nurse: ["nurse"], paramedic: ["paramedic", "driver"], driver: ["driver"] }
const LICENCE: Record<ApiHomecareCrewRole, ApiHomecareLicence> = { nurse: "scfhs", paramedic: "scfhs", driver: "driving" }

type Member = { doctor_id: number; name_en: string; name_ar: string | null; role: ApiHomecareCrewRole; lead: boolean }

/** The hours and the crew of one day. Each person needs the licence of the job until the end of the shift; one that is missing or ended is entered here. */
export function CrewLive({ unit, onOpenChange, onSaved }: { unit: ApiHomecareUnit; onOpenChange: (open: boolean) => void; onSaved: (unit: ApiHomecareUnit) => void }) {
  const { t, tl, d, name, refusal } = useHcLive()
  const tc = useTranslations("common.actions")
  const today = dayOf(new Date())
  const shift = unit.shift
  const [day, setDay] = React.useState<Date | undefined>(() => fieldDay(shift && shift.date > today ? shift.date : today))
  const [starts, setStarts] = React.useState(shift ? hhmm(shift.starts_at) : "")
  const [ends, setEnds] = React.useState(shift ? hhmm(shift.ends_at) : "")
  const [crew, setCrew] = React.useState<Member[]>(shift?.crew ?? [])
  const [search, setSearch] = React.useState("")
  const [picks, setPicks] = React.useState<ApiHomecareCrewPick[]>([])
  const [paging, setPaging] = React.useState({ page: 1, last: 1 })
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [tick, setTick] = React.useState(0)
  /** The person whose licence is being entered, and for which job. */
  const [licence, setLicence] = React.useState<{ person: ApiHomecareCrewPick; role: ApiHomecareCrewRole } | null>(null)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)

  const date = day ? isoDay(day) : null
  const hoursOk = date !== null && validTime(starts) && validTime(ends) && starts !== ends
  const complete = crew.some((c) => c.role === "driver") && crew.some((c) => c.role !== "driver")

  React.useEffect(() => {
    if (!hoursOk || !date) return
    const c = new AbortController()
    const timer = window.setTimeout(
      () => {
        setPhase("loading")
        pickHomecareCrew(unit.id, { date, starts, ends }, search, 1, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setPicks(res.data)
            setPaging({ page: 1, last: res.meta.last_page })
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      search ? 100 : 0
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [unit.id, hoursOk, date, starts, ends, search, tick])

  const more = () => {
    if (!date) return
    const asked = search
    pickHomecareCrew(unit.id, { date, starts, ends }, search, paging.page + 1).then(
      (res) => {
        if (asked !== search) return
        setPicks((old) => [...old, ...res.data.filter((r) => !old.some((x) => x.doctor_id === r.doctor_id))])
        setPaging({ page: res.meta.page, last: res.meta.last_page })
      },
      () => setPhase("error")
    )
  }

  // The shift can end on the next day: the licence has to be good until then.
  const lastDay = date && ends <= starts ? isoDay(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + 1)) : date
  const licenceOf = (p: ApiHomecareCrewPick, role: ApiHomecareCrewRole) => p.licences.find((x) => x.type === LICENCE[role])
  const good = (p: ApiHomecareCrewPick, role: ApiHomecareCrewRole) => {
    const l = licenceOf(p, role)
    return !!l && lastDay !== null && l.expires >= lastDay
  }
  const pick = (p: ApiHomecareCrewPick, role: ApiHomecareCrewRole) => {
    if (!good(p, role)) return setLicence({ person: p, role })
    setLicence(null)
    setCrew((old) => [...old, { doctor_id: p.doctor_id, name_en: p.name_en, name_ar: p.name_ar, role, lead: role !== "driver" && !old.some((c) => c.lead) }])
  }

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!hoursOk || !date || !complete) return
    setBusy(true)
    try {
      const { data } = await setHomecareCrew(unit.id, { date, starts, ends }, crew.map((c) => ({ doctor_id: c.doctor_id, role: c.role, lead: c.lead })))
      onSaved(data)
      onOpenChange(false)
      toast.success(tl("crewDone", { unit: ltrRun(data.number), date: d.dayMonth(date) }))
    } catch (e) {
      setBusy(false)
      setFailed(refusal(e) ?? tl("saveFailedText"))
      setTick((n) => n + 1)
    }
  }

  const free = picks.filter((p) => !crew.some((c) => c.doctor_id === p.doctor_id))
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={<>{tl("crewTitle")} · <Latin>{unit.number}</Latin></>}
      icon="people"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} loading={busy}>
          {tl("save")}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={tl("day")} required error={tried && !day ? tl("dayBad") : undefined}>
          {(p) => <DatePicker {...p} value={day} onChange={setDay} min={fieldDay(today)} max={new Date(fieldDay(today).getTime() + DAYS_AHEAD * 86_400_000)} eitherCalendar placeholder="dd/mm/yyyy" />}
        </Field>
        <Field label={tl("starts")} required error={tried && !validTime(starts) ? tl("timeBad") : undefined}>
          <TimeInput value={starts} onChange={setStarts} />
        </Field>
        <Field label={tl("ends")} required error={tried && (!validTime(ends) || ends === starts) ? tl("timeBad") : undefined} helper={hoursOk && ends < starts ? tl("nextDay") : undefined}>
          <TimeInput value={ends} onChange={setEnds} />
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium">{t("ambulances.crew")}</span>
        {crew.length === 0 && <span className="text-xs text-muted-foreground">{tl("noCrewSet")}</span>}
        {crew.map((c) => (
          <div key={c.doctor_id} className="flex items-center gap-2 rounded-lg border p-2">
            <Initials text={initials(name(c))} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{name(c)}</span>
              <span className="text-xs text-muted-foreground">
                {tl(`job.${c.role}`)}
                {c.lead && ` · ${t("crew.lead")}`}
              </span>
            </span>
            {!c.lead && (
              <Button variant="ghost" size="sm" onClick={() => setCrew((old) => old.map((x) => ({ ...x, lead: x.doctor_id === c.doctor_id })))}>
                {tl("makeLead")}
              </Button>
            )}
            <Button variant="ghost" size="icon-sm" aria-label={tl("remove", { name: name(c) })} onClick={() => setCrew((old) => old.filter((x) => x.doctor_id !== c.doctor_id))}>
              <Icon name="close" size={16} />
            </Button>
          </div>
        ))}
        {tried && !complete && <p className="text-xs text-destructive">{tl("refused.incomplete")}</p>}
      </div>

      {hoursOk && crew.length < MAX_CREW && (
        <div className="flex flex-col gap-2">
          <Input type="search" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} placeholder={tl("crewSearch")} aria-label={tl("crewSearch")} startIcon={<Icon name="search-normal-1" size={16} />} />
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {phase === "loading" && picks.length === 0 && <Skeleton className="h-24 w-full" />}
            {phase === "error" && (
              <span className="flex items-center gap-2 text-xs text-destructive">
                {tl("loadFailed")}
                <Button variant="outline" size="sm" onClick={() => setTick((n) => n + 1)}>
                  {tc("tryAgain")}
                </Button>
              </span>
            )}
            {phase === "ready" && free.length === 0 && paging.page >= paging.last && <span className="py-2 text-xs text-muted-foreground">{tl("crewNone")}</span>}
            {free.map((p) => (
              <div key={p.doctor_id} className="flex flex-col gap-2 rounded-lg p-2 hover:bg-muted/50">
                <div className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm">{name(p)}</span>
                    <span className="text-xs text-muted-foreground">
                      {tl(`job.${p.staff_role}`)}
                      {p.busy_on && ` · ${tl("busyOn", { unit: ltrRun(p.busy_on) })}`}
                    </span>
                    {!p.busy_on &&
                      p.licences
                        .filter((l) => lastDay !== null && l.expires < lastDay)
                        .map((l) => (
                          <span key={l.type} className="text-xs text-destructive">
                            {t("ambulances.licenceEnded", { name: name(p), date: d.short(l.expires) })}
                          </span>
                        ))}
                  </span>
                  {JOBS[p.staff_role].map((role) => (
                    <Button key={role} variant="outline" size="sm" disabled={p.busy_on !== null} onClick={() => pick(p, role)} aria-label={tl("addAs", { name: name(p), job: tl(`job.${role}`) })}>
                      <Icon name="add" size={16} />
                      {tl(`job.${role}`)}
                    </Button>
                  ))}
                </div>
                {licence?.person.doctor_id === p.doctor_id && (
                  <LicenceForm
                    key={licence.role}
                    person={p}
                    type={LICENCE[licence.role]}
                    ended={licenceOf(p, licence.role)?.expires ?? null}
                    from={lastDay ?? today}
                    onCancel={() => setLicence(null)}
                    onSaved={() => {
                      setLicence(null)
                      setTick((n) => n + 1)
                    }}
                  />
                )}
              </div>
            ))}
            {phase === "ready" && paging.page < paging.last && (
              <Button variant="ghost" size="sm" className="self-center" onClick={more}>
                {tl("showMore")}
              </Button>
            )}
          </div>
        </div>
      )}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

/** Nurses, paramedics and drivers have no page of their own for a licence, so the missing or ended one is entered here. */
function LicenceForm({ person, type, ended, from, onCancel, onSaved }: { person: ApiHomecareCrewPick; type: ApiHomecareLicence; ended: string | null; from: string; onCancel: () => void; onSaved: () => void }) {
  const { t, tl, d, name } = useHcLive()
  const [number, setNumber] = React.useState("")
  const [expires, setExpires] = React.useState<Date | undefined>()
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<"number" | "other" | null>(null)
  const ok = /^[A-Za-z0-9-]+$/.test(number.trim()) && expires !== undefined && isoDay(expires) >= from

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!ok || !expires) return
    setBusy(true)
    try {
      await setHomecareCrewLicence(person.doctor_id, { type, number: number.trim(), expires: isoDay(expires) })
      onSaved()
    } catch (e) {
      setBusy(false)
      setFailed(e instanceof ApiError && e.fieldErrors?.number ? "number" : "other")
    }
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <span className="text-xs text-warning-soft-foreground">{ended ? t("ambulances.licenceEnded", { name: name(person), date: d.short(ended) }) : tl(`refused.missing.${type}`, { name: name(person) })}</span>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tl(`licence.${type}`)} required error={failed === "number" ? tl("licence.taken") : tried && !/^[A-Za-z0-9-]+$/.test(number.trim()) ? tl("licence.numberBad") : undefined}>
          <Input value={number} maxLength={30} onChange={(e) => setNumber(e.target.value)} dir="ltr" className="rtl:text-right" autoComplete="off" />
        </Field>
        <Field label={tl("licence.expires")} required error={tried && (!expires || isoDay(expires) < from) ? tl("licence.expiresBad") : undefined}>
          {(p) => <DatePicker {...p} value={expires} onChange={setExpires} min={fieldDay(from)} eitherCalendar placeholder="dd/mm/yyyy" />}
        </Field>
      </div>
      {failed === "other" && <p className="text-xs text-destructive">{tl("saveFailedText")}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void save()} loading={busy}>
          {tl("licence.save")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          {t("cancel")}
        </Button>
      </div>
    </div>
  )
}

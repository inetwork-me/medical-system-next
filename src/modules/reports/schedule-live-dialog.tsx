"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import {
  ApiError,
  createReportSchedule,
  getReportsToSchedule,
  getTargetSchedule,
  searchScheduleRecipients,
  updateReportSchedule,
  type ApiScheduleDetail,
  type ApiScheduleFrequency,
  type ApiSchedulePerson,
  type ApiScheduleRecipient,
} from "@/lib/api"
import type { Bi } from "@/lib/mock/bi"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { weekdayName } from "./library-live"
import { forgetTabCounts } from "./overview-source"
import { ltrRun, useB } from "./parts"
import { AsFields, WhenFields } from "./schedule-fields"
import { nextSendOf, pickTyped, saveProblem } from "./schedules-live"
import { Strip } from "./strip"

const DEBOUNCE_MS = 200

type Props = {
  /** "report:12", "dash:operations" or "treasury:deposits"; left out by New schedule (the dialog then asks which report). */
  target?: string
  targetName?: Bi
  onOpenChange: (open: boolean) => void
  /** The id of the schedule that was saved. */
  onSaved?: (id: number) => void
}
type Free = { target: string; name: Bi }
type Opened = { existing: ApiScheduleDetail | null; free: Free[] }

/**
 * Overlay · Send it on a schedule, on the real session (REP-09). It first reads the schedule the target already has (one per report or
 * dashboard and branch), or for New schedule the reports that have none, then shows the form.
 */
export function LiveScheduleDialog(props: Props) {
  const t = useTranslations("reports.schedule")
  const tl = useTranslations("reports.schedule.live")
  const tc = useTranslations("common.actions")
  const b = useB()
  const { target } = props
  const [got, setGot] = React.useState<Opened | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    const read: Promise<Opened> = target ? getTargetSchedule(target, ctl.signal).then((r) => ({ existing: r.data, free: [] })) : getReportsToSchedule(ctl.signal).then((r) => ({ existing: null, free: r.data }))
    read.then(setGot, () => {
      if (!ctl.signal.aborted) setFailed(true)
    })
    return () => ctl.abort()
  }, [target, attempt])

  if (got) return <Form {...props} existing={got.existing} free={got.free} />
  return (
    <ResponsiveDialog
      open
      onOpenChange={props.onOpenChange}
      title={t("title")}
      description={props.targetName ? b(props.targetName) : t("newText")}
      icon="calendar-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => props.onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={<Button disabled>{t("save")}</Button>}
    >
      {failed ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-sm text-foreground">{tl("loadFailed")}</p>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
          >
            {tc("tryAgain")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true">
          <Skeleton className="h-9 rounded-lg" />
          <Skeleton className="h-9 rounded-lg" />
          <Skeleton className="h-24 rounded-lg" />
        </div>
      )}
    </ResponsiveDialog>
  )
}

function Form({ target, targetName, existing, free, onOpenChange, onSaved }: Props & { existing: ApiScheduleDetail | null; free: Free[] }) {
  const t = useTranslations("reports.schedule")
  const tl = useTranslations("reports.schedule.live")
  const ta = useTranslations("common.availability")
  const b = useB()
  const locale = useLocale()
  const dates = useDates()
  const [picked, setPicked] = React.useState(target ?? "")
  const [frequency, setFrequency] = React.useState<ApiScheduleFrequency>(existing?.frequency ?? "weekly")
  const [day, setDay] = React.useState(existing?.day ?? 0)
  const [time, setTime] = React.useState(existing?.time ?? "08:00")
  // A new schedule starts with nobody on the list (D206).
  const [recipients, setRecipients] = React.useState<(ApiSchedulePerson | ApiScheduleRecipient)[]>(existing?.recipients ?? [])
  const [format, setFormat] = React.useState<"pdf" | "xlsx">(existing?.format ?? "pdf")
  const [skip, setSkip] = React.useState(existing?.skip_unchanged ?? false)
  const [query, setQuery] = React.useState("")
  const [addError, setAddError] = React.useState("")
  const [hits, setHits] = React.useState<{ q: string; people: ApiSchedulePerson[] } | { q: string; failed: true } | null>(null)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState<"taken" | "gone" | "bounced" | null>(null)
  const name = targetName ?? free.find((x) => x.target === picked)?.name

  const q = query.trim()
  // What the box holds now: an answer to Enter counts only while the text is the same.
  const typed = React.useRef("")
  React.useEffect(() => {
    if (!q) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      searchScheduleRecipients(q, ctl.signal).then(
        (res) => setHits({ q, people: res.data }),
        () => {
          if (!ctl.signal.aborted) setHits({ q, failed: true })
        }
      )
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [q])
  const current = q && hits?.q === q ? hits : null
  const found = current && "people" in current ? current.people : null
  const matches = found?.filter((p) => !recipients.some((r) => r.id === p.id)) ?? []

  const add = (p: ApiSchedulePerson) => {
    setRecipients((xs) => (xs.some((x) => x.id === p.id) ? xs : [...xs, p]))
    setQuery("")
    typed.current = ""
    setAddError("")
    setRefused(null)
  }
  const settle = (people: ApiSchedulePerson[]) => {
    const got = pickTyped(q, people, recipients.map((r) => r.id))
    if ("add" in got) add(got.add)
    else setAddError(got.error === "staffOnly" ? tl("staffOnly") : t(got.error))
  }
  const addTyped = () => {
    if (!q) return setAddError(t("addError"))
    if (found) return settle(found)
    // Enter before the search answered.
    searchScheduleRecipients(q).then(
      (res) => {
        if (typed.current.trim() === q) settle(res.data)
      },
      () => {
        if (typed.current.trim() === q) setHits({ q, failed: true })
      }
    )
  }

  const bounced = existing?.status === "failed" && existing.bounced_email && recipients.some((r) => "bounced" in r && r.bounced) ? existing.bounced_email : undefined
  const invalid = !recipients.length || !picked || !!bounced
  const save = () => {
    setTried(true)
    if (invalid || busy) return
    setBusy(true)
    setRefused(null)
    const input = { frequency, day: frequency === "daily" ? 0 : day, time, format, skip_unchanged: skip, recipients: recipients.map((r) => r.id) }
    ;(existing ? updateReportSchedule(existing.id, input) : createReportSchedule(picked, input)).then(
      (res) => {
        setBusy(false)
        if (!existing) forgetTabCounts()
        onSaved?.(res.data.id)
        onOpenChange(false)
        const at = nextSendOf(res.data.next_send_at ?? "")
        const weekday = weekdayName(new Date(`${at.day}T12:00:00Z`).getUTCDay(), locale)
        toast.success(t("toast"), { description: `${t("toastText", { day: weekday, date: dates.dayMonth(at.day), time: at.time })} · ${ta("thirdParty")}` })
      },
      (e) => {
        setBusy(false)
        const why = e instanceof ApiError ? saveProblem(e.fieldErrors) : null
        if (why) setRefused(why)
        else toast.error(tl("failed"), { description: tl("failedText"), retry: save })
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={name ? b(name) : t("newText")}
      icon="calendar-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="rp-sc-save" onClick={save} disabled={busy}>
          {t("save")}
        </Button>
      }
    >
      {/* The emails wait for the mail service; the schedule and its files are real. */}
      <p className="text-xs text-muted-foreground">{ta("thirdParty")}</p>
      {((tried && invalid) || refused) && (
        <Strip tone="destructive" icon="info-circle">
          {bounced || refused === "bounced" ? t("stillBounced") : refused ? tl(refused) : t("missing")}
        </Strip>
      )}
      {existing?.status === "failed" && existing.bounced_email && !(tried && invalid) && !refused && (
        <Strip tone="warning" icon="info-circle">
          {t("bounced", { email: ltrRun(existing.bounced_email) })}
        </Strip>
      )}
      {existing?.status === "paused" && (
        <Strip tone="info" icon="info-circle">
          {t("paused")}
        </Strip>
      )}
      {!target && (
        <Field label={t("report")} required error={tried && !picked ? t("reportError") : undefined}>
          {(fp) => (
            <Select
              value={picked}
              onValueChange={(v) => {
                setPicked(v)
                setRefused(null)
              }}
            >
              <SelectTrigger {...fp} data-flow="rp-sc-report" className="w-full">
                <SelectValue placeholder={t("reportPick")} />
              </SelectTrigger>
              <SelectContent>
                {free.map((x) => (
                  <SelectItem key={x.target} value={x.target}>
                    {b(x.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <WhenFields frequency={frequency} day={day} time={time} onFrequency={setFrequency} onDay={setDay} onTime={setTime} />
      {recipients.length > 0 ? (
        <ul className="flex flex-col rounded-lg border px-3" aria-label={t("recipients")}>
          {recipients.map((r) => (
            <li key={r.id} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
              <span aria-hidden dir="ltr" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">
                {r.initials}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-foreground">{r.name}</span>
                {bounced && "bounced" in r && r.bounced ? (
                  <span className="truncate text-xs text-destructive">{t("bouncedTag")}</span>
                ) : (
                  r.role && <span className="truncate text-xs text-muted-foreground">{b(r.role)}</span>
                )}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => {
                  setRecipients((xs) => xs.filter((x) => x.id !== r.id))
                  setRefused(null)
                }}
                aria-label={t("remove", { name: r.name })}
              >
                <Icon name="close" size={18} />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        tried && <p className="text-xs text-destructive">{t("noOne")}</p>
      )}
      <div data-flow="rp-sc-add" className="flex flex-col gap-1.5">
        <Field label={t("add")} error={addError || undefined}>
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              typed.current = e.target.value
              setAddError("")
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addTyped()
              }
            }}
            placeholder={t("addPlaceholder")}
            startIcon={<Icon name="user-add" size={20} className="text-muted-foreground" />}
          />
        </Field>
        {matches.length > 0 && (
          <ul className="flex flex-col rounded-lg border bg-card">
            {matches.slice(0, 4).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-flow="rp-sc-match"
                  onClick={() => add(p)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm outline-none hover:bg-muted focus-visible:bg-muted"
                >
                  <span className="flex-1 text-foreground">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.role ? b(p.role) : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {current && "failed" in current && (
          <p role="alert" className="text-xs text-destructive">
            {tl("searchFailed")}
          </p>
        )}
        {found?.length === 0 && !addError && <p className="text-xs text-muted-foreground">{tl("noMatch")}</p>}
      </div>
      <AsFields format={format} skip={skip} onFormat={setFormat} onSkip={setSkip} />
    </ResponsiveDialog>
  )
}

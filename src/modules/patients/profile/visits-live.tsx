"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import { ApiError, getVisitPage, recordVisitPrint, type ApiPatientVisitRow, type ApiPatientVisitStatus, type ApiVisitPage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { IfModule } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { printArea } from "../payments/overlays"
import { pickName } from "./file-source"
import { useFile } from "./live"
import { PCard } from "./side"
import { Filters, Table, TRow } from "./tabs"
import { usePatientVisits, VISITS_PER_PAGE } from "./visits-source"

/**
 * Patients > Patient file > Visits on the real session (PAT-05). The same screen as the sample tab: the real visits and
 * appointments of this patient in the session branch (one list with Records > Visits, D23), a status chip and a clinic select that
 * filter on the server, and a pager. What needs modules that are not built yet (amount, diagnosis, vitals, notes, prescription,
 * invoice, cancelling and rescheduling) stays on the screen, switched off and labelled (D49). Diagnosis, vitals, notes and
 * prescription are record data: they show only to a user who holds records.visit.view (D2).
 */

const TONE: Record<Exclude<ApiPatientVisitStatus, "all">, StatusTone> = { upcoming: "info", completed: "success", cancelled: "destructive" }
const VCOLS = "grid-cols-[8.5rem_minmax(0,1fr)_12rem_6.5rem_5.5rem_2rem]"
const TYPES = ["follow_up", "new", "urgent", "procedure", "lab_only", "session"] as const
const isType = (v: string): v is (typeof TYPES)[number] => (TYPES as readonly string[]).includes(v)
const CHIPS = ["all", "upcoming", "completed", "cancelled"] as const

const clock = (locale: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { numberingSystem: "latn", timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

function ShowingLine({ from, to, total }: { from: number; to: number; total: number }) {
  const t = useTranslations("common.pagination")
  const format = useFormatter()
  return <>{t("showing", { from, to, total: format.number(total, "integer") })}</>
}

/** The reason of a row in the page language; "—" when the booking has none. */
function useReason() {
  const locale = useLocale()
  const t = useTranslations("patients.page.visits.types")
  return (v: ApiPatientVisitRow) => (v.reason ? pickName(locale, v.reason.en, v.reason.ar) : v.type && isType(v.type) ? t(v.type) : "—")
}

export function LiveVisitsTab() {
  const file = useFile()
  const t = useTranslations("patients.page")
  const na = useTranslations("common.availability")("notAvailable")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const reason = useReason()
  const [status, setStatus] = React.useState<ApiPatientVisitStatus>("all")
  const [clinic, setClinic] = React.useState<number | null>(null)
  const [page, setPage] = React.useState(1)
  const [open, setOpen] = React.useState<ApiPatientVisitRow | null>(null)
  const visits = usePatientVisits(String(file.id), { status, clinic }, page)
  const counts = visits.counts
  const total = counts?.all ?? 0

  const pickStatus = (s: ApiPatientVisitStatus) => {
    setStatus(s)
    setPage(1)
  }
  const pickClinic = (v: string) => {
    setClinic(v === "all" ? null : Number(v))
    setPage(1)
  }
  const filtered = status !== "all" || clinic !== null

  return (
    <PCard
      className="@min-[45rem]/tab:p-6"
      title={t("visits.title")}
      description={
        counts
          ? t("visits.description", { count: total, date: file.registered_at ? dates.monthYear(file.registered_at) : "" })
          : undefined
      }
      action={
        <IfModule id="appointments">
          {can("appointments", "create") && <BookButton mrn={file.mrn} variant="ghost" size="sm" label={t("visits.book")} />}
        </IfModule>
      }
    >
      <Filters
        select={
          <Select value={clinic === null ? "all" : String(clinic)} onValueChange={pickClinic}>
            <SelectTrigger className="w-full @min-[45rem]/tab:w-50" aria-label={t("visits.allClinics")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("visits.filter")}</SelectItem>
              {visits.clinics.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {pickName(locale, c.name_en, c.name_ar)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
        chips={CHIPS.map((s) => (
          <FilterChip key={s} selected={status === s} count={counts ? counts[s] : undefined} onClick={() => pickStatus(s)}>
            {s === "all" ? t("visits.all") : t(`status.${s}`)}
          </FilterChip>
        ))}
      />
      <p className="text-xs text-muted-foreground">
        {visits.canViewRecord ? t("visits.pendingBoth") : t("visits.pendingAmount")}: {na}
      </p>

      {visits.status === "loading" ? (
        <div className="flex flex-col gap-2" role="status" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : visits.status === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{t("visits.loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={visits.reload}>
            {tryAgain}
          </Button>
        </div>
      ) : visits.rows.length === 0 ? (
        <EmptyState
          icon="calendar-2"
          title={filtered ? t("visits.empty") : t("visits.description", { count: 0, date: "" })}
          description={filtered ? t("visits.emptyText") : undefined}
          actions={
            !filtered ? (
              <IfModule id="appointments">
                {can("appointments", "create") && <BookButton mrn={file.mrn} variant="outline" size="default" label={t("visits.book")} />}
              </IfModule>
            ) : undefined
          }
        />
      ) : (
        <>
          <Table
            cols={VCOLS}
            head={[
              t("visits.date"),
              t("visits.clinic"),
              visits.canViewRecord ? t("visits.reason") : t("visits.reasonOnly"),
              t("visits.status"),
              t("visits.amount"),
              <span key="a" className="sr-only">
                {t("visits.view")}
              </span>,
            ]}
          >
            {visits.rows.map((v) => (
              <TRow key={v.key} cols={VCOLS}>
                <div className="flex flex-col tabular-nums">
                  <span>{dates.short(v.day)}</span>
                  <span className="text-xs text-muted-foreground">{v.time}</span>
                </div>
                <div className="flex flex-col">
                  <span className="truncate font-medium">{v.clinic ? pickName(locale, v.clinic.name_en, v.clinic.name_ar) : "—"}</span>
                  <span className="truncate text-xs text-muted-foreground">{v.doctor ? pickName(locale, v.doctor.name_en, v.doctor.name_ar) : "—"}</span>
                </div>
                <span className="truncate">{reason(v)}</span>
                <StatusBadge tone={TONE[v.status]}>{t(`status.${v.status}`)}</StatusBadge>
                <span className="text-muted-foreground" aria-label={na} title={na}>
                  —
                </span>
                <Button variant="ghost" size="icon-sm" aria-label={t("visits.view")} onClick={() => setOpen(v)}>
                  <Icon name="eye" size={16} />
                </Button>
              </TRow>
            ))}
          </Table>
          <ul className="@min-[45rem]/tab:hidden">
            {visits.rows.map((v) => (
              <li key={v.key} className="border-b last:border-0">
                <button type="button" onClick={() => setOpen(v)} className="flex w-full cursor-pointer items-start gap-3 py-3 text-start">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">
                      {v.clinic ? pickName(locale, v.clinic.name_en, v.clinic.name_ar) : "—"} · {v.doctor ? pickName(locale, v.doctor.name_en, v.doctor.name_ar) : "—"}
                    </span>
                    <span className="text-xs">{reason(v)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {dates.short(v.day)} · {v.time}
                    </span>
                  </div>
                  <StatusBadge tone={TONE[v.status]}>{t(`status.${v.status}`)}</StatusBadge>
                </button>
              </li>
            ))}
          </ul>
          {visits.lastPage > 1 && (
            <Pagination
              page={page}
              pageCount={visits.lastPage}
              onPage={setPage}
              info={<ShowingLine from={(page - 1) * VISITS_PER_PAGE + 1} to={Math.min(page * VISITS_PER_PAGE, visits.total)} total={visits.total} />}
            />
          )}
        </>
      )}
      {open && <LiveVisitDrawer row={open} canViewRecord={visits.canViewRecord} mrn={file.mrn} onClose={() => setOpen(null)} />}
    </PCard>
  )
}

/** Book (and Follow-up): the booking page of the Appointments module, with this patient picked. */
function BookButton({ mrn, label, variant, size }: { mrn: string; label: string; variant: "ghost" | "outline"; size: "sm" | "default" }) {
  return (
    <Button variant={variant} size={size} asChild>
      <Link href={`/appointments/new?patient=${encodeURIComponent(mrn)}`}>
        <Icon name="calendar-add" size={size === "sm" ? 16 : 20} />
        {label}
      </Link>
    </Button>
  )
}

function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="shrink-0 overflow-hidden rounded-lg bg-muted">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-start gap-3 border-b border-border px-3 py-2.5 text-xs last:border-0">
          <dt className="flex-1 text-muted-foreground">{k}</dt>
          <dd className="max-w-[60%] text-end font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

type Detail = { state: "idle" } | { state: "loading" } | { state: "ready"; page: ApiVisitPage } | { state: "error" }

/** The Records visit page of a visit row (REC-03): it writes the audit entry and carries the real times. Appointments have none. */
function useVisitDetail(row: ApiPatientVisitRow, enabled: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; page: ApiVisitPage | null } | null>(null)
  const key = `${row.key}|${attempt}`
  const wanted = enabled && row.kind === "visit" && row.number !== null
  const number = row.number

  React.useEffect(() => {
    if (!wanted || !number) return
    const ctl = new AbortController()
    getVisitPage(number, ctl.signal).then(
      (res) => setGot({ key, page: res.data }),
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError") && !(e instanceof ApiError && e.status === 401)) setGot({ key, page: null })
      },
    )
    return () => ctl.abort()
  }, [wanted, number, key])

  const detail: Detail = !wanted ? { state: "idle" } : got?.key !== key ? { state: "loading" } : got.page ? { state: "ready", page: got.page } : { state: "error" }
  return { detail, retry: () => setAttempt((n) => n + 1) }
}

function LiveVisitDrawer({ row, canViewRecord, mrn, onClose }: { row: ApiPatientVisitRow; canViewRecord: boolean; mrn: string; onClose: () => void }) {
  const t = useTranslations("patients.ov.visit")
  const tp = useTranslations("patients.page")
  const na = useTranslations("common.availability")("notAvailable")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const mobile = useIsMobile()
  const reason = useReason()
  const { detail, retry } = useVisitDetail(row, canViewRecord)
  const time = (iso: string | null | undefined) => (iso ? clock(locale).format(new Date(iso)) : null)

  // The upcoming appointment: Cancel and Reschedule wait for the Appointments actions on this page; a visit has none.
  const isAppointment = row.kind === "appointment" && row.status === "upcoming"
  const timeline = detail.state === "ready" ? detail.page.timeline : null
  const from = time(timeline?.seen_from ?? row.starts_at)
  const to = time(timeline?.checked_out_at ?? timeline?.seen_to ?? row.ended_at)
  const unavailable = (
    <span className="text-xs font-normal text-muted-foreground">{na}</span>
  )

  const rows: [string, React.ReactNode][] = [
    [t("reason"), reason(row)],
    ...(canViewRecord ? ([[t("diagnosis"), unavailable]] as [string, React.ReactNode][]) : []),
    ...(row.status === "completed"
      ? ([
          [
            t("times"),
            from && to ? (
              <bdi key="t" dir="ltr">
                {from} → {to}
              </bdi>
            ) : (
              "—"
            ),
          ],
          ...(canViewRecord
            ? ([
                [t("body"), unavailable],
                [t("vitals"), unavailable],
              ] as [string, React.ReactNode][])
            : []),
        ] as [string, React.ReactNode][])
      : []),
  ]

  const print = () => {
    if (canViewRecord && row.number) void recordVisitPrint(row.number, 1).catch(() => undefined)
    printArea()
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side={mobile ? "bottom" : "end"} className={cn("gap-0", mobile ? "max-h-[92dvh] rounded-t-2xl" : "w-full sm:max-w-120")}>
        <SheetHeader>
          <SheetTitle>{t("title", { date: dates.short(row.day) })}</SheetTitle>
          <SheetDescription>
            {row.clinic ? pickName(locale, row.clinic.name_en, row.clinic.name_ar) : "—"} · {row.doctor ? pickName(locale, row.doctor.name_en, row.doctor.name_ar) : "—"} · <bdi dir="ltr">{row.time}</bdi>
          </SheetDescription>
        </SheetHeader>
        <SheetBody data-print-area className="flex flex-col gap-4 overflow-y-auto">
          <StatusBadge tone={TONE[row.status]}>{tp(`status.${row.status}`)}</StatusBadge>
          <KV rows={rows} />
          {detail.state === "loading" && <Skeleton className="h-10 w-full rounded-lg" />}
          {detail.state === "error" && (
            <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
              <p className="text-xs text-muted-foreground">{t("detailFailed")}</p>
              <Button variant="outline" size="sm" onClick={retry}>
                {tryAgain}
              </Button>
            </div>
          )}
          {canViewRecord && (
            <>
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-medium">{t("notes")}</h3>
                <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">{na}</p>
              </section>
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-medium">{t("prescription")}</h3>
                <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">{na}</p>
              </section>
            </>
          )}
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-medium">{t("invoice")}</h3>
            <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">{na}</p>
          </section>
          {isAppointment && <p className="text-xs text-muted-foreground">{t("apptNa", { na })}</p>}
        </SheetBody>
        <SheetFooter className="flex-row justify-end gap-2 *:flex-1 sm:*:flex-none">
          {isAppointment ? (
            <>
              <Button variant="outline" disabled>
                {t("cancelAppt")}
              </Button>
              <Button disabled>
                <Icon name="calendar-2" size={20} />
                {t("reschedule")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={print}>
                <Icon name="printer" size={20} />
                {t("print")}
              </Button>
              <IfModule id="appointments">
                {can("appointments", "create") && (
                  <Button asChild>
                    <Link href={`/appointments/new?patient=${encodeURIComponent(mrn)}`}>
                      <Icon name="calendar-add" size={20} />
                      {t("followUp")}
                    </Link>
                  </Button>
                )}
              </IfModule>
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

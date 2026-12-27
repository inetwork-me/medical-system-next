"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  changeHomecareRequest,
  createHomecareRequest,
  listPatientAddresses,
  type ApiHomecareNeed,
  type ApiHomecareRequest,
  type ApiHomecareRequestChange,
  type ApiHomecareRequestInput,
  type ApiHomecareRequestPatient,
  type ApiHomecareRequestPriority,
  type ApiPatientAddress,
} from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { holdsPermission } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { clinicHref } from "@/modules/clinics/href"
import { HcNotice, Latin, ltrRun } from "../parts"
import { NEEDS, dayOf, fieldDay, hhmm, isoDay, useHcLive } from "../live-text"
import { usePatientSearch, type Lookups } from "../use-requests"
import { AddressLive } from "./address-live"

const PRIORITIES: ApiHomecareRequestPriority[] = ["routine", "high", "urgent"]
const nextHour = (from: string) => `${String((Number(from.slice(0, 2)) + 1) % 24).padStart(2, "0")}:${from.slice(3)}`

/** The saved addresses of the picked patient, and the ones added here. */
function useAddresses(patient: number | null) {
  const [found, setFound] = React.useState<{ patient: number; rows: ApiPatientAddress[]; failed: boolean } | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (patient === null) return
    const c = new AbortController()
    listPatientAddresses(patient, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setFound({ patient, rows: res.data, failed: false })
      },
      () => {
        if (!c.signal.aborted) setFound({ patient, rows: [], failed: true })
      }
    )
    return () => c.abort()
  }, [patient, tick])
  const mine = found !== null && found.patient === patient ? found : null
  return {
    state: patient === null ? "none" : mine === null ? "loading" : mine.failed ? "error" : "ready",
    rows: mine?.rows ?? [],
    add: (a: ApiPatientAddress) => setFound((old) => (old ? { ...old, failed: false, rows: [...old.rows, a] } : old)),
    retry: () => {
      setFound(null)
      setTick((n) => n + 1)
    },
  } as const
}

/**
 * New home care request, or a change of one that has not left yet. Services, needs and hours come from the Home care clinic; the address from the
 * patient's file. In a change the patient and the service stay.
 */
export function RequestFormLive({
  row,
  lookups,
  onOpenChange,
  onSaved,
  onStale,
}: {
  row: ApiHomecareRequest | null
  lookups: Lookups
  onOpenChange: (open: boolean) => void
  onSaved: (row: ApiHomecareRequest) => void
  onStale: () => void
}) {
  const { t, tl, name, need, when, refusal } = useHcLive()
  const th = useTranslations("appointments.home")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("common.actions")
  const lead = holdsPermission("homecare.units.edit")
  const keyOf = useRequestKey()
  const [query, setQuery] = React.useState("")
  const search = usePatientSearch(query)
  const [now] = React.useState(() => new Date())
  const today = dayOf(now)
  const own = row ? { date: row.date, from: hhmm(row.window_from) } : null

  const [patient, setPatient] = React.useState<ApiHomecareRequestPatient | null>(null)
  const [serviceId, setServiceId] = React.useState<number | null>(row?.service.id ?? null)
  const [priority, setPriority] = React.useState<ApiHomecareRequestPriority>(row?.priority ?? "routine")
  const [date, setDate] = React.useState<string | null>(row?.date ?? today)
  const [pickedFrom, setFrom] = React.useState<string | null>(own?.from ?? null)
  const [pickedAddress, setAddress] = React.useState<number | null>(row?.address_id ?? null)
  const [picked, setNeeds] = React.useState<ApiHomecareNeed[] | null>(row?.needs ?? null)
  const [order, setOrder] = React.useState("")
  const [adding, setAdding] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [overlap, setOverlap] = React.useState<string | null>(null)

  const patientId = row?.patient.id ?? patient?.id ?? null
  const patientName = row ? name(row.patient) : patient ? name(patient) : ""
  const addresses = useAddresses(patientId)
  const service = lookups.res?.data.find((s) => s.id === serviceId) ?? null
  const fixed = row?.service.needs ?? service?.needs ?? []
  const needs = picked ?? fixed
  const meta = lookups.res?.meta

  const lastDay = meta && fieldDay(today)
  lastDay?.setDate(lastDay.getDate() + (meta?.days_ahead ?? 0))

  // The windows of the day: the clinic's hours, without the ones that have ended. The request's own window stays in the list.
  const clock = hhmm(now)
  const open = !date || !meta || date < today || meta.closed.includes(date) ? [] : (meta.week[String(fieldDay(date).getDay())] ?? []).filter((w) => date !== today || w === "23:00" || nextHour(w) > clock)
  const windows = own && date === own.date && !open.includes(own.from) ? [own.from, ...open].sort() : open
  const from = pickedFrom && windows.includes(pickedFrom) ? pickedFrom : (windows[0] ?? null)
  const address = addresses.rows.find((a) => a.id === pickedAddress) ?? (pickedAddress === null ? (addresses.rows.find((a) => a.is_default) ?? addresses.rows[0]) : undefined)

  /** Any change takes back "create anyway": the overlap was about the old time. */
  const touch = () => {
    setOverlap(null)
    setFailed(null)
  }
  const pickPriority = (p: ApiHomecareRequestPriority) => {
    touch()
    setPriority(p)
    if (p === "urgent") setDate(today)
  }

  const fail = (e: unknown) => {
    setBusy(false)
    if (e instanceof ApiError && e.reason === "homecare_overlap") {
      setOverlap(typeof e.details?.at === "string" ? e.details.at : "")
      return
    }
    const why = refusal(e)
    setFailed(why ?? tl("saveFailedText"))
    if (why && row) onStale()
  }
  const create = async () => {
    if (!patient || !service || !date || !from || !address?.complete) return
    const body: ApiHomecareRequestInput = { patient_id: patient.id, service_id: service.id, priority, date, from, address_id: address.id, needs, order: service.needs_order && order.trim() ? order.trim() : undefined, confirm_overlap: overlap !== null || undefined }
    setBusy(true)
    try {
      const { data } = await createHomecareRequest(body, keyOf(body))
      onSaved(data)
      onOpenChange(false)
      const who = name(data.patient)
      const text =
        data.status === "waiting_order" ? `${who} · ${t("requests.waitingOrder")}` : data.date > today ? t("newRequest.doneLater", { name: who }) : data.suggested ? t("newRequest.doneText", { name: who, unit: ltrRun(data.suggested) }) : who
      toast.success(t("newRequest.done"), { description: <bdi>{`${ltrRun(data.number)} · ${text}`}</bdi> })
    } catch (e) {
      fail(e)
    }
  }
  const change = async (v: ApiHomecareRequest) => {
    if (!date || !from || !address?.complete) return
    const body: ApiHomecareRequestChange = { version: v.version }
    if (date !== v.date) body.date = date
    if (from !== own?.from || body.date) body.from = from
    if (priority !== v.priority) body.priority = priority
    if (address.id !== v.address_id) body.address_id = address.id
    if ([...needs].sort().join() !== [...v.needs].sort().join()) body.needs = needs
    if (overlap !== null) body.confirm_overlap = true
    setBusy(true)
    try {
      const { data, meta: result } = await changeHomecareRequest(v.number, body)
      onSaved(data)
      onOpenChange(false)
      if (result.unassigned) toast.warning(tl("req.changed", { no: ltrRun(data.number) }), { description: tl("req.unassigned") })
      else toast.success(tl("req.changed", { no: ltrRun(data.number) }))
    } catch (e) {
      fail(e)
    }
  }
  const save = () => {
    setTried(true)
    setFailed(null)
    void (row ? change(row) : create())
  }

  const none = lookups.state === "ready" && lookups.res?.data.length === 0
  const addressText = (a: ApiPatientAddress) => th("addressOption", { label: th(`label.${a.label}`), district: a.district, street: a.street ?? "—" })
  const searchText = { hint: tl("req.searchHint"), searching: tl("req.searching"), failed: tl("loadFailed"), ready: t("newRequest.patientNone") }[search.state]
  const label = (x: ApiHomecareRequestPatient) => [name(x), t("mrn", { no: ltrRun(x.mrn) }), x.age !== null && t("age", { n: x.age })].filter(Boolean).join(" · ")
  const people = patient && !search.rows.some((x) => x.id === patient.id) ? [patient, ...search.rows] : search.rows

  return (
    <>
      <ResponsiveDialog
        open
        onOpenChange={(o) => !busy && !adding && onOpenChange(o)}
        icon={row ? "edit-2" : "add"}
        width="sm:max-w-150"
        title={
          row ? (
            <>
              {tl("req.changeTitle")} · <Latin>{row.number}</Latin>
            </>
          ) : (
            t("newRequest.title")
          )
        }
        description={row ? <bdi>{`${name(row.patient)} · ${name(row.service)}`}</bdi> : t("newRequest.text")}
        secondary={
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
        }
        primary={
          <Button onClick={save} loading={busy} disabled={lookups.state !== "ready" || (none && !row)}>
            {overlap !== null ? tl(row ? "req.saveAnyway" : "req.anyway") : row ? tl("save") : t("newRequest.confirm")}
          </Button>
        }
      >
        {lookups.state === "error" ? (
          <EmptyState
            icon="danger"
            title={tl("loadFailed")}
            description={tl("loadFailedText")}
            className="py-8"
            actions={
              <Button variant="outline" size="sm" onClick={lookups.retry}>
                {tc("tryAgain")}
              </Button>
            }
          />
        ) : none && !row ? (
          <EmptyState
            icon="clipboard-text"
            title={t("newRequest.noServices")}
            className="py-8"
            actions={
              meta?.clinic_id && holdsPermission("clinics.view") ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href={clinicHref(String(meta.clinic_id), "services")}>{tl("req.openServices")}</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {!row && (
              <Field label={t("newRequest.patient")} required error={tried && !patient ? t("newRequest.patientError") : undefined}>
                {(c) => (
                  <Combobox
                    {...c}
                    options={people.map((x) => ({ value: String(x.id), label: label(x) }))}
                    value={patient ? String(patient.id) : undefined}
                    onChange={(x) => {
                      touch()
                      setPatient(people.find((p) => String(p.id) === x) ?? null)
                      setAddress(null)
                    }}
                    onSearch={setQuery}
                    placeholder={t("newRequest.patientPh")}
                    searchPlaceholder={t("newRequest.patientSearch")}
                    emptyText={searchText}
                  />
                )}
              </Field>
            )}
            <div className={cn("grid gap-4", !row && "sm:grid-cols-2")}>
              {!row && (
                <Field label={t("newRequest.service")} required error={tried && !service ? t("newRequest.serviceError") : undefined}>
                  {(c) => (
                    <Select
                      value={serviceId === null ? "" : String(serviceId)}
                      onValueChange={(x) => {
                        touch()
                        setServiceId(Number(x))
                        setNeeds(null)
                      }}
                      disabled={lookups.state === "loading"}
                    >
                      <SelectTrigger {...c} className="w-full min-w-0">
                        <SelectValue placeholder={lookups.state === "loading" ? tl("loading") : t("newRequest.servicePh")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(lookups.res?.data ?? []).map((s) => (
                          <SelectItem key={s.id} value={String(s.id)}>
                            {name(s)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              )}
              <Field label={t("newRequest.priority")}>
                {(c) => (
                  <Select value={priority} onValueChange={(x) => pickPriority(x as ApiHomecareRequestPriority)}>
                    <SelectTrigger {...c} className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORITIES.map((x) => (
                        <SelectItem key={x} value={x}>
                          {t(`priority.${x}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            {priority === "urgent" && <HcNotice tone="warning">{t("newRequest.emergency")}</HcNotice>}
            {!row && service?.needs_order && (
              <>
                <HcNotice tone="warning">{t("newRequest.orderNeeded")}</HcNotice>
                <Field label={tl("req.orderNo")} helper={tl("req.orderHint")}>
                  <Input
                    value={order}
                    maxLength={24}
                    onChange={(e) => {
                      touch()
                      setOrder(e.target.value)
                    }}
                    autoComplete="off"
                    dir="ltr"
                    className="rtl:text-right"
                  />
                </Field>
              </>
            )}
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field label={t("newRequest.date")} error={tried && !date ? tl("dayBad") : undefined}>
                {(c) => (
                  <DatePicker
                    {...c}
                    value={date ? fieldDay(date) : undefined}
                    onChange={(x) => {
                      touch()
                      setDate(x ? isoDay(x) : null)
                    }}
                    min={fieldDay(today)}
                    max={priority === "urgent" ? fieldDay(today) : lastDay}
                    placeholder={t("newRequest.datePh")}
                  />
                )}
              </Field>
              <Field label={t("newRequest.window")} error={lookups.state === "ready" && date && windows.length === 0 ? tl("req.noWindow") : undefined}>
                {(c) => (
                  <Select
                    value={from ?? ""}
                    onValueChange={(x) => {
                      touch()
                      setFrom(x)
                    }}
                    disabled={windows.length === 0}
                  >
                    <SelectTrigger {...c} className="w-full min-w-0">
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <Icon name="clock" size={18} className="text-muted-foreground" />
                        <SelectValue />
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      {windows.map((w) => (
                        <SelectItem key={w} value={w}>
                          <bdi dir="ltr">{`${w}–${nextHour(w)}`}</bdi>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <Field
                label={t("newRequest.address")}
                required
                helper={address?.complete && address.has_pin ? t("newRequest.addressHint") : undefined}
                error={addresses.state === "error" ? tl("loadFailed") : addresses.state === "ready" && !address?.complete && (tried || addresses.rows.length === 0 || address !== undefined) ? t("newRequest.addressMissing") : undefined}
              >
                {(c) =>
                  addresses.rows.length ? (
                    <Select
                      value={address ? String(address.id) : ""}
                      onValueChange={(x) => {
                        touch()
                        setAddress(Number(x))
                      }}
                    >
                      <SelectTrigger {...c} className="w-full min-w-0">
                        <span className="flex min-w-0 flex-1 items-center gap-2">
                          <Icon name="location" size={18} className="shrink-0 text-muted-foreground" />
                          <SelectValue placeholder={tl("req.addressPick")} />
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        {addresses.rows.map((a) => (
                          <SelectItem key={a.id} value={String(a.id)}>
                            {addressText(a)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input {...c} readOnly value="" placeholder={addresses.state === "loading" ? tl("loading") : t("newRequest.addressPh")} startIcon={<Icon name="location" size={18} className="shrink-0 text-muted-foreground" />} />
                  )
                }
              </Field>
              {addresses.state === "error" ? (
                <Button variant="outline" size="sm" onClick={addresses.retry} className="self-start">
                  {tc("tryAgain")}
                </Button>
              ) : (
                addresses.state === "ready" && (
                  <button type="button" onClick={() => setAdding(true)} className="flex w-fit cursor-pointer items-center gap-2 text-sm text-primary hover:underline">
                    <Icon name="location" size={24} className="text-foreground" />
                    {th(addresses.rows.length ? "addAnother" : "addFirst")}
                  </button>
                )
              )}
            </div>
            <Field label={t("newRequest.needs")} helper={fixed.length > 0 && !lead ? tl("req.needLocked") : undefined}>
              {(c) => (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    {...c}
                    disabled={!row && !service}
                    className={cn(
                      "flex h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-sm whitespace-nowrap shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                      needs.length === 0 && "text-muted-foreground"
                    )}
                  >
                    <span className="truncate">{needs.length ? needs.map((n) => need(n)).join(" · ") : t("newRequest.needsPh")}</span>
                    <Icon name="arrow-down" size={16} className="shrink-0 text-muted-foreground" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
                    {NEEDS.map((n) => (
                      <DropdownMenuCheckboxItem
                        key={n}
                        checked={needs.includes(n)}
                        disabled={!lead && fixed.includes(n) && needs.includes(n)}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(on) => {
                          touch()
                          setNeeds(on ? [...needs, n] : needs.filter((x) => x !== n))
                        }}
                      >
                        {need(n)}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </Field>
            {!row && (
              <div className="flex items-start gap-2.5 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
                <Icon name="info-circle" size={18} className="mt-px shrink-0" />
                <span className="flex flex-col gap-0.5">
                  <span>{t("newRequest.notice")}</span>
                  <span className="font-medium">{ta("thirdParty")}</span>
                </span>
              </div>
            )}
          </>
        )}
        {overlap !== null && (
          <HcNotice tone="warning" title={t("newRequest.overlap", { name: patientName, time: overlap ? when(overlap) : "—" })}>
            {tl("req.overlapText")}
          </HcNotice>
        )}
        {failed && (
          <HcNotice tone="destructive" title={tl("saveFailed")}>
            {failed}
          </HcNotice>
        )}
      </ResponsiveDialog>
      {adding && patientId !== null && (
        <AddressLive
          patient={patientId}
          first={patientName.split(" ")[0]}
          onOpenChange={setAdding}
          onSaved={(a) => {
            touch()
            addresses.add(a)
            setAddress(a.id)
          }}
        />
      )}
    </>
  )
}

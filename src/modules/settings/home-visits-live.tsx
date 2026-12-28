"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getHomeVisitSettings, saveHomeVisitSettings, type ApiHomeOpenBooking, type ApiHomeVisitSettings, type ApiHomeVisitSettingsInput } from "@/lib/api"
import type { Bi } from "@/lib/mock/bi"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { canEditSection, canOpenSection } from "./access"
import { useSetText } from "./frame"
import { Note, SetCard } from "./parts"

const BUFFERS = [15, 20, 30, 45, 60]
const ARRIVAL = [15, 30, 45, 60]
const MAX_BANDS = 4

export type HomeBranch = { id: number; name: Bi }

/**
 * The Home visits card on the real session (HOM-06): the same card as the sample, read and saved per branch on
 * /api/settings/branches/{id}/home-visits. Staff are the branch's own nurses and therapists, services come from the catalogue.
 */
export function HomeVisitsCardLive({ branches, loading }: { branches: HomeBranch[]; loading?: boolean }) {
  const { t, b } = useSetText()
  const [picked, setPicked] = React.useState<number | null>(null)
  const branch = branches.find((x) => x.id === picked) ?? branches[0]
  const open = canOpenSection("branches")
  return (
    <SetCard
      title={t("homeVisits.title")}
      sub={t("homeVisits.sub")}
      end={
        open && branch ? (
          <Select value={String(branch.id)} onValueChange={(v) => setPicked(Number(v))}>
            <SelectTrigger className="w-40" aria-label={t("homeVisits.branch")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {branches.map((br) => (
                <SelectItem key={br.id} value={String(br.id)}>
                  {b(br.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : undefined
      }
    >
      {!open ? (
        <Note icon="lock">{t("frame.noAccess")}</Note>
      ) : branch ? (
        <BranchPart key={branch.id} branch={branch.id} branchName={b(branch.name)} />
      ) : (
        loading && <Skeleton className="h-16 w-full rounded-lg" />
      )}
    </SetCard>
  )
}

function BranchPart({ branch, branchName }: { branch: number; branchName: string }) {
  const { t } = useSetText()
  const tr = useTranslations("common.actions")("tryAgain")
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; data: ApiHomeVisitSettings | null; version: number } | null>(null)
  React.useEffect(() => {
    const ctl = new AbortController()
    getHomeVisitSettings(branch, ctl.signal).then(
      (res) => setGot({ attempt, data: res.data, version: 0 }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ attempt, data: null, version: 0 })
      }
    )
    return () => ctl.abort()
  }, [branch, attempt])
  if (!got || got.attempt !== attempt) return <Skeleton className="h-16 w-full rounded-lg" />
  if (!got.data)
    return (
      <EmptyState
        icon="danger"
        title={t("homeVisits.loadError")}
        className="py-6"
        actions={
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {tr}
          </Button>
        }
      />
    )
  // Re-mount the form per saved version so it starts from what's saved.
  return <HomeVisitsForm key={got.version} branch={branch} branchName={branchName} saved={got.data} onSaved={(data) => setGot({ attempt, data, version: got.version + 1 })} />
}

const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN)
const toggle = (list: number[], k: number, on: boolean) => (on ? [...list, k] : list.filter((x) => x !== k))

function HomeVisitsForm({ branch, branchName, saved, onSaved }: { branch: number; branchName: string; saved: ApiHomeVisitSettings; onSaved: (s: ApiHomeVisitSettings) => void }) {
  const { t, b, l, dates } = useSetText()
  const edit = canEditSection("branches")
  const [enabled, setEnabled] = React.useState(saved.on)
  const [radius, setRadius] = React.useState(String(saved.radius_km))
  const [bands, setBands] = React.useState(() => (saved.fee_bands.length ? saved.fee_bands.map((x) => ({ maxKm: String(x.max_km), fee: String(x.fee) })) : [{ maxKm: "", fee: "" }]))
  const [buffer, setBuffer] = React.useState(String(saved.buffer_minutes))
  const [arrival, setArrival] = React.useState(String(saved.arrival_minutes))
  // Somebody who left, or a service taken out of the catalogue, is no longer in the lists and drops out with the next save.
  const [staff, setStaff] = React.useState(() => saved.staff_ids.filter((id) => saved.staff.some((s) => s.id === id)))
  const [services, setServices] = React.useState(() => saved.service_ids.filter((id) => saved.services.some((s) => s.id === id)))
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [booked, setBooked] = React.useState<{ n: number; bookings: ApiHomeOpenBooking[] } | null>(null)

  const r = num(radius)
  const errors = {
    radius: !(r >= 1 && r <= 100) ? t("homeVisits.errRadius") : undefined,
    bands: bands.map((x, i) => {
      const km = num(x.maxKm)
      const prev = i ? num(bands[i - 1].maxKm) : 0
      return {
        km: !(km > prev && km <= 100) ? t("homeVisits.errBandKm") : undefined,
        fee: !(num(x.fee) >= 0 && num(x.fee) <= 100000) ? t("homeVisits.errFee") : undefined,
      }
    }),
    cover: r >= 1 && num(bands[bands.length - 1].maxKm) < r ? t("homeVisits.errCover", { km: r }) : undefined,
    staff: !staff.length ? t("homeVisits.errStaff") : undefined,
    services: !services.length ? t("homeVisits.errServices") : undefined,
  }
  // Switched off, only the switch is on the screen: the rest is kept as it was saved.
  const bad = enabled && (!!errors.radius || errors.bands.some((x) => x.km || x.fee) || !!errors.cover || !!errors.staff || !!errors.services)

  const save = async () => {
    setTried(true)
    if (bad || saving) return
    const next: ApiHomeVisitSettingsInput = enabled
      ? {
          on: true,
          radius_km: r,
          buffer_minutes: Number(buffer),
          arrival_minutes: Number(arrival),
          fee_bands: bands.map((x) => ({ max_km: num(x.maxKm), fee: num(x.fee) })),
          staff_ids: staff,
          service_ids: services,
        }
      : {
          on: false,
          radius_km: saved.radius_km,
          buffer_minutes: saved.buffer_minutes,
          arrival_minutes: saved.arrival_minutes,
          fee_bands: saved.fee_bands,
          staff_ids: saved.staff_ids,
          service_ids: saved.service_ids,
        }
    setSaving(true)
    setBooked(null)
    try {
      const res = await saveHomeVisitSettings(branch, next)
      toast.success(t("homeVisits.saved"), { description: enabled ? t("homeVisits.savedOn", { branch: branchName, km: r, n: next.fee_bands.length }) : t("homeVisits.savedOff", { branch: branchName }) })
      onSaved(res.data)
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && e.reason === "home_bookings_first" && e.details) {
        setBooked(e.details as unknown as { n: number; bookings: ApiHomeOpenBooking[] })
        return
      }
      toast.error(t("homeVisits.errSave"), { retry: () => void save() })
    }
  }
  const dis = !edit || saving

  return (
    <div className="flex flex-col gap-4">
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{t("homeVisits.enabled")}</span>
          <span className="text-xs text-muted-foreground">{t("homeVisits.enabledText")}</span>
        </span>
        <Switch checked={enabled} onCheckedChange={setEnabled} disabled={dis} />
      </label>
      {enabled && (
        <>
          <div className="@container/hvs">
            <div className="grid gap-4 @min-[36rem]/hvs:grid-cols-3">
              <Field label={t("homeVisits.radius")} required error={tried ? errors.radius : undefined}>
                <Input value={radius} onChange={(e) => setRadius(e.target.value)} inputMode="numeric" disabled={dis} />
              </Field>
              <Field label={t("homeVisits.buffer")}>
                {(p) => (
                  <Select value={buffer} onValueChange={setBuffer} disabled={dis}>
                    <SelectTrigger {...p} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BUFFERS.map((m) => (
                        <SelectItem key={m} value={String(m)}>
                          {t("homeVisits.minutes", { n: m })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("homeVisits.arrival")}>
                {(p) => (
                  <Select value={arrival} onValueChange={setArrival} disabled={dis}>
                    <SelectTrigger {...p} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ARRIVAL.map((m) => (
                        <SelectItem key={m} value={String(m)}>
                          {t("homeVisits.arrivalValue", { n: m })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t("homeVisits.bands")}</legend>
            {bands.map((x, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-3">
                <Field label={i ? t("homeVisits.bandFrom", { from: bands[i - 1].maxKm || "—" }) : t("homeVisits.bandUpTo")} error={tried ? errors.bands[i].km : undefined}>
                  <Input value={x.maxKm} onChange={(e) => setBands((bs) => bs.map((y, j) => (j === i ? { ...y, maxKm: e.target.value } : y)))} inputMode="numeric" disabled={dis} />
                </Field>
                <Field label={t("homeVisits.fee")} error={tried ? errors.bands[i].fee : undefined}>
                  <Input value={x.fee} onChange={(e) => setBands((bs) => bs.map((y, j) => (j === i ? { ...y, fee: e.target.value } : y)))} inputMode="numeric" disabled={dis} />
                </Field>
                <Button
                  variant="outline"
                  size="icon"
                  className="mt-6"
                  aria-label={t("homeVisits.removeBand")}
                  disabled={dis || bands.length < 2}
                  onClick={() => setBands((bs) => bs.filter((_, j) => j !== i))}
                >
                  <Icon name="trash" size={20} />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={dis || bands.length >= MAX_BANDS}
              onClick={() => setBands((bs) => [...bs, { maxKm: String(Math.min(100, (num(bs[bs.length - 1]?.maxKm) || 0) + 15)), fee: "" }])}
            >
              <Icon name="add" size={20} />
              {t("homeVisits.addBand")}
            </Button>
            {tried && errors.cover && <p className="text-xs text-destructive">{errors.cover}</p>}
          </fieldset>
          <div className="grid items-stretch gap-4 md:grid-cols-2">
            <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{t("homeVisits.staff")}</legend>
              {saved.staff.map((d) => (
                <label key={d.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={staff.includes(d.id)} onCheckedChange={(v) => setStaff((s) => toggle(s, d.id, v === true))} disabled={dis} />
                  {b({ en: d.name_en, ar: d.name_ar })}
                </label>
              ))}
              {tried && errors.staff && <p className="text-xs text-destructive">{errors.staff}</p>}
            </fieldset>
            <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{t("homeVisits.services")}</legend>
              {saved.services.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={services.includes(s.id)} onCheckedChange={(v) => setServices((x) => toggle(x, s.id, v === true))} disabled={dis} />
                  {b({ en: s.name_en, ar: s.name_ar })}
                  <span className="text-xs text-muted-foreground">{l(t("homeVisits.serviceMeta", { n: s.minutes, fee: s.fee_sar }))}</span>
                </label>
              ))}
              {tried && errors.services && <p className="text-xs text-destructive">{errors.services}</p>}
            </fieldset>
          </div>
          <Note>{t("homeVisits.pickedByHand")}</Note>
        </>
      )}
      {booked && (
        <Note tone="warning">
          <span className="flex flex-col gap-1">
            <span className="font-medium">{t("homeVisits.bookingsFirst", { n: booked.n })}</span>
            {booked.bookings.map((x) => (
              <span key={x.appointment_id} className="tabular-nums">
                {dates.dayMonth(x.date)} · {x.time} · {b({ en: x.staff_en, ar: x.staff_ar })}
              </span>
            ))}
          </span>
        </Note>
      )}
      {tried && bad && (
        <Note tone="destructive" icon="danger">
          {t("homeVisits.errors")}
        </Note>
      )}
      {edit && (
        <div className="flex justify-end">
          <Button onClick={() => void save()} disabled={saving || (!enabled && !saved.on)} aria-busy={saving || undefined}>
            <Icon name="tick-circle" size={20} />
            {t("homeVisits.save")}
          </Button>
        </div>
      )}
    </div>
  )
}

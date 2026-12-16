"use client"

import * as React from "react"

import { useTranslations } from "next-intl"

import { useSampleData } from "@/components/shell/session"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { setHomeVisits, useHomeVisits, type HomeVisitSettings } from "@/lib/home-visits"
import { HOME_STAFF, servicesFor } from "@/modules/appointments/data"
import { canEditSection } from "./access"
import { useSetText } from "./frame"
import { Note, SetCard } from "./parts"
import { useBranches, writeAudit } from "./store"

const BUFFERS = [15, 20, 30, 45, 60]
const ARRIVAL = [15, 30, 45, 60]
const HOME_SERVICES = HOME_STAFF.flatMap((d) => servicesFor(d.id).map((s) => ({ ...s, staff: d.id })))

/**
 * Settings › Branches · Home visits (v13.0, not drawn yet: a simple card with our standard inputs and Select). Per branch:
 * on / off, the service area (radius from the branch), fee bands, the travel buffer kept around each home visit, the
 * arrival window, and which staff and services may be booked at home. Appointments reads it; off → Visit type shows only
 * In person · Telehealth there.
 */
export function HomeVisitsCard() {
  // D98, D49: on the real session the card stays visible and switched off (the API has no home visits yet).
  return useSampleData() ? <HomeVisitsCardOn /> : <HomeVisitsCardOff />
}

function HomeVisitsCardOff() {
  const { t } = useSetText()
  const ta = useTranslations("common.availability")
  return (
    <SetCard title={t("homeVisits.title")} sub={t("homeVisits.sub")}>
      <Note icon="info-circle">{ta("notAvailable")}</Note>
    </SetCard>
  )
}

function HomeVisitsCardOn() {
  const { t, b, l } = useSetText()
  const edit = canEditSection("branches")
  const branches = useBranches().filter((x) => x.status === "open")
  const [branch, setBranch] = React.useState(branches[0]?.key ?? "olaya")
  const saved = useHomeVisits(branch)
  return (
    <SetCard
      title={t("homeVisits.title")}
      sub={t("homeVisits.sub")}
      end={
        <Select value={branch} onValueChange={setBranch}>
          <SelectTrigger className="w-40" aria-label={t("homeVisits.branch")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {branches.map((br) => (
              <SelectItem key={br.key} value={br.key}>
                {b(br.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {/* Re-mount the form per branch / saved version so it starts from what's saved. */}
      <HomeVisitsForm key={`${branch}-${JSON.stringify(saved)}`} branch={branch} branchName={b(branches.find((x) => x.key === branch)?.name ?? { en: branch, ar: branch })} saved={saved} edit={edit} l={l} />
    </SetCard>
  )
}

function HomeVisitsForm({ branch, branchName, saved, edit, l }: { branch: string; branchName: string; saved: HomeVisitSettings; edit: boolean; l: (s: string) => string }) {
  const { t, b } = useSetText()
  const [enabled, setEnabled] = React.useState(saved.enabled)
  const [radius, setRadius] = React.useState(String(saved.radiusKm))
  const [bands, setBands] = React.useState(saved.feeBands.map((x) => ({ maxKm: String(x.maxKm), fee: String(x.fee) })))
  const [buffer, setBuffer] = React.useState(String(saved.bufferMin))
  const [arrival, setArrival] = React.useState(String(saved.arrivalMin))
  const [staff, setStaff] = React.useState(saved.staff)
  const [services, setServices] = React.useState(saved.services)
  const [tried, setTried] = React.useState(false)

  const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN)
  const r = num(radius)
  const errors = {
    radius: !(r >= 1 && r <= 100) ? t("homeVisits.errRadius") : undefined,
    bands: bands.map((x, i) => {
      const km = num(x.maxKm)
      const prev = i ? num(bands[i - 1].maxKm) : 0
      return {
        km: !(km > prev && km <= 100) ? t("homeVisits.errBandKm") : undefined,
        fee: !(num(x.fee) >= 0) ? t("homeVisits.errFee") : undefined,
      }
    }),
    cover: r >= 1 && bands.length && num(bands[bands.length - 1].maxKm) < r ? t("homeVisits.errCover", { km: r }) : undefined,
    staff: enabled && !staff.length ? t("homeVisits.errStaff") : undefined,
    services: enabled && !services.length ? t("homeVisits.errServices") : undefined,
  }
  const bad = !!errors.radius || errors.bands.some((x) => x.km || x.fee) || !!errors.cover || !!errors.staff || !!errors.services

  const save = () => {
    setTried(true)
    if (bad) return
    const next: HomeVisitSettings = {
      enabled,
      radiusKm: r,
      feeBands: bands.map((x) => ({ maxKm: num(x.maxKm), fee: num(x.fee) })),
      bufferMin: Number(buffer),
      arrivalMin: Number(arrival),
      staff,
      services,
    }
    setHomeVisits(branch, next)
    writeAudit({
      what: {
        en: `Home visits at ${branchName}: ${enabled ? `on · ${r} km · ${next.feeBands.map((x) => `≤${x.maxKm} km SAR ${x.fee}`).join(", ")} · buffer ${next.bufferMin} min` : "off"}`,
        ar: `الزيارات المنزلية في ${branchName}: ${enabled ? `شغالة · ${r} كم` : "موقفة"}`,
      },
      where: "branches",
    })
    toast.success(t("homeVisits.saved"), { description: enabled ? t("homeVisits.savedOn", { branch: branchName, km: r, n: next.feeBands.length }) : t("homeVisits.savedOff", { branch: branchName }) })
  }
  const toggle = (list: string[], set: (v: string[]) => void, k: string, on: boolean) => set(on ? [...list, k] : list.filter((x) => x !== k))
  const dis = !edit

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
              disabled={dis || bands.length >= 4}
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
              {HOME_STAFF.map((d) => (
                <label key={d.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={staff.includes(d.id)} onCheckedChange={(v) => toggle(staff, setStaff, d.id, v === true)} disabled={dis} />
                  {b(d.name)}
                </label>
              ))}
              {tried && errors.staff && <p className="text-xs text-destructive">{errors.staff}</p>}
            </fieldset>
            <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{t("homeVisits.services")}</legend>
              {HOME_SERVICES.map((s) => (
                <label key={s.key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={services.includes(s.key)} onCheckedChange={(v) => toggle(services, setServices, s.key, v === true)} disabled={dis} />
                  {b(s.name)}
                  <span className="text-xs text-muted-foreground">{l(t("homeVisits.serviceMeta", { n: s.minutes, fee: s.fee }))}</span>
                </label>
              ))}
              {tried && errors.services && <p className="text-xs text-destructive">{errors.services}</p>}
            </fieldset>
          </div>
          <Note>{t("homeVisits.preview", { km: Number.isNaN(r) ? "—" : r, n: arrival })}</Note>
        </>
      )}
      {tried && bad && <Note tone="destructive" icon="danger">{t("homeVisits.errors")}</Note>}
      {edit && (
        <div className="flex justify-end">
          <Button onClick={save}>
            <Icon name="tick-circle" size={20} />
            {t("homeVisits.save")}
          </Button>
        </div>
      )}
    </div>
  )
}

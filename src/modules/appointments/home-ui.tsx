"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { bi, type Bi } from "@/lib/mock/bi"
import { useHomeVisits } from "@/lib/home-visits"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { doctorByKey } from "@/modules/doctors/data"
import { rosterKeyOf, type Appointment, type DoctorId } from "./data"
import { addAddress, areaCheck, BRANCH_PIN, parsePin, pinText, useAllAddresses, type AddressLabel, type PatientAddress } from "./home"

/**
 * Home visits UI shared by booking and the overlays (v13.0): the area check note, address labels and the Add address
 * dialog (label, district, street and building, how to get in, map pin with a map picker or the patient's location link).
 */

/** v13.2: from the shared roster's role flag (therapist → "Therapist", anyone else on a home visit → "Nurse"). */
export const roleOf = (id: DoctorId) => (doctorByKey(rosterKeyOf(id))?.staffRole === "therapist" ? "therapist" : "nurse")

/** Drive time we allow for a distance (≈ 40 km/h in the city): Al Malqa, 12 km → 18 min. */
export const travelMin = (km: number) => Math.round(km * 1.5)

/** "Home · Al Malqa, Anas Bin Malik Rd, bldg 14, flat 6" */
export function useAddressText() {
  const t = useTranslations("appointments.home")
  const locale = useLocale()
  return {
    full: (a: PatientAddress) => t("addressOption", { label: t(`label.${a.label}`), district: bi(a.district, locale), street: bi(a.street, locale) }),
    short: (a: PatientAddress) => t("summary.whereValue", { label: t(`label.${a.label}`), district: bi(a.district, locale) }),
    street: (a: PatientAddress) => `${bi(a.district, locale)}${locale === "ar" ? "، " : ", "}${bi(a.street, locale)}`,
  }
}

/** Calendar blocks, agenda and list rows: "Home visit · Al Malqa" under a home visit (undefined for other visits). */
export function useHomeLine() {
  const t = useTranslations("appointments.home")
  const locale = useLocale()
  const all = useAllAddresses()
  return (a: Pick<Appointment, "home">) => {
    if (!a.home) return undefined
    const ad = all.find((x) => x.id === a.home!.addressId)
    return ad ? t("sub", { district: bi(ad.district, locale) }) : t("visit")
  }
}

/** Live area check: info strip inside the area (distance + fee band), amber strip outside it. */
export function AreaNote({ pin, compact, className }: { pin: { lat: number; lng: number }; compact?: boolean; className?: string }) {
  const t = useTranslations("appointments.home")
  const s = useHomeVisits()
  const c = areaCheck(pin, s)
  if (!c.inside)
    return (
      <p role="alert" className={cn("flex items-start gap-2.5 rounded-lg bg-warning-soft px-3 py-2.5 text-xs text-warning-soft-foreground", className)}>
        <Icon name="warning-2" size={16} className="shrink-0" />
        {t("outside", { max: s.radiusKm })}
      </p>
    )
  return (
    <p role="status" className={cn("flex items-start gap-2.5 rounded-lg bg-info-soft px-3 py-2.5 text-xs text-info-soft-foreground", className)}>
      {compact && <Icon name="info-circle" size={16} className="shrink-0" />}
      {compact ? t("insideShort", { branch: t("branch"), km: c.km, fee: c.fee! }) : t("inside", { branch: t("branch"), km: c.km, fee: c.fee!, n: s.arrivalMin })}
    </p>
  )
}

/* ================================================================== add address */

const LABELS: AddressLabel[] = ["home", "work", "family", "other"]

/** Map picker frame: Riyadh around the branch (lng 46.35–47.05 · lat 24.45–24.98), 1 unit = 0.001°. */
const MAP = { west: 46.35, north: 24.98, w: 700, h: 530 }
const toXY = (p: { lat: number; lng: number }) => ({ x: (p.lng - MAP.west) * 1000, y: (MAP.north - p.lat) * 1000 })
const KM_X = 1000 / (111.32 * Math.cos((BRANCH_PIN.lat * Math.PI) / 180))
const KM_Y = 1000 / 110.57

export function AddAddressDialog({
  patient,
  open,
  onOpenChange,
  onSaved,
}: {
  patient: { id: string; name: Bi }
  open: boolean
  onOpenChange: (o: boolean) => void
  onSaved: (id: string) => void
}) {
  const t = useTranslations("appointments.home.add")
  const th = useTranslations("appointments.home")
  const tt = useTranslations("appointments.home.toast")
  const tc = useTranslations("appointments.ov")
  const locale = useLocale()
  const settings = useHomeVisits()
  const first = bi(patient.name, locale).split(" ")[0]
  const [label, setLabel] = React.useState<AddressLabel>("home")
  const [district, setDistrict] = React.useState("")
  const [street, setStreet] = React.useState("")
  const [access, setAccess] = React.useState("")
  const [pinInput, setPinInput] = React.useState("")
  const [pinBy, setPinBy] = React.useState<PatientAddress["pinBy"]>("map")
  const [map, setMap] = React.useState(false)
  const [waiting, setWaiting] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const timer = React.useRef<number | undefined>(undefined)
  React.useEffect(() => () => window.clearTimeout(timer.current), [])

  const pin = parsePin(pinInput)
  const setPin = (p: { lat: number; lng: number }, by: PatientAddress["pinBy"]) => {
    setPinBy(by)
    setPinInput(`${pinText(p)} · ${t(`pinBy.${by}`)}`)
  }
  const errors = {
    district: !district.trim() ? t("districtRequired") : undefined,
    street: !street.trim() ? t("streetRequired") : undefined,
    pin: !pinInput.trim() ? t("pinRequired") : !pin ? t("pinBad") : undefined,
  }
  const bad = Object.values(errors).some(Boolean)

  const sendLink = () => {
    setWaiting(true)
    toast.success(tt("linkSent"), { description: tt("linkSentText", { name: first }) })
    // Prototype: the patient opens the link and shares their location a moment later.
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setWaiting(false)
      setPin({ lat: 24.8031, lng: 46.6195 }, "patient")
      toast.info(tt("shared", { name: first }))
    }, 2500)
  }

  const save = () => {
    setTried(true)
    if (bad || !pin) return
    const txt = (s: string): Bi => ({ en: s.trim(), ar: s.trim() })
    const id = addAddress({ patientId: patient.id, label, district: txt(district), street: txt(street), access: txt(access), lat: pin.lat, lng: pin.lng, pinBy })
    onSaved(id)
    onOpenChange(false)
    toast.success(tt("saved"), { description: tt("savedText", { name: first }) })
  }

  const picked = pin ? toXY(pin) : null
  const branch = toXY(BRANCH_PIN)

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="location"
      title={t("title")}
      description={t("sub", { name: first })}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button onClick={save}>
          <Icon name="tick-circle" size={24} />
          {t("save")}
        </Button>
      }
    >
      <Field label={t("label")} required>
        {(p) => (
          <Select value={label} onValueChange={(v) => setLabel(v as AddressLabel)}>
            <SelectTrigger {...p} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LABELS.map((k) => (
                <SelectItem key={k} value={k}>
                  {th(`label.${k}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("district")} required error={tried ? errors.district : undefined}>
        <Input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder={t("districtPlaceholder")} />
      </Field>
      <Field label={t("street")} required error={tried ? errors.street : undefined}>
        <Input value={street} onChange={(e) => setStreet(e.target.value)} placeholder={t("streetPlaceholder")} />
      </Field>
      <Field label={t("access")}>
        <Input value={access} onChange={(e) => setAccess(e.target.value)} placeholder={t("accessPlaceholder")} />
      </Field>
      <Field label={t("pin")} required error={tried ? errors.pin : undefined}>
        {(p) => (
          <div className="relative">
            <Icon name="location" size={20} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              {...p}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value)
                setPinBy("map")
              }}
              placeholder={t("pinPlaceholder")}
              className="ps-10 tabular-nums"
              dir="ltr"
              autoComplete="off"
            />
          </div>
        )}
      </Field>
      <div className="-mt-2 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setMap((m) => !m)} aria-expanded={map}>
          <Icon name="gps" size={20} />
          {map ? t("hideMap") : t("dropPin")}
        </Button>
        <Button variant="outline" size="sm" onClick={sendLink} disabled={waiting}>
          <Icon name="send-2" size={20} />
          {t("sendLink")}
        </Button>
      </div>
      {waiting && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("waiting", { name: first })}
        </p>
      )}
      {map && (
        <div className="flex flex-col gap-1.5">
          <svg
            viewBox={`0 0 ${MAP.w} ${MAP.h}`}
            role="img"
            aria-label={t("dropPin")}
            className="aspect-[70/53] w-full cursor-crosshair rounded-lg border bg-muted"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const x = ((e.clientX - r.left) / r.width) * MAP.w
              const y = ((e.clientY - r.top) / r.height) * MAP.h
              setPin({ lat: +(MAP.north - y / 1000).toFixed(4), lng: +(MAP.west + x / 1000).toFixed(4) }, "map")
            }}
          >
            <defs>
              <pattern id="hv-grid" width="50" height="50" patternUnits="userSpaceOnUse">
                <path d="M50 0H0V50" fill="none" stroke="var(--border)" strokeWidth="2" />
              </pattern>
            </defs>
            <rect width={MAP.w} height={MAP.h} fill="url(#hv-grid)" />
            {/* Ring roads, roughly */}
            <path d="M120 120 Q330 40 560 150 T620 420" fill="none" stroke="var(--card)" strokeWidth="10" />
            <path d="M60 380 Q300 300 680 330" fill="none" stroke="var(--card)" strokeWidth="10" />
            <ellipse cx={branch.x} cy={branch.y} rx={settings.radiusKm * KM_X} ry={settings.radiusKm * KM_Y} fill="var(--primary)" fillOpacity="0.06" stroke="var(--primary)" strokeDasharray="8 6" strokeWidth="2" />
            {settings.feeBands
              .filter((b) => b.maxKm < settings.radiusKm)
              .map((b) => (
                <ellipse key={b.maxKm} cx={branch.x} cy={branch.y} rx={b.maxKm * KM_X} ry={b.maxKm * KM_Y} fill="none" stroke="var(--primary)" strokeOpacity="0.4" strokeDasharray="4 6" strokeWidth="2" />
              ))}
            <circle cx={branch.x} cy={branch.y} r="10" fill="var(--primary)" />
            <text x={branch.x + 16} y={branch.y + 6} fontSize="22" fill="var(--foreground)">
              {t("branchPin")}
            </text>
            {picked && (
              <g transform={`translate(${picked.x} ${picked.y})`}>
                <path d="M0 0 C-14 -20 -18 -28 -18 -36 A18 18 0 1 1 18 -36 C18 -28 14 -20 0 0Z" fill="var(--destructive)" />
                <circle cy="-36" r="7" fill="var(--card)" />
              </g>
            )}
          </svg>
          <span className="text-xs text-muted-foreground">{t("mapHelp", { km: settings.radiusKm })}</span>
        </div>
      )}
      {pin && <AreaNote pin={pin} compact />}
      {tried && bad && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          {t("errors")}
        </p>
      )}
    </ResponsiveDialog>
  )
}

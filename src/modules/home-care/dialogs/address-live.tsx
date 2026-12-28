"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { addPatientAddress, type ApiPatientAddress, type ApiPatientAddressInput, type ApiPatientAddressLabel } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HcNotice } from "../parts"
import { useHcLive } from "../live-text"

const LABELS: ApiPatientAddressLabel[] = ["home", "work", "family", "other"]

/** "24.8031, 46.6195" in Saudi Arabia, or null. */
function parsePin(text: string): { lat: number; lng: number } | null {
  const m = /^\s*(\d{2}(?:\.\d+)?)\s*[,\s]\s*(\d{2}(?:\.\d+)?)\s*$/.exec(toLatinDigits(text))
  if (!m) return null
  const [lat, lng] = [Number(m[1]), Number(m[2])]
  return lat >= 16 && lat <= 33 && lng >= 34 && lng <= 56 ? { lat, lng } : null
}

/** The address window of Booking on the API: saved in the patient's file. The map and the location link are not connected, so a pin is typed or left out. */
export function AddressLive({ patient, first, onOpenChange, onSaved }: { patient: number; first: string; onOpenChange: (open: boolean) => void; onSaved: (address: ApiPatientAddress) => void }) {
  const { t, tl, refusal } = useHcLive()
  const th = useTranslations("appointments.home")
  const third = useTranslations("common.availability")("thirdParty")
  const [label, setLabel] = React.useState<ApiPatientAddressLabel>("home")
  const [district, setDistrict] = React.useState("")
  const [street, setStreet] = React.useState("")
  const [access, setAccess] = React.useState("")
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const at = parsePin(pin)
  const pinBad = pin.trim() !== "" && at === null

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!district.trim() || !street.trim() || pinBad) return
    setBusy(true)
    const body: ApiPatientAddressInput = { label, district: district.trim(), street: street.trim(), access: access.trim() || undefined, ...(at ?? {}) }
    try {
      const { data } = await addPatientAddress(patient, body)
      onSaved(data)
      onOpenChange(false)
      toast.success(tl("req.addressSaved"))
    } catch (e) {
      setBusy(false)
      setFailed(refusal(e) ?? tl("saveFailedText"))
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="location"
      title={th("add.title")}
      description={th("add.sub", { name: first })}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} loading={busy}>
          <Icon name="tick-circle" size={24} />
          {th("add.save")}
        </Button>
      }
    >
      <Field label={th("add.label")} required>
        {(p) => (
          <Select value={label} onValueChange={(v) => setLabel(v as ApiPatientAddressLabel)}>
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
      <Field label={th("add.district")} required error={tried && !district.trim() ? th("add.districtRequired") : undefined}>
        <Input value={district} maxLength={100} onChange={(e) => setDistrict(e.target.value)} placeholder={th("add.districtPlaceholder")} autoComplete="off" />
      </Field>
      <Field label={th("add.street")} required error={tried && !street.trim() ? th("add.streetRequired") : undefined}>
        <Input value={street} maxLength={200} onChange={(e) => setStreet(e.target.value)} placeholder={th("add.streetPlaceholder")} autoComplete="off" />
      </Field>
      <Field label={th("add.access")}>
        <Input value={access} maxLength={255} onChange={(e) => setAccess(e.target.value)} placeholder={th("add.accessPlaceholder")} autoComplete="off" />
      </Field>
      <Field label={th("add.pin")} helper={th("pinOptional")} error={tried && pinBad ? th("add.pinBad") : undefined}>
        <Input value={pin} maxLength={40} onChange={(e) => setPin(e.target.value)} placeholder={th("add.pinPlaceholder")} autoComplete="off" dir="ltr" className="rtl:text-right" />
      </Field>
      <div className="-mt-2 flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled title={third}>
            <Icon name="gps" size={24} />
            {th("add.dropPin")}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled title={third}>
            <Icon name="send-2" size={24} />
            {th("add.sendLink")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{third}</p>
      </div>
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

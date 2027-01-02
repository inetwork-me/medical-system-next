"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { can, holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { ApiBookingPatient, ApiHomeFeeBand } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { AddressLive } from "@/modules/home-care/dialogs/address-live"
import { useAddresses } from "@/modules/home-care/use-addresses"
import { Step } from "./new-appointment"

const PHONE = /^[0-9+() -]{7,24}$/

/** What the home part of the form holds: the address, the phone on the day, how to get in and the fee band picked by hand (D421). */
export function useHomePart(patient: ApiBookingPatient | null, on: boolean, bands: ApiHomeFeeBand[]) {
  const th = useTranslations("appointments.home")
  const t = useTranslations("homeCare.newRequest")
  const addresses = useAddresses(on && patient ? patient.id : null)
  const [picked, setPicked] = React.useState<number | null>(null)
  const [phoneEdit, setPhone] = React.useState<{ patient?: number; v: string } | null>(null)
  const [accessEdit, setAccess] = React.useState<{ address?: number; v: string } | null>(null)
  const [km, setKm] = React.useState<number | null>(null)

  const address = addresses.rows.find((a) => a.id === picked) ?? addresses.rows.find((a) => a.is_default) ?? addresses.rows[0]
  // A phone or a gate code belongs to one patient and one address: another pick starts empty.
  const phone = phoneEdit && phoneEdit.patient === patient?.id ? phoneEdit.v : ""
  const access = accessEdit && accessEdit.address === address?.id ? accessEdit.v : (address?.access ?? "")
  const band = bands.find((b) => b.max_km === km) ?? null
  const errors = {
    address: !address ? th("addressRequired") : !address.complete ? t("addressMissing") : undefined,
    phone: !PHONE.test(phone.trim()) ? th("phoneRequired") : undefined,
    // Without a band in Settings there is nothing to pick (only an ambulance can be asked for then).
    band: bands.length > 0 && !band ? th("feePickHint") : undefined,
  }
  return {
    addresses,
    address,
    phone,
    access,
    band,
    bands,
    errors,
    ok: !errors.address && !errors.phone && !errors.band,
    pickAddress: setPicked,
    setPhone: (v: string) => setPhone({ patient: patient?.id, v }),
    setAccess: (v: string) => setAccess({ address: address?.id, v }),
    pickBand: setKm,
  }
}
export type HomePart = ReturnType<typeof useHomePart>

/** Step 3 of a home visit: where we go and how to reach them. The distance is not measured, so the fee band is picked by hand. */
export function HomeStep({ part, patient, first, tried }: { part: HomePart; patient: ApiBookingPatient | null; first: string; tried: boolean }) {
  const t = useTranslations("appointments.new")
  const th = useTranslations("appointments.home")
  const [adding, setAdding] = React.useState(false)
  const { addresses, address, errors } = part
  const mayAdd = can("patients", "edit") || holdsPermission("homecare.requests.create")
  return (
    <Step n={3} title={th("step.title")} text={th("step.text")}>
      <div className="@container/hv flex flex-col gap-4">
        {/* One target for the home visit guide: the address, adding one, and the fee that goes with it. */}
        <div data-flow="ap-n-address" className="flex flex-col gap-4">
          {addresses.state === "loading" ? (
            <Skeleton className="h-14 w-full" />
          ) : addresses.state === "error" ? (
            <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              {t("service.loadFailed")}
              <Button variant="link" size="sm" onClick={addresses.retry}>
                {t("error.retry")}
              </Button>
            </p>
          ) : addresses.rows.length ? (
            <Field label={th("address")} required error={tried || (address && !address.complete) ? errors.address : undefined}>
              {(p) => (
                <Select value={address ? String(address.id) : ""} onValueChange={(v) => part.pickAddress(Number(v))}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue placeholder={th("addressPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {addresses.rows.map((a) => (
                      <SelectItem key={a.id} value={String(a.id)}>
                        {th("addressOption", { label: th(`label.${a.label}`), district: a.district, street: a.street ?? "—" })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          ) : (
            <p className={cn("rounded-lg bg-muted p-3 text-sm text-muted-foreground", tried && errors.address && "text-destructive")}>{patient ? th("noAddress") : t("patient.required")}</p>
          )}
          {patient && mayAdd && addresses.state === "ready" && (
            <button type="button" onClick={() => setAdding(true)} className="flex w-fit cursor-pointer items-center gap-2 text-sm text-primary hover:underline">
              <Icon name="location" size={24} className="text-foreground" />
              {addresses.rows.length ? th("addAnother") : th("addFirst")}
            </button>
          )}
          {part.bands.length > 0 && (
            <Field label={th("feePick")} required helper={part.band ? th("feeChosen", { fee: part.band.fee }) : th("feePickHint")} error={tried ? errors.band : undefined}>
              {(p) => (
                <Select value={part.band ? String(part.band.max_km) : ""} onValueChange={(v) => part.pickBand(Number(v))}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {part.bands.map((b) => (
                      <SelectItem key={b.max_km} value={String(b.max_km)}>
                        {th("feeOption", { km: b.max_km, fee: b.fee })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
        </div>
        <div className="grid gap-4 @min-[30rem]/hv:grid-cols-2">
          <Field label={th("phone")} required error={tried ? errors.phone : undefined}>
            <Input data-flow="ap-n-phone" value={part.phone} onChange={(e) => part.setPhone(e.target.value)} inputMode="tel" autoComplete="off" maxLength={24} dir="ltr" className="rtl:text-right" />
          </Field>
          <Field label={th("access")}>
            <Input data-flow="ap-n-access" value={part.access} onChange={(e) => part.setAccess(e.target.value)} placeholder={th("accessPlaceholder")} maxLength={300} autoComplete="off" />
          </Field>
        </div>
      </div>
      {adding && patient && (
        <AddressLive
          patient={patient.id}
          first={first}
          onOpenChange={setAdding}
          onSaved={(a) => {
            addresses.add(a)
            part.pickAddress(a.id)
          }}
        />
      )}
    </Step>
  )
}

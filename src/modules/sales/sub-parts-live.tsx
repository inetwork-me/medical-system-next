"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getSalesLookups, type ApiSalePlan, type ApiSalesMethod, type ApiSubscriberFile, type ApiSubscriptionPayment } from "@/lib/api"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PayLive } from "./counter-dialogs-live"
import { useSalesLive } from "./live"
import { usePlanPriceLive } from "./subscription-text-live"

/* Parts the dialogs of Subscriptions on the API share. */

export function CheckRowLive({ checked, onChange, disabled, note, children }: { checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean; note?: string; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Checkbox id={id} checked={checked} disabled={disabled} aria-describedby={note ? `${id}-note` : undefined} onCheckedChange={(v) => onChange?.(v === true)} />
        <Label htmlFor={id} className="text-sm font-normal">
          {children}
        </Label>
      </div>
      {note && (
        <span id={`${id}-note`} className="text-xs text-muted-foreground">
          {note}
        </span>
      )}
    </div>
  )
}

/** What Field gives its control. */
type FieldAria = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; "aria-required"?: boolean }

/** A text message the design sends: the SMS service is not connected, so it stays off and says so. */
export function SmsOff({ children }: { children: React.ReactNode }) {
  const thirdParty = useTranslations("common.availability")("thirdParty")
  return (
    <CheckRowLive checked={false} disabled note={thirdParty}>
      {children}
    </CheckRowLive>
  )
}

/** The open plans with their price. */
export function PlanSelect({ plans, value, onChange, flow, freeBare, ...aria }: { plans: ApiSalePlan[]; value: number | null; onChange: (id: number) => void; flow?: string; /** A free plan shows its name only. */ freeBare?: boolean } & FieldAria) {
  const { named } = useSalesLive()
  const price = usePlanPriceLive()
  return (
    <Select value={value === null ? "" : String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger {...aria} data-flow={flow} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {plans.map((p) => (
          <SelectItem key={p.id} value={String(p.id)}>
            {freeBare && p.price === null ? named(p) : `${named(p)} · ${price(p)}`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** The payment of a plan's fee: the counter's own dialog, with the shift of this person. Paid in cash until the card machine is connected (D49). */
export function FeePayLive({ toPay, patient, saving, onPay, onOpenChange }: { toPay: number; patient: Pick<ApiSubscriberFile, "name_en" | "name_ar">; saving: boolean; onPay: (payment: ApiSubscriptionPayment) => void; onOpenChange: (open: boolean) => void }) {
  const [shift, setShift] = React.useState<{ needed: boolean; open: boolean } | null>(null)
  React.useEffect(() => {
    const c = new AbortController()
    getSalesLookups(c.signal).then(
      ({ data }) => {
        if (!c.signal.aborted) setShift(data.shift)
      },
      () => {
        // Without the answer the API checks the shift itself when the payment is sent.
        if (!c.signal.aborted) setShift({ needed: false, open: true })
      }
    )
    return () => c.abort()
  }, [])
  const pay = (method: ApiSalesMethod, cash: number | null, card: number | null) => onPay({ method, cash, card, expected: toPay })
  return <PayLive toPay={toPay} points={null} customer={{ ...patient, mobile: null }} cashOff={!!shift && shift.needed && !shift.open} cardOff ready={shift !== null} saving={saving} onPay={pay} onOpenChange={onOpenChange} />
}

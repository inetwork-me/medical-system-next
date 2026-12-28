"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { createSaleOffer, saveLoyaltyRules, type ApiLoyalty, type ApiSaleOfferCategory, type ApiSaleOfferChannels, type ApiSaleOfferInput, type ApiSaleOfferType } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { WIDTH, useDialogActions, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { Note, num } from "./parts"

/* The dialogs of Offers and loyalty on the API (SAL-08): a new offer and the points rules. */

const CATEGORIES: ApiSaleOfferCategory[] = ["vitamins", "diabetes", "optical", "skin", "supplies"]
const CHANNELS: ApiSaleOfferChannels[] = ["both", "counter", "online"]
const TYPES: ApiSaleOfferType[] = ["secondHalf", "percent", "coupon"]

const whole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN)
const toDmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
/** "31/12/2026" → "2026-12-31"; null when it is not a day. */
function toIso(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim())
  if (!m) return null
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null
}

type Choice<T extends string> = { value: T; label: string; disabled?: boolean }

function Choose<T extends string>({ value, onChange, options, ...field }: { value: T; onChange: (v: T) => void; options: Choice<T>[] }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger {...field} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** New offer: 2nd at 50%, a percent off, or a coupon code with a percent. A bundle price is shown and off. An offer is not changed or stopped later. */
export function OfferLive({ onOpenChange, onSaved }: Open & { onSaved: () => void }) {
  const t = useTranslations("sales.dialog.offer")
  const tt = useTranslations("sales.toast")
  const tc = useTranslations("sales.category")
  const tl = useTranslations("sales.offers.live")
  const tv = useTranslations("sales.counter.live")
  const later = useTranslations("common.availability")("notAvailable")
  const { dates } = useSalesLive()
  const saveKey = useRequestKey()
  const [f, setF] = React.useState(() => ({ name: "", type: "secondHalf" as ApiSaleOfferType, pct: "", code: "", cat: "skin" as ApiSaleOfferCategory, channels: "both" as ApiSaleOfferChannels, from: toDmy(riyadhToday()), to: "" }))
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  /** The code the server refused. */
  const [taken, setTaken] = React.useState("")
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const from = toIso(f.from)
  const to = f.to.trim() ? toIso(f.to) : null
  const pct = whole(f.pct)
  const usesPct = f.type !== "secondHalf"
  const errs = {
    name: !f.name.trim() ? t("errName") : undefined,
    pct: usesPct && !(pct >= 1 && pct <= 50) ? t("errPct") : undefined,
    code: f.type !== "coupon" ? undefined : !f.code ? t("errCodeEmpty") : f.code === taken ? t("errCode") : undefined,
    from: !from ? t("errDate") : undefined,
    to: f.to.trim() && !to ? t("errDate") : to && from && to < from ? t("errEnds") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const onlineLater = f.channels === "counter" ? undefined : t("onlineLater", { state: later })
  const save = () => {
    setTried(true)
    if (invalid || saving || !from) return
    const input: ApiSaleOfferInput = {
      name: f.name.trim(),
      type: f.type,
      ...(usesPct && { percent: pct }),
      ...(f.type === "coupon" && { code: f.code }),
      category: f.cat,
      channels: f.channels,
      starts_on: from,
      ...(to && { ends_on: to }),
    }
    setSaving(true)
    createSaleOffer({ ...input, request_key: saveKey(input) }).then(
      () => {
        const text = tt("offerSavedText", { date: `${dates.dayMonth(from)} ${dates.year(from)}`, channels: tt(`offerChannels.${f.channels}`) })
        toast.success(tt("offerSaved"), { description: onlineLater ? `${text} · ${onlineLater}` : text })
        onSaved()
      },
      (e: unknown) => {
        setSaving(false)
        if (codeOf(e) === "code_used") return setTaken(f.code)
        toast.error(tl("saveFailed"), { description: tv("nothingSaved"), retry: save })
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save"), saving })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="ticket-discount" title={t("title")} description={t("sub")} width={WIDTH} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("name")} required error={tried ? errs.name : undefined}>
          <Input maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label={t("type")} required>
          {(c) => <Choose<ApiSaleOfferType | "bundle"> {...c} value={f.type} onChange={(v) => v !== "bundle" && set({ type: v })} options={[...TYPES.map((v) => ({ value: v, label: t(v) })), { value: "bundle", label: `${t("bundle")} · ${later}`, disabled: true }]} />}
        </Field>
        {usesPct && (
          <Field label={t("pct")} required error={tried ? errs.pct : undefined}>
            <Input inputMode="numeric" dir="ltr" maxLength={2} value={f.pct} onChange={(e) => set({ pct: toLatinDigits(e.target.value).replace(/\D/g, "") })} />
          </Field>
        )}
        {f.type === "coupon" && (
          <Field label={t("code")} required error={tried ? errs.code : undefined}>
            <Input dir="ltr" maxLength={20} autoComplete="off" value={f.code} onChange={(e) => set({ code: toLatinDigits(e.target.value).toUpperCase().replace(/[^\p{L}\p{N}_-]/gu, "") })} />
          </Field>
        )}
        <Field label={t("appliesTo")}>{(c) => <Choose {...c} value={f.cat} onChange={(v) => set({ cat: v })} options={CATEGORIES.map((v) => ({ value: v, label: tc(v) }))} />}</Field>
        <Field label={t("channels")} helper={onlineLater}>
          {(c) => <Choose {...c} value={f.channels} onChange={(v) => set({ channels: v })} options={CHANNELS.map((v) => ({ value: v, label: t(v) }))} />}
        </Field>
        <Field label={t("starts")} error={tried ? errs.from : undefined}>
          <Input dir="ltr" inputMode="numeric" maxLength={10} value={f.from} onChange={(e) => set({ from: toLatinDigits(e.target.value) })} placeholder="DD/MM/YYYY" />
        </Field>
        <Field label={t("ends")} error={tried ? errs.to : undefined}>
          <Input dir="ltr" inputMode="numeric" maxLength={10} value={f.to} onChange={(e) => set({ to: toLatinDigits(e.target.value) })} placeholder="DD/MM/YYYY" />
        </Field>
      </div>
      <Note>{t("rule")}</Note>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

/** Noor points: how many are earned for a riyal and how many a riyal costs. It says how many points the change touches. */
export function LoyaltyLive({ onOpenChange, loyalty, onSaved }: Open & { loyalty: ApiLoyalty; onSaved: (next: ApiLoyalty) => void }) {
  const t = useTranslations("sales.dialog.loyalty")
  const tt = useTranslations("sales.toast")
  const tl = useTranslations("sales.offers.live")
  const tv = useTranslations("sales.counter.live")
  const saveKey = useRequestKey()
  const [earn, setEarn] = React.useState(String(loyalty.rules.earn))
  const [burn, setBurn] = React.useState(String(loyalty.rules.burn))
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const e = whole(earn)
  const b = whole(burn.replace(/,/g, ""))
  const errs = { earn: !(e >= 1 && e <= 5) ? t("errEarn") : undefined, burn: !(b >= 50 && b <= 1000) ? t("errBurn") : undefined }
  const invalid = !!errs.earn || !!errs.burn
  const save = () => {
    setTried(true)
    if (invalid || saving) return
    const input = { earn: e, burn: b }
    setSaving(true)
    saveLoyaltyRules({ ...input, request_key: saveKey(input) }).then(
      ({ data }) => {
        toast.success(tt("loyaltySaved"), { description: tt("loyaltySavedText") })
        onSaved(data)
      },
      () => {
        setSaving(false)
        toast.error(tl("saveFailed"), { description: tv("nothingSaved"), retry: save })
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: save, label: t("save"), saving })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="ticket-discount" title={t("title")} description={t("sub")} width="sm:max-w-120" {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("earn")} required error={tried ? errs.earn : undefined}>
          <Input inputMode="numeric" dir="ltr" maxLength={1} value={earn} onChange={(x) => setEarn(toLatinDigits(x.target.value))} />
        </Field>
        <Field label={t("burn")} required error={tried ? errs.burn : undefined}>
          <Input inputMode="numeric" dir="ltr" maxLength={5} value={burn} onChange={(x) => setBurn(toLatinDigits(x.target.value))} />
        </Field>
      </div>
      <p className="text-sm text-muted-foreground">{t("open", { n: num(loyalty.open_points) })}</p>
      <Note>{t("rule")}</Note>
      {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

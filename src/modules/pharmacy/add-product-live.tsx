"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, createPharmacyProduct, type ApiPharmacyKind, type ApiPharmacyLookups, type ApiPharmacyProductSaved, type ApiStockName, type ApiStockVatClass } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MoneyInput, PacksInput, SupplierSelect, newRequestKey, parseNum } from "./dialog-fields"
import { Note, PackExpiryField, usePharmacyText } from "./parts"
import { daysUntil, marginOf } from "./rules"

const KINDS: ApiPharmacyKind[] = ["stomach", "heart", "pain", "antibiotics", "respiratory", "diabetes", "vitamins", "skin"]

/** 8, 12, 13 or 14 digits whose last one is the check digit of the others (GS1). */
function gtinOk(s: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(s)) return false
  const sum = [...s.slice(0, -1)].reverse().reduce((n, d, i) => n + Number(d) * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === Number(s.at(-1))
}

/**
 * Add a product on the API, with an optional first batch that is filled in whole or left empty. The SFDA register is an outside service that is not
 * connected, so its number is only stored and the field says so. A failed save keeps the form open with what was typed.
 */
export function AddPharmacyProductLive({ lookups, onOpenChange, onSaved }: { lookups: ApiPharmacyLookups; onOpenChange: (open: boolean) => void; onSaved: (p: ApiPharmacyProductSaved) => void }) {
  const t = useTranslations("pharmacy.add")
  const tr = useTranslations("pharmacy.receive")
  const tl = useTranslations("pharmacy.products.live")
  const tt = useTranslations("pharmacy.toast")
  const ta = useTranslations("pharmacy.actions")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const { pct } = usePharmacyText()
  const [f, setF] = React.useState({ name: "", kind: "stomach" as ApiPharmacyKind, supplier: "", gtin: "", sfda: "", vat: "zero" as ApiStockVatClass, storage: "room" as "room" | "fridge", rx: true, reorderAt: "20", reorderQty: "60" })
  const [fb, setFb] = React.useState<{ no: string; expiry?: string; qty: string; cost: string; price: string }>({ no: "", qty: "", cost: "", price: "" })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"saveFailed" | "alreadySaved" | null>(null)
  /** The barcode the server refused, with the product that has it. */
  const [taken, setTaken] = React.useState<{ gtin: string; by?: ApiStockName } | null>(null)
  const [requestKey] = React.useState(newRequestKey)
  const rxId = React.useId()
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const setBatch = (patch: Partial<typeof fb>) => setFb((x) => ({ ...x, ...patch }))

  const name = f.name.trim()
  const gtin = toLatinDigits(f.gtin).replace(/[\s-]/g, "")
  const ra = parseNum(f.reorderAt)
  const rq = parseNum(f.reorderQty)
  const n = parseNum(fb.qty)
  const c = parseNum(fb.cost)
  const s = parseNum(fb.price)
  const no = fb.no.trim().toUpperCase()
  const anyBatch = !!(no || fb.expiry || fb.qty || fb.cost || fb.price)
  const batchFull = !!no && !!fb.expiry && n > 0 && Number.isInteger(n) && c > 0 && s > 0
  const errs = {
    name: !name ? t("errors.required") : undefined,
    supplier: !f.supplier ? t("errors.required") : undefined,
    gtin: !gtin ? undefined : taken?.gtin === gtin ? (taken.by ? t("errors.gtinTaken", { name: ar ? taken.by.name_ar : taken.by.name_en }) : tl("gtin")) : gtinOk(gtin) ? undefined : tl("gtin"),
    reorderAt: !Number.isInteger(ra) ? t("errors.whole") : undefined,
    reorderQty: !Number.isInteger(rq) || rq <= 0 ? t("errors.whole") : undefined,
    batch: !anyBatch ? undefined : !batchFull ? t("errors.batch") : daysUntil(fb.expiry!, lookups.today) < 0 ? tr("errors.expired") : s < c ? tr("errors.belowCost") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  const save = () => {
    setTried(true)
    setFailed(null)
    if (invalid || saving) return
    setSaving(true)
    createPharmacyProduct({
      request_key: requestKey,
      name,
      kind: f.kind,
      supplier_id: Number(f.supplier),
      gtin: gtin || null,
      sfda_code: f.sfda || null,
      vat_class: f.vat,
      cold_chain: f.storage === "fridge",
      rx: f.rx,
      reorder_point: ra,
      reorder_qty: rq,
      first_batch: anyBatch && fb.expiry ? { batch_no: no, expires_on: fb.expiry, qty: n, cost: c, price: s } : null,
    }).then(
      ({ data }) => {
        toast.success(tt("productAdded", { name: ar ? data.short_ar : data.short_en }), { description: data.batch ? tt("productAddedBatch", { batch: data.batch.batch_no }) : tt("productAddedText") })
        onSaved(data)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError) {
          if (e.takenBy || e.fieldErrors?.gtin) return setTaken({ gtin, by: e.takenBy })
          if (e.status === 409) return setFailed("alreadySaved")
        }
        setFailed("saveFailed")
      }
    )
  }

  const e = (k: keyof typeof errs) => (tried ? errs[k] : undefined)
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="add"
      title={t("title")}
      description={t("text")}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={saving}>
          <Icon name="add" size={16} />
          {t("submit")}
        </Button>
      }
    >
      <Field label={t("name")} required error={e("name")}>
        <Input maxLength={160} value={f.name} onChange={(ev) => set({ name: ev.target.value })} placeholder={t("namePh")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("category")}>
          {(ctl) => (
            <Select value={f.kind} onValueChange={(v) => set({ kind: v as ApiPharmacyKind })}>
              <SelectTrigger {...ctl} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`cat.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <SupplierSelect suppliers={lookups.suppliers} label={t("supplier")} value={f.supplier} onChange={(v) => set({ supplier: v })} error={e("supplier")} />
        <Field label={t("barcode")} error={e("gtin")}>
          <Input dir="ltr" inputMode="numeric" maxLength={20} value={f.gtin} onChange={(ev) => set({ gtin: ev.target.value })} startIcon={<Icon name="scan-barcode" size={16} />} />
        </Field>
        <Field label={t("sfda")} helper={tv("thirdParty")}>
          <Input dir="ltr" inputMode="numeric" maxLength={20} value={f.sfda} onChange={(ev) => set({ sfda: toLatinDigits(ev.target.value).replace(/[^A-Za-z0-9-]/g, "") })} />
        </Field>
        <Field label={t("vat")}>
          {(ctl) => (
            <Select value={f.vat} onValueChange={(v) => set({ vat: v as ApiStockVatClass })}>
              <SelectTrigger {...ctl} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="zero">{t("vatOpt.0")}</SelectItem>
                <SelectItem value="standard">{t("vatOpt.15")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("storage")}>
          {(ctl) => (
            <Select value={f.storage} onValueChange={(v) => set({ storage: v as "room" | "fridge" })}>
              <SelectTrigger {...ctl} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="room">{t("storageOpt.room")}</SelectItem>
                <SelectItem value="fridge">{t("storageOpt.fridge")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("reorderAt")} helper={t("reorderAtHint")} error={e("reorderAt")}>
          <PacksInput value={f.reorderAt} onChange={(v) => set({ reorderAt: v })} />
        </Field>
        <Field label={t("reorderQty")} error={e("reorderQty")}>
          <PacksInput value={f.reorderQty} onChange={(v) => set({ reorderQty: v })} />
        </Field>
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox id={rxId} checked={f.rx} onCheckedChange={(v) => set({ rx: v === true })} className="mt-0.5" />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor={rxId} className="text-sm font-medium">
            {t("rx")}
          </Label>
          <span className="text-xs text-muted-foreground">{t("rxText")}</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm font-semibold whitespace-nowrap text-foreground">{t("firstBatch")}</span>
        <span aria-hidden className="h-px flex-1 bg-border" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("batchNo")}>
          <Input dir="ltr" maxLength={40} value={fb.no} onChange={(ev) => setBatch({ no: ev.target.value })} />
        </Field>
        <Field label={t("expiry")}>
          {(ctl) => <PackExpiryField id={ctl.id} describedBy={ctl["aria-describedby"]} value={fb.expiry} onChange={(v) => setBatch({ expiry: v })} hint={tr("expiryHint")} />}
        </Field>
        <Field label={t("qty")}>
          <PacksInput value={fb.qty} onChange={(v) => setBatch({ qty: v })} />
        </Field>
        <Field label={t("cost")}>
          <MoneyInput value={fb.cost} onChange={(v) => setBatch({ cost: v })} />
        </Field>
        <Field label={t("price")} className="sm:col-span-2" helper={c > 0 && s > 0 ? <span className={s >= c ? "text-success" : "text-destructive"}>{t("margin", { pct: pct(marginOf(s, c)) })}</span> : undefined}>
          <MoneyInput value={fb.price} onChange={(v) => setBatch({ price: v })} />
        </Field>
      </div>
      {e("batch") && <Note tone="destructive">{errs.batch}</Note>}
      <Note>{t("note")}</Note>
      {tried && invalid && !errs.batch ? <Note tone="destructive">{t("errors.summary")}</Note> : failed && <Note tone="destructive">{tl(failed)}</Note>}
    </ResponsiveDialog>
  )
}

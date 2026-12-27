"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiPharmacyKind, ApiPharmacyLookups, ApiStockVatClass } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PacksInput, SupplierSelect } from "./dialog-fields"

const KINDS: ApiPharmacyKind[] = ["stomach", "heart", "pain", "antibiotics", "respiratory", "diabetes", "vitamins", "skin"]

/** What Add a product and Edit product ask for. `kind` and `supplier` are "" while the product has none of the choices. */
export type ProductForm = {
  name: string
  kind: ApiPharmacyKind | ""
  supplier: string
  gtin: string
  sfda: string
  vat: ApiStockVatClass
  storage: "room" | "fridge"
  rx: boolean
  reorderAt: string
  reorderQty: string
}

/** 8, 12, 13 or 14 digits whose last one is the check digit of the others (GS1). */
export function gtinOk(s: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(s)) return false
  const sum = [...s.slice(0, -1)].reverse().reduce((n, d, i) => n + Number(d) * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === Number(s.at(-1))
}

/** The fields of both dialogs. `kindNow` names a category the list has no choice for; `rxLocked` keeps a controlled drug on prescription. */
export function ProductFields({
  f,
  set,
  suppliers,
  error,
  kindNow,
  rxLocked,
}: {
  f: ProductForm
  set: (patch: Partial<ProductForm>) => void
  suppliers: ApiPharmacyLookups["suppliers"]
  error: (field: "name" | "supplier" | "gtin" | "reorderAt" | "reorderQty") => string | undefined
  kindNow?: string
  rxLocked?: boolean
}) {
  const t = useTranslations("pharmacy.add")
  const tv = useTranslations("common.availability")
  const rxId = React.useId()
  return (
    <>
      <Field label={t("name")} required error={error("name")}>
        <Input maxLength={160} value={f.name} onChange={(ev) => set({ name: ev.target.value })} placeholder={t("namePh")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("category")}>
          {(ctl) => (
            <Select value={f.kind} onValueChange={(v) => set({ kind: v as ApiPharmacyKind })}>
              <SelectTrigger {...ctl} className="w-full">
                <SelectValue placeholder={kindNow} />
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
        <SupplierSelect suppliers={suppliers} label={t("supplier")} value={f.supplier} onChange={(v) => set({ supplier: v })} error={error("supplier")} />
        <Field label={t("barcode")} error={error("gtin")}>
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
        <Field label={t("reorderAt")} helper={t("reorderAtHint")} error={error("reorderAt")}>
          <PacksInput value={f.reorderAt} onChange={(v) => set({ reorderAt: v })} />
        </Field>
        <Field label={t("reorderQty")} error={error("reorderQty")}>
          <PacksInput value={f.reorderQty} onChange={(v) => set({ reorderQty: v })} />
        </Field>
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox id={rxId} checked={f.rx} disabled={rxLocked} onCheckedChange={(v) => set({ rx: v === true })} className="mt-0.5" />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor={rxId} className="text-sm font-medium">
            {t("rx")}
          </Label>
          <span className="text-xs text-muted-foreground">{t("rxText")}</span>
        </div>
      </div>
    </>
  )
}

"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, createStockProduct, type ApiStockCategory, type ApiStockName, type ApiStockProduct, type ApiStockVatClass } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CheckRow, parseMoney } from "./form-parts"
import { Note } from "./parts"

const CATEGORIES: ApiStockCategory[] = ["medicines", "diabetes", "vitamins", "optical", "skin", "supplies"]

/**
 * Add a product on the API. The barcode register is an outside service that is not connected, so the scan hint says so and nothing is filled in. The server
 * gives the SKU and checks the barcode again; a failed save keeps the form open with what was typed.
 */
export function AddProductLive({ onOpenChange, onSaved }: { onOpenChange: (open: boolean) => void; onSaved: (p: ApiStockProduct) => void }) {
  const t = useTranslations("stock.dialog.product")
  const tl = useTranslations("stock.products.live")
  const tc = useTranslations("stock.category")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const [f, setF] = React.useState({ gtin: "", sfda: "", name: "", category: "medicines" as ApiStockCategory, price: "", vat: "zero" as ApiStockVatClass, rx: false, controlled: false })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  /** What the server refused, for the value it refused: the message goes as soon as the value changes. */
  const [taken, setTaken] = React.useState<{ gtin: string; by: ApiStockName } | null>(null)
  const [refused, setRefused] = React.useState<{ gtin?: string; name?: string; price?: string }>({})
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  const gtin = f.gtin.trim()
  const name = f.name.trim()
  const price = parseMoney(f.price)
  const errs = {
    gtin:
      !/^(\d{8}|\d{12,14})$/.test(gtin) || refused.gtin === gtin
        ? t("errGtin")
        : taken?.gtin === gtin
          ? t("errGtinTaken", { name: ar ? taken.by.name_ar : taken.by.name_en })
          : undefined,
    name: !name || refused.name === name ? t("errName") : undefined,
    price: !(price > 0) || refused.price === f.price ? t("errPrice") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  const add = () => {
    setTried(true)
    setFailed(false)
    if (invalid || saving) return
    setSaving(true)
    createStockProduct({ gtin, sfda_code: f.sfda || null, name, category: f.category, price, vat_class: f.vat, rx: f.rx, controlled: f.controlled }).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("productAdded"), { description: tt("productAddedText") })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.takenBy) return setTaken({ gtin, by: e.takenBy })
        const bad = e instanceof ApiError ? e.fieldErrors : undefined
        if (bad?.gtin || bad?.name || bad?.price) return setRefused({ gtin: bad.gtin && gtin, name: bad.name && name, price: bad.price && f.price })
        setFailed(true)
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="box"
      title={t("title")}
      description={
        <>
          {t("sub")}
          <span className="block text-xs">{tv("thirdParty")}</span>
        </>
      }
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={add} disabled={saving}>
          {t("add")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("gtin")} required error={tried ? errs.gtin : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.gtin} onChange={(e) => set({ gtin: e.target.value })} />
        </Field>
        <Field label={t("sfda")}>
          <Input inputMode="numeric" dir="ltr" maxLength={20} value={f.sfda} onChange={(e) => set({ sfda: e.target.value.replace(/[^A-Za-z0-9-]/g, "") })} />
        </Field>
      </div>
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input maxLength={160} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("category")} required>
          {(c) => (
            <Select value={f.category} onValueChange={(v) => set({ category: v as ApiStockCategory, vat: v === "medicines" ? "zero" : "standard" })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {tc(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("price")} required error={tried ? errs.price : undefined}>
          <Input inputMode="decimal" dir="ltr" value={f.price} onChange={(e) => set({ price: e.target.value })} />
        </Field>
        <Field label={t("vat")}>
          {(c) => (
            <Select value={f.vat} onValueChange={(v) => set({ vat: v as ApiStockVatClass })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="zero">{t("vat0")}</SelectItem>
                <SelectItem value="standard">{t("vat15")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-2.5">
        <CheckRow checked={f.rx} onChange={(v) => set({ rx: v })}>
          {t("rx")}
        </CheckRow>
        <CheckRow checked={f.controlled} onChange={(v) => set({ controlled: v, rx: v ? true : f.rx })}>
          {t("controlled")}
        </CheckRow>
      </div>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : failed && <Note tone="destructive">{tl("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

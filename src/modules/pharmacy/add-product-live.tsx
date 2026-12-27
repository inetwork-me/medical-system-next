"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, createPharmacyProduct, type ApiPharmacyLookups, type ApiPharmacyProductSaved, type ApiStockName } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MoneyInput, PacksInput, newRequestKey, parseNum } from "./dialog-fields"
import { Note, PackExpiryField, usePharmacyText } from "./parts"
import { ProductFields, gtinOk, type ProductForm } from "./product-fields-live"
import { daysUntil, marginOf } from "./rules"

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
  const ar = useLocale() === "ar"
  const { pct } = usePharmacyText()
  const [f, setF] = React.useState<ProductForm>({ name: "", kind: "stomach", supplier: "", gtin: "", sfda: "", vat: "zero", storage: "room", rx: true, reorderAt: "20", reorderQty: "60" })
  const [fb, setFb] = React.useState<{ no: string; expiry?: string; qty: string; cost: string; price: string }>({ no: "", qty: "", cost: "", price: "" })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"saveFailed" | "alreadySaved" | null>(null)
  /** The barcode the server refused, with the product that has it. */
  const [taken, setTaken] = React.useState<{ gtin: string; by?: ApiStockName } | null>(null)
  const [requestKey] = React.useState(newRequestKey)
  const set = (patch: Partial<ProductForm>) => setF((x) => ({ ...x, ...patch }))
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
    if (invalid || saving || !f.kind) return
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
      <ProductFields f={f} set={set} suppliers={lookups.suppliers} error={e} />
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

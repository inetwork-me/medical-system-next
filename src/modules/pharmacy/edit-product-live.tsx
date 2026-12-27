"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, updatePharmacyProductDetails, type ApiPharmacyLookups, type ApiPharmacyProductPage, type ApiStockName } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { parseNum } from "./dialog-fields"
import { Note, usePharmacyText } from "./parts"
import { ProductFields, gtinOk, type ProductForm } from "./product-fields-live"

const level = (n: number | null) => (n === null ? "" : String(n))

/**
 * Edit product on the API: the fields of Add a product without the first batch. What was saved with other rules in Stock (a barcode, a category this list
 * does not have, a level never set) stays as it is while it is not touched. When someone else saved in between, the server refuses, the page loads the
 * product again behind the dialog, and what was typed stays until the dialog is closed.
 */
export function EditPharmacyProductLive({ p, lookups, onOpenChange, onSaved, onStale }: { p: ApiPharmacyProductPage; lookups: ApiPharmacyLookups; onOpenChange: (open: boolean) => void; onSaved: (p: ApiPharmacyProductPage) => void; onStale: () => void }) {
  const t = useTranslations("pharmacy.add")
  const tc = useTranslations("pharmacy.category")
  const tl = useTranslations("pharmacy.products.live")
  const tt = useTranslations("pharmacy.toast")
  const ta = useTranslations("pharmacy.actions")
  const { ar } = usePharmacyText()
  // The product the form was opened on: a refresh behind the dialog must not let an old form through.
  const [was] = React.useState(p)
  const [f, setF] = React.useState<ProductForm>({
    name: ar ? p.name_ar : p.name_en,
    kind: p.edit.kind ?? "",
    supplier: p.edit.supplier_id === null ? "" : String(p.edit.supplier_id),
    gtin: p.gtin ?? "",
    sfda: p.sfda_code ?? "",
    vat: p.vat_class,
    storage: p.cold_chain ? "fridge" : "room",
    rx: p.rx,
    reorderAt: level(p.reorder.point),
    reorderQty: level(p.reorder.qty),
  })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState<"saveFailed" | "changed" | null>(null)
  /** The barcode the server refused, with the product that has it. */
  const [taken, setTaken] = React.useState<{ gtin: string; by?: ApiStockName } | null>(null)

  const name = f.name.trim()
  const gtin = toLatinDigits(f.gtin).replace(/[\s-]/g, "")
  const ra = parseNum(f.reorderAt)
  const rq = parseNum(f.reorderQty)
  const sameAt = f.reorderAt === level(was.reorder.point)
  const sameQty = f.reorderQty === level(was.reorder.qty)
  const errs = {
    name: !name ? t("errors.required") : undefined,
    supplier: !f.supplier ? t("errors.required") : undefined,
    gtin: !gtin || gtin === was.gtin ? undefined : taken?.gtin === gtin ? (taken.by ? t("errors.gtinTaken", { name: ar ? taken.by.name_ar : taken.by.name_en }) : tl("gtin")) : gtinOk(gtin) ? undefined : tl("gtin"),
    reorderAt: !sameAt && !Number.isInteger(ra) ? t("errors.whole") : undefined,
    reorderQty: !sameQty && (!Number.isInteger(rq) || rq <= 0) ? t("errors.whole") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  const save = () => {
    setTried(true)
    setFailed(null)
    if (invalid || saving) return
    setSaving(true)
    updatePharmacyProductDetails(was.id, {
      version: was.edit.version,
      locale: ar ? "ar" : "en",
      name,
      kind: f.kind || null,
      supplier_id: f.supplier ? Number(f.supplier) : null,
      gtin: gtin || null,
      sfda_code: f.sfda || null,
      vat_class: f.vat,
      cold_chain: f.storage === "fridge",
      rx: f.rx,
      reorder_point: sameAt ? was.reorder.point : ra,
      reorder_qty: sameQty ? was.reorder.qty : rq,
    }).then(
      ({ data }) => {
        toast.success(tt("productSaved", { name: ar ? data.short_ar : data.short_en }))
        onSaved(data)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError) {
          if (e.takenBy || e.fieldErrors?.gtin) return setTaken({ gtin, by: e.takenBy })
          if (e.status === 409) {
            onStale()
            return setFailed("changed")
          }
        }
        setFailed("saveFailed")
      }
    )
  }

  const sub = ar ? p.sub_ar : p.sub_en
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="edit-2"
      title={t("editTitle")}
      description={t("text")}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={saving}>
          {t("save")}
        </Button>
      }
    >
      <ProductFields
        f={f}
        set={(patch) => setF((x) => ({ ...x, ...patch }))}
        suppliers={lookups.suppliers}
        error={(k) => (tried ? errs[k] : undefined)}
        kindNow={sub ? `${tc(p.category)} › ${sub}` : tc(p.category)}
        rxLocked={p.edit.rx_locked}
      />
      <Note>{t("note")}</Note>
      {tried && invalid ? <Note tone="destructive">{t("errors.summary")}</Note> : failed && <Note tone="destructive">{failed === "changed" ? t("errors.changed") : tl("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

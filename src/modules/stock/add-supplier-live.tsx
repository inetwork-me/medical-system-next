"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, createStockSupplier, type ApiStockPayDays, type ApiStockSupplier } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Note } from "./parts"

const PAY_DAYS: ApiStockPayDays[] = [30, 45, 60, 90]

type Refused = { name?: string; cr?: string; vat?: string; email?: string }

/**
 * Add a supplier on the API. The commercial register is an outside service that is not connected, and the form says so. The server checks the numbers and the
 * duplicates again; a failed save keeps the form open with what was typed.
 */
export function AddSupplierLive({ onOpenChange, onSaved }: { onOpenChange: (open: boolean) => void; onSaved: (s: ApiStockSupplier) => void }) {
  const t = useTranslations("stock.dialog.supplier")
  const tl = useTranslations("stock.suppliers.live")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const [f, setF] = React.useState({ name: "", cr: "", vat: "", pay: 30 as ApiStockPayDays, email: "" })
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  /** The supplier that has the name or the registration, for the pair the server refused: the message goes when either changes. */
  const [taken, setTaken] = React.useState<{ name: string; cr: string; by: string } | null>(null)
  const [refused, setRefused] = React.useState<Refused>({})
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  const name = f.name.trim()
  const cr = f.cr.trim()
  const vat = f.vat.trim()
  const email = f.email.trim()
  const errs = {
    name: !name || refused.name === name ? t("errName") : taken?.name === name && taken.cr === cr ? t("errTaken", { name: taken.by }) : undefined,
    cr: !/^\d{10}$/.test(cr) || refused.cr === cr ? t("errCr") : undefined,
    vat: !/^3\d{13}3$/.test(vat) || refused.vat === vat ? t("errVat") : undefined,
    email: email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || refused.email === email) ? t("errEmail") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  const add = () => {
    setTried(true)
    setFailed(false)
    if (invalid || saving) return
    setSaving(true)
    createStockSupplier({ name, cr_number: cr, vat_number: vat, pay_days: f.pay, orders_email: email || null }).then(
      (res) => {
        onSaved(res.data)
        toast.success(tt("supplierAdded"), { description: tt("supplierAddedText") })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.takenBy) return setTaken({ name, cr, by: ar ? e.takenBy.name_ar : e.takenBy.name_en })
        const bad = e instanceof ApiError ? e.fieldErrors : undefined
        if (bad?.name || bad?.cr_number || bad?.vat_number || bad?.orders_email)
          return setRefused({ name: bad.name && name, cr: bad.cr_number && cr, vat: bad.vat_number && vat, email: bad.orders_email && email })
        setFailed(true)
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="truck"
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
      <Field label={t("name")} required error={tried ? errs.name : undefined}>
        <Input maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("cr")} required error={tried ? errs.cr : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.cr} onChange={(e) => set({ cr: e.target.value })} />
        </Field>
        <Field label={t("vat")} required error={tried ? errs.vat : undefined}>
          <Input inputMode="numeric" dir="ltr" value={f.vat} onChange={(e) => set({ vat: e.target.value })} />
        </Field>
        <Field label={t("payDays")}>
          {(c) => (
            <Select value={String(f.pay)} onValueChange={(v) => set({ pay: PAY_DAYS.find((d) => String(d) === v) ?? 30 })}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAY_DAYS.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {t("payDaysN", { n: d })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("email")} error={tried ? errs.email : undefined}>
          <Input type="email" dir="ltr" maxLength={160} value={f.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
      </div>
      {tried && invalid ? <Note tone="destructive">{t("errFix")}</Note> : failed && <Note tone="destructive">{tl("saveFailed")}</Note>}
    </ResponsiveDialog>
  )
}

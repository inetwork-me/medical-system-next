"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { RadioGroup } from "radix-ui"

import type { ApiCounterBatch, ApiCounterProduct, ApiSaleLineInput, ApiSkipReason } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { batchesFor } from "./counter-lines"
import { OVERRIDE_REASONS } from "./data"
import { Chip, Note, usePharmacyText } from "./parts"
import { daysUntil, expiryBucket } from "./rules"

/** Pick a batch on the API session: the batches that can be sold now in selling order. Any other than the first needs a reason, which is saved with the sale line. */
export function CounterBatchLive({
  line,
  lines,
  product,
  preselect,
  today,
  onPick,
  onOpenChange,
}: {
  line: ApiSaleLineInput
  lines: ApiSaleLineInput[]
  product: ApiCounterProduct
  preselect?: number
  today: string
  onPick: (batch: ApiCounterBatch, reason: ApiSkipReason | null) => void
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations("pharmacy.change")
  const ta = useTranslations("pharmacy.actions")
  const tt = useTranslations("pharmacy.toast")
  const { ar, pack } = usePharmacyText()
  const order = batchesFor(product, lines, line)
  const rec = order[0]
  const [picked, setPicked] = React.useState(String(preselect ?? line.batch_id))
  const [reason, setReason] = React.useState<ApiSkipReason | "">("")
  const [tried, setTried] = React.useState(false)
  const chosen = order.find((x) => String(x.id) === picked)
  const skipping = !!chosen && chosen.id !== rec?.id
  const short = ar ? product.short_ar : product.short_en
  const reasonText = (k: ApiSkipReason) => t(`reasons.${k}`, { batch: chosen?.batch_no ?? "", skipped: rec?.batch_no ?? "" })
  const save = () => {
    setTried(true)
    if (!chosen || (skipping && !reason)) return
    onPick(chosen, skipping && reason ? reason : null)
    if (skipping && reason) toast.success(tt("batchChanged", { name: short, batch: chosen.batch_no }), { description: tt("batchChangedText", { reason: reasonText(reason) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="arrow-swap-horizontal"
      title={t("title")}
      description={t("text", { name: short, n: line.qty })}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ph-batch-save" onClick={save} disabled={!chosen}>
          {chosen ? t("submit", { batch: chosen.batch_no }) : ta("changeBatch")}
        </Button>
      }
    >
      <RadioGroup.Root data-flow="ph-batch-options" value={picked} onValueChange={setPicked} className="flex flex-col gap-3" aria-label={t("title")}>
        {order.map((x, i) => (
          <div key={x.id} className="relative">
            <RadioOption
              value={String(x.id)}
              className={i === 0 ? "pe-24" : undefined}
              title={i === 0 ? t("recommended", { batch: x.batch_no }) : x.batch_no}
              description={t("line", {
                date: pack(x.expires_on),
                days: i === 0 ? t("days", { n: daysUntil(x.expires_on, today) }) : "",
                supplier: (ar ? x.supplier?.name_ar : x.supplier?.name_en) ?? "—",
                left: x.qty,
              })}
            />
            {i === 0 && (
              <Chip tone={expiryBucket({ expiry: x.expires_on }, today) === "later" ? "success" : "warning"} dot className="pointer-events-none absolute end-3 top-3">
                {t("sellFirst")}
              </Chip>
            )}
          </div>
        ))}
      </RadioGroup.Root>
      {skipping && rec && <Note tone="warning">{t("skipping", { batch: rec.batch_no })}</Note>}
      {skipping && (
        <Field label={t("reason")} required helper={t("reasonHint")} error={tried && !reason ? t("reasonRequired") : undefined}>
          {(ctl) => (
            <Select value={reason} onValueChange={(v) => setReason(v as ApiSkipReason)}>
              <SelectTrigger {...ctl} data-flow="ph-reason" className="w-full">
                <SelectValue placeholder={t("reasonPh")} />
              </SelectTrigger>
              <SelectContent>
                {OVERRIDE_REASONS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {reasonText(k)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
    </ResponsiveDialog>
  )
}

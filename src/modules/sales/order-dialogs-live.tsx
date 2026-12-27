"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cancelSalesOrder, reprintSalesOrder, type ApiInvoiceRequestLimit, type ApiSalesOrder, type ApiSalesOrderCancelReason, type ApiSalesReprintReason } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Radios, Shown, useDialogActions, WIDTH, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { KvRows, Note, ltr } from "./parts"

/* The two dialogs of the order page on the API (SAL-03). The server decides whether a refund or a copy needs an approval. */

type Shared = Open & {
  order: ApiSalesOrder
  /** The customer as the page shows it. */
  name: string
  paid: string
  onDone: (o: ApiSalesOrder) => void
  /** The page handles a refusal that is about the order itself: it changed, or a refund waits. */
  shared: (e: unknown) => boolean
}

/** Cancel an order that has not left: a credit note for all of it, the packs back on the shelf. A refund above the person's limit waits, and so does the order. */
export function CancelOrderLive({ order: o, name, paid, onDone, shared, onOpenChange }: Shared) {
  const t = useTranslations("sales.dialog.cancel")
  const to = useTranslations("sales.order")
  const tv = useTranslations("sales.order.live")
  const tt = useTranslations("sales.toast")
  const tm = useTranslations("billing.method")
  const tp = useTranslations("treasury.pay")
  const tu = useTranslations("common.availability")
  const ta = useTranslations("sales.actions")
  const { money } = useSalesLive()
  const saveKey = useRequestKey()
  const smsId = React.useId()
  const [reason, setReason] = React.useState<ApiSalesOrderCancelReason>("asked")
  const [saving, setSaving] = React.useState(false)
  const sex = o.customer?.kind === "patient" && !o.customer.hidden ? (o.customer.sex === "male" ? "m" : "f") : "other"

  const go = () => {
    if (saving) return
    setSaving(true)
    cancelSalesOrder(o.no, { reason, request_key: saveKey({ reason }) }).then(
      ({ data }) => {
        if (data.state === "requested") toast.info(to("cancelWaiting"), { description: data.credit_note ? tt("refundedText", { id: ltr(data.credit_note) }) : undefined })
        else toast.success(tt("cancelled"), { description: data.method ? tt("cancelledText", { amount: money(data.amount), method: tm(data.method) }) : undefined })
        onDone(data.order)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (shared(e)) return
        switch (codeOf(e)) {
          case "no_open_shift":
            return void toast.warning(tp("refundNoShift"))
          case "shift_cash_short":
            return void toast.warning(tp("refundShort"))
          case "card_not_paid":
            return void toast.warning(tv("cardUnpaid"))
        }
        toast.error(tv("cancelFailed"), { description: tv("errorText"), retry: go })
      }
    )
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !saving && onOpenChange(open)}
      icon="trash"
      tone="destructive"
      title={t("title")}
      description={
        <>
          {ltr(o.no)} · {name}
        </>
      }
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={go} loading={saving}>
          {t("confirm")}
        </Button>
      }
    >
      <KvRows
        boxed
        rows={[
          [t("paid"), <bdi key="p">{[money(o.totals.total), paid].filter(Boolean).join(" · ")}</bdi>],
          [
            t("refund"),
            <span key="r" className="flex flex-col gap-0.5">
              {t("refundText", { sex })}
              <span className="text-xs text-muted-foreground">{tu("thirdParty")}</span>
            </span>,
          ],
        ]}
      />
      <Field label={t("reason")} required>
        {() => (
          <Radios
            label={t("reason")}
            value={reason}
            onChange={setReason}
            options={[
              { value: "asked", title: t("asked", { sex }) },
              { value: "out_of_stock", title: t("outOfStock") },
              { value: "other", title: t("other") },
            ]}
          />
        )}
      </Field>
      <div className="flex items-start gap-2">
        <Checkbox id={smsId} checked={false} disabled aria-describedby={`${smsId}-why`} />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor={smsId} className="text-sm font-normal">
            {t("sms", { sex })}
          </Label>
          <span id={`${smsId}-why`} className="text-xs text-muted-foreground">
            {tu("thirdParty")}
          </span>
        </div>
      </div>
    </ResponsiveDialog>
  )
}

const WHY: { value: ApiSalesReprintReason; word: "customer" | "lost" | "insurer" }[] = [
  { value: "patient", word: "customer" },
  { value: "lost", word: "lost" },
  { value: "insurer", word: "insurer" },
]
const covers = (limit: number | null, copy: number) => limit === null || copy <= limit

/** Print the receipt again. A copy within the person's limit prints at once; a later one is asked for, and prints once after the approval. */
export function ReprintOrderLive({
  order: o,
  can,
  name,
  paid,
  onDone,
  onPrint,
  shared,
  onOpenChange,
}: Shared & { can: NonNullable<ApiSalesOrder["can"]["reprint"]>; onPrint: (copy: number, mark: boolean) => void }) {
  const t = useTranslations("sales.dialog.reprint")
  const tv = useTranslations("sales.order.live")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const tb = useTranslations("billing.req")
  const tl = useTranslations("billing.req.live")
  const { when } = useSalesLive()
  const saveKey = useRequestKey()
  const markId = React.useId()
  const [why, setWhy] = React.useState<ApiSalesReprintReason | "">("")
  const [mark, setMark] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const now = can.approved || covers(can.limit, can.next)
  const approver = (copy: number, from: ApiInvoiceRequestLimit = can) => from.approvers.find((a) => covers(a.limit, copy))?.role ?? "admin"
  const errWhy = !why ? t("errWhy") : undefined

  const go = () => {
    setTried(true)
    if (!why || saving || can.waiting) return
    setSaving(true)
    reprintSalesOrder(o.no, { reason: why, request_key: saveKey({ reason: why }) }).then(
      ({ data }) => {
        const id = ltr(data.request_no)
        if (data.copy !== null) {
          toast.success(tt("copyPrinted", { n: data.copy }), { description: tt("copyPrintedText") })
          onPrint(data.copy, mark)
        } else
          toast.success(tt("copyAsked", { n: data.next }), {
            description: data.waits_for === "branch_manager" ? tt("copyAskedManager", { id }) : data.waits_for === "finance" ? tb("toFinance", { id }) : data.waits_for === "admin" ? tl("toAdmin", { id }) : tt("copyAskedText", { id }),
          })
        onDone(data.order)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (shared(e)) return
        const code = codeOf(e)
        if (code === "already_waiting") return void toast.warning(tl("alreadyWaiting"))
        if (code === "no_receipt") return void toast.warning(tv("noReceipt"))
        toast.error(tl("failed"), { description: tv("errorText"), retry: go })
      }
    )
  }
  const note = () => {
    if (tried && errWhy) return <Note tone="destructive">{t("errFix")}</Note>
    if (can.waiting) return <Note tone="warning">{tl("alreadyWaiting")}</Note>
    if (can.approved) return <Note>{tl("reprintNoteReady", { n: can.next })}</Note>
    if (!now) {
      const role = approver(can.next)
      const who = role === "treasurer" ? t("treasurer") : role === "branch_manager" ? t("manager") : role === "finance" ? t("finance") : null
      return <Note tone="warning">{who ? t("noteThis", { n: can.next, who }) : tl("reprintNoteOver", { n: can.next, role })}</Note>
    }
    if (can.limit === null) return <Note>{tl("reprintNoteFree")}</Note>
    const first = Math.floor(can.limit) + 1
    const role = approver(first)
    return <Note>{first === 3 && role === "treasurer" ? t("note") : first === 3 && role === "branch_manager" ? t("noteManager") : tl("reprintNote", { n: first, role })}</Note>
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: now ? ta("reprintGo") : ta("reprintAsk"), saving, disabled: !!can.waiting })
  return (
    <ResponsiveDialog open onOpenChange={(open) => !saving && onOpenChange(open)} icon="printer" title={t("title")} description={<bdi>{t("sub", { id: ltr(o.no), name })}</bdi>} width={WIDTH} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("receipt")}>{t("receiptValue", { id: ltr(o.no), how: paid || "—" })}</Shown>
        <Shown label={t("printed")}>{t("printedValue", { n: can.printed, when: when(o.at) })}</Shown>
      </div>
      <Field label={t("why")} required error={tried ? errWhy : undefined}>
        {() => <Segmented value={why as ApiSalesReprintReason} onValueChange={setWhy} aria-label={t("why")} className="w-full *:flex-1" options={WHY.map((w) => ({ value: w.value, label: t(w.word) }))} />}
      </Field>
      <div className="flex items-center gap-2">
        <Checkbox id={markId} checked={mark} onCheckedChange={(v) => setMark(v === true)} />
        <Label htmlFor={markId} className="text-sm font-normal">
          {t("copyMark")}
        </Label>
      </div>
      {note()}
    </ResponsiveDialog>
  )
}

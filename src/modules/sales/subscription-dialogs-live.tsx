"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { changeSubscriptionItems, openSubscriberPatient, refillSubscription, type ApiSubscriberFile, type ApiSubscription, type ApiSubscriptionItem, type ApiSubscriptionPayment } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { WIDTH, useDialogActions, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { KvRows, Note, ltr, num } from "./parts"
import { CheckRowLive, FeePayLive } from "./sub-parts-live"
import { useSave, useSubDay, useSubItem, useSubRefusal } from "./subscription-text-live"

/* The two dialogs of the Subscription page on the API (SAL-10): refill now and change the items. */

type Props = Open & { sub: ApiSubscription; onDone: () => void; /** The page is out of date: read it again. */ onStale: () => void }

/** After these the next refill is not the one on the screen any more. */
const OVER = ["refill_moved", "already_paused", "already_ended", "not_found"]

/** Refill now: what goes and what the patient pays; the order is made when it is paid. */
export function RefillLive({ onOpenChange, sub, onDone, onStale }: Props) {
  const t = useTranslations("sales.dialog.refill")
  const tb = useTranslations("sales.sub")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const ts = useTranslations("sales")
  const later = useTranslations("common.availability")("notAvailable")
  const { money, named, branch } = useSalesLive()
  const day = useSubDay()
  const { problem } = useSubItem()
  const key = useRequestKey()
  const refusal = useSubRefusal()
  const { saving, refused, setRefused, save } = useSave()
  const [out, setOut] = React.useState<number[]>([])
  const [paying, setPaying] = React.useState(false)
  const [over, setOver] = React.useState(false)

  const refill = sub.refill
  const items = sub.items ?? []
  const blocked = items.filter((i) => i.problem !== null)
  const rx = sub.prescription
  const doctor = rx?.doctor ? named(rx.doctor) : tb("live.theDoctor")
  const pickup = sub.how === "pickup"
  const ready = refill?.state === "ready"
  const noRefills = refill?.state === "no_refills"
  const agreed = blocked.every((i) => out.includes(i.id))

  const send = (payment?: ApiSubscriptionPayment) => {
    const body = { next_on: sub.next_on, leave_out: blocked.map((i) => i.id), payment }
    void save(
      () =>
        refillSubscription(sub.id, { ...body, request_key: key(body) }).catch((e: unknown) => {
          // A refusal is about the refill, not about the payment.
          if (refusal(e)) setPaying(false)
          if (OVER.includes(codeOf(e) ?? "")) setOver(true)
          throw e
        }),
      ({ data }) => {
        toast.success(tt("refillMade", { id: ltr(data.sale.no) }), { description: tt("skippedText", { date: day(data.next_on) }) })
        onDone()
      },
      onStale
    )
  }
  const go = () => {
    if (!refill) return
    setRefused(null)
    if (refill.to_pay > 0) return setPaying(true)
    send()
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("refill"), saving, disabled: !ready || !agreed || over })
  if (paying && refill) return <FeePayLive toPay={refill.to_pay} patient={sub.patient} saving={saving} onPay={send} onOpenChange={(o) => !o && setPaying(false)} />

  const going = items.length - blocked.length
  const count = ts(sub.medicines ? "medicines" : "items", { n: ready ? going : items.length })
  const primary =
    noRefills && rx ? (
      <UnavailableTip>
        <Button disabled>{ta("askDoctor", { doctor })}</Button>
      </UnavailableTip>
    ) : (
      a.primary
    )
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="repeat" title={t("title")} description={named(sub.patient)} width={WIDTH} secondary={a.secondary} primary={primary}>
      {!over && (
        <KvRows
          boxed
          rows={[
            [t("items"), rx ? t("itemsRx", { items: count, rx: ltr(rx.no) }) : count],
            ...(ready && refill ? [[t("pays"), t("paysText", { amount: money(refill.to_pay), method: tb("payCounter") })] as [string, string]] : []),
            // No day or time is promised: nothing plans the deliveries yet.
            pickup ? [t("pickup"), `${t("pickupText", { branch })} · ${later}`] : [t("delivery"), `${t("deliveryText")} · ${later}`],
          ]}
        />
      )}
      {!over && ready && blocked.length > 0 && (
        <ul className="flex flex-col gap-3">
          {blocked.map((i) => (
            <li key={i.id} className="flex flex-col gap-2">
              <Note tone="warning">{problem(i)}</Note>
              <CheckRowLive checked={out.includes(i.id)} disabled={saving} onChange={(v) => setOut((o) => (v ? [...o, i.id] : o.filter((id) => id !== i.id)))}>
                {tb("leaveOut")}
              </CheckRowLive>
            </li>
          ))}
        </ul>
      )}
      {refill?.state === "nothing_to_send" && (
        <Note tone="warning">
          {blocked.map((i) => (
            <span key={i.id} className="block">
              {problem(i)}
            </span>
          ))}
        </Note>
      )}
      {refill?.state === "plan_ended" && <Note tone="warning">{tb("live.planEnded")}</Note>}
      {noRefills && <Note tone="warning">{rx ? t("noRefills", { rx: ltr(rx.no), doctor }) : tb("live.noRefills")}</Note>}
      {!over && ready && refill && <Note>{t("moves", { date: day(refill.next_on) })}</Note>}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}

/** The most the API takes of a product without a prescription. */
const MOST = 999

/** The open prescriptions of the patient, read when the dialog opens. */
function usePrescriptions(patientId: number) {
  const [list, setList] = React.useState<NonNullable<ApiSubscriberFile["prescriptions"]> | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    openSubscriberPatient(patientId, c.signal).then(
      ({ data }) => {
        if (!c.signal.aborted) setList(data.prescriptions ?? [])
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [patientId, tick])
  return {
    list,
    failed,
    again: () => {
      setFailed(false)
      setTick((n) => n + 1)
    },
  }
}

/** What goes from the next refill on: keep or take out, the number, and medicines of an open prescription. */
export function ItemsLive({ onOpenChange, sub, onDone, onStale }: Props) {
  const t = useTranslations("sales.dialog.items")
  const tb = useTranslations("sales.sub.live")
  const to = useTranslations("sales.order.live")
  const tt = useTranslations("sales.toast")
  const { named } = useSalesLive()
  const { saving, refused, save } = useSave()
  const [kept, setKept] = React.useState<Record<number, number>>({})
  const [added, setAdded] = React.useState<Record<number, number>>({})
  const [tried, setTried] = React.useState(false)
  const open = usePrescriptions(sub.patient.id)
  // The number stays while an item is off, so ticking it again brings it back.
  const [off, setOff] = React.useState<number[]>([])

  const start = sub.items ?? []
  const qtyOf = (i: ApiSubscriptionItem) => Math.min(kept[i.id] ?? i.qty, i.max ?? MOST)
  const on = start.filter((i) => !off.includes(i.id))
  const has = new Set(start.map((i) => i.prescription_item_id))
  const offers = (open.list ?? []).map((rx) => ({ ...rx, items: rx.items.filter((l) => !has.has(l.id)) })).filter((rx) => rx.items.length > 0)
  const adding = offers.flatMap((rx) => rx.items).filter((l) => l.id in added)
  // A refill holds the medicines of one prescription.
  const mine = on.some((i) => i.prescription_item_id !== null) ? (sub.prescription?.no ?? null) : (offers.find((rx) => rx.items.some((l) => l.id in added))?.no ?? null)
  const err = on.length + adding.length === 0 ? t("errNone") : undefined

  const go = () => {
    setTried(true)
    if (err) return
    const body = {
      items: on.map((i) => ({ id: i.id, qty: qtyOf(i) })),
      add: adding.map((l) => ({ prescription_item_id: l.id, qty: added[l.id] })),
    }
    void save(
      () => changeSubscriptionItems(sub.id, body),
      () => {
        toast.success(tt("itemsSaved"), { description: tt("itemsSavedText") })
        onDone()
      },
      () => {
        onStale()
        open.again()
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("save"), saving })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="repeat" title={t("title")} description={t("sub")} width={WIDTH} {...a}>
      <div className="flex flex-col gap-3">
        {start.map((i) => (
          <ItemRow
            key={i.id}
            name={named(i)}
            checked={!off.includes(i.id)}
            disabled={saving}
            onChecked={(v) => setOff((x) => (v ? x.filter((id) => id !== i.id) : [...x, i.id]))}
            qty={qtyOf(i)}
            max={i.max}
            onQty={(n) => setKept((k) => ({ ...k, [i.id]: n }))}
          />
        ))}
        {open.list === null && !open.failed && <Skeleton className="h-6 w-full" />}
        {offers.map((rx) => (
          <div key={rx.id} className="flex flex-col gap-3">
            <span className="text-xs text-muted-foreground">{tb("addFrom", { rx: ltr(rx.no) })}</span>
            {rx.items.map((l) => (
              <ItemRow
                key={l.id}
                name={named(l)}
                checked={l.id in added}
                disabled={saving || (mine !== null && mine !== rx.no)}
                onChecked={(v) => setAdded((x) => (v ? { ...x, [l.id]: l.qty } : Object.fromEntries(Object.entries(x).filter(([id]) => Number(id) !== l.id))))}
                qty={added[l.id] ?? l.qty}
                max={l.qty}
                onQty={(n) => setAdded((x) => ({ ...x, [l.id]: n }))}
              />
            ))}
          </div>
        ))}
        {open.failed && (
          <div className="flex items-center gap-3">
            <span className="flex-1 text-xs text-muted-foreground">{tb("addFailed")}</span>
            <Button variant="outline" size="sm" onClick={open.again}>
              {to("retry")}
            </Button>
          </div>
        )}
      </div>
      {sub.prescription && <Note>{t("rxNote", { rx: ltr(sub.prescription.no) })}</Note>}
      {tried && err && <Note tone="destructive">{err}</Note>}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}

function ItemRow({ name, checked, disabled, onChecked, qty, max, onQty }: { name: string; checked: boolean; disabled: boolean; onChecked: (v: boolean) => void; qty: number; /** What the prescription allows at a time. */ max: number | null; onQty: (n: number) => void }) {
  const ta = useTranslations("sales.actions")
  const tb = useTranslations("sales.sub.live")
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <CheckRowLive checked={checked} disabled={disabled} onChange={onChecked}>
          {name}
        </CheckRowLive>
      </div>
      {checked && (
        <div className="flex shrink-0 items-center gap-2" role="group" aria-label={tb("qty", { name })}>
          <Button variant="outline" size="icon" className="size-8" disabled={disabled || qty <= 1} aria-label={ta("decrease", { name })} onClick={() => onQty(qty - 1)}>
            <Icon name="minus" size={16} />
          </Button>
          <span className="w-6 text-center text-sm tabular-nums" aria-live="polite">
            {num(qty)}
          </span>
          <Button variant="outline" size="icon" className="size-8" disabled={disabled || qty >= (max ?? MOST)} aria-label={ta("increase", { name })} onClick={() => onQty(qty + 1)}>
            <Icon name="add" size={16} />
          </Button>
        </div>
      )}
    </div>
  )
}

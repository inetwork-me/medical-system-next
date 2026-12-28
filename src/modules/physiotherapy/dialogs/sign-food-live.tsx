"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiPhysioFoodPlan, ApiPhysioFoodVersion, ApiPhysioMealSlot } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { PinField } from "@/modules/imaging/exam/live/order-dialogs"
import { validPinShape } from "@/modules/records/pin"
import { Notice, ltrRun } from "../parts"
import { useFoodText } from "../plan/food-text"
import { useApiName, usePlanLive } from "../plan/frame-live"

/**
 * Overlay · Sign the food plan, only when the signature needs an answer: the allergies that a meal may hold, the meals to open for a patient whose plan the
 * dietitian must make, or the PIN. The API checks all three again.
 */
export function SignFoodLive({
  data,
  food,
  busy,
  onSign,
  onClose,
}: {
  data: ApiPhysioFoodPlan
  food: ApiPhysioFoodVersion
  busy: boolean
  onSign: (confirmed: boolean, opened: ApiPhysioMealSlot[], pin: string | null) => Promise<"wrong" | undefined>
  onClose: () => void
}) {
  const t = useTranslations("physiotherapy.food")
  const ts = useTranslations("send")
  const name = useApiName()
  const text = useFoodText()
  const { plan: p } = usePlanLive()
  const [confirmed, setConfirmed] = React.useState(false)
  const [opened, setOpened] = React.useState<ApiPhysioMealSlot[]>([])
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [wrong, setWrong] = React.useState(false)
  const hits = text.hits(food)
  const only = text.dietitianOnly(data.file)
  const mustOpen = only !== null && !food.written && food.meals.length > 0
  const ok = (hits.length === 0 || confirmed) && (!mustOpen || food.meals.every((m) => opened.includes(m.slot)))

  const sign = async () => {
    setTried(true)
    setWrong(false)
    if (!ok || busy || (data.pin_required && !validPinShape(pin))) return
    if ((await onSign(hits.length > 0, opened, data.pin_required ? pin : null)) === "wrong") {
      setPin("")
      setTried(false)
      setWrong(true)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t("live.signTitle")}
      description={<bdi>{`${name(p.patient)} · ${ltrRun(p.no)}`}</bdi>}
      icon="tick-circle"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {ts("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void sign()} disabled={!ok || busy}>
          <Icon name="tick-circle" size={20} />
          {t("sign")}
        </Button>
      }
    >
      {mustOpen && (
        <>
          <Notice tone="warning" title={only}>
            {t("live.openEach")}
          </Notice>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {food.meals.map((m) => (
              <li key={m.slot} className="flex flex-col gap-2 border-b px-3 py-2.5 last:border-b-0">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{t(`slot.${m.slot}`)}</span>
                  {opened.includes(m.slot) ? (
                    <Icon name="tick-circle" size={20} className="text-success" />
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => setOpened([...opened, m.slot])} aria-label={t("live.openMeal", { meal: t(`slot.${m.slot}`) })}>
                      {t("live.open")}
                    </Button>
                  )}
                </div>
                {opened.includes(m.slot) && (
                  <p className="text-xs whitespace-pre-line text-muted-foreground">
                    <bdi>{m.text}</bdi>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {hits.length > 0 && (
        <>
          <Notice tone="warning">
            <span className="flex flex-col gap-1">
              {hits.map((h) => (
                <span key={h}>
                  <bdi>{h}</bdi>
                </span>
              ))}
            </span>
          </Notice>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox checked={confirmed} disabled={busy} onCheckedChange={(on) => setConfirmed(on === true)} />
            {t("live.confirmAllergies")}
          </label>
        </>
      )}
      {data.pin_required && <PinField value={pin} onChange={setPin} tried={tried} wrong={wrong} />}
    </ResponsiveDialog>
  )
}

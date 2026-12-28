"use client"

import { useTranslations } from "next-intl"

import { ApiError } from "@/lib/api"
import { toast } from "@/components/ds/toast"

/** The code a step was refused with: the API's own word, or the general one. */
export const refusalOf = (e: unknown) => (e instanceof ApiError ? (e.reason ?? e.refused?.code ?? e.code) : null)

/**
 * What a refused step of a plan does: the plan changed in the meantime → say so and read it again (`changed`); a rule → its reason; no answer →
 * the window stays with what was typed, and Try again.
 */
export function useStepError() {
  const t = useTranslations("physiotherapy.planSteps")
  return (e: unknown, step: { again: () => void; changed: () => void }) => {
    const code = refusalOf(e)
    if (e instanceof ApiError && (e.status === 409 || e.status === 404) && code !== "slot_taken") {
      toast.warning(t("changed"))
      step.changed()
      return
    }
    if (code && t.has(`refused.${code}` as never)) {
      toast.warning(t(`refused.${code}` as never))
      return
    }
    if (e instanceof ApiError && e.status === 403) {
      toast.warning(t("refused.forbidden"))
      return
    }
    toast.error(t("failed"), { description: t("failedText"), retry: step.again })
  }
}

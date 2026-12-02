"use client"

import { useTranslations } from "next-intl"

import { EmptyState, LoadingState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { useOwnerSession } from "./owner-session"

/** After sign-in: says honestly that the owner dashboard (OWN-02) and the hospital groups (OWN-03) are not built yet. */
export function OwnerHome() {
  const t = useTranslations("owner.home")
  const { state, retry } = useOwnerSession()
  if (state.status === "loading") return <LoadingState title={t("loading")} />
  if (state.status === "error")
    return <EmptyState icon="danger" title={t("error")} description={t("errorHint")} actions={<Button onClick={retry}>{t("retry")}</Button>} />
  return <EmptyState icon="info-circle" title={t("title")} description={t("description")} />
}

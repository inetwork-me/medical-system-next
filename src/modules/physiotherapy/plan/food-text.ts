"use client"

import { useTranslations } from "next-intl"

import type { ApiPhysioFoodPlan, ApiPhysioFoodVersion } from "@/lib/api"

/** A number with commas, read left to right. */
export const fmt = (n: number) => n.toLocaleString("en-US")

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const

/** Sentences of the food plan that more than one part of the page says. */
export function useFoodText() {
  const t = useTranslations("physiotherapy.food")
  const tr = useTranslations("physiotherapy")
  return {
    /** "3 meals + snacks · 2,200 kcal · 140 g protein": what is there, and the targets a day. */
    summary: (food: ApiPhysioFoodVersion) =>
      t("live.mealsText", {
        meals: food.meals.filter((m) => m.slot !== "snack").length,
        snacks: food.meals.some((m) => m.slot === "snack") ? "yes" : "no",
        kcal: fmt(food.kcal),
        protein: food.protein_g,
      }),
    hits: (food: ApiPhysioFoodVersion) => food.allergy_hits.map((h) => t("allergyHit", { meal: t(`slot.${h.slot}`), allergy: h.allergy })),
    /** Why the dietitian has to make this plan, or null. */
    dietitianOnly: (file: ApiPhysioFoodPlan["file"]) =>
      file.dietitian_only.length ? t("live.dietitianOnly", { list: file.dietitian_only.map((r) => t(`live.reason.${r}`)).join(tr("listSep")) }) : null,
  }
}

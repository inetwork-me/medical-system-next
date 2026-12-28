"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import type { ApiPhysioFoodVersion, ApiPhysioPlanFrame } from "@/lib/api"
import { org } from "@/lib/org"
import { riyadhToday } from "@/modules/labs/worklist-source"
import { Latin } from "../parts"
import { fmt, useFoodText } from "./food-text"
import { riyadhDay, useApiName } from "./frame-live"

/**
 * The signed food plan on paper for the patient: the clinic, both dates, the meals, the targets and rules, and the dietitian who signed it. It never prints the
 * diagnosis, nor the reason of the plan, which may name it. It opens the browser's print window once and goes away.
 */
export function FoodPaper({ plan: p, food, copies, onDone }: { plan: ApiPhysioPlanFrame; food: ApiPhysioFoodVersion; copies: number; onDone: () => void }) {
  const t = useTranslations("physiotherapy.food")
  const text = useFoodText()
  const name = useApiName()
  const dates = useDates()
  const clinic = org()
  const rules = (
    [
      [t("live.rule.protein"), t("live.gramsADay", { n: food.protein_g })],
      [t("live.rule.water"), food.water],
      [t("live.rule.snacks"), food.snacks],
      [t("live.rule.cutDown"), food.cut_down],
      [t("live.rule.checkIn"), food.check_in],
      [t("targetWeight"), food.target_weight_kg === null ? null : String(food.target_weight_kg)],
    ] as [string, string | null][]
  ).filter(([, value]) => value)
  const doneRef = React.useRef(onDone)
  React.useEffect(() => {
    doneRef.current = onDone
  })
  React.useEffect(() => {
    const done = () => doneRef.current()
    window.addEventListener("afterprint", done)
    let gone = false
    // The logo first: a picture that is still loading would be missing on the paper.
    const logos = [...document.querySelectorAll<HTMLImageElement>("[data-physio-list] img")].map((i) => i.decode().catch(() => undefined))
    void Promise.all(logos).then(() => window.setTimeout(() => !gone && window.print(), 0))
    return () => {
      gone = true
      window.removeEventListener("afterprint", done)
    }
  }, [])

  return createPortal(
    <div data-physio-list className="hidden bg-white text-sm text-black print:block">
      {Array.from({ length: copies }, (_, copy) => (
        <article key={copy} className={copy > 0 ? "break-before-page" : undefined}>
          <header className="flex items-start justify-between gap-4 border-b border-black pb-3">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- the clinic's own logo, any host, on paper only */}
              {clinic.logo && <img src={clinic.logo} alt="" className="size-12 object-contain" />}
              <div>
                <p className="font-semibold" dir="rtl" lang="ar">
                  {clinic.name.ar}
                </p>
                <p className="font-semibold" dir="ltr" lang="en">
                  {clinic.name.en}
                </p>
              </div>
            </div>
            <p>{dates.doc(riyadhToday())}</p>
          </header>
          <h1 className="pt-4 text-lg font-semibold">{t("meals")}</h1>
          <p>
            <bdi>{p.patient.name_ar}</bdi> · <bdi>{p.patient.name_en}</bdi> · <Latin>{p.patient.mrn}</Latin> · <Latin>{p.no}</Latin>
          </p>
          <p>
            <bdi>{text.summary(food)}</bdi>
          </p>
          <ol className="pt-3">
            {food.meals.map((m) => (
              <li key={m.slot} className="break-inside-avoid border-b py-2">
                <p className="font-semibold">
                  {t(`slot.${m.slot}`)} · {t("kcal", { n: fmt(m.kcal) })} · {t("protein", { n: m.protein_g })}
                </p>
                <p className="whitespace-pre-line">
                  <bdi>{m.text}</bdi>
                </p>
              </li>
            ))}
          </ol>
          <section className="pt-4">
            <h2 className="text-base font-semibold">{t("rules")}</h2>
            <ul>
              {rules.map(([label, value]) => (
                <li key={label} className="break-inside-avoid py-1">
                  <span className="font-semibold">{label}</span>: <bdi>{value}</bdi>
                </li>
              ))}
            </ul>
          </section>
          {food.signed_by && food.signed_at && (
            <p className="break-inside-avoid pt-6">
              <bdi>{t("live.dietitian", { name: name(food.signed_by) })}</bdi> · {dates.doc(riyadhDay(food.signed_at))}
            </p>
          )}
        </article>
      ))}
    </div>,
    document.body
  )
}

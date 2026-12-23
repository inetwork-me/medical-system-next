"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Segmented } from "@/components/ds/segmented"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Frequency } from "./data"

const FREQS = ["daily", "weekly", "monthly"] as const
const TIMES = Array.from({ length: 15 }, (_, i) => `${String(6 + i).padStart(2, "0")}:00`)

/** Schedule dialog · Send every day / week / month, the day and the time (Riyadh). A new frequency starts on its first day. */
export function WhenFields({
  frequency,
  day,
  time,
  onFrequency,
  onDay,
  onTime,
}: {
  frequency: Frequency
  day: number
  time: string
  onFrequency: (v: (typeof FREQS)[number]) => void
  onDay: (v: number) => void
  onTime: (v: string) => void
}) {
  const t = useTranslations("reports.schedule")
  const locale = useLocale()
  const id = React.useId()
  const weekday = (i: number) => new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 22 + i, 12)))
  return (
    <>
        <div data-flow="rp-sc-freq" className="flex flex-col gap-1.5">
          <span id={`${id}-s`} className="text-xs font-medium text-foreground">
            {t("send")}
            <span aria-hidden className="text-destructive">
              *
            </span>
          </span>
          <Segmented
            value={frequency}
            onValueChange={(v) => {
              if (v === "quarterly") return
              onFrequency(v)
              onDay(v === "monthly" ? 1 : 0)
            }}
            aria-labelledby={`${id}-s`}
            options={FREQS.map((f) => ({ value: f, label: t(`freq.${f}`) }))}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {frequency !== "daily" && (
            <Field label={t("day")}>
              {(fp) => (
                <Select value={String(day)} onValueChange={(v) => onDay(Number(v))}>
                  <SelectTrigger {...fp} data-flow="rp-sc-day" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {frequency === "weekly"
                      ? [0, 1, 2, 3, 4, 5, 6].map((d) => (
                          <SelectItem key={d} value={String(d)}>
                            {weekday(d)}
                          </SelectItem>
                        ))
                      : Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                          <SelectItem key={d} value={String(d)}>
                            {t("dayOfMonth", { n: d })}
                          </SelectItem>
                        ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label={t("time")} className={frequency === "daily" ? "sm:col-span-2" : undefined}>
            {(fp) => (
              <Select value={time} onValueChange={onTime}>
                <SelectTrigger {...fp} data-flow="rp-sc-time" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIMES.map((x) => (
                    <SelectItem key={x} value={x}>
                      {t("timeValue", { time: x })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </div>
    </>
  )
}

/** Schedule dialog · As PDF / Excel, and skip the email when nothing changed. */
export function AsFields({ format, skip, onFormat, onSkip }: { format: "pdf" | "xlsx"; skip: boolean; onFormat: (v: "pdf" | "xlsx") => void; onSkip: (v: boolean) => void }) {
  const t = useTranslations("reports.schedule")
  const id = React.useId()
  return (
    <>
        <div data-flow="rp-sc-as" className="flex flex-col gap-1.5">
          <span id={`${id}-as`} className="text-xs font-medium text-foreground">
            {t("as")}
          </span>
          <Segmented
            value={format}
            onValueChange={onFormat}
            aria-labelledby={`${id}-as`}
            options={[
              { value: "pdf", label: "PDF" },
              { value: "xlsx", label: "Excel" },
            ]}
          />
        </div>
        <label htmlFor={`${id}-skip`} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox id={`${id}-skip`} checked={skip} onCheckedChange={(v) => onSkip(v === true)} />
          {t("skip")}
        </label>
    </>
  )
}

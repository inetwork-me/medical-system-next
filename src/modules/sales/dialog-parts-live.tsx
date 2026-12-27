"use client"

import * as React from "react"
import { RadioGroup } from "radix-ui"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { RadioOption } from "@/components/ds/radio-option"
import { Button } from "@/components/ui/button"

/* Shared by the Sales dialogs on the API. A save turns its button off until the answer comes; a refusal stays in the dialog. */

export type Open = { onOpenChange: (open: boolean) => void }
export const WIDTH = "sm:max-w-140"

export function useDialogActions({ onCancel, primary, label, saving, disabled, flow, destructive }: { onCancel: () => void; primary: () => void; label: string; saving?: boolean; disabled?: boolean; flow?: string; destructive?: boolean }) {
  const t = useTranslations("sales.actions")
  return {
    secondary: (
      <Button variant="outline" onClick={onCancel} disabled={saving}>
        {t("cancel")}
      </Button>
    ),
    primary: (
      <Button data-flow={flow} variant={destructive ? "destructive" : "default"} onClick={primary} loading={saving} disabled={disabled}>
        {label}
      </Button>
    ),
  }
}

export type RadioChoice<T extends string> = { value: T; title: React.ReactNode; description?: React.ReactNode; disabled?: boolean }

export function Radios<T extends string>({ value, onChange, options, label, cols = 2, flow }: { value: T; onChange: (v: T) => void; options: RadioChoice<T>[]; label: string; cols?: 1 | 2 | 3; flow?: string }) {
  return (
    <RadioGroup.Root data-flow={flow} value={value} onValueChange={(v) => onChange(v as T)} aria-label={label} className={cn("grid gap-2", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3")}>
      {options.map((o) => (
        <RadioOption key={o.value} value={o.value} title={o.title} description={o.description} disabled={o.disabled} />
      ))}
    </RadioGroup.Root>
  )
}

/** Read-only value in a muted box (To pay, Approver, Sale, Cashier). */
export function Shown({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="flex min-h-9 items-center rounded-md bg-muted px-3 py-2 text-sm text-foreground">
        <bdi className="truncate">{children}</bdi>
      </span>
    </div>
  )
}

/** "1,250.50" → 1250.5; NaN when it is not an amount. */
export const parseMoney = (s: string) => {
  const v = s.trim().replace(/,/g, "")
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}

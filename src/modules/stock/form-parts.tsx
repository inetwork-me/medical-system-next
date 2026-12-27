"use client"

import * as React from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"

/** "24", "24.5", "24.50" to a number; NaN for anything else. */
export const parseMoney = (s: string) => {
  const v = s.trim()
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}

/** "−2", "-2", "+3", "3" to a whole number; NaN for anything else. */
export const parseSigned = (s: string) => {
  const v = s.trim().replace(/^[−–]/, "-").replace(/^\+/, "")
  return /^-?\d+$/.test(v) ? Number(v) : NaN
}

export function CheckRow({ checked, onChange, disabled, children }: { checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange?.(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}

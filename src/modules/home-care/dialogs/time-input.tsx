"use client"

import * as React from "react"

import { toLatinDigits } from "@/components/ds/date-field"
import { Input } from "@/components/ui/input"

/** A clinic time typed as HH:MM (24 hours); the colon goes in by itself. */
export function TimeInput({ value, onChange, ...props }: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & { value: string; onChange: (v: string) => void }) {
  return (
    <Input
      {...props}
      value={value}
      onChange={(e) => {
        const d = toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 4)
        onChange(d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d)
      }}
      placeholder="HH:MM"
      inputMode="numeric"
      maxLength={5}
      dir="ltr"
      className="tabular-nums rtl:text-right"
    />
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiPhysioAidInput, ApiPhysioAidKind } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { riyadhToday } from "@/modules/labs/worklist-source"

const KINDS: ApiPhysioAidKind[] = ["brace", "crutches", "ice", "sport", "other"]
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Overlay · Add aid or advice: what it is, the text as typed and until when. It is saved with the program. */
export function AidLive({ onClose, onAdd }: { onClose: () => void; onAdd: (a: ApiPhysioAidInput) => void }) {
  const t = useTranslations("physiotherapy.rx")
  const tcm = useTranslations("common.actions")
  const [kind, setKind] = React.useState<ApiPhysioAidKind>("brace")
  const [text, setText] = React.useState("")
  const [until, setUntil] = React.useState<Date | undefined>()
  const today = new Date(`${riyadhToday()}T00:00:00`)
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("addAid")}
      icon="add"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose}>
          {tcm("cancel")}
        </Button>
      }
      primary={
        <Button disabled={!text.trim()} onClick={() => onAdd({ kind, text: text.trim(), until: until ? isoOf(until) : null })}>
          {tcm("confirm")}
        </Button>
      }
    >
      <Field label={t("kind")} required>
        {(p) => (
          <Select
            value={kind}
            onValueChange={(v) => {
              const next = KINDS.find((k) => k === v)
              if (next) setKind(next)
            }}
          >
            <SelectTrigger {...p} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {t(`kinds.${k}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("aidText")} required>
        {(p) => <Textarea {...p} rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <Field label={t("until")}>{(p) => <DatePicker {...p} value={until} onChange={setUntil} placeholder="dd/mm/yyyy" min={today} className="w-full" />}</Field>
    </ResponsiveDialog>
  )
}

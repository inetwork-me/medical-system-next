"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { ContractKind } from "./data"

/** A template to start from: the version that would be copied. */
export type TemplateSource = { id: string; name: string; version: number; published: boolean }
export type NewTemplateValues = { name: string; kind: ContractKind; /** Undefined: blank. */ from?: string; bilingual: boolean }

/**
 * Overlay · New template: name, Type (Staff / Partner / Insurer — the types the user owns), Start from (a copy of an
 * existing template or blank), "Arabic and English side by side", the draft note. `sources` are the templates of `kind`, null while they load.
 */
export function NewTemplateView({
  kinds,
  kind,
  onKind,
  sources,
  sourcesError,
  busy,
  onOpenChange,
  onSubmit,
}: {
  kinds: ContractKind[]
  kind: ContractKind
  onKind: (kind: ContractKind) => void
  sources: TemplateSource[] | null
  sourcesError?: string
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: NewTemplateValues) => void
}) {
  const t = useTranslations("billing.templates.dialog")
  const tk = useTranslations("billing.kind")
  const [name, setName] = React.useState("")
  const [picked, setPicked] = React.useState<string | null>(null)
  const [bilingual, setBilingual] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const bothId = React.useId()
  // Starts from a copy of the type's first published template (as drawn: "Copy of Reference lab services · v3").
  const from = picked ?? sources?.find((s) => s.published)?.id ?? "blank"

  const submit = () => {
    setTried(true)
    if (!name.trim() || !kinds.length) return
    onSubmit({ name: name.trim(), kind, from: from === "blank" ? undefined : from, bilingual })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="note-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={<Button onClick={submit} disabled={busy || !sources}>{t("create")}</Button>}
    >
      <Field label={t("name")} required error={tried && !name.trim() ? t("nameError") : undefined}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t("namePh")} autoFocus />
      </Field>
      <Field label={t("type")} required>
        {(fp) => (
          <Segmented
            {...fp}
            value={kind}
            onValueChange={(k) => {
              setPicked(null)
              onKind(k)
            }}
            aria-label={t("type")}
            className="w-full *:flex-1"
            options={kinds.map((k) => ({ value: k, label: tk(k) }))}
          />
        )}
      </Field>
      <Field label={t("from")} error={sourcesError}>
        {(fp) => (
          <Select value={from} onValueChange={setPicked} disabled={!sources}>
            <SelectTrigger {...fp} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="blank">{t("blank")}</SelectItem>
              {(sources ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {t("copyOf", { name: s.name, v: s.version })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <label htmlFor={bothId} className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox id={bothId} checked={bilingual} onCheckedChange={(v) => setBilingual(v === true)} />
        {t("bilingual")}
      </label>
      <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="shrink-0" />
        {t("note")}
      </p>
    </ResponsiveDialog>
  )
}

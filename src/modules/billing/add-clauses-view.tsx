"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { bi, type Bi } from "@/lib/mock/bi"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import type { LibraryClause } from "./data"

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim()

/** The info note at the foot of the pickers (blue, with the info icon). */
export function DialogNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
      <Icon name="info-circle" size={18} className="shrink-0" />
      <span>{children}</span>
    </p>
  )
}

export type AddedClause = { key: string; title: Bi; text: Bi }

/**
 * Add clauses (Add clause on New contract and the template editor): From Clause library / Write my own. Library: search,
 * checklist with one-line summaries (clauses already in the template or the form show as such and can't be ticked),
 * "Add N clauses" (follows the ticks). Write my own: a title and the text, kept in the language typed.
 */
export function AddClausesView({
  library,
  have,
  takenText,
  loadError,
  onOpenChange,
  onAdd,
  initial,
}: {
  /** Null while it loads. */
  library: LibraryClause[] | null
  /** Said under a clause that is there already; the form's wording when not given. */
  takenText?: string
  /** Shown in place of the list when it could not be loaded. */
  loadError?: React.ReactNode
  /** Keys already in the form or template (`lib-…` included). */
  have: string[]
  onOpenChange: (open: boolean) => void
  onAdd: (clauses: AddedClause[]) => void
  /** Dev stories: the drawn state. */
  initial?: { from?: "library" | "own"; ticked?: string[]; query?: string }
}) {
  const t = useTranslations("billing.newContract.addClauses")
  const locale = useLocale()
  const b = (x: Bi) => bi(x, locale)
  const [from, setFrom] = React.useState<"library" | "own">(initial?.from ?? "library")
  const [query, setQuery] = React.useState(initial?.query ?? "")
  const [ticked, setTicked] = React.useState<string[]>(initial?.ticked ?? [])
  const [title, setTitle] = React.useState("")
  const [text, setText] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const taken = (c: LibraryClause) => c.inTemplate || have.includes(`lib-${c.key}`)
  const q = norm(query)
  const all = library ?? []
  const list = all.filter((c) => !q || [c.title.en, c.title.ar, c.summary.en, c.summary.ar].some((v) => norm(v).includes(q)))
  const n = from === "library" ? ticked.length : 1

  const add = () => {
    if (from === "own") {
      setTried(true)
      if (!title.trim() || !text.trim()) return
      onAdd([{ key: `custom-${Date.now()}`, title: { en: title.trim(), ar: title.trim() }, text: { en: text.trim(), ar: text.trim() } }])
    } else {
      if (!ticked.length) return
      onAdd(all.filter((c) => ticked.includes(c.key)).map((c) => ({ key: `lib-${c.key}`, title: c.title, text: c.text })))
    }
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="add-square"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={add} disabled={from === "library" && !ticked.length}>
          {from === "library" ? t("add", { n }) : t("addOwn")}
        </Button>
      }
    >
      <Field label={t("from")}>
        {(fp) => (
          <Segmented
            {...fp}
            value={from}
            onValueChange={setFrom}
            aria-label={t("from")}
            className="w-full *:flex-1"
            options={[
              { value: "library", label: t("library") },
              { value: "own", label: t("own") },
            ]}
          />
        )}
      </Field>
      {from === "library" ? (
        <>
          <Field label={t("search")}>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              startIcon={<Icon name="search-normal-1" size={20} className="text-muted-foreground" />}
            />
          </Field>
          <ul className="flex flex-col rounded-[10px] border px-3">
            {list.map((c) => {
              const off = taken(c)
              const id = `lib-${c.key}`
              return (
                <li key={c.key} className="flex flex-col gap-1 border-b py-3 last:border-b-0">
                  <label htmlFor={id} className={cn("flex items-center gap-2 text-sm text-foreground", off ? "cursor-default" : "cursor-pointer")}>
                    <Checkbox
                      id={id}
                      checked={ticked.includes(c.key)}
                      disabled={off}
                      onCheckedChange={(v) => setTicked((x) => (v === true ? [...x, c.key] : x.filter((k) => k !== c.key)))}
                    />
                    {b(c.title)}
                  </label>
                  <span className="text-xs text-muted-foreground">{off && !c.inTemplate ? (takenText ?? t("inForm")) : b(c.summary)}</span>
                </li>
              )
            })}
            {loadError ? (
              <li className="flex flex-col items-center gap-3 py-4 text-center text-sm text-muted-foreground">{loadError}</li>
            ) : library === null ? (
              <li role="status" aria-busy className="flex flex-col gap-3 py-3">
                {Array.from({ length: 3 }, (_, i) => (
                  <Skeleton key={i} className="h-9 w-full rounded-lg" />
                ))}
              </li>
            ) : (
              !list.length && <li className="py-4 text-center text-sm text-muted-foreground">{t("none")}</li>
            )}
          </ul>
          <DialogNote>{t("note")}</DialogNote>
        </>
      ) : (
        <>
          <Field label={t("ownTitle")} required error={tried && !title.trim() ? t("ownTitleError") : undefined}>
            <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </Field>
          <Field label={t("ownText")} required error={tried && !text.trim() ? t("ownTextError") : undefined}>
            <Textarea value={text} maxLength={10000} onChange={(e) => setText(e.target.value)} rows={4} />
          </Field>
          <DialogNote>{t("ownNote")}</DialogNote>
        </>
      )}
    </ResponsiveDialog>
  )
}

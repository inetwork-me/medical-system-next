"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { PIN_LENGTH } from "./portal"
import { Kv, SideCard } from "./report-page"
import { Strip } from "./strip"

/* The cards of one official return and its sign-off dialog, as drawn. The sample page and the real one fill the same views. */

type StepState = "done" | "current" | "todo"

/** `note`: a second line, whole ("Third-party service, not connected yet"). */
export type ReturnStep = { key: string; label: string; sub: string; note?: string }

/** Widget / Rep Return · Progress: Collected → Checked → Signed off → Submitted, "2 of 4 done · due 10 Dec". */
export function ReturnProgressView({ done, due, steps }: { done: number; due: string; steps: ReturnStep[] }) {
  const t = useTranslations("reports.ret.progress")
  const state = (i: number): StepState => (i < done ? "done" : i === done ? "current" : "todo")
  return (
    <section aria-labelledby="ret-progress" className="@container/pg flex flex-col gap-4 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-1">
        <h2 id="ret-progress" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text", { done, date: due })}</p>
      </header>
      <ol className="grid gap-3 @xl/pg:grid-cols-4">
        {steps.map((s, i) => {
          const st = state(i)
          return (
            <li key={s.key} className="flex items-start gap-2.5" aria-current={st === "current" ? "step" : undefined}>
              {st === "done" ? (
                <Icon name="tick-circle" size={26} variant="bold" className="shrink-0 text-success" />
              ) : (
                <span
                  className={cn(
                    "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs",
                    st === "current" ? "border border-primary text-primary" : "bg-muted text-muted-foreground"
                  )}
                >
                  {i + 1}
                </span>
              )}
              <span className="flex min-w-0 flex-col">
                <span className="text-sm text-foreground">{s.label}</span>
                <bdi className="truncate text-xs text-muted-foreground">{s.sub}</bdi>
                {s.note && <span className="text-xs text-muted-foreground">{s.note}</span>}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export type ReturnCheckRow = {
  id: string
  text: string
  note?: string | null
  /** The button that goes to the list to fix. */
  fix?: React.ReactNode
  explain?: boolean
}

/**
 * Widget / Rep Return · Checks: amber rows to fix (→ the module list) or explain (a note that goes with the return). `onSave` answers
 * whether the note was kept: when it was not, the box stays open with the text.
 */
export function ReturnChecksView({ checks, locked, onSave }: { checks: ReturnCheckRow[]; locked: boolean; onSave: (id: string, note: string) => boolean | Promise<boolean> }) {
  const t = useTranslations("reports.ret.checks")
  const [editing, setEditing] = React.useState<string | null>(null)
  const [text, setText] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const open = (c: ReturnCheckRow) => {
    setEditing(c.id)
    setText(c.note ?? "")
    setTried(false)
  }
  const save = async (id: string) => {
    if (busy) return
    if (!text.trim()) return setTried(true)
    setBusy(true)
    const kept = await onSave(id, text.trim())
    setBusy(false)
    if (!kept) return
    setEditing(null)
    toast.success(t("noteToast"), { description: t("noteToastText") })
  }
  return (
    <section data-flow="rp-ret-checks" aria-labelledby="ret-checks" className="@container/ck flex flex-col gap-4 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-1">
        <h2 id="ret-checks" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
      </header>
      {checks.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Icon name="tick-circle" size={18} className="text-success" />
          {t("none")}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {checks.map((c) => (
            <li key={c.id} className="flex flex-col gap-3 rounded-lg bg-warning-soft p-3 text-warning-soft-foreground">
              <div className="flex flex-col gap-2 @lg/ck:flex-row @lg/ck:items-center">
                <span className="flex min-w-0 flex-1 items-start gap-2 text-sm">
                  <Icon name="warning-2" size={18} className="mt-0.5 shrink-0" />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span>{c.text}</span>
                    {c.note && editing !== c.id && <span className="text-xs break-words text-foreground">{t("explained", { note: c.note })}</span>}
                  </span>
                </span>
                {!locked && editing !== c.id && (
                  <span className="flex shrink-0 flex-wrap gap-2 ps-6 @lg/ck:ps-0">
                    {c.fix}
                    {c.explain && (
                      <Button size="sm" variant="outline" className="bg-card" data-flow={c.note ? undefined : "rp-note-add"} onClick={() => open(c)} disabled={busy}>
                        {c.note ? t("editNote") : t("addNote")}
                      </Button>
                    )}
                  </span>
                )}
              </div>
              {!locked && editing === c.id && (
                <div className="flex flex-col gap-2 ps-6">
                  <Field label={t("noteLabel", { check: c.text })} error={tried && !text.trim() ? t("noteError") : undefined}>
                    {(fp) => <Textarea {...fp} data-flow="rp-note" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("notePlaceholder")} className="min-h-[72px] text-foreground" maxLength={400} autoFocus />}
                  </Field>
                  <span className="flex gap-2">
                    <Button size="sm" data-flow="rp-note-save" onClick={() => void save(c.id)} loading={busy} disabled={busy}>
                      {t("save")}
                    </Button>
                    <Button size="sm" variant="outline" className="bg-card" onClick={() => setEditing(null)} disabled={busy}>
                      {t("cancel")}
                    </Button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** `value` null: the figure has no source yet, and the row says so (D49). */
export type ReturnSectionRow = { id: string; name: string; value: string | null; vs?: string; warn?: boolean }

/** Widget / Rep Return · What goes in: each line with its value, change vs last month and an ok / warning icon. */
export function ReturnSectionsView({ scope, span, collecting, rows }: { scope: string; span?: string; collecting?: string; rows: ReturnSectionRow[] }) {
  const t = useTranslations("reports.ret.goes")
  const tu = useTranslations("common.availability")
  return (
    <section aria-labelledby="ret-goes" className="@container/gs flex flex-col gap-4 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-1">
        <h2 id="ret-goes" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{scope}</p>
        {/* MOH monthly: the official Gregorian month, with the Hijri span it covers as a muted line (v13.5.1). */}
        {span && <p className="text-xs text-muted-foreground">{span}</p>}
      </header>
      {collecting && (
        <Strip tone="info" icon="info-circle">
          {collecting}
        </Strip>
      )}
      <ul className="flex flex-col">
        {rows.map((s) => (
          <li key={s.id} className="flex items-center gap-2.5 border-b py-2.5 last:border-b-0">
            {s.value === null ? (
              <Icon name="info-circle" size={20} className="shrink-0 text-muted-foreground" />
            ) : (
              <Icon name={s.warn ? "warning-2" : "tick-circle"} size={20} className={cn("shrink-0", s.warn ? "text-warning" : "text-success")} />
            )}
            <span className="min-w-0 flex-1 text-sm text-foreground">{s.name}</span>
            {s.value === null ? <span className="text-xs text-muted-foreground">{tu("notAvailable")}</span> : <bdi className="text-sm text-foreground tabular-nums">{s.value}</bdi>}
            {s.vs && <span className="hidden w-[88px] text-xs text-muted-foreground @lg/gs:block">{s.vs}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export type ReturnPastRow = { id: string | number; period: string; line: string; onDownload: () => void; loading?: boolean; disabled?: boolean }

/** Widget / Rep Return Side: Return (due, prepared by, who signs off, sent through) and Past returns with download. */
export function ReturnSideView({ kind, rows, past }: { kind: string; rows: [string, React.ReactNode][]; past: ReturnPastRow[] }) {
  const t = useTranslations("reports.ret")
  return (
    <div className="flex flex-col gap-4">
      <SideCard id="ret-side" title={t("side.title")} text={kind}>
        <Kv rows={rows} />
      </SideCard>
      <SideCard id="ret-past" title={t("past.title")}>
        {past.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("past.none")}</p>
        ) : (
          <ul className="flex flex-col">
            {past.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b py-3 last:border-b-0">
                <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon name="document-text" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm text-foreground">{p.period}</span>
                  <span className="text-xs text-muted-foreground">{p.line}</span>
                </span>
                <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={p.onDownload} loading={p.loading} disabled={p.disabled} aria-label={t("past.download", { period: p.period })}>
                  <Icon name="document-download" size={24} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SideCard>
    </div>
  )
}

/** Overlay · Sign off and submit: what is signed, the confirmation box, the signing PIN (when asked) and where the return goes. */
export function ReturnSignView({
  name,
  problem,
  facts,
  confirm,
  pin,
  portal,
  busy,
  onOpenChange,
  primary,
}: {
  name: string
  problem?: string
  facts: [string, React.ReactNode][]
  confirm: { label: string; checked: boolean; onChange: (v: boolean) => void; error: boolean }
  pin?: { value: string; onChange: (v: string) => void; hint: string; error?: string }
  portal: React.ReactNode
  busy: boolean
  onOpenChange: (open: boolean) => void
  primary: React.ReactNode
}) {
  const t = useTranslations("reports.submit")
  const id = React.useId()
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={name}
      icon="send-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={primary}
    >
      {problem && (
        <Strip tone="destructive" icon="info-circle">
          {problem}
        </Strip>
      )}
      <dl className="flex flex-col rounded-lg border px-3">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-start gap-3 border-b py-2.5 last:border-b-0">
            <dt className="w-[130px] shrink-0 text-xs text-muted-foreground">{k}</dt>
            <dd className="min-w-0 flex-1 text-sm text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-c`} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox data-flow="rp-sub-check" id={`${id}-c`} checked={confirm.checked} onCheckedChange={(v) => confirm.onChange(v === true)} aria-invalid={confirm.error ? true : undefined} />
          {confirm.label}
        </label>
        {confirm.error && <p className="text-xs text-destructive">{t("confirmError")}</p>}
      </div>
      {pin && (
        <Field label={t("pin")} required helper={pin.hint} error={pin.error}>
          {(fp) => (
            <Input
              {...fp}
              data-flow="rp-sub-pin"
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={PIN_LENGTH}
              value={pin.value}
              onChange={(e) => pin.onChange(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
              startIcon={<Icon name="lock" size={20} className="text-muted-foreground" />}
              dir="ltr"
            />
          )}
        </Field>
      )}
      <Strip tone="info" icon="info-circle">
        {portal}
      </Strip>
    </ResponsiveDialog>
  )
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** Codes and references never break at their hyphens. */
export const nb = (s: string) => s.replace(/-/g, "‑")

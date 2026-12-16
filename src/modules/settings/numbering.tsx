"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { dateFormatter } from "@/i18n/dates"
import { formatNumber, nextReset, pattern, resetCovered, type DatePart, type DocKey, type NumberFormat, type Reset } from "@/lib/numbering"
import { Field } from "@/components/ds/field"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { canEditSection } from "./access"
import { SettingsFrame } from "./frame"
import { KvRows, Note, SetCard, useUserText } from "./parts"
import { useNumberingSource, type DocRow, type NumberingSource } from "./numbering-source"
import type { Prefs } from "./store"

const PREF_OPTIONS: { [K in keyof Prefs]: Prefs[K][] } = {
  calendar: ["hijri", "gregory"],
  second: ["documents", "everywhere", "off"],
  date: ["dMonY", "dmy", "iso"],
  time: ["24", "12"],
  week: ["sun", "sat", "mon"],
  digits: ["latin", "arabic"],
  currency: ["SAR"],
  language: ["ar", "en"],
  zone: ["Asia/Riyadh"],
}

/**
 * Settings · Numbering and formats: Numbering (document, format, next number, starts again, Edit — a list on mobile; tokens
 * note), then Dates, numbers and language (v13.5: Main calendar · Gregorian date first, then the date format full width,
 * 24-hour time, week start, Latin digits, SAR, default language, Riyadh time zone). Header: Save changes (the formats card); each numbering format saves from its dialog.
 */
export function NumberingPage() {
  const x = useUserText()
  const { t, l, dates } = x
  const locale = useLocale()
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const source = useNumberingSource()
  const { docs, state, today } = source
  const edit = canEditSection("numbering")
  const [draft, setDraft] = React.useState<Partial<Prefs>>({})
  const prefs: Prefs = { ...source.prefs, ...draft }
  const [editing, setEditing] = React.useState<DocKey | null>(null)
  const [busy, setBusy] = React.useState(false)

  const save = async () => {
    if (busy) return
    setBusy(true)
    const res = await source.savePrefs(prefs)
    setBusy(false)
    if (!res.ok) {
      toast.error(t("numbering.errSave"), { retry: () => void save() })
      return
    }
    setDraft({})
    toast.success(t("toasts.saved"), { description: t("toasts.savedText") })
  }

  const reset = (r: Reset) => t(`numbering.reset.${r}`)
  // Samples follow the calendar chosen in the form (before it's saved).
  const draftDates = dateFormatter(locale, prefs.calendar)
  const sample = (k: keyof Prefs, v: string) => {
    if (k === "date") return v === "dMonY" ? l(draftDates.short(today).replace(/^0/, "")) : v === "dmy" ? l(draftDates.numeric(today)) : l(today)
    if (k === "second") return t(v === "off" || v === "everywhere" ? `numbering.prefs.second.${v}` : prefs.calendar === "hijri" ? "numbering.prefs.second.documentsHijri" : "numbering.prefs.second.documentsGregory")
    return t(`numbering.prefs.${k}.${v}` as "numbering.prefs.time.24")
  }
  const label = (k: keyof Prefs) => (k === "second" ? t(prefs.calendar === "hijri" ? "numbering.prefs.second.labelGregory" : "numbering.prefs.second.labelHijri") : t(`numbering.prefs.${k}.label`))

  return (
    <SettingsFrame section="numbering" actions={edit && state === "ready" ? <Button onClick={save} disabled={busy}>{t("general.save")}</Button> : undefined}>
      <SetCard title={t("numbering.title")} sub={t("numbering.sub")}>
        {state === "loading" && (
          <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("numbering.loading")}>
            {[0, 1, 2, 3].map((i) => (
              <SkeletonRow key={i} cells={[90, 70, 60, 40]} className={i === 3 ? "border-b-0" : undefined} />
            ))}
          </div>
        )}
        {state === "error" && <EmptyState icon="danger" title={t("numbering.loadError")} actions={<Button onClick={source.reload}>{tc("tryAgain")}</Button>} />}
        {state === "ready" && (
          <>
        <div className="hidden overflow-hidden rounded-lg border xl:block">
          <table className="w-full table-fixed text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="w-[30%] px-4 py-3 text-start font-normal">{t("numbering.colDoc")}</th>
                <th className="w-[22%] px-3 py-3 text-start font-normal">{t("numbering.colFormat")}</th>
                <th className="w-[20%] px-3 py-3 text-start font-normal">{t("numbering.colNext")}</th>
                <th className="w-[16%] px-3 py-3 text-start font-normal">{t("numbering.colReset")}</th>
                <th className="px-4 py-3">
                  <span className="sr-only">{t("users.colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.key} className="border-t">
                  <td className="px-4 py-3 text-foreground">{t(`numbering.docs.${d.key}`)}</td>
                  <td className="px-3 py-3">
                    <span dir="ltr" className="text-xs text-primary">
                      {pattern(d.current)}
                    </span>
                    {d.pending && (
                      <span className="block text-xs text-warning-soft-foreground">
                        {t("numbering.pending", { pattern: l(pattern(d.pending.format)), date: l(dates.dayMonth(d.pending.from)) })}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-foreground tabular-nums">{l(d.next)}</td>
                  <td className="px-3 py-3 text-muted-foreground">{reset(d.current.reset)}</td>
                  <td className="px-4 py-3 text-end">
                    {edit && (
                      <Button variant="outline" size="sm" onClick={() => setEditing(d.key)}>
                        {t("branches.edit")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-col divide-y xl:hidden">
          {docs.map((d) => (
            <li key={d.key}>
              <button
                type="button"
                disabled={!edit}
                onClick={() => setEditing(d.key)}
                className="flex w-full cursor-pointer items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                  <Icon name="hashtag" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{t(`numbering.docs.${d.key}`)}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("numbering.nextLine", { no: l(d.next), reset: reset(d.current.reset).toLowerCase() })}
                  </span>
                  {d.pending && (
                    <span className="text-xs text-warning-soft-foreground">
                      {t("numbering.pending", { pattern: l(pattern(d.pending.format)), date: l(dates.dayMonth(d.pending.from)) })}
                    </span>
                  )}
                </span>
                {edit && <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground" />}
              </button>
            </li>
          ))}
        </ul>
        <Note>{t("numbering.tokens")}</Note>
          </>
        )}
      </SetCard>

      <SetCard title={t("numbering.formats")} sub={ta("notAvailable")}>
        <fieldset disabled={!edit || state !== "ready"} className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
          {(Object.keys(PREF_OPTIONS) as (keyof Prefs)[]).map((k) => (
            <Field key={k} label={label(k)} className={k === "date" ? "md:col-span-2" : undefined}>
              {(c) => (
                <Select value={prefs[k]} onValueChange={(v) => setDraft((p) => ({ ...p, [k]: v }))} disabled={!edit || state !== "ready" || (source.live && k === "calendar")}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PREF_OPTIONS[k].map((v) => (
                      <SelectItem key={v} value={v} disabled={k === "digits" && v === "arabic"}>
                        {sample(k, v)}
                        {k === "digits" && v === "arabic" ? ` · ${ta("notAvailable")}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          ))}
        </fieldset>
      </SetCard>
      {editing && <FormatDialog source={source} doc={editing} onOpenChange={(o) => !o && setEditing(null)} />}
    </SettingsFrame>
  )
}

/**
 * Overlay · Invoice numbers (Edit on a format): prefix, date part, digits, starts again, live preview of the next number.
 * Amber note: old numbers stay (and ZATCA needs invoice numbers unique per branch). → `format-saved`.
 */
function FormatDialog({ source, doc, onOpenChange }: { source: NumberingSource; doc: DocKey; onOpenChange: (o: boolean) => void }) {
  const x = useUserText()
  const { t, l, dates } = x
  const today = source.today
  const d = source.docs.find((y) => y.key === doc) as DocRow
  const base = d.pending?.format ?? d.current
  const [prefix, setPrefix] = React.useState(base.prefix)
  const [date, setDate] = React.useState<DatePart>(base.date)
  const [digits, setDigits] = React.useState(String(base.digits))
  const [resetP, setResetP] = React.useState<Reset>(base.reset)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [serverErr, setServerErr] = React.useState<{ prefix?: string; reset?: string; other?: boolean }>({})
  const f: NumberFormat = { prefix, date, digits: Number(digits), reset: resetP }
  const from = nextReset(resetP, today)
  const preview = from ? formatNumber(f, from, 1) : formatNumber(f, today, d.nextCounter)
  const name = t(`numbering.docs.${doc}`)
  const errors = {
    prefix: !/^[A-Z]{1,5}$/.test(prefix) ? t("numbering.errPrefix") : serverErr.prefix,
    reset: !resetCovered(f) ? t(`numbering.errReset.${resetP}`) : serverErr.reset,
  }
  const invalid = Object.values(errors).some(Boolean)

  const save = async () => {
    setTried(true)
    setServerErr({})
    if (invalid || busy) return
    setBusy(true)
    const res = await source.saveFormat(doc, f)
    setBusy(false)
    if (!res.ok) {
      const fe = res.fields
      setServerErr({ prefix: fe.prefix ? t("numbering.errPrefix") : undefined, reset: fe.date_part || fe.reset ? t(`numbering.errReset.${resetP}`) : undefined, other: !fe.prefix && !fe.date_part && !fe.reset })
      return
    }
    toast.success(t("toasts.formatSaved"), { description: t("toasts.formatSavedText", { doc: name.toLowerCase(), no: l(preview) }) })
    onOpenChange(false)
  }

  const sel = <T extends string>(value: T, onChange: (v: T) => void, opts: [T, string][], c: object) => (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger {...c} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opts.map(([v, label]) => (
          <SelectItem key={v} value={v}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("numbering.dialogTitle", { doc: name })}
      description={t("numbering.dialogSub")}
      icon="hashtag"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={<Button onClick={save} disabled={busy}>{t("branches.save")}</Button>}
    >
      {tried && invalid && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      {serverErr.other && <Note tone="destructive" icon="danger">{t("numbering.errSave")}</Note>}
      <KvRows boxed rows={[[t("numbering.colDoc"), name]]} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label={t("numbering.prefix")} required error={tried ? errors.prefix : undefined}>
          <Input dir="ltr" className="text-start uppercase" value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/\s/g, ""))} maxLength={5} />
        </Field>
        <Field label={t("numbering.datePart")}>
          {(c) =>
            sel<DatePart>(date, setDate, [["none", t("numbering.dateNone")], ["YY", "YY"], ["YYMM", "YYMM"], ["YYMMDD", "YYMMDD"]], c)
          }
        </Field>
        <Field label={t("numbering.digits")}>{(c) => sel(digits, setDigits, ["3", "4", "5", "6"].map((v) => [v, v]), c)}</Field>
        <Field label={t("numbering.colReset")} error={tried ? errors.reset : undefined}>
          {(c) => sel<Reset>(resetP, setResetP, (["never", "daily", "monthly", "yearly"] as Reset[]).map((r) => [r, t(`numbering.reset.${r}`)]), c)}
        </Field>
      </div>
      <p className="rounded-[10px] bg-muted/70 px-3 py-2.5 text-xs text-foreground">
        {from ? t("numbering.preview", { no: l(preview), date: l(dates.dayMonth(from)) }) : t("numbering.previewNow", { no: l(preview) })}
      </p>
      <Note tone="warning">{doc === "invoice" || doc === "credit" ? t("numbering.zatcaNote", { doc: name.toLowerCase() }) : t("numbering.oldNote")}</Note>
    </ResponsiveDialog>
  )
}

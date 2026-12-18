"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import {
  ADDENDUM_REASONS,
  ApiError,
  addNoteAddendum,
  addNoteDiagnosis,
  searchIcd10,
  signVisitNote,
  type ApiAddendumReason,
  type ApiDiagnosisType,
  type ApiIcd10,
  type ApiNoteOpen,
} from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { KvBox, Latin, Strip, ltrRun } from "./parts"
import { PIN_LENGTH, validPinShape } from "./pin"

/*
 * The three dialogs of the visit note on the API (REC-07): sign, add a diagnosis, add an addendum. Each one answers with the whole note
 * (the server's copy), which the page swaps in. A refused write says why and keeps what was typed.
 */

type Props = { note: ApiNoteOpen; onOpenChange: (open: boolean) => void; onDone: (note: ApiNoteOpen) => void }

const failed = (e: unknown) => !(e instanceof ApiError && e.status === 401)

/* ------------------------------------------------------------------ sign */

export function LiveSignDialog({ note, onOpenChange, onDone }: Props) {
  const t = useTranslations("records.sign")
  const locale = useLocale()
  const dates = useDates()
  const [reviewed, setReviewed] = React.useState(false)
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [wrong, setWrong] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const boxId = React.useId()
  const p = note.patient
  const name = locale === "ar" ? p.name_ar : p.name_en
  const main = note.diagnoses.find((d) => d.type === "main")
  const pinNeeded = note.sign.pin_required
  const rx = note.prescription
  const sep = locale === "ar" ? "، " : ", "
  const orders = note.orders.flatMap((o) => o.tests.map((x) => (locale === "ar" ? x.name_ar : x.name_en) ?? "")).filter(Boolean)
  const newMeds = rx?.items.filter((i) => i.is_new).length ?? 0

  const pinError = pinNeeded ? (tried && !validPinShape(pin) ? t("pinError") : wrong ? t("pinWrong") : undefined) : undefined
  const reviewError = tried && !reviewed

  const sign = async () => {
    setTried(true)
    setWrong(false)
    if (!reviewed || (pinNeeded && !validPinShape(pin)) || busy) return
    setBusy(true)
    try {
      const res = await signVisitNote(note.id, pinNeeded ? { reviewed, pin } : { reviewed })
      onDone(res.data)
      onOpenChange(false)
      toast.success(t("toast"), { description: t(rx?.status === "draft" ? "toastTextRxDraft" : "toastText") })
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.pin) {
        setWrong(true)
        setPin("")
      } else if (failed(e)) toast.error(t("failed"), { description: t("failedText"), retry: () => void sign() })
    } finally {
      setBusy(false)
    }
  }

  const rows: [React.ReactNode, React.ReactNode][] = [
    [
      t("patient"),
      <span key="p">
        {name} · <Latin>{p.mrn}</Latin>
      </span>,
    ],
    [t("diagnoses"), note.diagnoses.length ? <bdi key="d">{t("diagnosesValue", { n: note.diagnoses.length, code: ltrRun(main?.code ?? "") })}</bdi> : t("none")],
    [t("orders"), orders.length ? orders.join(sep) : t("none")],
    [t("medicines"), rx && rx.items.length ? t("medicinesChecked", { n: rx.items.length, fresh: newMeds }) : t("none")],
  ]

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text", { name, when: dates.dayMonth(note.created_at) })}
      icon="edit-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="rc-sg-confirm" onClick={() => void sign()} disabled={busy}>
          {busy ? t("signing") : t("confirm")}
        </Button>
      }
    >
      <KvBox rows={rows} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={boxId} data-flow="rc-sg-reviewed" className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox id={boxId} checked={reviewed} onCheckedChange={(v) => setReviewed(v === true)} aria-invalid={reviewError} />
          {t(p.gender === "female" ? "reviewedHer" : "reviewedHis")}
        </label>
        {reviewError && <p className="text-xs text-destructive">{t("reviewedError")}</p>}
      </div>
      {pinNeeded && (
        <Field label={t("pin")} required helper={t("pinHint", { n: PIN_LENGTH })} error={pinError}>
          <Input
            data-flow="rc-sg-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            maxLength={PIN_LENGTH}
            value={pin}
            onChange={(ev) => setPin(ev.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
            onKeyDown={(ev) => ev.key === "Enter" && void sign()}
            startIcon={<Icon name="lock" size={20} className="text-muted-foreground" />}
            className="tracking-[0.3em]"
          />
        </Field>
      )}
      <Strip tone="info" icon="info-circle">
        {t("info")}
      </Strip>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ add diagnosis */

const SEARCH_WAIT_MS = 150

export function LiveAddDiagnosisDialog({ note, onOpenChange, onDone }: Props) {
  const t = useTranslations("records.addDiagnosis")
  const locale = useLocale()
  const [query, setQuery] = React.useState("")
  const [term, setTerm] = React.useState("")
  const [results, setResults] = React.useState<{ term: string; rows: ApiIcd10[] } | null>(null)
  const [searchFailed, setSearchFailed] = React.useState(false)
  const [code, setCode] = React.useState("")
  const [type, setType] = React.useState<ApiDiagnosisType>(note.diagnoses.length ? "secondary" : "main")
  const [problem, setProblem] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const problemId = React.useId()
  const onVisit = new Set(note.diagnoses.map((d) => d.code))
  const picked = code && !onVisit.has(code) ? code : ""

  React.useEffect(() => {
    const id = window.setTimeout(() => setTerm(query.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [query])

  React.useEffect(() => {
    if (!term) return
    const ctl = new AbortController()
    searchIcd10(term, ctl.signal)
      .then((res) => {
        setSearchFailed(false)
        setResults({ term, rows: res.data })
      })
      .catch(() => {
        if (!ctl.signal.aborted) setSearchFailed(true)
      })
    return () => ctl.abort()
  }, [term])

  const rows = term && results?.term === term ? results.rows : null
  const nameOf = (x: ApiIcd10) => (locale === "ar" ? x.name_ar : x.name_en)

  const add = async () => {
    setTried(true)
    if (!picked || busy) return
    setBusy(true)
    try {
      const res = await addNoteDiagnosis(note.id, { code: picked, type, add_to_problems: problem })
      onDone(res.data)
      onOpenChange(false)
      toast.success(t("toast"), { description: `${ltrRun(picked)} · ${t(`typeLower.${type}`)}` })
    } catch (e) {
      if (failed(e)) toast.error(t("failed"), { description: t("failedText"), retry: () => void add() })
    } finally {
      setBusy(false)
    }
  }

  const hint = (x: ApiIcd10) => {
    if (onVisit.has(x.code)) return { text: t("onVisit"), warn: false }
    if (x.unspecified) return { text: t("unspecified"), warn: true }
    return null
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="health"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="rc-dx-add" onClick={() => void add()} disabled={busy}>
          {t("add")}
        </Button>
      }
    >
      <Field label={t("search")} error={tried && !picked ? t("pickError") : undefined}>
        <Input
          data-flow="rc-dx-search"
          type="search"
          value={query}
          onChange={(ev) => {
            setQuery(ev.target.value)
            setTried(false)
          }}
          placeholder={t("searchPlaceholder")}
          startIcon={<Icon name="search-normal-1" size={18} />}
          autoFocus
        />
      </Field>
      {query.trim() === "" ? (
        <p className="text-xs text-muted-foreground">{t("searchHint")}</p>
      ) : searchFailed ? (
        <p role="alert" className="text-xs text-destructive">
          {t("searchFailed")}
        </p>
      ) : rows === null ? (
        <p aria-busy className="text-xs text-muted-foreground">
          {t("searching")}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("noResults")}</p>
      ) : (
        <RadioGroupPrimitive.Root data-flow="rc-dx-results" value={picked} onValueChange={setCode} aria-label={t("search")} className="flex flex-col gap-2">
          {rows.map((x) => {
            const h = hint(x)
            return (
              <RadioGroupPrimitive.Item
                key={x.code}
                value={x.code}
                disabled={onVisit.has(x.code)}
                className="group/radio flex w-full cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:hover:bg-card data-[state=checked]:border-primary data-[state=checked]:bg-accent"
              >
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-card group-data-[state=checked]/radio:border-primary">
                  <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-primary" />
                </span>
                <Latin className="w-16 shrink-0 text-sm text-primary">{x.code}</Latin>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{nameOf(x)}</span>
                  {h && <span className={cn("text-xs", h.warn ? "text-warning-soft-foreground" : "text-muted-foreground")}>{h.text}</span>}
                </span>
              </RadioGroupPrimitive.Item>
            )
          })}
        </RadioGroupPrimitive.Root>
      )}
      <Unavailable reason="notAvailable" align="start">
        <p className="text-xs text-muted-foreground">{t("needsTest")}</p>
      </Unavailable>
      <div data-flow="rc-dx-type" className="flex flex-col gap-1.5">
        <span id={`${problemId}-type`} className="text-xs font-medium text-foreground">
          {t("type")}
        </span>
        <Segmented
          value={type}
          onValueChange={setType}
          aria-labelledby={`${problemId}-type`}
          options={(["main", "secondary", "suspected"] as const).map((v) => ({ value: v, label: t(`types.${v}`) }))}
        />
      </div>
      <label htmlFor={problemId} className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox id={problemId} checked={problem} onCheckedChange={(v) => setProblem(v === true)} />
        {t(note.patient.gender === "female" ? "problemHer" : "problemHis")}
      </label>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ addendum */

export function LiveAddendumDialog({ note, onOpenChange, onDone }: Props) {
  const t = useTranslations("records.addendum")
  const locale = useLocale()
  const dates = useDates()
  const [why, setWhy] = React.useState<ApiAddendumReason | "">("")
  const [text, setText] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const p = note.patient
  const name = locale === "ar" ? p.name_ar : p.name_en
  const by = note.signed_by ? (locale === "ar" ? note.signed_by.name_ar : note.signed_by.name_en) : ""

  const add = async () => {
    setTried(true)
    if (!why || !text.trim() || busy) return
    setBusy(true)
    try {
      const res = await addNoteAddendum(note.id, { reason: why, text: text.trim() })
      onDone(res.data)
      onOpenChange(false)
      toast.success(t("toast"), { description: t("toastText") })
    } catch (e) {
      if (failed(e)) toast.error(t("failed"), { description: t("failedText"), retry: () => void add() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={name}
      icon="edit-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void add()} disabled={busy}>
          {t("add")}
        </Button>
      }
    >
      <KvBox
        rows={[
          [
            t("note"),
            <bdi key="n">
              {name} · {dates.dayMonth(note.created_at)}
            </bdi>,
          ],
          [
            t("signed"),
            <span key="s" className="text-success">
              {by}
              {note.signed_at && <> · {dates.dayMonth(note.signed_at)}</>}
            </span>,
          ],
        ]}
      />
      <Field label={t("why")} required error={tried && !why ? t("whyError") : undefined}>
        {(fp) => (
          <Select value={why} onValueChange={(v) => setWhy(v as ApiAddendumReason)}>
            <SelectTrigger {...fp} className="w-full">
              <SelectValue placeholder={t("whyPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {ADDENDUM_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`reasons.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("text")} error={tried && !text.trim() ? t("textError") : undefined}>
        <Textarea rows={3} value={text} onChange={(ev) => setText(ev.target.value)} placeholder={t("textPlaceholder")} maxLength={5000} />
      </Field>
      <Strip tone="info" icon="info-circle">
        {t("info")}
      </Strip>
    </ResponsiveDialog>
  )
}

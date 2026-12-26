"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, saveLabResultDraft, submitLabResults, type ApiEntryAnalyte, type ApiOrderEntry, type ApiOrderPage, type ApiOrderPageTest } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { TUBES } from "../data"
import { orderHref } from "../href"
import { FlagChip, Latin, ltrRun } from "../parts"
import { useLabText } from "../text"
import { useHolds } from "../worklist-source"
import { entryDelta, entryFlag, entryTest, parseEntry, rangeText } from "./live"
import { HeaderLive } from "./results-live"
import { useName } from "./use-live"
import { OrderSideLive } from "./side-live"

type OpenTest = ApiOrderPageTest & { entry: ApiOrderEntry }

type EntryProps = {
  order: ApiOrderPage
  /** A draft was saved: change this test in the loaded order. */
  onDrafted: (code: string, change: (t: ApiOrderPageTest) => ApiOrderPageTest) => void
  /** The order changed on the server: ask for it again. */
  onLeave: () => void
  /** The frame around the page; actions are null when there is nothing to enter. */
  children: (body: React.ReactNode, actions: React.ReactNode | null) => React.ReactNode
}

/**
 * Lab order page · Enter results on the real API (`/lab/order/entry?no=…&test=…`): the form of one test comes with the order. Flags,
 * the critical and the delta warning are shown while typing; the server works them out again when it saves. Importing from the analyzer
 * waits for an outside device: the button is switched off and says so.
 */
export function EntryLive(props: EntryProps) {
  const t = useTranslations("labs.entry")
  const want = useSearchParams().get("test")
  const { order: o, children } = props
  const test = entryTest(o.tests, want)
  if (test) return <EntryFormLive key={`${o.no}|${test.code}`} {...props} test={test} />
  return children(
    <>
      <HeaderLive order={o} />
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="glass"
          title={t("nothing")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={orderHref(o.no)}>{t("back")}</Link>
            </Button>
          }
        />
      </div>
    </>,
    null
  )
}

function EntryFormLive({ order: o, test, onDrafted, onLeave, children }: EntryProps & { test: OpenTest }) {
  const t = useTranslations("labs.entry")
  const tav = useTranslations("common.availability")
  const { b } = useLabText()
  const nameOf = useName()
  const dates = useDates()
  const router = useRouter()
  const canEdit = useHolds("lab.results.enter")
  const canSubmit = useHolds("lab.results.submit")
  const { tube, analytes } = test.entry
  const title = nameOf(test)

  const [values, setValues] = React.useState<Record<string, string>>(() => Object.fromEntries(analytes.map((a) => [a.key, a.value === null ? "" : String(a.value)])))
  const [comment, setComment] = React.useState(test.entry.comment ?? "")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const refs = React.useRef<Record<string, HTMLInputElement | null>>({})
  // The table and the stacked rows are both in the page; the hidden one cannot take the focus.
  const compactRefs = React.useRef<Record<string, HTMLInputElement | null>>({})
  const here = React.useRef(true)

  const parsed = Object.fromEntries(analytes.map((a) => [a.key, parseEntry(values[a.key] ?? "")]))
  const numberOf = (a: ApiEntryAnalyte) => {
    const v = parsed[a.key]
    return v === "bad" ? null : v
  }
  const missing = analytes.filter((a) => numberOf(a) === null)
  const imported = analytes.some((a) => a.instrument !== null)
  const critical = analytes.filter((a) => entryFlag(a, numberOf(a)) === "C")
  const deltas = analytes.flatMap((a) => {
    const pct = entryDelta(a, numberOf(a))
    return pct === null ? [] : [{ a, pct }]
  })

  const focusOn = (key: string | undefined) => {
    if (!key) return
    refs.current[key]?.focus()
    if (document.activeElement !== refs.current[key]) compactRefs.current[key]?.focus()
  }
  // The missing value starts in Focus state (design), so the tech can type it straight away.
  React.useEffect(() => {
    here.current = true
    focusOn(missing[0]?.key)
    return () => {
      here.current = false
    }
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async (submit: boolean) => {
    const body = { values: analytes.map((a) => ({ key: a.key, value: numberOf(a) })), comment: comment.trim() || null }
    setSaving(true)
    try {
      if (submit) {
        await submitLabResults(o.no, test.code, body)
        toast.success(t("submitted", { panel: title }), { description: t("submittedText") })
        if (here.current) router.push(orderHref(o.no))
        onLeave()
        return
      }
      await saveLabResultDraft(o.no, test.code, body)
      toast.success(t("drafted"), { description: t("draftedText") })
      const sent = Object.fromEntries(body.values.map((v) => [v.key, v.value]))
      onDrafted(test.code, (x) => ({
        ...x,
        state: "draft",
        entry: x.entry && {
          ...x.entry,
          comment: body.comment,
          // An instrument value stays one until somebody types another.
          analytes: x.entry.analytes.map((a) => (a.instrument !== null && a.value === sent[a.key] ? a : { ...a, value: sent[a.key], manual: sent[a.key] !== null, instrument: null })),
        },
      }))
    } catch (e) {
      // Somebody submitted it, or its sample was rejected, since the page was opened.
      if (e instanceof ApiError && (e.status === 404 || (e.status === 422 && e.fieldErrors?.test))) {
        toast.warning(t("closed"), { description: t("closedText") })
        if (here.current) router.push(orderHref(o.no))
        onLeave()
        return
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void save(submit) })
    } finally {
      if (here.current) setSaving(false)
    }
  }
  const typo = analytes.find((a) => parsed[a.key] === "bad")
  const draft = () => {
    // An unreadable value is never saved as an empty one.
    if (typo) return focusOn(typo.key)
    void save(false)
  }
  const send = () => {
    setTried(true)
    if (missing.length) return focusOn(missing[0].key)
    void save(true)
  }

  const none = analytes.length === 0
  const actions = (
    <>
      <Button variant="outline" onClick={draft} disabled={!canEdit || none || saving}>
        {t("saveDraft")}
      </Button>
      <Button onClick={send} disabled={!canSubmit || none || saving}>
        <Icon name="tick-circle" size={24} />
        {t("submit")}
      </Button>
    </>
  )

  const input = (a: ApiEntryAnalyte, into: typeof refs, className?: string) => {
    const bad = parsed[a.key] === "bad" || (tried && parsed[a.key] === null)
    return (
      <Input
        ref={(el) => {
          into.current[a.key] = el
        }}
        inputMode="decimal"
        dir="ltr"
        value={values[a.key] ?? ""}
        onChange={(e) => setValues((v) => ({ ...v, [a.key]: e.target.value.replace(/[^\d.,-]/g, "") }))}
        placeholder={t("placeholder")}
        aria-label={nameOf(a)}
        aria-invalid={bad || undefined}
        disabled={!canEdit}
        className={cn("tabular-nums rtl:text-right", className)}
      />
    )
  }
  const flagCell = (a: ApiEntryAnalyte) => (numberOf(a) === null ? <span className="text-xs text-muted-foreground">—</span> : <FlagChip flag={entryFlag(a, numberOf(a))} />)

  return children(
    <>
      <HeaderLive order={o} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="@container/en flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 @2xl/en:p-5">
          <header className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="text-lg font-semibold text-foreground">{t("title", { panel: title })}</h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                <bdi>{t("textNoFast", { tube: capFirst(b(TUBES[tube.type].the)), barcode: ltrRun(tube.barcode) })}</bdi>
                {/* The hours of fasting are not recorded anywhere yet. */}
                {o.fasting && (
                  <>
                    {" · "}
                    <bdi>{t("fastNoHours")}</bdi> ({tav("notAvailable")})
                  </>
                )}
              </p>
            </div>
            {canEdit && (
              <Unavailable reason="thirdParty" className="max-w-44 items-end text-end">
                <Button variant="outline" size="sm" disabled>
                  <Icon name="import" size={24} />
                  {t("import")}
                </Button>
              </Unavailable>
            )}
          </header>

          {!imported && (
            <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs font-medium text-info-soft-foreground">
              <Icon name="info-circle" size={18} className="shrink-0" />
              <span>
                <bdi>{t("notImported")}</bdi>
                {!canEdit && <span className="block font-normal">{tav("thirdParty")}</span>}
              </span>
            </p>
          )}

          {none ? (
            <p className="text-sm text-muted-foreground">{t("noAnalytes")}</p>
          ) : (
            <>
              {/* Wide: table */}
              <div className="hidden overflow-hidden rounded-lg border @2xl/en:block">
                <table className="w-full table-fixed border-collapse text-sm">
                  <colgroup>
                    <col />
                    <col className="w-[164px]" />
                    <col className="w-[92px]" />
                    <col className="w-[102px]" />
                    <col className="w-[102px]" />
                  </colgroup>
                  <thead className="bg-muted">
                    <tr>
                      {(["test", "result", "unit", "ref", "flag"] as const).map((k) => (
                        <th key={k} className="h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4">
                          {t(`col.${k}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {analytes.map((a) => {
                      const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
                      return (
                        <tr key={a.key} className={cn("border-t", parsed[a.key] === null && "bg-warning-soft")}>
                          <td className={cn(td, "font-medium")}>{nameOf(a)}</td>
                          <td className={td}>{input(a, refs)}</td>
                          <td className={cn(td, "text-xs text-muted-foreground")}>
                            <Latin>{a.unit}</Latin>
                          </td>
                          <td className={cn(td, "text-xs text-muted-foreground")}>
                            <Latin>{rangeText(a)}</Latin>
                          </td>
                          <td className={td}>{flagCell(a)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {/* Compact: stacked rows */}
              <ul className="flex flex-col overflow-hidden rounded-lg border @2xl/en:hidden">
                {analytes.map((a) => (
                  <li key={a.key} className={cn("flex flex-col gap-2 border-b px-4 py-2.5 last:border-b-0", parsed[a.key] === null && "bg-warning-soft")}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-sm font-medium">{nameOf(a)}</span>
                      <span className="text-xs text-muted-foreground">
                        <bdi>{t("ref", { ref: ltrRun(rangeText(a)) })}</bdi>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {input(a, compactRefs, "flex-1")}
                      <span className="text-xs text-muted-foreground">
                        <Latin>{a.unit}</Latin>
                      </span>
                      {flagCell(a)}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {tried && missing.length > 0 && (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive-soft p-3 text-xs font-medium text-destructive-soft-foreground">
              <Icon name="danger" size={18} className="shrink-0" />
              {t("missing", { n: missing.length })}
            </p>
          )}
          {critical.map((a) => (
            <p key={a.key} role="alert" className="flex items-start gap-2 rounded-lg bg-destructive-soft p-3 text-xs font-medium text-destructive-soft-foreground">
              <Icon name="danger" size={18} className="shrink-0" />
              <bdi>{t("critical", { analyte: nameOf(a), value: ltrRun(`${values[a.key]} ${a.unit ?? ""}`.trim()) })}</bdi>
            </p>
          ))}
          {deltas.map(({ a, pct }) => {
            const said = { analyte: nameOf(a), dir: pct > 0 ? "up" : "down", pct: Math.abs(pct) }
            return (
              <p key={a.key} role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs font-medium text-warning-soft-foreground">
                <Icon name="warning-2" size={18} className="shrink-0" />
                <bdi>{a.previous?.date ? t("delta", { ...said, date: dates.dayMonth(a.previous.date) }) : t("deltaNoDate", said)}</bdi>
              </p>
            )
          })}

          <Field label={t("comment")}>{(p) => <Textarea {...p} rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} disabled={!canEdit} />}</Field>
        </section>
        <OrderSideLive order={o} />
      </div>
    </>,
    actions
  )
}

const capFirst = (s: string) => (/^[a-z]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s)

"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { holdsPermission } from "@/lib/permissions"
import {
  ApiError,
  getBillingPayers,
  getInvoiceDraft,
  issueBillingInvoice,
  listOpenVisits,
  saveInvoiceDraftLive,
  searchBillingPatients,
  searchBillingServices,
  type ApiNiDraft,
  type ApiNiInsurer,
  type ApiNiPatient,
  type ApiNiPayerKey,
  type ApiNiPayers,
  type ApiNiService,
  type ApiNiVisit,
  type NewInvoiceInput,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, LoadingState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Strip } from "./claim-dialogs"
import { INVOICES_HREF, invoiceHref } from "./href"
import { Card, Note, Row } from "./new-invoice"
import { addLine, clampQty, copayOf, previewOf, type CalcLine } from "./new-invoice-calc"
import { useMoney } from "./money"
import { Latin, ltrRun } from "./parts"

const n2 = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

/** The form on the real API: the patient and the lines are the objects the lookups returned, so the preview needs no second request. */
type Form = {
  patient: ApiNiPatient | null
  visitId: number | null
  payer: ApiNiPayerKey
  insurer: string | null
  cls: string | null
  policyNo: string
  companyId: number | null
  lines: CalcLine[]
  note: string
}

const blank = (): Form => ({ patient: null, visitId: null, payer: "cash", insurer: null, cls: null, policyNo: "", companyId: null, lines: [], note: "" })

type ErrorKey = "patient" | "insurer" | "policyNo" | "company" | "lines" | "visit" | "priced" | "unknown"
type Errors = Partial<Record<ErrorKey, string>>

/** Issue needs a patient, the payer's details and at least one priced service; Save draft only needs the patient. */
function validate(f: Form, priced: boolean): Errors {
  const e: Errors = {}
  if (!f.patient) e.patient = "patient"
  if (f.payer === "insurance") {
    if (!f.insurer || !f.cls) e.insurer = "insurer"
    if (!f.policyNo.trim()) e.policyNo = "policyNo"
  }
  if (f.payer === "company" && !f.companyId) e.company = "company"
  if (!f.lines.length) e.lines = "lines"
  else if (!priced) e.priced = "priced"
  return e
}

const toBody = (f: Form): NewInvoiceInput | null =>
  f.patient
    ? {
        patient_id: f.patient.id,
        visit_id: f.visitId,
        payer: f.payer,
        ...(f.payer === "insurance" && f.insurer && f.cls ? { insurer: f.insurer, class: f.cls, policy_no: f.policyNo.trim() } : {}),
        ...(f.payer === "company" && f.companyId ? { company_id: f.companyId } : {}),
        lines: f.lines.map((l) => ({ code: l.service.code, qty: l.qty })),
        note: f.note.trim() || null,
      }
    : null

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)

/** A lookup that runs as you type (150 ms after the last key), drops the answer of an older search and says when it fails. */
function useSearch<T>(open: boolean, term: string, run: (q: string, signal: AbortSignal) => Promise<{ data: T[] }>) {
  const [state, setState] = React.useState<{ status: "loading" | "ready" | "error"; rows: T[] }>({ status: "loading", rows: [] })
  const [tick, setTick] = React.useState(0)
  const runRef = React.useRef(run)
  React.useEffect(() => {
    runRef.current = run
  })
  React.useEffect(() => {
    if (!open) return
    const ctl = new AbortController()
    const timer = setTimeout(
      () => {
        setState((s) => ({ ...s, status: "loading" }))
        runRef.current(term.trim(), ctl.signal).then(
          (res) => setState({ status: "ready", rows: res.data }),
          () => {
            if (!ctl.signal.aborted) setState({ status: "error", rows: [] })
          }
        )
      },
      term ? 150 : 0
    )
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [open, term, tick])
  return { ...state, retry: () => setTick((n) => n + 1) }
}

function SearchStatus({ status, empty, onRetry }: { status: "loading" | "ready" | "error"; empty: string; onRetry: () => void }) {
  const t = useTranslations("billing.newInvoice")
  if (status === "loading") return <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("searching")}</p>
  if (status === "error")
    return (
      <div className="flex flex-col items-center gap-2 px-3 py-5 text-center">
        <p className="text-sm text-muted-foreground">{t("searchFailed")}</p>
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    )
  return <CommandEmpty>{empty}</CommandEmpty>
}

/** Patient search (name or MRN): a field with the search icon; the list opens under it and asks the API as you type. */
function PatientPicker({ value, onPick, invalid, id, disabled }: { value: ApiNiPatient | null; onPick: (p: ApiNiPatient) => void; invalid?: boolean; id?: string; disabled?: boolean }) {
  const t = useTranslations("billing.newInvoice")
  const locale = useLocale()
  const [open, setOpen] = React.useState(false)
  const [term, setTerm] = React.useState("")
  const listId = React.useId()
  const found = useSearch<ApiNiPatient>(open, term, searchBillingPatients)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          data-flow="bl-ni-patient"
          type="button"
          role="combobox"
          disabled={disabled}
          aria-expanded={open}
          aria-controls={listId}
          aria-invalid={invalid || undefined}
          className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 text-start text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
        >
          <Icon name="search-normal-1" size={16} className="shrink-0 text-muted-foreground" />
          <span className={cn("min-w-0 flex-1 truncate", !value && "text-muted-foreground")}>
            {value ? (
              <bdi>
                {named(value, locale)} · {ltrRun(value.mrn)}
              </bdi>
            ) : (
              t("patientPick")
            )}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent id={listId} align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command shouldFilter={false}>
          <CommandInput data-flow="bl-ni-patients-search" placeholder={t("patientSearch")} value={term} onValueChange={setTerm} />
          <CommandList>
            {found.status === "ready" && found.rows.length > 0 ? (
              <CommandGroup data-flow="bl-ni-patients">
                {found.rows.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={String(p.id)}
                    onSelect={() => {
                      onPick(p)
                      setOpen(false)
                    }}
                  >
                    <span className="flex-1">{named(p, locale)}</span>
                    <Latin className="text-xs text-muted-foreground">{p.mrn}</Latin>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : (
              <SearchStatus status={found.status} empty={t("patientEmpty")} onRetry={found.retry} />
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** "Add a service · search the price list by name or code": the last row of the services table. */
function AddService({ onAdd, invalid, disabled }: { onAdd: (s: ApiNiService) => void; invalid?: boolean; disabled?: boolean }) {
  const t = useTranslations("billing.newInvoice")
  const locale = useLocale()
  const [open, setOpen] = React.useState(false)
  const [term, setTerm] = React.useState("")
  const found = useSearch<ApiNiService>(open, term, searchBillingServices)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-flow="bl-ni-add-service"
          data-invalid={invalid || undefined}
          disabled={disabled}
          className="flex min-h-10 w-full items-center gap-2 border-t px-3 py-2.5 text-start text-sm text-primary outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid]:text-destructive"
        >
          <Icon name="add" size={18} className="shrink-0" />
          <span className="min-w-0 flex-1">{t("addService")}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command shouldFilter={false}>
          <CommandInput data-flow="bl-ni-services-search" placeholder={t("serviceSearch")} value={term} onValueChange={setTerm} />
          <CommandList>
            {found.status === "ready" && found.rows.length > 0 ? (
              <CommandGroup data-flow="bl-ni-services">
                {found.rows.map((s) => (
                  <CommandItem
                    key={s.code}
                    value={s.code}
                    onSelect={() => {
                      onAdd(s)
                      setOpen(false)
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      {named(s, locale)} <Latin className="text-xs text-muted-foreground">· {s.code}</Latin>
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">{s.prices.cash > 0 ? n2(s.prices.cash) : "—"}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : (
              <SearchStatus status={found.status} empty={t("serviceEmpty")} onRetry={found.retry} />
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/* ------------------------------------------------------------------ the form */

type Visits = { status: "idle" | "loading" | "ready" | "error"; rows: ApiNiVisit[] }

function FormCards({
  f,
  patch,
  onPatient,
  payers,
  visits,
  errors,
  locked,
  unpricedCode,
}: {
  f: Form
  patch: (p: Partial<Form>) => void
  onPatient: (p: ApiNiPatient) => void
  payers: ApiNiPayers
  visits: Visits
  errors: Errors
  locked: boolean
  unpricedCode?: string
}) {
  const t = useTranslations("billing.newInvoice")
  const te = useTranslations("billing.newInvoice.error")
  const locale = useLocale()
  const dates = useDates()
  const insurer = payers.insurers.find((i) => i.key === f.insurer)
  const rule = copayOf(insurer, f.cls)
  const preview = previewOf({ lines: f.lines, payer: f.payer, insurer, cls: f.cls, vatRule: f.patient?.vat_rule })
  const short = (i: ApiNiInsurer) => (locale === "ar" ? i.short_ar : i.short_en)
  const remove = (i: number) => {
    patch({ lines: f.lines.filter((_, j) => j !== i) })
    toast.info(t("removedToast"), { description: t("removedToastText") })
  }
  const setQty = (i: number, v: string) => patch({ lines: f.lines.map((l, j) => (j === i ? { ...l, qty: clampQty(v) } : l)) })

  return (
    <div className="@container/ni flex flex-col gap-4 md:gap-6">
      <Card title={t("patientTitle")} description={t("patientText")}>
        <Row>
          <Field label={t("patient")} required error={errors.patient ? te("patient") : undefined}>
            {(fp) => <PatientPicker id={fp.id} value={f.patient} onPick={onPatient} invalid={!!errors.patient} disabled={locked} />}
          </Field>
          <Field label={t("visit")} error={errors.visit ? te("visitBilled") : undefined}>
            {(fp) => (
              <Select value={f.visitId ? String(f.visitId) : "none"} onValueChange={(v) => patch({ visitId: v === "none" ? null : Number(v) })} disabled={!f.patient || locked || visits.status === "loading"}>
                <SelectTrigger {...fp} className="w-full">
                  <SelectValue placeholder={visits.status === "loading" ? t("visitsLoading") : undefined} />
                </SelectTrigger>
                <SelectContent>
                  {visits.rows.map((v) => (
                    <SelectItem key={v.id} value={String(v.id)}>
                      {t("visitValue", { date: v.at ? dates.dayMonth(v.at) : "—", clinic: v.clinic ? named(v.clinic, locale) : "—", doctor: v.doctor ? named(v.doctor, locale) : "—" })}
                    </SelectItem>
                  ))}
                  <SelectItem value="none">{t("noVisit")}</SelectItem>
                </SelectContent>
              </Select>
            )}
          </Field>
        </Row>
        {visits.status === "error" && <p className="text-xs text-destructive">{t("visitsFailed")}</p>}
      </Card>

      <Card title={t("payerTitle")} description={t("payerText")}>
        <Field label={t("payer")} required>
          {(fp) => (
            <div data-flow="bl-ni-payer" inert={locked || undefined}>
              <Segmented
                {...fp}
                value={f.payer}
                onValueChange={(v) => patch({ payer: v as ApiNiPayerKey })}
                aria-label={t("payer")}
                className="w-full *:flex-1"
                options={(["insurance", "cash", "company"] as ApiNiPayerKey[]).map((p) => ({ value: p, label: t(`payerValue.${p}`) }))}
              />
            </div>
          )}
        </Field>
        {f.payer === "insurance" && (
          <>
            <Row>
              <Field label={t("insurer")} required error={errors.insurer ? te("insurer") : undefined}>
                {(fp) => (
                  <Select
                    value={f.insurer && f.cls ? `${f.insurer}:${f.cls}` : undefined}
                    onValueChange={(v) => {
                      const [key, cls] = v.split(":")
                      patch({ insurer: key, cls })
                    }}
                    disabled={locked}
                  >
                    <SelectTrigger {...fp} className="w-full">
                      <SelectValue placeholder={t("insurerPick")} />
                    </SelectTrigger>
                    <SelectContent>
                      {payers.insurers.flatMap((i) =>
                        i.classes.map((c) => (
                          <SelectItem key={`${i.key}:${c}`} value={`${i.key}:${c}`}>
                            {t("insurerValue", { name: named(i, locale), cls: ltrRun(c) })}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("policyNo")} required error={errors.policyNo ? te("policyNo") : undefined}>
                <Input dir="ltr" value={f.policyNo} maxLength={40} disabled={locked} onChange={(e) => patch({ policyNo: e.target.value })} className="rtl:text-end" />
              </Field>
            </Row>
            {insurer && rule && (
              <Note>
                <bdi>
                  {rule.cap != null
                    ? t("copayCapped", { pct: ltrRun(`${rule.pct}%`), cap: ltrRun(String(rule.cap)), insurer: short(insurer) })
                    : t("copay", { pct: ltrRun(`${rule.pct}%`), insurer: short(insurer) })}
                </bdi>
              </Note>
            )}
          </>
        )}
        {f.payer === "cash" && <Note>{t("cashNote")}</Note>}
        {f.payer === "company" && (
          <>
            <Field label={t("company")} required error={errors.company ? te("company") : undefined}>
              {(fp) => (
                <Select value={f.companyId ? String(f.companyId) : undefined} onValueChange={(v) => patch({ companyId: Number(v) })} disabled={locked}>
                  <SelectTrigger {...fp} className="w-full">
                    <SelectValue placeholder={payers.companies.length ? t("companyPick") : t("companyNone")} />
                  </SelectTrigger>
                  <SelectContent>
                    {payers.companies.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {named(c, locale)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Note>{t("companyNote")}</Note>
          </>
        )}
      </Card>

      <Card title={t("servicesTitle")} description={t("servicesText", { rate: ltrRun(`${Math.round(preview.rate * 100)}%`) })}>
        <div data-flow="bl-ni-lines" className={cn("overflow-hidden rounded-[10px] border", (errors.lines || errors.priced || errors.unknown) && "border-destructive")}>
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start font-normal">{t("line.service")}</th>
                <th className="hidden w-12 px-1.5 py-2 text-start font-normal @xl/ni:table-cell">{t("line.qty")}</th>
                <th className="hidden w-20 px-1.5 py-2 text-start font-normal @xl/ni:table-cell">{t("line.price")}</th>
                <th className="hidden w-[72px] px-1.5 py-2 text-start font-normal @xl/ni:table-cell">{t("line.vat")}</th>
                <th className="w-20 px-1.5 py-2 text-start font-normal">{t("line.total")}</th>
                <th className="w-10 px-1 py-2">
                  <span className="sr-only">{t("line.remove")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {preview.lines.map((l, i) => (
                <tr key={l.service.code} className="border-t">
                  <td className="px-3 py-1.5 text-foreground">{named(l.service, locale)}</td>
                  <td className="hidden px-1.5 py-1.5 @xl/ni:table-cell">
                    <Input
                      inputMode="numeric"
                      aria-label={t("line.qtyOf", { name: named(l.service, locale) })}
                      value={String(l.qty)}
                      disabled={locked}
                      onChange={(e) => setQty(i, e.target.value)}
                      className="h-8 w-11 px-2 text-center tabular-nums"
                    />
                  </td>
                  <td className="hidden px-1.5 py-1.5 tabular-nums @xl/ni:table-cell">{l.price == null ? "—" : n2(l.price)}</td>
                  <td className="hidden px-1.5 py-1.5 tabular-nums @xl/ni:table-cell">{l.price == null ? "—" : n2(l.vat)}</td>
                  <td className="px-1.5 py-1.5 tabular-nums">{l.price == null ? "—" : n2(l.total)}</td>
                  <td className="px-1 py-1.5">
                    <Button variant="ghost" size="icon-sm" disabled={locked} aria-label={t("line.removeNamed", { name: named(l.service, locale) })} onClick={() => remove(i)}>
                      <Icon name="trash" size={20} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {f.lines.length === 0 && <p className="border-t px-3 py-4 text-center text-xs text-muted-foreground">{t("noLines")}</p>}
          <AddService onAdd={(s) => patch({ lines: addLine(f.lines, s) })} invalid={!!(errors.lines || errors.priced || errors.unknown)} disabled={locked} />
        </div>
        {errors.lines && <p className="text-xs text-destructive">{te("lines")}</p>}
        {errors.priced && <p className="text-xs text-destructive">{te("notPriced")}</p>}
        {errors.unknown && <p className="text-xs text-destructive">{te("unknownService", { code: unpricedCode ?? "" })}</p>}
      </Card>

      <Card title={t("noteTitle")} description={t("noteText")}>
        <Field label={t("noteLabel")}>
          <Textarea value={f.note} maxLength={1000} disabled={locked} onChange={(e) => patch({ note: e.target.value })} rows={3} />
        </Field>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ summary */

/** Subtotal, VAT, total, who pays the rest (insurer / company), what the patient pays (co-pay with the visit cap) and the ZATCA note. Live. */
function Summary({ f, payers, className }: { f: Form; payers: ApiNiPayers | null; className?: string }) {
  const t = useTranslations("billing.newInvoice.summary")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const money = useMoney()
  const insurer = payers?.insurers.find((i) => i.key === f.insurer)
  const p = previewOf({ lines: f.lines, payer: f.payer, insurer, cls: f.cls, vatRule: f.patient?.vat_rule })
  const company = f.payer === "company" ? payers?.companies.find((c) => c.id === f.companyId) : undefined
  const insured = f.payer === "insurance" && insurer
  const rows: [string, string][] = [
    [t("subtotal"), money(p.subtotal)],
    [t("vat", { rate: ltrRun(`${Math.round(p.rate * 100)}%`) }), money(p.vat)],
    [t("total"), money(p.total)],
    ...(insured ? ([[t("insurerPays", { insurer: locale === "ar" ? insurer.short_ar : insurer.short_en }), money(p.insurerShare)]] as [string, string][]) : []),
    ...(company ? ([[t("companyPays", { company: named(company, locale) }), money(p.total)]] as [string, string][]) : []),
    [insured ? (p.capped ? t("patientCap") : t("patientPct", { pct: ltrRun(`${p.pct}%`) })) : t("patient"), money(p.patientShare)],
  ]
  return (
    <section data-flow="bl-ni-summary" className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-foreground">{t("title")}</h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
      </header>
      <div className="flex flex-col">
        {rows.map(([k, v], i) => (
          <div key={k} className={cn("flex items-center gap-3 py-2.5", i < rows.length - 1 && "border-b")}>
            <span className="w-[140px] shrink-0 text-xs text-muted-foreground">{k}</span>
            <span className="min-w-0 flex-1 text-sm text-foreground tabular-nums">{v}</span>
          </div>
        ))}
      </div>
      <Note icon="warning-2" tone="warning">
        {t("zatca")}
      </Note>
      <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>
    </section>
  )
}

/* ------------------------------------------------------------------ page */

type Loaded = { state: "loading" } | { state: "ready"; payers: ApiNiPayers } | { state: "error" }

/**
 * New invoice (`/billing/invoices/new`) on the real API: the payers load once, the saved draft comes back from the server, patients,
 * visits and services are searched as you type. The server prices, numbers and totals the invoice; the summary here is a preview with
 * the same rules. Issue needs `billing.invoices.create`; ZATCA is not connected, so an issued invoice stays "pending" and says so.
 */
export function NewInvoicePageLive() {
  const t = useTranslations("billing.newInvoice")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const router = useRouter()
  const allowed = holdsPermission("billing.invoices.create")
  const [loaded, setLoaded] = React.useState<Loaded>({ state: allowed ? "loading" : "error" })
  const [tick, setTick] = React.useState(0)
  const [f, setF] = React.useState<Form>(blank)
  const [visits, setVisits] = React.useState<Visits>({ status: "idle", rows: [] })
  const [tried, setTried] = React.useState(false)
  const [server, setServer] = React.useState<{ errors: Errors; code?: string }>({ errors: {} })
  const [busy, setBusy] = React.useState<"issue" | "draft" | null>(null)
  const alertRef = React.useRef<HTMLDivElement>(null)
  const patch = React.useCallback((p: Partial<Form>) => {
    setServer({ errors: {} })
    setF((x) => ({ ...x, ...p }))
  }, [])

  const visitsFor = React.useRef(0)
  /** The open visits of the patient; with `pickLatest` the newest one is chosen (the file fills the form), otherwise `keep` stays chosen. */
  const loadVisits = React.useCallback((patientId: number, keep: number | null, pickLatest: boolean) => {
    const mine = ++visitsFor.current
    setVisits({ status: "loading", rows: [] })
    listOpenVisits(patientId).then(
      (res) => {
        if (mine !== visitsFor.current) return
        setVisits({ status: "ready", rows: res.data })
        setF((x) => (x.patient?.id === patientId ? { ...x, visitId: pickLatest ? (res.data[0]?.id ?? null) : keep } : x))
      },
      () => {
        if (mine === visitsFor.current) setVisits({ status: "error", rows: [] })
      }
    )
  }, [])

  // The payers (one request per visit of the page), then the saved draft.
  React.useEffect(() => {
    if (!allowed) return
    const ctl = new AbortController()
    getBillingPayers(ctl.signal)
      .then(async (res) => {
        const draft = await getInvoiceDraft(ctl.signal).then((d) => d.data, () => null)
        if (ctl.signal.aborted) return
        setLoaded({ state: "ready", payers: res.data })
        if (draft) {
          setF(fromDraft(draft))
          loadVisits(draft.patient.id, draft.visit?.id ?? null, false)
        }
      })
      .catch(() => {
        if (!ctl.signal.aborted) setLoaded({ state: "error" })
      })
    return () => ctl.abort()
  }, [allowed, tick, loadVisits])

  /** Picking the patient fills who pays, the insurer, class, policy no. and the VAT rule from the file, then picks the latest open visit. */
  const pick = (p: ApiNiPatient) => {
    const insured = p.file.payer === "insurance" && p.file.insurer
    setServer({ errors: {} })
    setF((x) => ({
      ...x,
      patient: p,
      visitId: null,
      payer: insured ? "insurance" : "cash",
      insurer: insured ? p.file.insurer : null,
      cls: insured ? p.file.class : null,
      policyNo: insured ? (p.file.policy_no ?? "") : "",
      companyId: null,
    }))
    loadVisits(p.id, null, true)
  }

  const payers = loaded.state === "ready" ? loaded.payers : null
  const insurer = payers?.insurers.find((i) => i.key === f.insurer)
  const preview = previewOf({ lines: f.lines, payer: f.payer, insurer, cls: f.cls, vatRule: f.patient?.vat_rule })
  const priced = preview.lines.every((l) => l.price != null)
  const errors: Errors = tried ? { ...validate(f, priced), ...server.errors } : server.errors
  const shown = Object.keys(errors).length > 0

  const scrollToAlert = () => requestAnimationFrame(() => alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }))

  const saveDraft = () => {
    const body = toBody(f)
    if (!body) {
      setTried(true)
      scrollToAlert()
      return
    }
    setBusy("draft")
    saveInvoiceDraftLive({ ...body, visit_id: body.visit_id }).then(
      () => {
        setBusy(null)
        toast.success(t("draftToast"), { description: t("draftToastText") })
      },
      () => {
        setBusy(null)
        toast.error(t("draftFailed"), { description: t("draftFailedText"), retry: saveDraft })
      }
    )
  }

  const issue = () => {
    setTried(true)
    const body = toBody(f)
    if (!body || !allowed || Object.keys(validate(f, priced)).length) {
      // Form errors stay on the form (field errors + this alert), never in a toast.
      scrollToAlert()
      return
    }
    setBusy("issue")
    issueBillingInvoice(body).then(
      (res) => {
        const inv = res.data
        const who = insurer ? (locale === "ar" ? insurer.short_ar : insurer.short_en) : ""
        const claim = inv.claim ? (inv.claim.status === "needsPreauth" ? t("issuedPreauthLive", { insurer: who }) : t("issuedClaimLive", { insurer: who })) : null
        // ZATCA is not connected: the invoice is saved as pending, so this is a notice, never "reported".
        toast.warning(t("issuedToast"), {
          description: (
            <bdi>
              {t("issuedPendingText", { no: ltrRun(inv.no) })}
              {claim ? ` · ${claim}` : ""}
              {` · ${tc("thirdParty")}`}
            </bdi>
          ),
        })
        router.push(invoiceHref(inv.no))
      },
      (e: unknown) => {
        setBusy(null)
        if (e instanceof ApiError && e.status === 422) {
          const fe = e.fieldErrors ?? {}
          const code = Object.keys(fe).find((k) => /^lines\.\d+\.code$/.test(k))
          const at = code ? Number(code.split(".")[1]) : -1
          setServer({
            errors: {
              ...(e.reason === "visit_billed" || fe.visit_id ? { visit: "visit" } : {}),
              ...(e.reason === "not_priced" ? { priced: "priced" } : {}),
              ...(e.reason === "unknown_service" ? { unknown: "unknown" } : {}),
              ...(fe.patient_id ? { patient: "patient" } : {}),
              ...(fe.policy_no ? { policyNo: "policyNo" } : {}),
              ...(fe.company_id ? { company: "company" } : {}),
              ...(fe.insurer || fe.class ? { insurer: "insurer" } : {}),
              ...(fe.lines ? { lines: "lines" } : {}),
            },
            code: at >= 0 ? f.lines[at]?.service.code : undefined,
          })
          scrollToAlert()
          return
        }
        toast.error(t("issueFailed"), { description: t("issueFailedText"), retry: issue })
      }
    )
  }

  const actions = (
    <>
      {allowed ? (
        <Button variant="outline" onClick={saveDraft} disabled={busy !== null || loaded.state !== "ready"} className="max-md:flex-1">
          {t("saveDraft")}
        </Button>
      ) : (
        <Button variant="outline" disabled className="max-md:flex-1">
          {t("saveDraft")}
        </Button>
      )}
      <Button data-flow="bl-ni-issue" onClick={issue} disabled={!allowed || busy !== null || loaded.state !== "ready"} className="max-md:flex-1">
        {t("issue")}
      </Button>
    </>
  )

  return (
    <>
      <PageTitle
        title={t("title")}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("invoices"), href: INVOICES_HREF },
        ]}
        back={INVOICES_HREF}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={INVOICES_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
      </div>
      <PageContainer className="pb-24 md:pb-8">
        <PageHeader className="max-md:hidden" actions={actions} />
        <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
          <Summary f={f} payers={payers} className="xl:sticky xl:top-20 xl:order-2" />
          <div className="flex flex-col gap-4 xl:order-1">
            {!allowed && (
              <Strip tone="info" icon="info-circle">
                {t("onlyBilling")}
              </Strip>
            )}
            {shown && (
              <div ref={alertRef}>
                <Strip tone="destructive" icon="warning-2">
                  {t("error.summary")}
                </Strip>
              </div>
            )}
            {loaded.state === "loading" && <LoadingState title={t("loading")} description={t("loadingText")} />}
            {loaded.state === "error" && allowed && (
              <EmptyState
                icon="warning-2"
                title={t("loadFailed")}
                description={t("loadFailedText")}
                actions={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setLoaded({ state: "loading" })
                      setTick((n) => n + 1)
                    }}
                  >
                    {t("retry")}
                  </Button>
                }
              />
            )}
            {loaded.state === "ready" && <FormCards f={f} patch={patch} onPatient={pick} payers={loaded.payers} visits={visits} errors={errors} locked={busy !== null} unpricedCode={server.code} />}
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>{actions}</MobileActionBar>
    </>
  )
}

/** The saved draft back into the form. The patient and the services are the objects the server filled in again. */
function fromDraft(d: ApiNiDraft): Form {
  return {
    patient: d.patient,
    visitId: d.visit?.id ?? null,
    payer: d.payer,
    insurer: d.insurer,
    cls: d.class,
    policyNo: d.policy_no ?? "",
    companyId: d.company_id,
    lines: d.lines.map((l) => ({ service: l.service, qty: l.qty })),
    note: d.note,
  }
}

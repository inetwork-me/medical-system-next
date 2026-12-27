"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { dateFormatter } from "@/i18n/dates"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import type { AddedClause } from "./add-clauses-view"
import { Strip } from "./claim-dialogs"
import { AddSignerView, useOrdinal, usePartyLine, type ExtraSigner } from "./contract-dialogs-view"
import { Card, NumberInput, Row, SelectField, SwitchRow, useBi, useDates } from "./contract-form-parts"
import { CLASS_OPTIONS, PREAUTH_RULES, PRICING_OPTIONS } from "./contract-options"
import { useContractSource, useNoted } from "./contract-source"
import type { BillDocument, ContractKind, PartyCandidate, Signer } from "./data"
import { CONTRACTS_HREF, INSURERS_HREF, TEMPLATES_HREF } from "./href"
import { formatMoney } from "./money"
import { InitialsAvatar, InitialsTile, ltrRun, shortPricing } from "./parts"
import { EmployeeFields, PaySection, StaffTermsFields, employeeSigner, toNum, useStaffSummary, validateStaff, type StaffFields } from "./staff-form"

/*
 * New contract, the form both sessions show: the cards and "Before you send". What it reads besides its own fields (the other side, the templates, the
 * clinics, who signs) comes from the ContractSource around it.
 */

/* ------------------------------------------------------------------ form model */

/** A clause in the checklist: the type's optional clauses, library clauses (`lib-…`) and ones written by hand (`custom-…`). */
export type ClauseRow = { key: string; title: { en: string; ar: string }; on: boolean; custom?: boolean; text?: { en: string; ar: string } }

/**
 * One form for the three contract types (staff, partner, insurer). Fields the types share (dates, Nafath) keep their values when the type
 * switches; the party, terms, clauses, papers and the type-only fields reset to the new type's template.
 */
export type ContractForm = StaffFields & {
  kind: ContractKind
  partyId: string | null
  /** "" = the party's registered contact, worded in the reader's language. */
  contactName: string
  mobile: string
  template: string
  start: string
  end: string
  autoRenew: boolean
  noticeDays: number
  // partner
  pricing: string
  payDays: number
  serviceLevel: string
  // insurer
  priceList: string
  discount: string
  insurerPays: number
  copay: string
  cap: string
  classes: string
  preauth: string
  nphies: boolean
  clauses: ClauseRow[]
  papers: BillDocument[]
  /** The signing order: the party, the center's signatory and anyone added (their ExtraSigner id); removable. */
  signers: string[]
  /** People added with Add a signer (signs / approves only / gets a copy — copies aren't in `signers`). */
  extras: ExtraSigner[]
  nafath: boolean
}

export const addMonths = (iso: string, m: number) => {
  const [y, mo] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + m]
  return `${y + Math.floor(mo / 12)}-${String((mo % 12) + 1).padStart(2, "0")}-01`
}
export const dayBefore = (iso: string) => {
  const d = new Date(`${iso}T12:00`)
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}
/** Default term length per type: employment and insurer agreements 2 years, partners 1 year. */
export const termMonths = (kind: ContractKind) => (kind === "partner" ? 12 : 24)

/** "Majed Al-Ghamdi · CEO": what the user typed, else the party's registered contact in the reader's language. */
export function contactText(f: Pick<ContractForm, "contactName">, party: PartyCandidate | undefined, b: (v: { en: string; ar: string }) => string) {
  if (f.contactName.trim()) return f.contactName
  const c = party?.contact
  return c ? `${b(c.name)} · ${b(c.role)}` : ""
}
/** "MG" for Majed Al-Ghamdi: first letters of the first and last name, without the "Al-" article. */
export const initialsOf = (name: string) => {
  const w = name.replace(/^(Dr\.|د\.)\s*/, "").split(/\s+/).filter(Boolean)
  const last = (w.at(-1) ?? "").replace(/^(Al-|ال)/, "")
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? (last[0] ?? "") : ""}`.toUpperCase()
}
const mobileOk = (s: string) => /^\+966\d{8,9}$/.test(s.replace(/\s/g, ""))

export type ErrorKey =
  | "party"
  | "contact"
  | "mobile"
  | "template"
  | "pricing"
  | "starts"
  | "ends"
  | "priceList"
  | "discount"
  | "copay"
  | "preauth"
  | "signers"
  | "clinic"
  | "basic"
  | "hours"
/** `true` says the field's own message; a text says that text (what the server refused). */
export type Errors = Partial<Record<ErrorKey, true | string>>

const errorText = (e: true | string | undefined, own: string) => (e === true ? own : e)

/** Required fields per type; Save draft needs only a party to name it. */
export function validate(f: ContractForm, party: PartyCandidate | undefined): Errors {
  const e: Errors = {}
  if (!f.partyId) e.party = true
  if (f.kind !== "staff" && !f.contactName.trim() && !party?.contact) e.contact = true
  if (!mobileOk(f.mobile)) e.mobile = true
  if (!f.template) e.template = true
  if (!f.start) e.starts = true
  if (!f.end || (f.start && f.end <= f.start)) e.ends = true
  if (f.kind === "partner" && !f.pricing) e.pricing = true
  if (f.kind === "insurer") {
    if (!f.priceList) e.priceList = true
    if (f.discount === "" || toNum(f.discount) > 100) e.discount = true
    if (f.copay === "" || toNum(f.copay) > 100) e.copay = true
    if (!f.preauth) e.preauth = true
  }
  if (f.kind === "staff") Object.assign(e, validateStaff(f))
  if (!(f.signers.includes("party") && f.signers.includes("center"))) e.signers = true
  return e
}

/** Who signs for the other side: the employee, the partner's contact, or the insurer's signatory (network director). */
export function partySignerOf(f: ContractForm, p: PartyCandidate | undefined): Omit<Signer, "order"> | undefined {
  if (!p) return undefined
  if (p.kind === "employee") return employeeSigner(p, f.mobile)
  if (p.signatory)
    return {
      initials: p.signatory.initials,
      name: p.signatory.name,
      role: { en: `${p.short?.en ?? p.name.en} · ${p.signatory.role.en}`, ar: `${p.short?.ar ?? p.name.ar} · ${p.signatory.role.ar}` },
      female: p.signatory.female,
      side: "party",
      mobile: p.signatory.mobile,
      nationalId: p.signatory.nationalId,
      status: "waiting",
      method: "nafath",
    }
  const typed = f.contactName.trim()
  const name = typed ? { en: typed.split(" · ")[0], ar: typed.split(" · ")[0] } : (p.contact?.name ?? p.name)
  return {
    initials: initialsOf(typed ? typed.split(" · ")[0] : (p.contact?.name.en ?? p.name.en)),
    name,
    role: { en: `${p.short?.en ?? p.name.en} · ${p.contact?.role.en ?? ""}`, ar: `${p.short?.ar ?? p.name.ar} · ${p.contact?.role.ar ?? ""}` },
    female: p.contact?.female,
    side: "party",
    mobile: f.mobile,
    nationalId: p.contactNationalId,
    status: "waiting",
    method: "nafath",
  }
}

/* ------------------------------------------------------------------ cards */

export const KINDS: ContractKind[] = ["staff", "partner", "insurer"]

const KIND_ICON: Record<ContractKind, IconName> = { staff: "profile-2user", partner: "briefcase", insurer: "shield-tick" }

/** Contract type radio cards; types the signed-in role can't draft are hidden. */
function TypeCards({ f, set, kinds }: { f: ContractForm; set: (k: ContractKind) => void; kinds: ContractKind[] }) {
  const t = useTranslations("billing.newContract")
  return (
    <Card title={t("type")} description={t("typeText")}>
      <RadioGroupPrimitive.Root value={f.kind} onValueChange={(v) => set(v as ContractKind)} className={cn("grid gap-2.5", kinds.length > 2 ? "@3xl/nc:grid-cols-3" : "@xl/nc:grid-cols-2")} aria-label={t("type")}>
        {kinds.map((k) => (
          <RadioGroupPrimitive.Item
            key={k}
            value={k}
            className="group/radio flex items-center gap-2.5 rounded-[10px] border bg-card p-3 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:border-primary data-[state=checked]:bg-accent"
          >
            <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-card group-data-[state=checked]/radio:border-primary">
              <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-primary" />
            </span>
            <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground group-data-[state=checked]/radio:bg-card group-data-[state=checked]/radio:text-primary">
              <Icon name={KIND_ICON[k]} size={20} />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm text-foreground">{t(`kind.${k}`)}</span>
              <span className="text-xs text-muted-foreground">{t(`kind.${k}Text`)}</span>
            </span>
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
    </Card>
  )
}

function PartySection({ f, patch, errors }: { f: ContractForm; patch: (p: Partial<ContractForm>) => void; errors: Errors }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { b } = useBi()
  const line = usePartyLine()
  const [choosing, setChoosing] = React.useState(false)
  const { party: p, chooseParty } = useContractSource()
  // Swapping the party keeps the shared fields; the party's own details (contact, mobile, papers on file) follow it.
  const pick = (c: PartyCandidate) => {
    if (c.id === f.partyId) return
    patch({
      partyId: c.id,
      contactName: "",
      mobile: c.contact?.mobile ?? c.mobile,
      ...(c.papers ? { papers: c.papers } : {}),
      ...(c.kind === "employee" && c.clinic ? { clinic: c.clinic } : {}),
      signers: f.signers.includes("party") ? f.signers : ["party", ...f.signers],
    })
  }
  return (
    <Card title={t(`party.${f.kind}`)} description={t(`partySearch.${f.kind}`)}>
      {p ? (
        <div className="flex items-center gap-3 rounded-[10px] border border-primary bg-accent p-3">
          <InitialsTile initials={p.initials} className="bg-card" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-sm text-foreground">{b(p.name)}</span>
            <span className="text-xs text-muted-foreground">
              <bdi>{line(p)}</bdi>
            </span>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label={t("change", { name: b(p.name) })} onClick={() => setChoosing(true)}>
            <Icon name="close-circle" size={24} />
          </Button>
        </div>
      ) : (
        <Field label={t(`party.${f.kind}`)} required error={errors.party ? te("party") : undefined}>
          {(fp) => (
            <button
              type="button"
              {...fp}
              onClick={() => setChoosing(true)}
              className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 text-start text-sm text-muted-foreground shadow-xs outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
            >
              <Icon name="search-normal-1" size={20} />
              <span className="min-w-0 flex-1 truncate">{t("partyPick")}</span>
            </button>
          )}
        </Field>
      )}
      {choosing && chooseParty({ kind: f.kind, current: f.partyId, onOpenChange: setChoosing, onPick: pick })}
      {f.kind === "staff" ? (
        <EmployeeFields f={f} patch={patch} errors={errors} />
      ) : (
        <Row>
          <Field label={t("contact")} required error={errors.contact ? te("contact") : undefined}>
            <Input value={contactText(f, p, b)} onChange={(e) => patch({ contactName: e.target.value })} />
          </Field>
          <Field label={t("mobile")} required error={errors.mobile ? te("mobile") : undefined}>
            <Input dir="ltr" inputMode="tel" value={f.mobile} onChange={(e) => patch({ mobile: e.target.value })} startIcon={<Icon name="call" size={20} className="text-muted-foreground" />} />
          </Field>
        </Row>
      )}
    </Card>
  )
}

function TermsSection({ f, patch, errors }: { f: ContractForm; patch: (p: Partial<ContractForm>) => void; errors: Errors }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { b } = useBi()
  const { toDate, fromDate } = useDates()
  const { templates, templateDefaults, priceLists, notes } = useContractSource()
  const tpl = templates.find((x) => x.id === f.template)
  const days = (ns: number[], key: "payWithinValue" | "claimValue") => ns.map((n) => ({ value: String(n), label: t(key, { n }) }))
  const templateOptions = templates.map((x) => ({ value: x.id, label: `${b(x.name)} · ${t("versionShort", { v: x.version })}` }))
  // Staff shows "Filled from the template · you can edit" as drawn; the law it follows is on the template page.
  const description = tpl?.basis && f.kind !== "staff" ? t("termsBasis", { basis: b(tpl.basis) }) : t("termsText")
  const dates = (
    <Row>
      <Field label={t("starts")} required error={errors.starts ? te("starts") : undefined}>
        {(fp) => <DatePicker {...fp} value={toDate(f.start)} onChange={(d) => patch({ start: fromDate(d) })} placeholder={t("pickDate")} className="w-full" />}
      </Field>
      <Field label={t("ends")} required error={errors.ends ? te("ends") : undefined}>
        {(fp) => <DatePicker {...fp} value={toDate(f.end)} onChange={(d) => patch({ end: fromDate(d) })} placeholder={t("pickDate")} className="w-full" />}
      </Field>
    </Row>
  )
  const template = (
    <SelectField
      label={t("template")}
      required
      value={f.template}
      onChange={(v) => patch({ template: v, ...templateDefaults(v) })}
      options={templateOptions}
      helper={notes && !templates.length ? t("live.noTemplates") : undefined}
      error={errorText(errors.template, te("template"))}
    />
  )

  return (
    <Card title={t("terms")} description={description}>
      {f.kind === "staff" && <StaffTermsFields f={f} patch={patch} errors={errors} template={template} />}

      {f.kind === "partner" && (
        <>
          <Row>
            {template}
            <SelectField
              label={t("pricing")}
              required
              value={f.pricing}
              onChange={(v) => patch({ pricing: v })}
              options={PRICING_OPTIONS.map((x) => ({ value: x.key, label: b(x.label) }))}
              error={errors.pricing ? te("pricing") : undefined}
            />
          </Row>
          {dates}
          <Row>
            <SelectField label={t("payWithin")} value={String(f.payDays)} onChange={(v) => patch({ payDays: Number(v) })} options={days([30, 45, 60], "payWithinValue")} />
            <Field label={t("resultsWithin")}>
              <Input value={f.serviceLevel} onChange={(e) => patch({ serviceLevel: e.target.value })} />
            </Field>
          </Row>
          <SwitchRow label={t("renews")} hint={t("renewsText", { n: f.noticeDays })} checked={f.autoRenew} onCheckedChange={(v) => patch({ autoRenew: v })} />
        </>
      )}

      {f.kind === "insurer" && (
        <>
          <Row>
            {template}
            <SelectField
              label={t("priceList")}
              required
              value={f.priceList}
              onChange={(v) => patch({ priceList: v })}
              options={priceLists.map((x) => ({ value: x.key, label: b(x.label) }))}
              error={errors.priceList ? te("priceList") : undefined}
            />
          </Row>
          {dates}
          <Row>
            <Field label={t("discountPct")} required helper={t("discountHint")} error={errors.discount ? te("percent") : undefined}>
              <NumberInput value={f.discount} onChange={(v) => patch({ discount: v })} />
            </Field>
            <SelectField label={t("insurerPays")} required value={String(f.insurerPays)} onChange={(v) => patch({ insurerPays: Number(v) })} options={days([30, 45, 60], "claimValue")} />
          </Row>
          <SwitchRow label={t("renews")} hint={t("renewsText", { n: f.noticeDays })} checked={f.autoRenew} onCheckedChange={(v) => patch({ autoRenew: v })} />
        </>
      )}
    </Card>
  )
}

/** Insurer · Patient share and approvals: co-pay (%), cap a visit, classes covered, pre-authorization, NPHIES. */
function ShareSection({ f, patch, errors }: { f: ContractForm; patch: (p: Partial<ContractForm>) => void; errors: Errors }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { b } = useBi()
  const noted = useNoted()
  const cls = CLASS_OPTIONS.find((c) => c.key === f.classes)
  return (
    <Card title={t("shareTitle")} description={noted(t("shareText"), "notAvailable")}>
      <Row>
        <Field label={t("copayPct")} required error={errors.copay ? te("percent") : undefined}>
          <NumberInput value={f.copay} onChange={(v) => patch({ copay: v })} />
        </Field>
        <Field label={t("capVisit")}>
          <NumberInput value={f.cap} onChange={(v) => patch({ cap: v })} currency />
        </Field>
      </Row>
      <Row>
        <SelectField
          label={t("classes")}
          value={f.classes}
          onChange={(v) => patch({ classes: v })}
          options={CLASS_OPTIONS.map((c) => ({ value: c.key, label: b(c.label) }))}
          helper={cls ? cls.classes.join(", ") : undefined}
        />
        <SelectField
          label={t("preauth")}
          required
          value={f.preauth}
          onChange={(v) => patch({ preauth: v })}
          options={PREAUTH_RULES.map((r) => ({ value: r.key, label: b(r.label) }))}
          error={errors.preauth ? te("preauth") : undefined}
        />
      </Row>
      <SwitchRow label={t("nphies")} hint={noted(t("nphiesText"), "thirdParty")} checked={f.nphies} onCheckedChange={(v) => patch({ nphies: v })} />
    </Card>
  )
}

function ClausesSection({ f, patch }: { f: ContractForm; patch: (p: Partial<ContractForm>) => void }) {
  const t = useTranslations("billing.newContract")
  const { b } = useBi()
  const { addClauses } = useContractSource()
  const noted = useNoted()
  const [adding, setAdding] = React.useState(false)
  const remove = useRemove()
  const on = f.clauses.filter((c) => c.on).length
  const set = (i: number, c: Partial<ClauseRow>) => patch({ clauses: f.clauses.map((x, j) => (j === i ? { ...x, ...c } : x)) })
  const add = (list: AddedClause[]) => {
    patch({ clauses: [...f.clauses, ...list.map((c) => ({ key: c.key, title: c.title, text: c.text, on: true, custom: c.key.startsWith("custom-") }))] })
    toast.success(t("clausesAddedToast", { n: list.length }), { description: noted(t("clausesAddedText"), "notAvailable") })
  }
  return (
    <Card
      title={t("clauses")}
      description={t("clausesText", { n: on, total: f.clauses.length })}
      action={
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Icon name="add" size={20} />
          {t("addClause")}
        </Button>
      }
    >
      <ul className="flex flex-col gap-3">
        {f.clauses.map((c, i) => {
          // The type's own optional clauses are ticked on or off; added ones (library or written) can also be removed.
          const added = c.custom || c.key.startsWith("lib-")
          return (
            <li key={c.key} className="flex items-center gap-2">
              <Checkbox checked={c.on} onCheckedChange={(v) => set(i, { on: v === true })} id={`clause-${c.key}`} />
              <label htmlFor={`clause-${c.key}`} className="min-w-0 flex-1 cursor-pointer text-sm text-foreground">
                {b(c.title)}
              </label>
              {added && (
                <Button variant="ghost" size="icon-sm" aria-label={t("removeNamed", { name: b(c.title) })} onClick={() => remove(() => patch({ clauses: f.clauses.filter((_, j) => j !== i) }))}>
                  <Icon name="trash" size={20} />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {adding && addClauses({ have: f.clauses.map((c) => c.key), onOpenChange: setAdding, onAdd: add })}
    </Card>
  )
}

/** Remove file / Remove signer / Remove clause: do it, then `item-removed` ("You can add it back any time"). */
function useRemove() {
  const t = useTranslations("billing.newContract")
  return (run: () => void) => {
    run()
    toast.info(t("removedToast"), { description: t("removedToastText") })
  }
}

export const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

function PapersSection({ f, patch }: { f: ContractForm; patch: (p: Partial<ContractForm>) => void }) {
  const t = useTranslations("billing.newContract")
  const { b, locale } = useBi()
  const dates = dateFormatter(locale)
  const date = (iso: string) => `${dates.dayMonth(iso)} ${dates.year(iso)}`
  const input = React.useRef<HTMLInputElement>(null)
  const remove = useRemove()
  const { party: p, takeFiles } = useContractSource()
  const add = (files: FileList | null) => {
    if (!files?.length) return
    const docs = takeFiles([...files], f.papers.length)
    if (docs.length) patch({ papers: [...f.papers, ...docs] })
  }
  // "ends Mar 2028" — the month and year an expiring paper (licence, certificate) runs out.
  const endsOn = (iso: string) => t("paperEnds", { date: date(iso).replace(/^\d+\s/, "") })
  const description = f.kind === "insurer" && p ? t("papersInsurer", { insurer: b(p.short ?? p.name) }) : t(f.kind === "staff" ? "papersStaff" : "papersText")
  return (
    <Card title={t("papers")} description={description}>
      {f.papers.length > 0 && (
        <ul className="flex flex-col">
          {f.papers.map((d, i) => (
            <li key={d.id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
              <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                <Icon name="document-text" size={20} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{b(d.title)}</span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{[ltrRun(d.format), d.detail ? ltrRun(b(d.detail)) : "", d.validTo ? endsOn(d.validTo) : ""].filter(Boolean).join(" · ")}</bdi>
                </span>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={t("removeFile", { name: b(d.title) })} onClick={() => remove(() => patch({ papers: f.papers.filter((_, j) => j !== i) }))}>
                <Icon name="trash" size={20} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          add(e.dataTransfer.files)
        }}
        className="flex h-12 items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-dashed bg-muted text-xs text-foreground outline-none hover:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Icon name="document-upload" size={20} className="text-primary" />
        {t("drop")}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".pdf,.doc,.docx,.xls,.xlsx"
        onChange={(e) => {
          add(e.target.files)
          e.target.value = ""
        }}
      />
    </Card>
  )
}

function SignersSection({ f, patch, errors }: { f: ContractForm; patch: (p: Partial<ContractForm>) => void; errors: Errors }) {
  const t = useTranslations("billing.newContract")
  const te = useTranslations("billing.newContract.error")
  const { b } = useBi()
  const remove = useRemove()
  const ord = useOrdinal()
  const [adding, setAdding] = React.useState(false)
  const { party: p, signer, center, notes } = useContractSource()
  const noted = useNoted()
  const party = partySignerOf(f, p)
  const nameOf = (s: string) => (s === "party" ? (party ? b(party.name) : "") : s === "center" ? (signer ? b(signer.name) : "") : (f.extras.find((x) => x.id === s)?.name ?? ""))
  const order = f.signers.filter((s) => (s === "party" ? !!party : s !== "center" || !!signer))
  const addSigner = (x: ExtraSigner, at: number) => {
    const i = at < order.length ? f.signers.indexOf(order[at]) : f.signers.length
    const signers = x.does === "copy" ? f.signers : [...f.signers.slice(0, i), x.id, ...f.signers.slice(i)]
    patch({ extras: [...f.extras, x], signers })
    const n = signers.indexOf(x.id) + 1
    toast.success(t("signerAddedToast"), {
      description: x.does === "copy" ? t("signerAddedCopy", { name: x.name }) : t(x.does === "approves" ? "signerAddedApproves" : "signerAddedText", { name: x.name, n: ord.word(n) }),
    })
  }
  const dropExtra = (id: string) => patch({ extras: f.extras.filter((x) => x.id !== id), signers: f.signers.filter((s) => s !== id) })
  const extraLine = (x: ExtraSigner) =>
    [x.side === "center" ? b(center.short) : p ? b(p.short ?? p.name) : t("otherSide"), x.role, ltrRun(x.mobile), x.does !== "signs" ? t(`signerDialog.doesValue.${x.does}`) : ""]
      .filter(Boolean)
      .join(" · ")
  const copies = f.extras.filter((x) => x.does === "copy")
  return (
    <Card
      title={t("signers")}
      description={noted(t("signersText"), "thirdParty")}
      action={
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Icon name="user-add" size={24} />
          {t("addSigner")}
        </Button>
      }
    >
      <ol className="flex flex-col gap-3">
        {order.map((s, i) => {
          const isParty = s === "party"
          const x = !isParty && s !== "center" ? f.extras.find((e) => e.id === s) : undefined
          const name = nameOf(s)
          const initials = isParty ? party!.initials : x ? initialsOf(x.name) : signer!.initials
          const line = x
            ? extraLine(x)
            : isParty && p!.kind === "employee"
              ? t("employeeSigner", { role: b(party!.role), mobile: ltrRun(party!.mobile || "—") })
              : isParty
              ? t("signerLine", {
                  org: b(p!.short ?? p!.name),
                  role: p!.signatory ? b(p!.signatory.role) : (contactText(f, p, b).split(" · ")[1] ?? b(p!.contact?.role ?? p!.role)),
                  mobile: ltrRun(party!.mobile || "—"),
                })
              : signer!.you
                ? t("signerYou", { org: b(center.short), role: b(signer!.role) })
                : t("signerLine", { org: b(center.short), role: b(signer!.role), mobile: ltrRun(signer!.mobile || "—") })
          return (
            <li key={s} className="flex items-center gap-2.5 rounded-[10px] border p-3">
              <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                {i + 1}
              </span>
              <InitialsAvatar initials={initials} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-foreground">{name}</span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{line}</bdi>
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("removeSigner", { name })}
                onClick={() => remove(() => (x ? dropExtra(x.id) : patch({ signers: f.signers.filter((y) => y !== s) })))}
              >
                <Icon name="trash" size={20} />
              </Button>
            </li>
          )
        })}
      </ol>
      {copies.length > 0 && (
        <ul className="flex flex-col gap-3">
          {copies.map((x) => (
            <li key={x.id} className="flex items-center gap-2.5 rounded-[10px] border border-dashed p-3">
              <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Icon name="sms" size={14} />
              </span>
              <InitialsAvatar initials={initialsOf(x.name)} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-foreground">{x.name}</span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{extraLine(x)}</bdi>
                </span>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={t("removeSigner", { name: x.name })} onClick={() => remove(() => dropExtra(x.id))}>
                <Icon name="trash" size={20} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddSignerView centerName={b(center.name)} order={order.map(nameOf)} partyName={p ? b(p.name) : undefined} onOpenChange={setAdding} onAdd={addSigner} note={notes?.thirdParty} />}
      {errors.signers && <p className="text-xs text-destructive">{errorText(errors.signers, te("signers"))}</p>}
      <SwitchRow label={t("nafath")} hint={noted(t("nafathText"), "thirdParty")} checked={f.nafath} onCheckedChange={(v) => patch({ nafath: v })} />
    </Card>
  )
}

/* ------------------------------------------------------------------ summary */

/**
 * Widget / New Contract Summary: "Before you send", rows per type —
 * Partner: partner, term, pricing, clauses, papers, signers;
 * Insurer: insurer, term, discount, co-pay + cap, pre-authorization, pay within, signers.
 */
export function ContractSummary({ f, className }: { f: ContractForm; className?: string }) {
  const t = useTranslations("billing.newContract.summary")
  const { b, locale } = useBi()
  const staffRows = useStaffSummary()
  const { party: p, signer } = useContractSource()
  const noted = useNoted()
  const none = t("none")
  const months = f.start && f.end > f.start ? (Number(f.end.slice(0, 4)) - Number(f.start.slice(0, 4))) * 12 + (Number(f.end.slice(5, 7)) - Number(f.start.slice(5, 7))) + 1 : 0
  const renews = f.autoRenew ? "yes" : "no"
  const term =
    !months ? none : months % 12 === 0 ? t("termValue", { n: months / 12, renews }) : t("termMonths", { n: months, renews })
  const rule = PREAUTH_RULES.find((r) => r.key === f.preauth)
  const signers = t("signersValue", { n: signer ? f.signers.length : f.signers.filter((s) => s !== "center").length, nafath: f.nafath ? "yes" : "no" })
  const clauses = String(f.clauses.filter((c) => c.on && (!c.custom || c.title.en.trim())).length)
  const papers = t("papersValue", { n: f.papers.length })

  const rows: [string, React.ReactNode][] =
    f.kind === "staff"
      ? [...staffRows(f, p, months), [t("clauses"), clauses], [t("papers"), papers], [t("signers"), signers]]
      : f.kind === "insurer"
        ? [
            [t("party.insurer"), p ? b(p.name) : none],
            [t("term"), term],
            [t("discount"), f.discount ? <bdi key="d">{t("discountValue", { pct: ltrRun(`${toNum(f.discount)}%`) })}</bdi> : none],
            [
              t("copay"),
              f.copay ? (
                <bdi key="c">
                  {toNum(f.cap)
                    ? t("copayCapped", { pct: ltrRun(`${toNum(f.copay)}%`), cap: formatMoney(toNum(f.cap), locale, { whole: true }) })
                    : ltrRun(`${toNum(f.copay)}%`)}
                </bdi>
              ) : (
                none
              ),
            ],
            [t("preauth"), rule ? b(rule.label) : none],
            [t("payWithin"), t("days", { n: f.insurerPays })],
            [t("signers"), signers],
          ]
        : [
            [t("party.partner"), p ? b(p.name) : none],
            [t("term"), term],
            [
              t("pricing"),
              <bdi key="m">
                {PRICING_OPTIONS.find((o) => o.key === f.pricing) ? shortPricing(b(PRICING_OPTIONS.find((o) => o.key === f.pricing)!.label)) : none}
              </bdi>,
            ],
            [t("clauses"), clauses],
            [t("papers"), papers],
            [t("signers"), signers],
          ]

  const party = partySignerOf(f, p)
  const first = f.signers[0]
  const firstName = (n: string) => (/^(Dr\.|د\.)/.test(n) ? n.split(" ").slice(0, 2).join(" ") : n.split(" ")[0])
  const note = (() => {
    if (!p || !f.signers.length) return null
    const extra = f.extras.find((x) => x.id === first)
    if (extra) return noted(t("first", { name: extra.name, g: "male" }), "notAvailable")
    if (first === "party" && party) {
      const name = firstName(b(party.name))
      const g = party.female ? "female" : "male"
      if (f.kind === "insurer") return noted(t("firstInsurer", { name, insurer: b(p.short ?? p.name) }), "notAvailable")
      if (f.kind === "staff") return noted(t("firstStaff", { name, g }), "notAvailable")
      return noted(t("first", { name, g }), "notAvailable")
    }
    if (!signer) return null
    return signer.you
      ? noted(t("firstYou", { name: party ? b(party.name) : b(p.name) }), "thirdParty")
      : noted(t("first", { name: firstName(b(signer.name)), g: "male" }), "notAvailable")
  })()

  return (
    <section className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-foreground">{t("title")}</h2>
        <p className="text-xs text-muted-foreground">{t(`kind.${f.kind}`)}</p>
      </header>
      <div className="flex flex-col">
        {rows.map(([k, v], i) => (
          <div key={i} className={cn("flex items-start gap-3 py-2.5", i < rows.length - 1 && "border-b")}>
            <span className="w-[140px] shrink-0 pt-0.5 text-xs text-muted-foreground xl:w-[136px]">{k}</span>
            <span className="min-w-0 flex-1 text-sm text-foreground">{v}</span>
          </div>
        ))}
      </div>
      {note && (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          <span>{note}</span>
        </p>
      )}
    </section>
  )
}

/** The form's cards: type → party → terms → (staff: monthly pay · insurer: patient share) → clauses → papers → who signs. */
export function ContractFormBody({
  f,
  patch,
  setKind,
  errors,
  kinds,
  waiting,
}: {
  f: ContractForm
  patch: (p: Partial<ContractForm>) => void
  setKind: (k: ContractKind) => void
  errors: Errors
  /** The types on offer. */
  kinds: ContractKind[]
  /** Shown under the type while its records load, or could not be loaded. */
  waiting?: React.ReactNode
}) {
  return (
    <div className="@container/nc flex flex-col gap-4 md:gap-6">
      <TypeCards f={f} set={setKind} kinds={kinds} />
      {waiting}
      {!waiting && (
        <>
          <PartySection f={f} patch={patch} errors={errors} />
          <TermsSection f={f} patch={patch} errors={errors} />
          {f.kind === "staff" && <PaySection f={f} patch={patch} errors={errors} />}
          {f.kind === "insurer" && <ShareSection f={f} patch={patch} errors={errors} />}
          <ClausesSection f={f} patch={patch} />
          <PapersSection f={f} patch={patch} />
          <SignersSection f={f} patch={patch} errors={errors} />
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ page */

/** The page around the form: header Back · "Billing / Contracts" (Insurer: "Billing / Insurers"), Save draft · Send for signature (mobile: a fixed action bar). */
export function NewContractFrame({
  kind,
  onSave,
  onSend,
  disabled,
  busy,
  children,
}: {
  kind: ContractKind
  onSave?: () => void
  onSend?: () => void
  disabled?: boolean
  busy?: "draft" | "send" | null
  children: React.ReactNode
}) {
  const t = useTranslations("billing.newContract")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const tc = useTranslations("billing.contracts")
  const backHref = kind === "insurer" ? INSURERS_HREF : CONTRACTS_HREF
  const actions = onSave && onSend && (
    <>
      <Button variant="outline" onClick={onSave} disabled={disabled || !!busy} loading={busy === "draft"}>
        {t("saveDraft")}
      </Button>
      <Button onClick={onSend} disabled={disabled || !!busy} loading={busy === "send"}>
        <Icon name="send-2" size={24} />
        {t("send")}
      </Button>
    </>
  )

  return (
    <>
      <PageTitle
        title={t("title")}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt(kind === "insurer" ? "insurers" : "contracts"), href: backHref },
        ]}
        back={backHref}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={backHref} aria-label={t(kind === "insurer" ? "backInsurers" : "back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
        <ActionMenu
          title={t("title")}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[[{ key: "templates", icon: "note-2", label: tc("templates"), href: TEMPLATES_HREF }]]}
        />
      </div>
      <PageContainer className="pb-24 md:pb-8">
        <PageHeader className="max-md:hidden" actions={actions} />
        {children}
      </PageContainer>
      {actions && <MobileActionBar>{actions}</MobileActionBar>}
    </>
  )
}

/** Desktop: the form beside "Before you send"; tablet and mobile: the card on top. Form errors stay on the form (field errors + this alert), never in a toast. */
export function NewContractLayout({ f, errors, alertRef, summary = true, children }: { f: ContractForm; errors: Errors; alertRef: React.RefObject<HTMLDivElement | null>; summary?: boolean; children: React.ReactNode }) {
  const t = useTranslations("billing.newContract.error")
  return (
    <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_280px] xl:items-start">
      {summary && <ContractSummary f={f} className="xl:sticky xl:top-20 xl:order-2" />}
      <div className="flex flex-col gap-4 xl:order-1">
        {Object.keys(errors).length > 0 && (
          <div ref={alertRef}>
            <Strip tone="destructive" icon="warning-2">
              {t("summary")}
            </Strip>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

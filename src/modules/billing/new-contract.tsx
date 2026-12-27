"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { toast } from "@/components/ds/toast"
import { AddClausesDialog, ChoosePartyDialog, type ExtraSigner } from "./contract-dialogs"
import { ContractSourceProvider, type ContractSource } from "./contract-source"
import {
  BILL_TODAY,
  BILL_USERS,
  CENTER,
  CLASS_OPTIONS,
  CLAUSES,
  PREAUTH_RULES,
  PRICE_LISTS,
  PRICING_OPTIONS,
  centerSigner,
  type BillDocument,
  type Clause,
  type Contract,
  type ContractKind,
  type PartyCandidate,
  type Signer,
} from "./data"
import { contractHref } from "./href"
import {
  ContractFormBody,
  ContractSummary as SummaryCard,
  KINDS,
  NewContractFrame,
  NewContractLayout,
  addMonths,
  dayBefore,
  initialsOf,
  kb,
  partySignerOf,
  termMonths,
  validate,
  type ClauseRow,
  type ContractForm,
} from "./new-contract-form"
import { canDraft, type BillRole } from "./roles"
import { currentUser, signatoryFor, useBillUser } from "./session"
import { BLANK_STAFF, toNum } from "./staff-form"
import { staffContractParts, staffSample, staffTemplateDefaults, useClinicChoices, useClinicName } from "./staff-form-sample"
import { partyCandidates } from "./staff-roster"
import { addContract, getContracts, useBillRole } from "./store"
import { publishedTemplates, templateById, useTemplates } from "./templates-store"
import { useBillText } from "./text"

export type { ContractForm } from "./new-contract-form"

/* New contract with the design's samples (the sample build and the dev stories). */

/** Contracts start on the 1st of next month by default (design: 01/12/2026 – 30/11/2027). */
const NEXT_MONTH = addMonths(BILL_TODAY, 1)

/** The center's papers an insurer asks for before signing (attached by default to a new insurer agreement). */
const INSURER_PAPERS: BillDocument[] = [
  { id: "ctr-pl-2027", kind: "priceList", title: { en: "Our price list 2027", ar: "قائمة أسعارنا 2027" }, file: "AlNoor-price-list-2027.xlsx", format: "XLSX", detail: { en: "960 KB", ar: "960 KB" }, status: "valid", version: 1 },
  { id: "ctr-cbahi", kind: "accreditation", title: { en: "CBAHI accreditation", ar: "اعتماد سباهي" }, file: "CBAHI-accreditation.pdf", format: "PDF", detail: { en: "1.1 MB", ar: "1.1 MB" }, validTo: "2028-02-29", status: "valid", version: 1 },
]

/** "Filled from the template": the terms each template starts with (the drawn values). */
function templateDefaults(kind: ContractKind, template: string, locale = "en"): Partial<ContractForm> {
  if (kind === "staff") return staffTemplateDefaults(template, locale)
  if (kind === "insurer")
    return { autoRenew: true, noticeDays: 90, priceList: "pl-2027", discount: "12", insurerPays: 45, copay: "20", cap: "100", classes: "all", preauth: "over500-dental", nphies: true }
  return {
    autoRenew: true,
    noticeDays: 60,
    pricing: template === "partner-services" ? "monthly" : template === "partner-supplies" ? "fixed" : "less10",
    payDays: 30,
    serviceLevel: template === "partner-reference-lab" ? (locale === "ar" ? "48 ساعة للتحاليل العادية" : "48 h for routine tests") : "",
  }
}

const clauseRows = (kind: ContractKind): ClauseRow[] =>
  CLAUSES[kind].map((c) => ({ key: c.key, title: { ...c.title }, on: !["nonCompete", "pricesPrivate", "noPrivate"].includes(c.key) }))

/**
 * New contract · Partner as drawn (design v9.3): Delta Medical Labs, Rami Al-Sayed (CEO) signs first, 1 Jan – 31 Dec 2027,
 * their price list and CAP accreditation attached. Applies when the form opens on the reference lab template.
 */
function partnerSample(): Partial<ContractForm> {
  const delta = findCandidate("partner", "co-deltalabs")
  if (!delta) return {}
  return { partyId: delta.id, mobile: delta.contact?.mobile ?? delta.mobile, start: "2027-01-01", end: "2027-12-31", papers: delta.papers ?? [], signers: ["party", "center"] }
}

/** Partner and insurer candidates come from Billing; employees from the shared staff roster (staff-roster). */
const findCandidate = (kind: ContractKind, id: string | null) => (id ? partyCandidates(kind).find((p) => p.id === id) : undefined)

export function blankForm(kind: ContractKind, locale = "en", template?: string): ContractForm {
  const tpl = template && templateById(template)?.kind === kind ? template : publishedTemplates(kind)[0]?.id ?? ""
  return {
    kind,
    partyId: null,
    contactName: "",
    mobile: "",
    template: tpl,
    start: NEXT_MONTH,
    end: dayBefore(addMonths(NEXT_MONTH, termMonths(kind))),
    autoRenew: true,
    noticeDays: 60,
    pricing: "",
    payDays: 30,
    serviceLevel: "",
    priceList: "",
    discount: "",
    insurerPays: 45,
    copay: "",
    cap: "",
    classes: "all",
    preauth: "",
    nphies: true,
    clauses: clauseRows(kind),
    papers: kind === "insurer" ? INSURER_PAPERS : [],
    signers: ["center"],
    extras: [],
    nafath: true,
    ...BLANK_STAFF,
    ...templateDefaults(kind, tpl, locale),
    ...(kind === "partner" && tpl === "partner-reference-lab" ? partnerSample() : {}),
    ...(kind === "staff" ? staffSample(tpl, findCandidate("staff", "emp-saud")) : {}),
  }
}

/** Switch the type in place: the shared fields (dates, Nafath) stay, the rest starts from the new type's template. */
export function switchKind(f: ContractForm, kind: ContractKind, locale = "en"): ContractForm {
  if (f.kind === kind) return f
  return { ...blankForm(kind, locale), start: f.start, end: f.end, nafath: f.nafath }
}

const candidateOf = (f: Pick<ContractForm, "kind" | "partyId">): PartyCandidate | undefined => findCandidate(f.kind, f.partyId)

/** The next free contract no. for the year (CTR-26-032 after CTR-26-031). */
export function nextContractNo(list: Contract[]) {
  const yy = BILL_TODAY.slice(2, 4)
  const max = Math.max(0, ...list.filter((c) => c.no.startsWith(`CTR-${yy}-`)).map((c) => Number(c.no.slice(-3))))
  return `CTR-${yy}-${String(max + 1).padStart(3, "0")}`
}

/** Someone added with Add a signer, as a contract signer (their national ID comes from Nafath when they sign). */
function extraSigner(f: ContractForm, x: ExtraSigner, order: number): Signer {
  const p = candidateOf(f)
  const org = x.side === "center" ? CENTER.short : (p?.short ?? p?.name ?? { en: "", ar: "" })
  return {
    order,
    initials: initialsOf(x.name),
    name: { en: x.name, ar: x.name },
    role: { en: `${org.en} · ${x.role}`, ar: `${org.ar} · ${x.role}` },
    side: x.side,
    mobile: x.mobile,
    nationalId: "",
    status: "waiting",
    method: "nafath",
    ...(x.does === "approves" ? { does: "approves" as const } : {}),
  }
}

/** The form as a Contract (draft or sent): stores the template id + the published version it was made from. */
export function buildContract(f: ContractForm, no: string, sent: boolean, department?: { en: string; ar: string }): Contract {
  const p = candidateOf(f)!
  const staff = f.kind === "staff" ? staffContractParts(f, p, department) : undefined
  const tpl = templateById(f.template)
  const published = tpl?.versions.find((v) => v.status === "published")?.version ?? 1
  const kindDetail = staff?.kindDetail ?? {
    staff: { en: "employment", ar: "عقد عمل" },
    partner: { en: p.role.en.toLowerCase(), ar: p.role.ar },
    insurer: { en: "provider agreement", ar: "اتفاقية مقدم خدمة" },
  }[f.kind]
  const ps = partySignerOf(f, p)!
  // The center signs through the signed-in user when they're an authorized signatory, else the center's signatory.
  const signers: Signer[] = f.signers.flatMap((s, i) => {
    if (s === "party") return [{ ...ps, order: i + 1 }]
    if (s === "center") return [centerSigner(signatoryFor(), i + 1)]
    const x = f.extras.find((e) => e.id === s)
    return x ? [extraSigner(f, x, i + 1)] : []
  })
  const copies = f.extras.filter((x) => x.does === "copy").map((x) => ({ name: { en: x.name, ar: x.name }, role: { en: x.role, ar: x.role }, mobile: x.mobile, side: x.side }))
  const clauses: Clause[] = f.clauses
    .filter((c) => c.on && c.title.en.trim())
    .map((c) => ({ key: c.key, title: c.title, text: c.text ?? (c.custom ? c.title : { en: "", ar: "" }) }))
  const rule = PREAUTH_RULES.find((r) => r.key === f.preauth)
  return {
    no,
    kind: f.kind,
    kindDetail,
    party: staff?.party ?? { initials: p.initials, name: p.name, short: p.short, role: p.role, cr: p.cr, city: p.city, ref: p.ref, contact: p.contact ? { ...p.contact, mobile: f.mobile } : undefined },
    department: staff?.department,
    template: f.template,
    templateVersion: published,
    version: 1,
    draftedAt: BILL_TODAY,
    draftedBy: currentUser()?.key ?? (f.kind === "staff" ? "nora" : "abeer"),
    start: f.start,
    end: f.end,
    autoRenew: f.autoRenew,
    noticeDays: f.noticeDays,
    terms: {
      staff: staff?.terms,
      partner:
        f.kind === "partner"
          ? {
              pricing: PRICING_OPTIONS.find((o) => o.key === f.pricing)?.label ?? { en: f.pricing, ar: f.pricing },
              paymentDays: f.payDays,
              serviceLevel: f.serviceLevel ? { en: f.serviceLevel, ar: f.serviceLevel } : undefined,
            }
          : undefined,
      insurer:
        f.kind === "insurer"
          ? {
              discountPct: toNum(f.discount),
              copayPct: toNum(f.copay),
              capPerVisit: toNum(f.cap) || undefined,
              classes: CLASS_OPTIONS.find((c) => c.key === f.classes)?.classes,
              preauthAbove: rule?.above,
              preauthImaging: rule?.imaging,
              preauthDental: rule?.dental,
              paymentDays: f.insurerPays,
              claimDeadlineDays: 30,
              priceList: f.priceList,
              nphies: f.nphies,
            }
          : undefined,
    },
    clauses,
    files: f.papers,
    signers,
    copies: copies.length ? copies : undefined,
    sent,
    sentAt: sent ? BILL_TODAY : undefined,
    locked: false,
    pages: 4,
    verifyCode: `CTR-${no.slice(-3)}X`,
    events: [{ at: BILL_TODAY, kind: "drafted", who: (currentUser() ?? BILL_USERS[f.kind === "staff" ? "nora" : "abeer"]).name }, ...(sent ? [{ at: BILL_TODAY, kind: "sent" as const, who: signers[0]?.name }] : [])],
  }
}

/* ------------------------------------------------------------------ the form with the samples */

/** The picked files as papers; nothing is uploaded in the sample build. */
function sampleFiles(files: File[]): BillDocument[] {
  return files.map((file, i) => {
    const ext = (file.name.split(".").pop() ?? "pdf").toUpperCase()
    const name = file.name.replace(/\.[^.]+$/, "")
    return {
      id: `new-${Date.now()}-${i}`,
      kind: "other",
      title: { en: name, ar: name },
      file: file.name,
      format: ext.startsWith("XLS") ? "XLSX" : ext.startsWith("DOC") ? "DOCX" : "PDF",
      detail: { en: kb(file.size), ar: kb(file.size) },
      status: "valid",
      version: 1,
    }
  })
}

/** The sample registers, templates and signatory around the form. */
function SampleSource({ f, children }: { f: ContractForm; children: React.ReactNode }) {
  const locale = useLocale()
  const me = useBillUser()
  const clinics = useClinicChoices()
  useTemplates()
  const signer = BILL_USERS[signatoryFor()]
  const source: ContractSource = {
    party: candidateOf(f),
    templates: publishedTemplates(f.kind).map((x) => ({ id: x.id, name: x.name, basis: x.basis, version: x.versions.find((v) => v.status === "published")?.version ?? 1 })),
    templateDefaults: (template) => templateDefaults(f.kind, template, locale),
    clinics,
    priceLists: PRICE_LISTS,
    center: CENTER,
    signer: { initials: signer.initials, name: signer.name, role: signer.role, mobile: signer.mobile, you: signer.id === me?.id },
    takeFiles: sampleFiles,
    chooseParty: (props) => <ChoosePartyDialog {...props} />,
    addClauses: (props) => <AddClausesDialog {...props} />,
    notes: null,
  }
  return <ContractSourceProvider value={source}>{children}</ContractSourceProvider>
}

export function ContractSummary({ f, className }: { f: ContractForm; className?: string }) {
  return (
    <SampleSource f={f}>
      <SummaryCard f={f} className={className} />
    </SampleSource>
  )
}

export function ContractFormCards({ role, ...props }: Omit<React.ComponentProps<typeof ContractFormBody>, "kinds" | "waiting"> & { role: BillRole }) {
  return (
    <SampleSource f={props.f}>
      <ContractFormBody {...props} kinds={KINDS.filter((k) => canDraft(role, k))} />
    </SampleSource>
  )
}

/** The New contract form state; `initial` prefills it (dev stories: the drawn states). */
export function useContractForm(kind: ContractKind, initial?: Partial<ContractForm>, template?: string) {
  const locale = useLocale()
  const [f, setF] = React.useState<ContractForm>(() => ({ ...blankForm(kind, locale, template), ...initial }))
  const patch = React.useCallback((p: Partial<ContractForm>) => setF((x) => ({ ...x, ...p })), [])
  const setKind = (k: ContractKind) => setF((x) => switchKind(x, k, locale))
  return { f, patch, setKind }
}

/**
 * New contract (`/billing/contracts/new?type=staff|partner|insurer[&template=…]`): one page and one form; the type cards
 * switch the type in place (and the URL). Header Back · "Billing / Contracts" — Insurer: "Billing / Insurers", Back to
 * Insurers. Actions Save draft · Send for signature (mobile: a fixed action bar). Desktop: the form beside "Before you
 * send"; tablet and mobile: the card on top. Send names the first signer (sent-for-signature / sent-insurer) and opens
 * the new contract. An unknown type in the URL opens Partner.
 */
export function NewContractPage() {
  const t = useTranslations("billing.newContract")
  const { b } = useBillText()
  const router = useRouter()
  const role = useBillRole()
  const params = useSearchParams()
  const asked = (params.get("type") ?? params.get("kind")) as ContractKind | null
  // No type asked: Partner when the role drafts partner contracts, else its first type (HR: Staff).
  const firstAllowed = canDraft(role, "partner") ? "partner" : (KINDS.find((k) => canDraft(role, k)) ?? "partner")
  const kind = asked && KINDS.includes(asked) && canDraft(role, asked) ? asked : firstAllowed
  const { f, patch, setKind } = useContractForm(kind, undefined, params.get("template") ?? undefined)
  const clinicName = useClinicName()
  const [tried, setTried] = React.useState(false)
  const [draftNo, setDraftNo] = React.useState<string | null>(null)
  const errors = tried ? validate(f, candidateOf(f)) : {}
  const alertRef = React.useRef<HTMLDivElement>(null)
  const allowed = canDraft(role, f.kind)

  // The type lives in the URL too (?type=…), so a reload or a shared link opens the same type.
  const changeKind = (k: ContractKind) => {
    setKind(k)
    const q = new URLSearchParams(params.toString())
    q.set("type", k)
    q.delete("kind")
    q.delete("template")
    router.replace(`/billing/contracts/new?${q}`, { scroll: false })
  }

  const save = () => {
    if (!f.partyId) {
      setTried(true)
      return
    }
    const no = draftNo ?? nextContractNo(getContracts())
    addContract(buildContract(f, no, false, clinicName(f.clinic)))
    setDraftNo(no)
    toast.success(t("draftToast"), { description: t("draftToastText") })
  }
  const send = () => {
    setTried(true)
    const e = validate(f, candidateOf(f))
    if (Object.keys(e).length) {
      // Form errors stay on the form (field errors + this alert), never in a toast.
      requestAnimationFrame(() => alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }))
      return
    }
    const no = draftNo ?? nextContractNo(getContracts())
    const c = buildContract(f, no, true, clinicName(f.clinic))
    addContract(c)
    const first = b(c.signers[0].name)
    if (f.kind === "staff") toast.success(t("sentToast"), { description: t("sentStaffText", { name: b(c.party.short ?? c.party.name), g: c.party.female ? "female" : "male" }) })
    else if (f.kind === "insurer") toast.success(t("sentInsurerToast", { insurer: b(c.party.short ?? c.party.name) }), { description: t("sentToastText", { name: first }) })
    else toast.success(t("sentToast"), { description: t("sentToastText", { name: first }) })
    router.push(contractHref(no))
  }

  return (
    <SampleSource f={f}>
      <NewContractFrame kind={f.kind} onSave={save} onSend={send} disabled={!allowed}>
        <NewContractLayout f={f} errors={errors} alertRef={alertRef}>
          <ContractFormBody f={f} patch={patch} setKind={changeKind} errors={errors} kinds={KINDS.filter((k) => canDraft(role, k))} />
        </NewContractLayout>
      </NewContractFrame>
    </SampleSource>
  )
}

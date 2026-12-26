"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { holdsPermission } from "@/lib/permissions"
import {
  ApiError,
  getContractFormLookup,
  listPublishedContractTemplates,
  saveContractDraft,
  searchContractParties,
  uploadContractFile,
  type ApiContractClauseLibrary,
  type ApiContractFormLookup,
  type ApiContractParty,
  type ApiContractTemplateChoice,
  type ContractDraftInput,
} from "@/lib/api"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { AddClausesView } from "./add-clauses-view"
import { useClauseLibrary } from "./clause-library-live"
import { ChoosePartyView } from "./contract-dialogs-view"
import { useBi } from "./contract-form-parts"
import { ContractSourceProvider, type ContractSource } from "./contract-source"
import type { BillDocument, ContractKind, PartyCandidate } from "./data"
import { CONTRACTS_HREF } from "./href"
import {
  ContractFormBody,
  NewContractFrame,
  NewContractLayout,
  addMonths,
  contactText,
  dayBefore,
  kb,
  partySignerOf,
  termMonths,
  validate,
  type ContractForm,
  type ErrorKey,
  type Errors,
} from "./new-contract-form"
import { BLANK_STAFF, toNum } from "./staff-form"
import { contractKinds } from "./templates-rules"

const MAX_PAPERS = 20
const MAX_BYTES = 10 * 1024 * 1024
const PAPER_FORMATS: Record<string, BillDocument["format"]> = { pdf: "PDF", doc: "DOCX", docx: "DOCX", xls: "XLSX", xlsx: "XLSX" }

/** A uuid, also where `randomUUID` is missing (a page opened without https). */
function newKey() {
  if ("randomUUID" in crypto) return crypto.randomUUID()
  const b = (crypto as Crypto).getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** An empty form of a type: only the dates and the notice are filled; who it is with and the amounts are never guessed. */
function emptyForm(kind: ContractKind): ContractForm {
  const start = addMonths(riyadhToday(), 1)
  return {
    kind,
    partyId: null,
    contactName: "",
    mobile: "",
    template: "",
    start,
    end: dayBefore(addMonths(start, termMonths(kind))),
    autoRenew: true,
    noticeDays: kind === "insurer" ? 90 : 60,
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
    clauses: [],
    papers: [],
    signers: ["center"],
    extras: [],
    nafath: true,
    ...BLANK_STAFF,
  }
}

const templateTerms = (t: ApiContractTemplateChoice | undefined): Partial<ContractForm> =>
  t?.kind === "staff" ? { employment: t.locum ? "locum" : "full", probationDays: t.locum ? 0 : 90 } : {}

const DASH = { en: "—", ar: "—" }

function toParty(p: ApiContractParty): PartyCandidate {
  return {
    id: String(p.id),
    kind: p.kind === "staff" ? "employee" : undefined,
    initials: p.initials,
    name: p.name,
    short: p.short,
    female: p.female,
    role: p.role,
    licence: p.licence ? { no: p.licence, validTo: "" } : undefined,
    cr: p.cr ?? undefined,
    // The register keeps no CCHI licence or city of an insurer yet.
    cchiLicence: p.kind === "insurer" ? "—" : undefined,
    city: p.city ?? DASH,
    mobile: p.mobile,
    contact: p.contact ? { ...p.contact, mobile: p.mobile } : undefined,
    contactNationalId: "",
    clinic: p.clinic_id === null ? "" : String(p.clinic_id),
  }
}

const num = (s: string) => (s.trim() === "" ? null : toNum(s))
const text = (s: string) => s.trim() || null

/** The form as the API takes it. `files` are the papers that stay on the draft. */
function toInput(f: ContractForm, contact: string, version: number | undefined, key: string, sent: boolean, files: number[]): ContractDraftInput {
  return {
    request_key: key,
    sent,
    kind: f.kind,
    party_id: Number(f.partyId),
    contact: f.kind === "staff" ? null : text(contact),
    mobile: text(f.mobile),
    template: version === undefined ? null : Number(f.template),
    template_version: version ?? null,
    start: f.start,
    end: f.end,
    auto_renew: f.autoRenew,
    notice_days: f.noticeDays,
    nafath: f.nafath,
    staff:
      f.kind === "staff"
        ? {
            clinic_id: f.clinic ? Number(f.clinic) : null,
            employment: f.employment,
            probation_days: f.probationDays,
            working_hours: text(f.workingHours),
            leave_days: f.leaveDays,
            basic: num(f.basic),
            housing: num(f.housing),
            transport: num(f.transport),
            on_call: num(f.onCall),
            gosi: f.gosi,
          }
        : undefined,
    partner: f.kind === "partner" ? { pricing: f.pricing || null, payment_days: f.payDays, service_level: text(f.serviceLevel) } : undefined,
    insurer:
      f.kind === "insurer"
        ? {
            price_list: f.priceList || null,
            discount_pct: num(f.discount),
            copay_pct: num(f.copay),
            cap_per_visit: num(f.cap),
            classes: f.classes,
            preauth: f.preauth || null,
            payment_days: f.insurerPays,
            nphies: f.nphies,
          }
        : undefined,
    clauses: f.clauses.map((c) => (c.custom ? { key: c.key, on: c.on, title: c.title, text: c.text ?? c.title } : { key: c.key, on: c.on })),
    signers: f.signers.flatMap((s): ContractDraftInput["signers"] => {
      if (s === "party" || s === "center") return [{ source: s }]
      const x = f.extras.find((e) => e.id === s)
      return x && x.does !== "copy" ? [{ source: "extra", name: x.name, role: x.role, mobile: x.mobile, side: x.side, does: x.does }] : []
    }),
    copies: f.extras.filter((x) => x.does === "copy").map((x) => ({ name: x.name, role: x.role, mobile: x.mobile, side: x.side })),
    files,
  }
}

const FIELD_ERRORS: Record<string, ErrorKey> = {
  party_id: "party",
  contact: "contact",
  mobile: "mobile",
  template: "template",
  template_version: "template",
  start: "starts",
  end: "ends",
  "staff.clinic_id": "clinic",
  "staff.basic": "basic",
  "staff.working_hours": "hours",
  "partner.pricing": "pricing",
  "insurer.price_list": "priceList",
  "insurer.discount_pct": "discount",
  "insurer.copay_pct": "copay",
  "insurer.preauth": "preauth",
  signers: "signers",
}

/** Asks once and keeps the answer; `failed` until `reload`. */
function useOnce<T>(load: (signal: AbortSignal) => Promise<{ data: T }>) {
  const [state, setState] = React.useState<{ data: T | null } | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    load(c.signal).then(
      (res) => {
        if (!c.signal.aborted) setState({ data: res.data })
      },
      () => {
        if (!c.signal.aborted) setState({ data: null })
      }
    )
    return () => c.abort()
  }, [load, tick])
  return {
    data: state?.data ?? null,
    failed: state !== null && state.data === null,
    reload: () => {
      setState(null)
      setTick((n) => n + 1)
    },
  }
}

/** The published templates of a type; the types looked at before are kept while the page is open. */
function useTemplateChoices(kind: ContractKind) {
  const [byKind, setByKind] = React.useState<Partial<Record<ContractKind, ApiContractTemplateChoice[] | "failed">>>({})
  const have = byKind[kind]
  const wanted = have === undefined
  React.useEffect(() => {
    if (!wanted) return
    const c = new AbortController()
    listPublishedContractTemplates(kind, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setByKind((x) => ({ ...x, [kind]: res.data }))
      },
      () => {
        if (!c.signal.aborted) setByKind((x) => ({ ...x, [kind]: "failed" }))
      }
    )
    return () => c.abort()
  }, [kind, wanted])
  return {
    data: Array.isArray(have) ? have : null,
    failed: have === "failed",
    reload: () => setByKind((x) => ({ ...x, [kind]: undefined })),
  }
}

/** Choose party: the server searches 250 ms after the last key, at most 20 answers. A newer search cancels the older one. */
function ChoosePartyLive({
  kind,
  current,
  onOpenChange,
  onPick,
}: {
  kind: ContractKind
  current: string | null
  onOpenChange: (open: boolean) => void
  onPick: (party: PartyCandidate) => void
}) {
  const tl = useTranslations("billing.newContract.live")
  const ta = useTranslations("common.availability")
  const [query, setQuery] = React.useState("")
  const [term, setTerm] = React.useState("")
  const [results, setResults] = React.useState<PartyCandidate[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const id = setTimeout(() => setTerm(query.trim()), 250)
    return () => clearTimeout(id)
  }, [query])

  React.useEffect(() => {
    const c = new AbortController()
    searchContractParties(kind, term, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setFailed(false)
        setResults(res.data.map(toParty))
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [kind, term, tick])

  return (
    <ChoosePartyView
      kind={kind}
      current={current}
      query={query}
      onQuery={setQuery}
      results={failed ? [] : results}
      loadError={
        failed ? (
          <>
            {tl("partiesFailed")}
            <Button variant="outline" size="sm" onClick={() => setTick((n) => n + 1)}>
              {tl("retry")}
            </Button>
          </>
        ) : undefined
      }
      hintNote={kind === "partner" ? ta("thirdParty") : undefined}
      onOpenChange={onOpenChange}
      onPick={onPick}
    />
  )
}

type Upload = { file: File; key: string; /** Set once it is on the draft. */ id?: number }

function Form({ kinds, first, asked }: { kinds: ContractKind[]; first: ContractKind; asked: string | null }) {
  const t = useTranslations("billing.newContract")
  const tl = useTranslations("billing.newContract.live")
  const ta = useTranslations("common.availability")
  const { b } = useBi()
  const router = useRouter()
  const params = useSearchParams()
  const [f, setF] = React.useState<ContractForm>(() => emptyForm(first))
  const [party, setParty] = React.useState<PartyCandidate | null>(null)
  /** The type whose template and clauses are on the form. */
  const [filled, setFilled] = React.useState<ContractKind | null>(null)
  const [tried, setTried] = React.useState(false)
  const [refused, setRefused] = React.useState<Errors>({})
  const [busy, setBusy] = React.useState<"draft" | "send" | null>(null)
  const [key] = React.useState(newKey)
  const draft = React.useRef<string | null>(null)
  const uploads = React.useRef(new Map<string, Upload>())
  const alertRef = React.useRef<HTMLDivElement>(null)

  const lookup = useOnce<ApiContractFormLookup>(getContractFormLookup)
  const templates = useTemplateChoices(f.kind)
  const library = useClauseLibrary(f.kind, true)

  const fill = (list: ApiContractTemplateChoice[], clauses: ApiContractClauseLibrary) => {
    const tpl = list.find((x) => String(x.id) === asked) ?? list[0]
    setFilled(f.kind)
    setF({ ...f, template: tpl ? String(tpl.id) : "", clauses: clauses.optional.map((c) => ({ key: c.key, title: c.title, on: c.on })), ...templateTerms(tpl) })
  }
  const ready = lookup.data !== null && templates.data !== null && library.data !== null
  if (ready && filled !== f.kind && templates.data && library.data) fill(templates.data, library.data)

  const patch = (p: Partial<ContractForm>) => {
    setRefused({})
    setF((x) => ({ ...x, ...p }))
  }
  // The type lives in the URL too (?type=…), so a reload or a shared link opens the same type. The dates and Nafath stay, as drawn.
  const changeKind = (k: ContractKind) => {
    if (k === f.kind || busy) return
    setRefused({})
    setTried(false)
    setParty(null)
    setFilled(null)
    setF({ ...emptyForm(k), start: f.start, end: f.end, nafath: f.nafath })
    const q = new URLSearchParams(params.toString())
    q.set("type", k)
    q.delete("kind")
    q.delete("template")
    router.replace(`/billing/contracts/new?${q}`, { scroll: false })
  }

  const chosen = party && party.id === f.partyId ? party : undefined
  const signer = lookup.data?.signer ?? null
  const check = (): Errors => {
    const e = validate(f, chosen)
    return !e.signers && !signer ? { ...e, signers: tl("noSignatory") } : e
  }
  const errors: Errors = { ...(tried ? check() : {}), ...refused }
  const showErrors = () => requestAnimationFrame(() => alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }))

  /** The picked files the API takes; the others are named in a toast. */
  const takeFiles = (files: File[], have: number): BillDocument[] => {
    const papers: BillDocument[] = []
    const wrong: string[] = []
    const large: string[] = []
    let left = 0
    for (const file of files) {
      const format = PAPER_FORMATS[(file.name.split(".").pop() ?? "").toLowerCase()]
      if (!format) wrong.push(file.name)
      else if (file.size > MAX_BYTES) large.push(file.name)
      else if (have + papers.length >= MAX_PAPERS) left++
      else {
        const id = newKey()
        const name = file.name.replace(/\.[^.]+$/, "")
        uploads.current.set(id, { file, key: newKey() })
        papers.push({ id, kind: "other", title: { en: name, ar: name }, file: file.name, format, detail: { en: kb(file.size), ar: kb(file.size) }, status: "valid", version: 1 })
      }
    }
    if (wrong.length) toast.warning(tl("fileType"), { description: wrong.join(" · ") })
    if (large.length) toast.warning(tl("fileSize"), { description: large.join(" · ") })
    if (left) toast.warning(tl("fileMany", { n: MAX_PAPERS }))
    return papers
  }

  /** What a refused save or send says: on the fields when the server names them. */
  const failed = (e: unknown, sent: boolean) => {
    if (e instanceof ApiError && e.status === 401) return
    if (e instanceof ApiError && e.status === 409) {
      toast.warning(tl("stale"), { description: tl("staleText") })
      return
    }
    if (e instanceof ApiError && e.status === 422) {
      const found: Errors = {}
      for (const [field, says] of Object.entries(e.fieldErrors ?? {})) {
        const at = FIELD_ERRORS[field]
        if (!at) continue
        found[at] = at === "template" ? tl("templateGone") : at !== "signers" ? true : says[0] === "no_signatory" ? tl("noSignatory") : says[0] === "same_person" ? tl("samePerson") : true
      }
      if (Object.keys(found).length) {
        setRefused(found)
        showErrors()
      } else toast.warning(tl("refused"), { description: tl("refusedText") })
      return
    }
    toast.error(tl(sent ? "sendFailed" : "saveFailed"), { description: tl("errorText"), retry: () => void latest.current(sent) })
  }

  /**
   * Save the draft, attach the papers it does not have yet, then send. A step that was done is not done twice: the form keeps its number and its request key, a
   * paper its upload key.
   */
  const submit = async (sent: boolean) => {
    if (busy) return
    if (sent || !f.partyId) {
      setTried(true)
      if (Object.keys(check()).length) {
        showErrors()
        return
      }
    }
    const version = templates.data?.find((x) => String(x.id) === f.template)?.version
    const input = (send: boolean) => toInput(f, contactText(f, chosen, b), version, key, send, f.papers.flatMap((p) => uploads.current.get(p.id)?.id ?? []))
    const waiting = f.papers.filter((p) => uploads.current.get(p.id)?.id === undefined)
    setBusy(sent ? "send" : "draft")
    setRefused({})
    try {
      if (!sent || waiting.length) draft.current = (await saveContractDraft(draft.current, input(false))).data.no
      for (const p of waiting) {
        const up = uploads.current.get(p.id)
        if (!up || draft.current === null) continue
        try {
          up.id = (await uploadContractFile(draft.current, up.file, up.key)).data.id
        } catch (e) {
          if (!(e instanceof ApiError) || (e.status !== 422 && e.status !== 413)) throw e
          toast.warning(tl("fileRefused"), { description: up.file.name })
          return
        }
      }
      if (!sent) {
        toast.success(t("draftToast"), { description: t("draftToastText") })
        return
      }
      await saveContractDraft(draft.current, input(true))
      const side = f.signers[0]
      const signs = side === "party" ? partySignerOf(f, chosen)?.name : side === "center" ? signer?.name : f.extras.find((x) => x.id === side)?.name
      const name = typeof signs === "string" ? signs : signs ? b(signs) : ""
      const other = chosen ? b(chosen.short ?? chosen.name) : ""
      const sms = ta("thirdParty")
      if (f.kind === "staff") toast.success(t("sentToast"), { description: `${t("sentStaffText", { name: other, g: chosen?.female ? "female" : "male" })} · ${sms}` })
      else toast.success(f.kind === "insurer" ? t("sentInsurerToast", { insurer: other }) : t("sentToast"), { description: `${t("sentToastText", { name })} · ${sms}` })
      // The contract's own page still shows the samples, so the list with the new contract on it opens.
      router.push(CONTRACTS_HREF)
    } catch (e) {
      failed(e, sent)
    } finally {
      setBusy(null)
    }
  }
  // Try again in a toast sends what is on the screen then, not what it was when the request failed.
  const latest = React.useRef(submit)
  React.useEffect(() => {
    latest.current = submit
  })

  const source: ContractSource = {
    party: chosen,
    templates: (templates.data ?? []).map((x) => ({ id: String(x.id), name: x.name, version: x.version, basis: x.basis })),
    templateDefaults: (id) => templateTerms(templates.data?.find((x) => String(x.id) === id)),
    clinics: (lookup.data?.clinics ?? []).map((c) => ({ key: String(c.id), label: c.city ? { en: `${c.name.en} · ${c.city.en}`, ar: `${c.name.ar} · ${c.city.ar}` } : c.name })),
    priceLists: (lookup.data?.price_lists ?? []).map((k) => {
      const label = tl("priceList", { year: k.replace(/^pl-/, "") })
      return { key: k, label: { en: label, ar: label } }
    }),
    center: lookup.data?.center ?? { name: DASH, short: DASH },
    signer: signer && { initials: signer.initials, name: { en: signer.name, ar: signer.name }, role: signer.role, mobile: signer.mobile, you: signer.you },
    takeFiles,
    chooseParty: ({ onPick, ...props }) => (
      <ChoosePartyLive
        {...props}
        onPick={(p) => {
          setParty(p)
          onPick(p)
        }}
      />
    ),
    addClauses: (props) => <AddClausesView {...props} library={library.data?.library ?? null} />,
    notes: { thirdParty: ta("thirdParty"), notAvailable: ta("notAvailable") },
  }

  const broken = lookup.failed || templates.failed || library.failed
  const reload = () => {
    if (lookup.failed) lookup.reload()
    if (templates.failed) templates.reload()
    if (library.failed) library.reload()
  }

  return (
    <ContractSourceProvider value={source}>
      <NewContractFrame kind={f.kind} onSave={() => void submit(false)} onSend={() => void submit(true)} disabled={!ready} busy={busy}>
        <NewContractLayout f={f} errors={errors} alertRef={alertRef} summary={ready}>
          <ContractFormBody
            f={f}
            patch={patch}
            setKind={changeKind}
            errors={errors}
            kinds={kinds}
            waiting={
              broken ? (
                <div className="rounded-xl border bg-card">
                  <EmptyState
                    icon="note-2"
                    title={tl("errorTitle")}
                    description={tl("errorText")}
                    className="py-16"
                    actions={
                      <Button variant="outline" onClick={reload}>
                        {tl("retry")}
                      </Button>
                    }
                  />
                </div>
              ) : !ready ? (
                <div role="status" aria-busy className="flex flex-col gap-4 md:gap-6">
                  <Skeleton className="h-44 w-full rounded-xl" />
                  <Skeleton className="h-80 w-full rounded-xl" />
                  <Skeleton className="h-60 w-full rounded-xl" />
                </div>
              ) : undefined
            }
          />
        </NewContractLayout>
      </NewContractFrame>
    </ContractSourceProvider>
  )
}

/**
 * New contract on the real API (`?type=staff|partner|insurer[&template=12]`), for who holds `billing.contracts.create` and may draft one of the types. The page
 * opens with the form's lookup, the published templates of the type and its clauses, asked for together.
 */
export function NewContractLive() {
  const tf = useTranslations("billing.frame")
  const params = useSearchParams()
  const kinds = contractKinds(holdsPermission)
  const type = params.get("type") ?? params.get("kind")
  // No type asked: Partner when the user drafts partner contracts, else their first type (HR: Staff).
  const kind = kinds.find((k) => k === type) ?? kinds.find((k) => k === "partner") ?? kinds[0]
  if (!kind)
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
        </div>
      </PageContainer>
    )
  return <Form kinds={kinds} first={kind} asked={params.get("template")} />
}

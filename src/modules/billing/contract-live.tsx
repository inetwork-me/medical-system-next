"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { dateFormatter } from "@/i18n/dates"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, downloadContractFile, getBillingContract, recordContractPdf, type ApiContractPage, type ApiContractPageEvent, type ApiContractPageSigner } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import type { Bi } from "@/lib/mock/bi"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PRICING_OPTIONS } from "./contract-options"
import { NONE, blankValues, contractDetail, contractPay, fileSize, fillBlanks, paperStatusOf } from "./contract-rules"
import { ContractGrid, ContractMobileBar, ContractNotFound, ContractPaperView, ContractSideView, type ContractBoxModel, type ContractFileModel, type ContractModel } from "./contract-view"
import { mayReadContracts } from "./contracts-rules"
import { CONTRACTS_HREF } from "./href"
import { formatMoney } from "./money"
import { arabicLam, ltrRun, shortPricing } from "./parts"

type Loaded = { state: "loading" } | { state: "ready"; data: ApiContractPage } | { state: "missing" } | { state: "denied" } | { state: "error" }

/** The contract from the API: one request per page view; loading, ready, not found (also one the reader may not open), no access or failed. */
function useContractData(no: string, allowed: boolean) {
  const [data, setData] = React.useState<Loaded>({ state: "loading" })
  const [tick, setTick] = React.useState(0)
  const valid = /^[A-Za-z0-9-]{1,32}$/.test(no)
  React.useEffect(() => {
    if (!valid || !allowed) return
    const ctl = new AbortController()
    getBillingContract(no, ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setData({ state: "ready", data: res.data })
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setData(e instanceof ApiError && e.status === 404 ? { state: "missing" } : e instanceof ApiError && e.status === 403 ? { state: "denied" } : { state: "error" })
      }
    )
    return () => ctl.abort()
  }, [no, valid, allowed, tick])
  return {
    data: !allowed ? ({ state: "denied" } as Loaded) : !valid ? ({ state: "missing" } as Loaded) : data,
    retry: () => {
      setData({ state: "loading" })
      setTick((n) => n + 1)
    },
  }
}

/** The API's answer as the page prints it. A value nothing keeps yet prints "—"; a text that names a service that is not connected says so. */
function useModel(c: ApiContractPage): ContractModel {
  const locale = useLocale()
  const t = useTranslations("billing.contract")
  const tk = useTranslations("billing.kind")
  const tn = useTranslations("billing.newContract.live")
  const ta = useTranslations("common.availability")
  const ar = locale === "ar"
  const dates = dateFormatter(locale)
  const b = (v: Bi) => (ar ? v.ar || v.en : v.en || v.ar)
  const date = (iso: string) => `${dates.dayMonth(iso)} ${dates.year(iso)}`
  const time = (iso: string) => iso.slice(11, 16)
  const money = (n: number) => formatMoney(n, locale, { whole: Number.isInteger(n) })
  const latin = (v: string | null) => (v ? ltrRun(v) : NONE)
  const place = (v: Bi | null) => (v ? b(v) : NONE)

  const p = c.party
  const detail = b(contractDetail(c))
  const status = paperStatusOf(c)
  const values = blankValues(c, { side: b, money, date: (iso) => dates.doc(iso), priceList: (year) => tn("priceList", { year }) })
  const firstWaiting = c.signers.find((s) => !s.signed_at)?.order
  const center = c.signers.find((s) => s.side === "center")
  const party = c.signers.find((s) => s.side === "party")
  const female = p.female ? "yes" : "no"

  const ids =
    c.kind === "staff"
      ? // The national ID of an employee is not kept anywhere yet.
        t(p.licence ? "employeeIds" : "employeeId", { role: b(p.role), tail: NONE, licence: latin(p.licence) })
      : p.contact
        ? t("representedCr", { name: b(p.contact.name), role: b(p.contact.role) || NONE, cr: latin(p.cr) })
        : t("companyIds", { cr: latin(p.cr), city: place(p.city) })
  const org = b(p.short)
  const contactRole = p.contact ? b(p.contact.role) : ""
  const partyRole = c.kind === "staff" ? t("employeeLower", { female }) : contactRole ? (ar ? `${contactRole} ${arabicLam(org)}` : `${org} ${contactRole}`) : ""

  const box = (s: ApiContractPageSigner, role: string): ContractBoxModel => {
    const yourTurn = c.my_turn && s.order === firstWaiting
    return {
      who: role ? `${b(s.name)} · ${role}` : b(s.name),
      signed: s.signed_at !== null,
      yourTurn,
      line: s.signed_at ? t("box.signed", { date: date(s.signed_at), time: time(s.signed_at), female: s.female ? "yes" : "no" }) : yourTurn ? t("box.yourTurn") : t("box.waiting"),
    }
  }
  const event = (e: ApiContractPageEvent) => {
    const name = e.who ? b(e.who) : ""
    if (e.kind === "drafted") return { text: t("event.drafted", { name }) }
    if (e.kind === "locked") return { text: t("event.locked") }
    if (e.kind === "signed") return { text: t("event.signed", { name }), note: ta("thirdParty") }
    if (e.kind === "sent") return { text: t("event.sent", { name }), note: ta("thirdParty") }
    return null
  }

  const pay = contractPay(c)
  const pricing = c.kind === "partner" ? PRICING_OPTIONS.find((o) => o.key === c.terms?.pricing)?.label : undefined
  const company = c.kind === "staff" ? null : c.terms

  return {
    no: c.no,
    title:
      c.kind === "partner"
        ? t("kindTitleDetail", { detail: detail.charAt(0).toUpperCase() + detail.slice(1) })
        : t(c.kind === "insurer" ? "kindTitle.insurer" : c.terms?.employment === "locum" ? "kindTitle.locum" : "kindTitle.staff"),
    status,
    daysLeft: c.days_left ?? 0,
    statusLabel: t(`paperStatus.${status}`, { n: c.days_left ?? 0 }),
    center: {
      name: b(c.center.name),
      letterhead: t("letterhead", { cr: latin(c.center.cr), city: place(c.center.city), email: latin(c.center.email) }),
      represented: t("represented", { name: c.represented_by ? b(c.represented_by.name) : NONE, role: (c.represented_by && b(c.represented_by.role)) || NONE }),
    },
    meta: t("meta", { no: ltrRun(c.no), date: dates.doc(c.created_on), v: c.version }),
    party: { label: c.kind === "partner" ? t("secondRoleDetail", { detail }) : t(`secondRole.${c.kind}`, { female }), name: b(p.name), ids },
    clauses: c.clauses.map((x) => ({ key: x.key, title: b(x.title), text: fillBlanks(b(x.text), values) })),
    centerBox: center && box(center, b(center.role)),
    partyBox: party && box(party, partyRole),
    // No verify page and no code exist, and the pages are counted only when the paper is printed.
    verify: t("verify", { pages: NONE, url: NONE, code: NONE }),
    verifyNote: ta("notAvailable"),
    signers: c.signers.map((s) => ({
      order: s.order,
      initials: s.initials,
      name: b(s.name),
      line: s.signed_at ? t("signerSigned", { role: b(s.role), date: dates.dayMonth(s.signed_at), time: time(s.signed_at) }) : s.you ? t("you", { role: b(s.role) }) : b(s.role),
      signed: s.signed_at !== null,
      female: s.female,
      yourTurn: c.my_turn && s.order === firstWaiting,
    })),
    signedCount: c.signers.filter((s) => s.signed_at).length,
    signedNote: ta("thirdParty"),
    facts: [
      { key: "type", label: t("d.type"), value: t("d.typeValue", { kind: tk(c.kind), detail }) },
      ...(c.kind === "staff" ? [{ key: "pay", label: t("d.pay"), value: pay === null ? NONE : t("d.payValue", { amount: money(pay) }) }] : []),
      ...(c.kind === "partner" ? [{ key: "pricing", label: t("d.pricing"), value: pricing ? <bdi>{shortPricing(b(pricing))}</bdi> : NONE }] : []),
      ...(c.kind === "insurer" ? [{ key: "discount", label: t("d.discount"), value: c.terms?.discount_pct == null ? NONE : <bdi>{ltrRun(`${c.terms.discount_pct}%`)}</bdi> }] : []),
      { key: "starts", label: t("d.starts"), value: date(c.start) },
      { key: "ends", label: t("d.ends"), value: c.auto_renew ? t("d.endsRenews", { date: date(c.end) }) : date(c.end) },
      ...(company ? [{ key: "payWithin", label: t("d.payWithin"), value: t("d.days", { n: company.payment_days }) }] : []),
      ...(c.department ? [{ key: "department", label: t("d.department"), value: [b(c.department.name), c.department.city && b(c.department.city)].filter(Boolean).join(" · ") }] : []),
      { key: "preparedBy", label: t("d.preparedBy"), value: c.prepared_by ? t("d.preparedValue", { name: c.prepared_by.name, role: c.prepared_by.role ? b(c.prepared_by.role) : NONE }) : NONE },
    ],
    files: c.files.map((f) => ({ id: String(f.id), title: f.title, format: f.format, meta: t("fileMeta.sized", { format: f.format, size: ltrRun(fileSize(f.size)) }) })),
    events: c.events.flatMap((e) => {
      const line = event(e)
      return line ? [{ date: dates.dayMonth(e.at), ...line }] : []
    }),
  }
}

/** Download PDF: the paper as a file, in the language of the page. The server records it first; without the record there is no file. */
function usePaperPdf(c: ApiContractPage, m: ContractModel) {
  const t = useTranslations("billing.contract")
  const tb = useTranslations("billing.pdf")
  const locale = useLocale()
  const [busy, setBusy] = React.useState(false)
  const run = async () => {
    const box = (label: string, x?: ContractBoxModel): PdfBlock[] => (x ? [{ kind: "clause", title: label, text: [x.who, x.signed && m.signedNote ? `${x.line} · ${m.signedNote}` : x.line].join("\n") }] : [])
    const blocks: PdfBlock[] = [
      { kind: "brand", title: m.center.name, subtitle: m.center.letterhead },
      { kind: "title", text: m.title },
      { kind: "meta", text: `${m.meta} · ${m.statusLabel}` },
      { kind: "clause", title: t("firstRole"), text: `${m.center.name}\n${m.center.represented}` },
      { kind: "clause", title: m.party.label, text: `${m.party.name}\n${m.party.ids}` },
      ...m.clauses.map((x, i): PdfBlock => ({ kind: "clause", title: t("clause", { n: i + 1, title: x.title }), text: x.text })),
      ...box(t("firstParty"), m.centerBox),
      ...box(t("secondParty"), m.partyBox),
      { kind: "note", text: `${m.verify} · ${m.verifyNote}` },
    ]
    setBusy(true)
    try {
      await recordContractPdf(c.no)
      const file = `${c.no}.pdf`
      saveBlob(await pdfDocument(blocks, { dir: locale === "ar" ? "rtl" : "ltr", title: file }), file)
      toast.success(tb("done"), { description: tb("doneText") })
    } catch {
      toast.error(tb("failed"), { description: tb("failedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }
  return { run: () => void run(), busy }
}

/** Download an attached paper under its title. */
function useFileDownload(no: string) {
  const t = useTranslations("billing.contract.live")
  const [busy, setBusy] = React.useState<string | null>(null)
  const run = async (f: ContractFileModel) => {
    setBusy(f.id)
    try {
      saveBlob(await downloadContractFile(no, Number(f.id)), `${f.title}.${f.format.toLowerCase()}`)
      toast.success(t("downloaded"))
    } catch {
      toast.error(t("downloadFailed"), { description: t("downloadFailedText"), retry: () => void run(f) })
    } finally {
      setBusy(null)
    }
  }
  return { run: (f: ContractFileModel) => void run(f), busy }
}

/** Sign with Nafath on your turn: Nafath is not connected, so the button is switched off and says so. */
function SignButton({ wide }: { wide?: boolean }) {
  const t = useTranslations("billing.contract")
  return (
    <Unavailable reason="thirdParty">
      <Button data-flow="bl-cp-sign" className={wide ? "w-full" : "min-w-0 max-md:gap-1.5 max-md:px-2.5!"} disabled>
        <Icon name="finger-scan" size={24} />
        <span className="truncate">{t("signNafath")}</span>
      </Button>
    </Unavailable>
  )
}

function Body({ c }: { c: ApiContractPage }) {
  const t = useTranslations("billing.contract")
  const ta = useTranslations("common.availability")
  const model = useModel(c)
  const pdf = usePaperPdf(c, model)
  const file = useFileDownload(c.no)
  return (
    <>
      <ContractMobileBar no={c.no} onDownload={pdf.run} sign={c.my_turn ? { label: `${t("signNafath")} · ${ta("thirdParty")}` } : undefined} />
      <PageContainer className="@container/cp">
        <PageHeader
          actions={
            <>
              <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={pdf.run} disabled={pdf.busy} aria-busy={pdf.busy}>
                <Icon name="document-download" size={24} />
                <span className="truncate">{t("download")}</span>
              </Button>
              {c.my_turn && <SignButton />}
            </>
          }
        />
        <ContractGrid paper={<ContractPaperView c={model} />} side={<ContractSideView c={model} sign={c.my_turn ? <SignButton wide /> : undefined} onFile={file.run} busyFile={file.busy} />} />
      </PageContainer>
    </>
  )
}

function LoadingBody() {
  const t = useTranslations("billing.contract.live")
  return (
    <PageContainer className="@container/cp">
      <div role="status" aria-label={t("loading")}>
        <ContractGrid
          paper={<Skeleton className="h-[640px] w-full rounded-lg" />}
          side={
            <div className="flex flex-col gap-4 @3xl/cp:gap-6">
              <Skeleton className="h-56 w-full rounded-xl" />
              <Skeleton className="h-72 w-full rounded-xl" />
              <Skeleton className="h-40 w-full rounded-xl" />
            </div>
          }
        />
      </div>
    </PageContainer>
  )
}

function Contract({ no }: { no: string }) {
  const t = useTranslations("billing.contract")
  const tl = useTranslations("billing.contract.live")
  const tf = useTranslations("billing.frame")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const ar = useLocale() === "ar"
  const { data, retry } = useContractData(no, mayReadContracts(holdsPermission))

  if (data.state === "missing") return <ContractNotFound />

  const c = data.state === "ready" ? data.data : null
  return (
    <>
      <PageTitle
        title={c ? t("title", { no: c.no, name: ar ? c.party.name.ar || c.party.name.en : c.party.name.en || c.party.name.ar }) : tt("contracts")}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("contracts"), href: CONTRACTS_HREF },
        ]}
        back={CONTRACTS_HREF}
      />
      {c ? (
        <Body c={c} />
      ) : data.state === "loading" ? (
        <LoadingBody />
      ) : (
        <PageContainer>
          <div className="rounded-xl border bg-card">
            {data.state === "denied" ? (
              <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
            ) : (
              <EmptyState icon="note-2" title={tl("errorTitle")} description={tl("errorText")} className="py-16" actions={<Button onClick={retry}>{tl("retry")}</Button>} />
            )}
          </div>
        </PageContainer>
      )}
    </>
  )
}

/** Billing · Contract on the real API: the sample page's screen, drawn from one answer. Another number starts again. */
export function ContractPageLive() {
  const no = useSearchParams().get("no") ?? ""
  return <Contract key={no} no={no} />
}

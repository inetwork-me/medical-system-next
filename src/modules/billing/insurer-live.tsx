"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, downloadInsurerDocument, getBillingInsurer, uploadInsurerDocument, type ApiInsurerPage, type ApiInsurerPageDocument } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { claimsHref, INSURERS_HREF } from "./href"
import { chartTop, PAPER_TYPES, paperProblem } from "./insurer-rules"
import { InsurerHeaderView, InsurerMobileBar, InsurerNotFound, InsurerSideView, InsurerTermsView, type InsurerModel, type PaperModel } from "./insurer-view"
import { INSURER_BADGE } from "./insurers-rules"

type Loaded = { state: "loading" } | { state: "ready"; data: ApiInsurerPage } | { state: "missing" } | { state: "denied" } | { state: "error" }

const GRID = "grid gap-4 @[68rem]/ins:grid-cols-[minmax(0,1fr)_360px] @[68rem]/ins:items-start @[68rem]/ins:gap-6"

/** The insurer from the API: one request per page view; loading, ready, not found (also another group's), no access or failed. */
function useInsurerData(id: number | null) {
  const [data, setData] = React.useState<Loaded>({ state: "loading" })
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (id === null) return
    const ctl = new AbortController()
    getBillingInsurer(id, ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setData({ state: "ready", data: res.data })
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setData(e instanceof ApiError && e.status === 404 ? { state: "missing" } : e instanceof ApiError && e.status === 403 ? { state: "denied" } : { state: "error" })
      }
    )
    return () => ctl.abort()
  }, [id, tick])
  return {
    data: id === null ? ({ state: "missing" } as Loaded) : data,
    retry: () => {
      setData({ state: "loading" })
      setTick((n) => n + 1)
    },
    /** A stored paper joins the list at the end, without another request. */
    add: (insurer: number, doc: ApiInsurerPageDocument) =>
      setData((d) => (d.state === "ready" && d.data.id === insurer ? { state: "ready", data: { ...d.data, documents: [...d.data.documents, doc], documents_total: d.data.documents_total + 1 } } : d)),
  }
}

/** Pick a file, check its type and size, send it. The server checks both again. */
function useUpload(id: number | null, onDone: (insurer: number, doc: ApiInsurerPageDocument) => void) {
  const t = useTranslations("billing.insurer")
  const input = React.useRef<HTMLInputElement>(null)
  const [busy, setBusy] = React.useState(false)

  const send = async (insurer: number, file: File) => {
    setBusy(true)
    try {
      const res = await uploadInsurerDocument(insurer, file)
      onDone(insurer, res.data)
      toast.success(t("uploaded"), { description: t("uploadedText") })
    } catch (e) {
      // The server refused the file itself: sending it again would not help.
      if (e instanceof ApiError && e.status === 422) toast.warning(t("live.badType"), { description: t("live.badTypeText") })
      else toast.error(t("live.uploadFailed"), { description: t("live.uploadFailedText"), retry: () => void send(insurer, file) })
    } finally {
      setBusy(false)
    }
  }
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || id === null) return
    const problem = paperProblem(file)
    if (problem === "type") toast.warning(t("live.badType"), { description: t("live.badTypeText") })
    else if (problem === "size") toast.warning(t("live.tooBig"), { description: t("live.tooBigText") })
    else void send(id, file)
  }
  const field = <input ref={input} type="file" hidden accept={PAPER_TYPES.map((x) => `.${x}`).join(",")} onChange={onChange} />
  return { open: () => input.current?.click(), field, busy }
}

/** Download a paper's stored file under its title. */
function useDownload(id: number | null) {
  const t = useTranslations("billing.insurer.live")
  const [busy, setBusy] = React.useState<string | null>(null)
  const run = async (paper: PaperModel) => {
    if (id === null) return
    setBusy(paper.id)
    try {
      saveBlob(await downloadInsurerDocument(id, Number(paper.id)), `${paper.title}.${paper.format.toLowerCase()}`)
      toast.success(t("downloaded"))
    } catch {
      toast.error(t("downloadFailed"), { description: t("downloadFailedText"), retry: () => void run(paper) })
    } finally {
      setBusy(null)
    }
  }
  return { run: (paper: PaperModel) => void run(paper), busy }
}

/** The API's answer as the page draws it. */
function useModel(ins: ApiInsurerPage): InsurerModel {
  const locale = useLocale()
  const names = useTranslations("billing")("monthsShort").split(",")
  const b = (v: { en: string; ar: string }) => (locale === "ar" ? v.ar || v.en : v.en || v.ar)
  const s = ins.stats
  const months = s.months.map((m) => ({ label: names[Number(m.month.slice(5, 7)) - 1], value: m.amount / 1000 }))
  return {
    name: b(ins.name),
    short: b(ins.short),
    initials: ins.initials,
    agreementNo: ins.agreement_no,
    status: INSURER_BADGE[ins.status],
    daysLeft: ins.days_left ?? undefined,
    since: ins.since ?? undefined,
    validTo: ins.valid_to ?? undefined,
    classes: ins.classes,
    allBranches: ins.all_branches,
    terms: {
      discountPct: ins.terms.discount_pct,
      copay: ins.terms.copay,
      preauth: ins.terms.preauth,
      claimDeadlineDays: ins.terms.claim_deadline_days,
      paymentDays: ins.terms.payment_days,
      noticeDays: ins.terms.notice_days,
    },
    stats: {
      owed: s.owed && { amount: s.owed.amount, overdueClaims: s.owed.overdue_claims },
      claimsThisMonth: s.this_month.count,
      claimsThisMonthAmount: s.this_month.amount,
      approvedPct: s.approved_pct,
      targetPct: s.target_pct,
      paysInDays: s.pays_in_days,
      months,
      top: chartTop(months.map((m) => m.value)),
      split: s.split,
    },
    documents: ins.documents.map((d) => ({
      id: String(d.id),
      kind: d.kind,
      title: b(d.title),
      format: d.format,
      pages: d.pages ?? undefined,
      detail: d.detail ? b(d.detail) : undefined,
      validTo: d.valid_to ?? undefined,
      signedAt: d.signed_via_nafath_at ?? undefined,
      signedUnconnected: d.signed_via_nafath_at !== null,
      status: d.status,
      uploadedAt: d.uploaded_at,
    })),
    documentsTotal: ins.documents_total,
    contacts: ins.contacts.map((c) => ({ role: b(c.role), name: c.name ? b(c.name) : undefined, phone: c.phone ?? undefined, email: c.email ?? undefined })),
  }
}

/** Header, terms, papers, chart and contacts, drawn from the answer. */
function Body({ ins, onUpload, uploading, field }: { ins: ApiInsurerPage; onUpload?: () => void; uploading: boolean; field: React.ReactNode }) {
  const t = useTranslations("billing.insurer")
  const model = useModel(ins)
  const download = useDownload(ins.id)
  const claims = isTabEnabled("billing", "claims") && holdsPermission("billing.claims.view") ? claimsHref({ q: model.name }) : undefined
  return (
    <>
      <InsurerMobileBar name={model.name} onUpload={onUpload} uploading={uploading} />
      {field}
      <PageContainer className="@container/ins">
        <PageHeader
          actions={
            <>
              <Unavailable reason="notAvailable">
                <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" disabled>
                  <Icon name="document-download" size={24} />
                  <span className="truncate">{t("download")}</span>
                </Button>
              </Unavailable>
              {onUpload && (
                <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={onUpload} disabled={uploading} aria-busy={uploading}>
                  <Icon name="document-upload" size={24} />
                  <span className="truncate">{t("upload")}</span>
                </Button>
              )}
            </>
          }
        />
        <InsurerHeaderView ins={model} />
        <div className={GRID}>
          <InsurerTermsView ins={model} onUpload={onUpload} uploading={uploading} onDownload={download.run} busyPaper={download.busy} />
          <InsurerSideView ins={model} claims={claims} />
        </div>
      </PageContainer>
    </>
  )
}

function LoadingBody() {
  const t = useTranslations("billing.insurer.live")
  return (
    <PageContainer className="@container/ins">
      <div role="status" aria-label={t("loading")} className="flex flex-col gap-4 @[68rem]/ins:gap-6">
        <Skeleton className="h-52 w-full rounded-xl" />
        <div className={GRID}>
          <div className="flex flex-col gap-4 @3xl/ins:gap-6">
            <Skeleton className="h-80 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </div>
    </PageContainer>
  )
}

/** Billing · Insurer on the real API: the sample page's screen, drawn from one answer. The terms are read only. */
export function InsurerPageLive() {
  const tl = useTranslations("billing.insurer.live")
  const tf = useTranslations("billing.frame")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const locale = useLocale()
  const raw = useSearchParams().get("id") ?? ""
  const id = /^\d{1,15}$/.test(raw) ? Number(raw) : null
  const allowed = holdsPermission("billing.insurers.view")
  const { data, retry, add } = useInsurerData(allowed ? id : null)
  const upload = useUpload(id, add)

  if (allowed && data.state === "missing") return <InsurerNotFound />

  const ins = data.state === "ready" ? data.data : null
  return (
    <>
      <PageTitle
        title={ins ? (locale === "ar" ? ins.name.ar || ins.name.en : ins.name.en || ins.name.ar) : tt("insurers")}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("insurers"), href: INSURERS_HREF },
        ]}
        back={INSURERS_HREF}
      />
      {!allowed || data.state === "denied" ? (
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
          </div>
        </PageContainer>
      ) : data.state === "error" ? (
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="shield-tick" title={tl("errorTitle")} description={tl("errorText")} className="py-16" actions={<Button onClick={retry}>{tl("retry")}</Button>} />
          </div>
        </PageContainer>
      ) : ins ? (
        <Body key={ins.id} ins={ins} onUpload={holdsPermission("billing.insurers.upload") ? upload.open : undefined} uploading={upload.busy} field={upload.field} />
      ) : (
        <LoadingBody />
      )}
    </>
  )
}

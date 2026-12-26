"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { isTabEnabled } from "@/lib/modules"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { BILL_NOW, BILL_TODAY, type BillDocument, type Insurer } from "./data"
import { claimsHref, INSURERS_HREF } from "./href"
import { InsurerHeaderView, InsurerMobileBar, InsurerNotFound, InsurerSideView, InsurerTermsView, type InsurerModel } from "./insurer-view"
import { billCan } from "./roles"
import { daysLeft, docStatus, insurerStatus } from "./rules"
import { getInsurer, saveInsurer, useBillRole, useInsurer } from "./store"
import { useBillText } from "./text"
import { currentUser } from "./session"

/** The sample insurer as the page draws it. */
function useSampleModel(ins: Insurer): InsurerModel {
  const { b, insurerShort } = useBillText()
  const months = useTranslations("billing")("monthsShort").split(",")
  const m = Number(BILL_TODAY.slice(5, 7)) - 1
  const s = ins.stats
  return {
    name: b(ins.name),
    short: insurerShort(ins.id),
    initials: ins.initials,
    agreementNo: ins.agreementNo,
    status: insurerStatus(ins),
    daysLeft: ins.validTo ? daysLeft(ins.validTo) : undefined,
    since: ins.signed ? ins.validFrom : undefined,
    validTo: ins.signed ? ins.validTo : undefined,
    classes: ins.classes,
    allBranches: true,
    terms: {
      discountPct: ins.discountPct,
      copay: { pct: ins.copay.pct, cap: ins.copay.capPerVisit, classes: ins.copay.classes },
      preauth: ins.preauthRule,
      claimDeadlineDays: ins.claimDeadlineDays,
      paymentDays: ins.paymentDays,
      noticeDays: ins.noticeDays,
    },
    stats: {
      ...s,
      owed: { amount: s.owed, overdueClaims: s.owedOverdueClaims },
      months: s.months.map((value, i) => ({ label: months[(m - 5 + i + 12) % 12], value })),
      top: 300,
    },
    documents: ins.documents.map((d) => ({ ...d, title: b(d.title), detail: d.detail && b(d.detail), signedAt: d.signedVia?.at, status: docStatus(d) })),
    documentsTotal: ins.documents.length,
    contacts: ins.contacts.map((c) => ({ role: b(c.role), name: c.name && b(c.name), phone: c.phone, email: c.email })),
  }
}

export function InsurerHeader({ ins }: { ins: Insurer }) {
  return <InsurerHeaderView ins={useSampleModel(ins)} />
}

/** Download (toast-only): the paper's file, then pdf-downloaded. */
function useDownload() {
  const t = useTranslations("billing")
  return () => toast.success(t("pdf.done"), { description: t("pdf.doneText") })
}

/** Upload document (toast-only flow): pick a file → kept with the agreement as "being checked" → document-uploaded. */
export function useUploadDocument(insurerId: string) {
  const t = useTranslations("billing.insurer")
  const input = React.useRef<HTMLInputElement>(null)
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ""
    const ins = getInsurer(insurerId)
    if (!f || !ins) return
    const ext = (f.name.split(".").pop() ?? "pdf").toUpperCase()
    const doc: BillDocument = {
      id: `${insurerId}-${Date.now()}`,
      kind: "other",
      title: { en: f.name.replace(/\.[^.]+$/, ""), ar: f.name.replace(/\.[^.]+$/, "") },
      file: f.name,
      format: ext === "XLSX" || ext === "XLS" ? "XLSX" : ext === "DOCX" || ext === "DOC" ? "DOCX" : "PDF",
      status: "checking",
      uploadedBy: currentUser()?.id ?? "session",
      uploadedAt: BILL_NOW,
      version: 1,
    }
    saveInsurer({ ...ins, documents: [...ins.documents, doc] })
    toast.success(t("uploaded"), { description: t("uploadedText") })
  }
  const field = <input ref={input} type="file" hidden accept=".pdf,.xlsx,.xls,.docx,.doc,.jpg,.png" onChange={onChange} />
  return { open: () => input.current?.click(), field }
}

export function InsurerTerms({ ins, onUpload }: { ins: Insurer; onUpload?: () => void }) {
  const download = useDownload()
  const role = useBillRole()
  return <InsurerTermsView ins={useSampleModel(ins)} onUpload={billCan(role, "upload") ? onUpload : undefined} onDownload={download} />
}

export function InsurerSide({ ins }: { ins: Insurer }) {
  const model = useSampleModel(ins)
  return <InsurerSideView ins={model} claims={isTabEnabled("billing", "claims") ? claimsHref({ q: model.name }) : undefined} />
}

/**
 * Insurer page (`/billing/insurers/insurer?id=bupa`): header Back · "Billing / Insurers" over the name; actions
 * Download agreement · Upload document; the header card, then terms + papers beside the claims chart + contacts
 * (stacked below 1120 px of content). Mobile: Back · name · ⋯.
 */
export function InsurerPage() {
  const t = useTranslations("billing.insurer")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const { b } = useBillText()
  const role = useBillRole()
  const id = useSearchParams().get("id") ?? ""
  const ins = useInsurer(id)
  const upload = useUploadDocument(id)
  const download = useDownload()

  if (!ins) return <InsurerNotFound />

  const canUpload = billCan(role, "upload")
  return (
    <>
      <PageTitle
        title={b(ins.name)}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("insurers"), href: INSURERS_HREF },
        ]}
        back={INSURERS_HREF}
      />
      <InsurerMobileBar name={b(ins.name)} onUpload={canUpload ? upload.open : undefined} onDownload={download} />
      {upload.field}
      <PageContainer className="@container/ins">
        <PageHeader
          actions={
            <>
              <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={download} disabled={!ins.documents.some((d) => d.kind === "agreement")}>
                <Icon name="document-download" size={24} />
                <span className="truncate">{t("download")}</span>
              </Button>
              {canUpload && (
                <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={upload.open}>
                  <Icon name="document-upload" size={24} />
                  <span className="truncate">{t("upload")}</span>
                </Button>
              )}
            </>
          }
        />
        <InsurerHeader ins={ins} />
        <div className="grid gap-4 @[68rem]/ins:grid-cols-[minmax(0,1fr)_360px] @[68rem]/ins:items-start @[68rem]/ins:gap-6">
          <InsurerTerms ins={ins} onUpload={canUpload ? upload.open : undefined} />
          <InsurerSide ins={ins} />
        </div>
      </PageContainer>
    </>
  )
}

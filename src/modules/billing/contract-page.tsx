"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { ContractGrid, ContractMobileBar, ContractNotFound, ContractPaperView, ContractSideView, type ContractBoxModel, type ContractModel } from "./contract-view"
import { CENTER, BILL_USERS, userById, type BillDocument, type BillUser, type Contract, type ContractEvent, type Signer } from "./data"
import { CONTRACTS_HREF } from "./href"
import { formatMoney } from "./money"
import { arabicLam, ltrRun, shortPricing } from "./parts"
import { billCan } from "./roles"
import { visibleContracts } from "./contracts"
import { idTail, monthlyPay } from "./staff-terms"
import { contractStatus, daysLeft, nextSigner, ordered, signedCount } from "./rules"
import { SignDialog } from "./sign-dialog"
import { clausesOf } from "./templates"
import { useContractTitle } from "./contract-title"
import { useBillRole, useContract } from "./store"
import { useBillUser } from "./session"
import { useBillText } from "./text"

const timeOf = (iso: string) => iso.slice(11, 16)

/**
 * The signed-in user signs now when the next signer in order is them (a center signature assigned to their user id),
 * they're an authorized signatory and their role may sign.
 */
export function useMyTurn(c: Contract | undefined) {
  const role = useBillRole()
  const me = useBillUser()
  if (!c || !me) return false
  const next = nextSigner(c)
  return !!next && next.side === "center" && next.userId === me.id && me.signatory && c.sent && !c.locked && billCan(role, "sign")
}

function useEventText() {
  const t = useTranslations("billing.contract")
  const { b } = useBillText()
  return (c: Contract, e: ContractEvent) => {
    if (e.text) return b(e.text)
    switch (e.kind) {
      case "signed":
        return t("event.signed", { name: e.who ? b(e.who) : "" })
      case "locked":
        return t("event.locked")
      case "copies":
        return t("event.copies", { to: e.who ? b(e.who) : "" })
      case "filed":
        return t("event.filed", { place: t(`filedIn.${c.kind}`) })
      case "drafted":
        return t("event.drafted", { name: e.who ? b(e.who) : "" })
      case "sent":
        return t("event.sent", { name: e.who ? b(e.who) : "" })
      default:
        return ""
    }
  }
}

function fileMetaKey(f: BillDocument) {
  return f.pages ? "pages" : f.validTo ? "ends" : f.detail ? "sized" : "plain"
}

/** The sample contract as the page prints it. */
function useSampleModel() {
  const t = useTranslations("billing.contract")
  const tk = useTranslations("billing.kind")
  const { b, date, docDate, ar, locale } = useBillText()
  const dates = useDates()
  const me = useBillUser()
  const eventText = useEventText()
  const titleOf = useContractTitle()

  return (c: Contract, myTurn: boolean): ContractModel => {
    const status = contractStatus(c)
    const p = c.party
    const next = nextSigner(c)
    const center = c.signers.find((s) => s.side === "center")
    const party = c.signers.find((s) => s.side === "party")
    // The center is represented by the user who signs for it on this contract.
    const rep = userById(center?.userId) ?? BILL_USERS[CENTER.signatory]
    // "Represented by Majed Al-Ghamdi, CEO · CR 1010234567" when the company's signer is known, else CR · city.
    const ids =
      p.kind === "employee"
        ? t(p.licence ? "employeeIds" : "employeeId", { role: b(p.role), tail: ltrRun(idTail(p.nationalId ?? "")), licence: ltrRun(p.licence?.no ?? "") })
        : p.contact
          ? t("representedCr", { name: b(p.contact.name), role: b(p.contact.role), cr: ltrRun(p.cr ?? "—") })
          : t("companyIds", { cr: ltrRun(p.cr ?? "—"), city: p.city ? b(p.city) : b(CENTER.city) })
    // "Majed Al-Ghamdi · Al Borg CEO" / "ماجد الغامدي · الرئيس التنفيذي للبرج" when the company's signer is its contact.
    const org = b(p.short ?? p.name)
    const partyRole =
      p.kind === "employee"
        ? t("employeeLower", { female: p.female ? "yes" : "no" })
        : p.contact && party && b(party.name) === b(p.contact.name)
          ? ar
            ? `${b(p.contact.role)} ${arabicLam(org)}`
            : `${org} ${b(p.contact.role)}`
          : undefined
    const box = (s: Signer, yourTurn: boolean, role?: string): ContractBoxModel => {
      const signed = s.status === "signed"
      return {
        who: role ? `${b(s.name)} · ${role}` : b(s.name),
        signed,
        yourTurn,
        line: signed && s.signedAt ? t("box.signed", { date: date(s.signedAt), time: timeOf(s.signedAt), female: s.female ? "yes" : "no" }) : yourTurn ? t("box.yourTurn") : t("box.waiting"),
      }
    }
    const by: BillUser = BILL_USERS[c.draftedBy]
    const company = c.terms.partner ?? c.terms.insurer

    return {
      no: c.no,
      // "Reference lab contract" (partners are titled by what they do), "Provider agreement" (insurers).
      title: titleOf(c).title,
      status,
      daysLeft: daysLeft(c.end),
      statusLabel: t(`paperStatus.${myTurn || status !== "awaitingYou" ? status : "awaitingThem"}`, { n: daysLeft(c.end) }),
      center: {
        name: b(CENTER.name),
        letterhead: t("letterhead", { cr: ltrRun(CENTER.cr), city: b(CENTER.city), email: ltrRun(CENTER.contractsEmail) }),
        represented: t("represented", { name: b(rep.name), role: b(rep.role) }),
      },
      meta: t("meta", { no: ltrRun(c.no), date: docDate(c.draftedAt), v: c.version }),
      party: {
        label: c.kind === "partner" ? t("secondRoleDetail", { detail: b(c.kindDetail) }) : t(`secondRole.${c.kind}`, { female: p.female ? "yes" : "no" }),
        name: b(p.name),
        ids,
      },
      clauses: clausesOf(c).map((x) => ({ key: x.key, title: b(x.title), text: b(x.text) })),
      centerBox: center && box(center, myTurn && next?.order === center.order, b(center.role)),
      partyBox: party && box(party, false, partyRole),
      verify: t("verify", { pages: c.pages, url: ltrRun(CENTER.verifyUrl), code: ltrRun(c.verifyCode) }),
      signers: ordered(c).map((s) => ({
        order: s.order,
        initials: s.initials,
        name: b(s.name),
        line:
          s.status === "signed" && s.signedAt
            ? t("signerSigned", { role: b(s.role), date: dates.dayMonth(s.signedAt), time: timeOf(s.signedAt) })
            : s.side === "center" && s.userId === me?.id
              ? t("you", { role: b(s.role) })
              : b(s.role),
        signed: s.status === "signed",
        female: !!s.female,
        yourTurn: myTurn && next?.order === s.order,
      })),
      signedCount: signedCount(c),
      facts: [
        { key: "type", label: t("d.type"), value: t("d.typeValue", { kind: tk(c.kind), detail: b(c.kindDetail) }) },
        ...(c.terms.staff ? [{ key: "pay", label: t("d.pay"), value: t("d.payValue", { amount: formatMoney(monthlyPay(c.terms.staff), locale, { whole: true }) }) }] : []),
        ...(c.terms.partner ? [{ key: "pricing", label: t("d.pricing"), value: <bdi>{shortPricing(b(c.terms.partner.pricing))}</bdi> }] : []),
        ...(c.terms.insurer ? [{ key: "discount", label: t("d.discount"), value: <bdi>{ltrRun(`${c.terms.insurer.discountPct}%`)}</bdi> }] : []),
        { key: "starts", label: t("d.starts"), value: date(c.start) },
        { key: "ends", label: t("d.ends"), value: c.autoRenew ? t("d.endsRenews", { date: date(c.end) }) : date(c.end) },
        ...(company ? [{ key: "payWithin", label: t("d.payWithin"), value: t("d.days", { n: company.paymentDays }) }] : []),
        ...(c.department ? [{ key: "department", label: t("d.department"), value: b(c.department) }] : []),
        { key: "preparedBy", label: t("d.preparedBy"), value: t("d.preparedValue", { name: b(by.name), role: b(by.team ?? by.role) }) },
      ],
      files: c.files.map((f) => ({
        id: f.id,
        title: b(f.title),
        format: f.format,
        meta: t(`fileMeta.${fileMetaKey(f)}`, { format: f.format, n: f.pages ?? 0, until: f.validTo ? date(f.validTo).replace(/^\d+\s/, "") : "", size: f.detail ? b(f.detail) : "" }),
      })),
      events: c.events.map((e) => ({ date: dates.dayMonth(e.at), text: eventText(c, e) })),
    }
  }
}

export function ContractPaper({ c, className }: { c: Contract; className?: string }) {
  const model = useSampleModel()
  const myTurn = useMyTurn(c)
  return <ContractPaperView c={model(c, myTurn)} className={className} />
}

export function ContractSide({ c, onSign }: { c: Contract; onSign?: () => void }) {
  const t = useTranslations("billing.contract")
  const tp = useTranslations("billing.pdf")
  const model = useSampleModel()
  const myTurn = useMyTurn(c)
  return (
    <ContractSideView
      c={model(c, myTurn)}
      onFile={() => toast.success(tp("done"), { description: tp("doneText") })}
      sign={
        myTurn && onSign ? (
          <Button data-flow="bl-cp-sign" className="w-full" onClick={onSign}>
            <Icon name="finger-scan" size={24} />
            {t("signNafath")}
          </Button>
        ) : undefined
      }
    />
  )
}

/**
 * Contract page (`/billing/contracts/contract?no=CTR-26-031`) in the sample build: header Back · "Billing / Contracts" over
 * "CTR-26-031 · Dr. Lama Al-Saud"; actions Download PDF · Sign with Nafath (your turn only). Doctors open only their own
 * contract.
 */
export function ContractPage() {
  const t = useTranslations("billing.contract")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const tp = useTranslations("billing.pdf")
  const { b } = useBillText()
  const role = useBillRole()
  const found = useContract(useSearchParams().get("no") ?? "")
  const c = found && visibleContracts([found], role).length ? found : undefined
  const myTurn = useMyTurn(c)
  const [signing, setSigning] = React.useState(false)
  const download = () => toast.success(tp("done"), { description: tp("doneText") })

  if (!c) return <ContractNotFound />

  const sign = myTurn ? () => setSigning(true) : undefined
  return (
    <>
      <PageTitle
        title={t("title", { no: c.no, name: b(c.party.name) })}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("contracts"), href: CONTRACTS_HREF },
        ]}
        back={CONTRACTS_HREF}
      />
      <ContractMobileBar no={c.no} onDownload={download} sign={sign && { label: t("signNafath"), onSelect: sign }} />
      <PageContainer className="@container/cp">
        <PageHeader
          actions={
            <>
              <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={download}>
                <Icon name="document-download" size={24} />
                <span className="truncate">{t("download")}</span>
              </Button>
              {sign && (
                <Button data-flow="bl-cp-sign" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={sign}>
                  <Icon name="finger-scan" size={24} />
                  <span className="truncate">{t("signNafath")}</span>
                </Button>
              )}
            </>
          }
        />
        <ContractGrid paper={<ContractPaper c={c} />} side={<ContractSide c={c} onSign={sign} />} />
      </PageContainer>
      {signing && <SignDialog contractNo={c.no} onOpenChange={setSigning} />}
    </>
  )
}

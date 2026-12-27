"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import type { ContractStatus } from "./data"
import { CONTRACTS_HREF } from "./href"
import { FactRow } from "./insurers"
import { ContractStatusBadge, InitialsAvatar, SignerBadge } from "./parts"

/* The contract page as drawn, from texts that are ready to print. The sample page and the API page each make the model. */

export type ContractSignerModel = {
  order: number
  initials: string
  name: string
  /** The line under the name: the role, "· you", or when they signed. */
  line: string
  signed: boolean
  female: boolean
  yourTurn: boolean
}

/** One signature box of the paper. */
export type ContractBoxModel = { who: string; signed: boolean; yourTurn: boolean; line: string }

export type ContractFileModel = { id: string; title: string; format: string; meta: string }

export type ContractModel = {
  no: string
  title: string
  status: ContractStatus
  daysLeft: number
  statusLabel: string
  center: { name: string; letterhead: string; represented: string }
  meta: string
  party: { label: string; name: string; ids: string }
  clauses: { key: string; title: string; text: string }[]
  centerBox?: ContractBoxModel
  partyBox?: ContractBoxModel
  verify: string
  /** Nothing behind the verify line yet: the short label under it. */
  verifyNote?: string
  signers: ContractSignerModel[]
  signedCount: number
  /** Under a text that names a service which is not connected. */
  signedNote?: string
  facts: { key: string; label: string; value: React.ReactNode }[]
  files: ContractFileModel[]
  events: { date: string; text: string; note?: string }[]
}

/* ------------------------------------------------------------------ paper */

function PartyBox({ label, name, lines }: { label: string; name: React.ReactNode; lines: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[10px] bg-muted p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground">{name}</span>
      <span className="text-xs text-muted-foreground">{lines}</span>
    </div>
  )
}

function SignatureBox({ label, box, note }: { label: string; box: ContractBoxModel; note?: string }) {
  const { signed, yourTurn } = box
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-[10px] border p-3",
        signed ? "border-success bg-success-soft" : yourTurn ? "border-dashed border-primary bg-accent" : "border-dashed bg-card"
      )}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground">{box.who}</span>
      <span className={cn("inline-flex items-center gap-1.5 text-xs", signed ? "text-success" : yourTurn ? "text-primary" : "text-muted-foreground")}>
        <Icon name={signed ? "tick-circle" : "edit-2"} size={16} />
        {box.line}
      </span>
      {signed && note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  )
}

/**
 * Widget / Bill Contract — the contract paper (prints on A4): letterhead, title, no. + version, status; first party
 * (the center + its representative) and second party (the employee with job, national ID ending and SCFHS no.; or the
 * company, who represents it and its CR); numbered clauses; signature boxes (signed = success with time + Nafath, your
 * turn = dashed primary); the verify line.
 */
export function ContractPaperView({ c, className }: { c: ContractModel; className?: string }) {
  const t = useTranslations("billing.contract")
  return (
    <article data-bill-paper aria-label={c.title} className={cn("@container/paper rounded-lg border bg-card shadow-md", className)}>
      <div className="flex flex-col gap-5 p-4 @xl/paper:p-9">
        <header className="flex items-start gap-3">
          <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-accent text-primary">
            <Icon name="document-text" size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-lg font-semibold text-foreground">{c.center.name}</p>
            <p className="text-xs text-muted-foreground">
              <bdi>{c.center.letterhead}</bdi>
            </p>
          </div>
        </header>

        <div aria-hidden className="h-px bg-border" />

        <div className="flex flex-col items-start gap-2 @xl/paper:flex-row @xl/paper:gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-xl font-semibold text-foreground">{c.title}</h2>
            <p className="text-xs text-muted-foreground">
              <bdi>{c.meta}</bdi>
            </p>
          </div>
          <ContractStatusBadge status={c.status} days={c.daysLeft} label={c.statusLabel} />
        </div>

        <div className="grid gap-3 @xl/paper:grid-cols-2">
          <PartyBox label={t("firstRole")} name={c.center.name} lines={c.center.represented} />
          <PartyBox label={c.party.label} name={c.party.name} lines={<bdi>{c.party.ids}</bdi>} />
        </div>

        <ol className="flex flex-col gap-4">
          {c.clauses.map((x, i) => (
            <li key={x.key} className="flex flex-col gap-1 text-sm text-foreground">
              <span>{t("clause", { n: i + 1, title: x.title })}</span>
              <span>{x.text}</span>
            </li>
          ))}
        </ol>

        <div className="grid gap-3 @xl/paper:grid-cols-2">
          {c.centerBox && <SignatureBox label={t("firstParty")} box={c.centerBox} note={c.signedNote} />}
          {c.partyBox && <SignatureBox label={t("secondParty")} box={c.partyBox} note={c.signedNote} />}
        </div>

        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          <p>
            <bdi>{c.verify}</bdi>
          </p>
          {c.verifyNote && <p>{c.verifyNote}</p>}
        </div>
      </div>
    </article>
  )
}

/* ------------------------------------------------------------------ side */

function Card({ title, description, children, flow }: { title: string; description?: React.ReactNode; children: React.ReactNode; flow?: string }) {
  return (
    <section data-flow={flow} className="flex flex-col gap-4 rounded-xl border bg-card p-4 @3xl/cp:p-5">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </header>
      {children}
    </section>
  )
}

/**
 * Widget / Bill Contract Side: Signatures (progress, ordered signers, Sign with Nafath), Details, Attached files,
 * Activity. `sign` is the button of whose turn it is.
 */
export function ContractSideView({ c, sign, onFile, busyFile }: { c: ContractModel; sign?: React.ReactNode; onFile: (f: ContractFileModel) => void; busyFile?: string | null }) {
  const t = useTranslations("billing.contract")
  const total = c.signers.length
  return (
    <div className="flex flex-col gap-4 @3xl/cp:gap-6">
      <Card flow="bl-cp-signatures" title={t("signatures")} description={t("signaturesText", { n: c.signedCount, total })}>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t("signatures")} aria-valuemin={0} aria-valuemax={total} aria-valuenow={c.signedCount}>
          <div className="h-full rounded-full bg-success" style={{ width: `${total ? (c.signedCount / total) * 100 : 0}%` }} />
        </div>
        <ol className="flex flex-col">
          {c.signers.map((s) => (
            <li key={s.order} className="flex items-center gap-2.5 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
              <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                {s.order}
              </span>
              <InitialsAvatar initials={s.initials} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-foreground">{s.name}</span>
                <span className="text-xs text-muted-foreground">{s.line}</span>
              </div>
              <SignerBadge signer={{ status: s.signed ? "signed" : "waiting", female: s.female }} yourTurn={s.yourTurn} />
            </li>
          ))}
        </ol>
        {c.signedNote && c.signedCount > 0 && <p className="text-xs text-muted-foreground">{c.signedNote}</p>}
        {sign}
      </Card>

      <Card title={t("details")}>
        <div className="flex flex-col">
          {c.facts.map((f, i) => (
            <FactRow key={f.key} label={f.label} last={i === c.facts.length - 1}>
              {f.value}
            </FactRow>
          ))}
        </div>
      </Card>

      <Card title={t("attached")}>
        {c.files.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noFiles")}</p>
        ) : (
          <ul className="flex flex-col">
            {c.files.map((f) => (
              <li key={f.id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon name="document-text" size={20} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{f.title}</span>
                  <span className="text-xs text-muted-foreground">{f.meta}</span>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => onFile(f)} disabled={busyFile === f.id} aria-busy={busyFile === f.id} aria-label={t("downloadFile", { name: f.title })}>
                  <Icon name="document-download" size={24} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t("activity")}>
        {c.events.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noActivity")}</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {c.events.map((e, i) => (
              <li key={i} className="flex gap-2.5 text-xs">
                <span className="w-16 shrink-0 text-muted-foreground tabular-nums">{e.date}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-foreground">
                  {e.text}
                  {e.note && <span className="text-muted-foreground">{e.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ page */

export function ContractMobileBar({ no, onDownload, sign }: { no: string; onDownload: () => void; sign?: { label: React.ReactNode; onSelect?: () => void } }) {
  const t = useTranslations("billing.contract")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={CONTRACTS_HREF} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={no}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            { key: "download", icon: "document-download", label: t("download"), onSelect: onDownload },
            { key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() },
            sign && { key: "sign", icon: "finger-scan", label: sign.label, onSelect: sign.onSelect, disabled: !sign.onSelect },
          ],
        ]}
      />
    </div>
  )
}

/** The paper and the side column: desktop beside each other; tablet: paper first; mobile: the side column first, as drawn. */
export function ContractGrid({ paper, side }: { paper: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="grid gap-4 @[68rem]/cp:grid-cols-[minmax(0,1fr)_360px] @[68rem]/cp:items-start @[68rem]/cp:gap-6">
      <div className="order-2 min-w-0 md:order-1">{paper}</div>
      <div className="order-1 md:order-2">{side}</div>
    </div>
  )
}

export function ContractNotFound() {
  const t = useTranslations("billing.contract")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="note-2"
          title={t("notFound")}
          description={t("notFoundText")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={CONTRACTS_HREF}>
                <Icon name="arrow-left" size={16} />
                {t("backToList")}
              </Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

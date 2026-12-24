"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ContractKind } from "./data"
import { CONTRACTS_HREF } from "./href"
import { KindChip } from "./parts"

/** The drawn parts of Contract templates, without their data: the sample build (templates-page) and the API session (templates-live) both fill them. */

export type TemplateFilter = "all" | ContractKind
const FILTERS: TemplateFilter[] = ["all", "staff", "partner", "insurer"]

/** A library row is one version of a template: `edited` is the line under the name. */
export type TemplateLibraryRow = { key: string; kind: ContractKind; name: string; version: number; edited: string; clauses: number; used: number; published: boolean }

/* ------------------------------------------------------------------ library */

/**
 * Widget / Bill Templates: "Templates" · "Every new contract starts from one · signed contracts keep their version";
 * search + filter (All · Partners · Insurers); table Template (icon + "name · v4" + "Edited date · person") ·
 * Type chip · Clauses · Used in · Status (Published / Draft). The selected row is tinted. Compact: a list with the type,
 * clauses and use count, the status and a chevron. `state` takes the place of the rows (loading, failed); `footer` sits under them.
 */
export function TemplatesLibraryView({
  rows,
  counts,
  query,
  onQuery,
  filter,
  onFilter,
  selected,
  onSelect,
  state,
  footer,
}: {
  rows: TemplateLibraryRow[]
  counts: Record<TemplateFilter, number> | null
  query: string
  onQuery: (query: string) => void
  filter: TemplateFilter
  onFilter: (filter: TemplateFilter) => void
  selected?: string
  onSelect: (key: string) => void
  state?: React.ReactNode
  footer?: React.ReactNode
}) {
  const t = useTranslations("billing.templates")
  const tk = useTranslations("billing.kind")
  const name = (r: TemplateLibraryRow) => t("nameVersion", { name: r.name, v: r.version })
  const status = (r: TemplateLibraryRow) => <StatusBadge tone={r.published ? "success" : "neutral"}>{t(`status.${r.published ? "published" : "draft"}`)}</StatusBadge>

  return (
    <section aria-labelledby="bill-templates" className="@container/tl flex flex-col gap-4 rounded-xl border bg-card p-4 @2xl/tl:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="bill-templates" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
      </header>
      <div className="flex flex-col gap-2 @2xl/tl:flex-row @2xl/tl:items-center">
        <Input
          type="search"
          value={query}
          maxLength={100}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@2xl/tl:w-55"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={onFilter}
          aria-label={t("filter.label")}
          className="*:h-6 max-@2xl/tl:w-full max-@2xl/tl:*:flex-1 @2xl/tl:ms-auto"
          options={FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`, { n: counts ? counts[f] : "–" }) }))}
        />
      </div>

      {state ?? (rows.length === 0 ? (
        <EmptyState
          icon="note-2"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                onQuery("")
                onFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @2xl/tl:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[92px]" />
                <col className="w-[76px]" />
                <col className="w-[84px]" />
                <col className="w-[132px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["template", "type", "clauses", "used", "status"] as const).map((c) => (
                    <th key={c} className="h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4">
                      {t(`col.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const on = r.key === selected
                  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
                  return (
                    <tr key={r.key} className={cn("cursor-pointer border-t hover:bg-muted/50", on && "bg-accent hover:bg-accent")} onClick={() => onSelect(r.key)}>
                      <td className={td}>
                        <button
                          type="button"
                          onClick={() => onSelect(r.key)}
                          aria-pressed={on}
                          aria-label={t("open", { name: name(r) })}
                          className="flex w-full min-w-0 items-center gap-2.5 rounded-sm text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-[10px]", on ? "bg-card text-primary" : "bg-muted text-foreground")}>
                            <Icon name="document-text" size={18} />
                          </span>
                          <span className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-sm text-foreground">{name(r)}</span>
                            <span className="truncate text-xs text-muted-foreground">{r.edited}</span>
                          </span>
                        </button>
                      </td>
                      <td className={td}>
                        <KindChip kind={r.kind} />
                      </td>
                      <td className={cn(td, "tabular-nums")}>{r.clauses}</td>
                      <td className={cn(td, "tabular-nums", !r.used && "text-muted-foreground")}>{r.used}</td>
                      <td className={td}>{status(r)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @2xl/tl:hidden">
            {rows.map((r) => {
              const on = r.key === selected
              return (
                <li key={r.key} className="border-b last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onSelect(r.key)}
                    aria-pressed={on}
                    className={cn("flex w-full items-center gap-2.5 rounded-sm px-1 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", on && "bg-accent")}
                  >
                    <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center self-start rounded-[10px]", on ? "bg-card text-primary" : "bg-muted text-foreground")}>
                      <Icon name="document-text" size={18} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-sm text-foreground">{name(r)}</span>
                      <span className="text-xs text-muted-foreground">{t("compactLine", { type: tk(r.kind), clauses: r.clauses, used: r.used })}</span>
                      <span>{status(r)}</span>
                    </span>
                    <Icon name="arrow-right-1" size={24} className="shrink-0 text-foreground" />
                  </button>
                </li>
              )
            })}
          </ul>
          {footer}
        </>
      ))}
    </section>
  )
}

/* ------------------------------------------------------------------ preview */

function Card({ title, description, children }: { title?: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      {title && (
        <header className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </header>
      )}
      {children}
    </section>
  )
}

function Fact({ label, children, last }: { label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3 py-2.5", !last && "border-b")}>
      <span className="w-[140px] shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 text-sm text-foreground">{children}</span>
    </div>
  )
}

export type TemplatePreviewData = {
  name: string
  kind: ContractKind
  version: number
  /** The day it was published ("18 Oct"); null for a draft. */
  published: string | null
  languages: "both" | "ar" | "en"
  centerFirst: boolean
  used: number
  clauses: string[]
  placeholders: string[]
  /** Newest first. */
  versions: { version: number; status: "published" | "draft" | "archived"; line: string }[]
}

/**
 * Widget / Bill Template Preview: name, "Partner · version 3 · published 18 Oct", Languages, Who signs, Used in, the actions; then the clauses in paper
 * order, the placeholders filled from the form, and the versions (current + archived).
 */
export function TemplatePreviewView({ p, actions, noClauses }: { p: TemplatePreviewData; actions?: React.ReactNode; noClauses?: string }) {
  const t = useTranslations("billing.templates.preview")
  const tk = useTranslations("billing.kind")

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
        <header className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{p.name}</h2>
          <p className="text-xs text-muted-foreground">
            {p.published ? t("meta", { type: tk(p.kind), v: p.version, date: p.published }) : t("metaDraft", { type: tk(p.kind), v: p.version })}
          </p>
        </header>
        <div className="flex flex-col">
          <Fact label={t("languages")}>{t(`lang.${p.languages}`)}</Fact>
          <Fact label={t("whoSigns")}>{t(`first.${p.centerFirst ? "center" : p.kind}`)}</Fact>
          <Fact label={t("usedIn")} last>
            {t("usedValue", { n: p.used })}
          </Fact>
        </div>
        {actions}
      </section>

      <Card title={t("clauses")} description={t("clausesText")}>
        {p.clauses.length ? (
          <ol className="flex flex-col gap-3">
            {p.clauses.map((c, i) => (
              <li key={i} className="flex items-center gap-3 text-sm text-foreground">
                <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
                {c}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">{noClauses ?? t("noClauses")}</p>
        )}
      </Card>

      {p.placeholders.length > 0 && (
        <Card title={t("filled")} description={t("filledText")}>
          <div className="flex flex-wrap gap-2" dir="ltr">
            {p.placeholders.map((x) => (
              <code key={x} className="rounded-md bg-muted px-2 py-1 font-mono text-xs text-foreground">
                {x}
              </code>
            ))}
          </div>
        </Card>
      )}

      <Card title={t("versions")}>
        <ul className="flex flex-col">
          {p.versions.map((x, i, arr) => (
            <li key={x.version} className={cn("flex items-center gap-3 py-3", i < arr.length - 1 && "border-b")}>
              <span className="w-8 shrink-0 text-sm text-foreground" dir="ltr">
                v{x.version}
              </span>
              <span className="min-w-0 flex-1 text-xs text-muted-foreground">{x.line}</span>
              <StatusBadge tone={x.status === "published" ? "success" : "neutral"}>{t(x.status === "published" ? "current" : x.status === "draft" ? "draft" : "archived")}</StatusBadge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Templates (`/billing/contracts/templates[?id=…@3]`): inner page of Contracts — header Back · "Billing / Contracts" over
 * "Templates"; action New template (`onNew`, for who may add one). Desktop: the library beside the preview (360); tablet and mobile: stacked.
 */
export function TemplatesLayout({ onNew, library, preview, previewRef }: { onNew?: () => void; library: React.ReactNode; preview: React.ReactNode; previewRef?: React.Ref<HTMLDivElement> }) {
  const t = useTranslations("billing.templates")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")

  return (
    <>
      <PageTitle
        title={t("pageTitle")}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("contracts"), href: CONTRACTS_HREF },
        ]}
        back={CONTRACTS_HREF}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={CONTRACTS_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("pageTitle")}</h1>
        {onNew && (
          <Button variant="ghost" size="icon" onClick={onNew} aria-label={t("newTemplate")}>
            <Icon name="add" size={24} />
          </Button>
        )}
      </div>
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            onNew ? (
              <Button onClick={onNew}>
                <Icon name="add" size={18} />
                {t("newTemplate")}
              </Button>
            ) : undefined
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          {library}
          <div ref={previewRef} className="scroll-mt-20">
            {preview}
          </div>
        </div>
      </PageContainer>
    </>
  )
}

/** On tablet and mobile the preview sits under the library, so choosing a row scrolls to it. */
export function scrollToPreview(ref: React.RefObject<HTMLDivElement | null>) {
  if (window.matchMedia("(max-width: 1279px)").matches) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "start", behavior: "smooth" }))
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { CATALOG_TOTALS, TUBES, type Section } from "./data"
import { LabFrame } from "./frame"
import { AddTestDialog } from "./add-test"
import { Latin, TubeDot, TubeLabel } from "./parts"
import { LabCard } from "./samples"
import { useCatalog } from "./store"
import { Pagination } from "@/components/ds/module-controls"
import { EmptyState } from "@/components/ds/states"
import { Skeleton } from "@/components/ui/skeleton"
import { CATALOG_PAGE, useCatalogExport, useCatalogSource, type CatalogFilter, type CatalogRow } from "./catalog-source"
import { useLabText } from "./text"

type Filter = CatalogFilter
const FILTERS: Filter[] = ["all", "chemistry", "hematology", "hormones", "microbiology", "panels"]
/** Compact keeps the first four (design). */
const FILTERS_COMPACT: Filter[] = ["all", "chemistry", "hematology", "hormones"]

export function useCatalogText() {
  const t = useTranslations("labs.catalog")
  const ts = useTranslations("labs.section")
  return {
    tat: (h: number) => (h >= 24 ? t("tatD", { n: Math.round(h / 24) }) : t("tatH", { n: h })),
    price: (n: number) => (n ? t("price", { n }) : t("noPrice")),
    section: (s: Section) => ts(s),
  }
}

/**
 * Widget / Lab Test Catalog: search (name or code), section filter (All · Chemistry · Hematology · Hormones ·
 * Microbiology · Panels), then a table Code · Test · Section · Tube · TAT · Price (SAR, before VAT) · Active switch —
 * or compact rows (tube dot, name, "code · section · TAT · price", switch). Add test isn't designed yet (coming soon).
 * Wide from an 896px container.
 */
export function TestCatalog() {
  const t = useTranslations("labs.catalog")
  const { b } = useLabText()
  const fmt = useCatalogText()
  const tcm = useTranslations("common")
  const [adding, setAdding] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const src = useCatalogSource(filter, query)
  const rows = src.rows
  const canEdit = src.canEdit

  const toggle = async (x: CatalogRow, on: boolean) => {
    const ok = await src.setActive(x, on)
    if (ok) toast.success(t(on ? "on" : "off", { test: b(x.name) }), { description: t(on ? "onText" : "offText") })
    else toast.error(t("switchFailed", { test: b(x.name) }), { description: t("switchFailedText"), retry: () => void toggle(x, on) })
  }
  const sw = (x: CatalogRow) => <Switch checked={x.active} onCheckedChange={(v) => toggle(x, v)} disabled={!canEdit} aria-label={t("activeLabel", { test: b(x.name) })} />
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"

  return (
    <LabCard
      title={t("title")}
      text={src.live ? (src.counts ? t("text", src.counts) : undefined) : t("text", CATALOG_TOTALS)}
      action={
        canEdit && (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Icon name="add" size={24} />
            {t("add")}
          </Button>
        )
      }
      className="@container/cat"
    >
      <div className="flex flex-col gap-2 @4xl/cat:flex-row @4xl/cat:items-center">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/cat:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden *:h-6 @4xl/cat:ms-auto @4xl/cat:flex"
          options={FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 @4xl/cat:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: t(`filter.${f}`) }))}
        />
      </div>

      {src.state === "loading" ? (
        <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : src.state === "error" ? (
        <EmptyState
          icon="danger"
          title={t("loadFailed")}
          description={t("loadFailedText")}
          actions={
            <Button variant="outline" size="sm" onClick={src.reload}>
              {tcm("actions.tryAgain")}
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <span className="text-sm font-medium">{t("empty")}</span>
          <span className="text-xs text-muted-foreground">{t("emptyText")}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setQuery("")
              setFilter("all")
            }}
          >
            {t("clear")}
          </Button>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @4xl/cat:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[92px]" />
                <col />
                <col className="w-[162px]" />
                <col className="w-[172px]" />
                <col className="w-[102px]" />
                <col className="w-[102px]" />
                <col className="w-[92px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["code", "test", "section", "tube", "tat", "price", "active"] as const).map((k) => (
                    <th key={k} className={th}>
                      {t(`col.${k}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.id} className="border-t">
                    <td className={cn(td, "text-muted-foreground")}>
                      <Latin>{x.code}</Latin>
                    </td>
                    <td className={cn(td, "font-medium")}>{b(x.name)}</td>
                    <td className={cn(td, "text-muted-foreground")}>{fmt.section(x.section as Section)}</td>
                    <td className={td}>
                      <TubeLabel tube={x.tube} full />
                    </td>
                    <td className={td}>{fmt.tat(x.tatH)}</td>
                    <td className={cn(td, "tabular-nums")}>{fmt.price(x.price)}</td>
                    <td className={td}>{sw(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @4xl/cat:hidden">
            {rows.map((x) => (
              <li key={x.id} className="flex items-center gap-2.5 border-b py-2.5 last:border-b-0">
                <TubeDot tube={x.tube} size={14} />
                <span className="sr-only">{b(TUBES[x.tube].name)}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{b(x.name)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t("line", { code: x.code, section: fmt.section(x.section as Section), tat: fmt.tat(x.tatH), price: fmt.price(x.price) })}
                  </span>
                </div>
                {sw(x)}
              </li>
            ))}
          </ul>
          {src.live && src.pageCount > 1 && (
            <Pagination
              page={src.page}
              pageCount={src.pageCount}
              onPage={src.setPage}
              info={tcm("pagination.showing", { from: (src.page - 1) * CATALOG_PAGE + 1, to: Math.min(src.page * CATALOG_PAGE, src.total), total: src.total })}
            />
          )}
        </>
      )}
      {adding && (
        <AddTestDialog
          open
          onOpenChange={setAdding}
          api={src.live ? { nextCodes: src.nextCodes, codeTaken: src.codeTaken, save: src.save } : undefined}
        />
      )}
    </LabCard>
  )
}

/** Lab · Test catalog (module tab): Export; the catalog. */
export function CatalogPage() {
  const t = useTranslations("labs.catalog")
  const tn = useTranslations("shell.nav")
  const { b, ar } = useLabText()
  const fmt = useCatalogText()
  const sample = useCatalog().filter((x) => x.price > 0 || !!x.custom)
  const ex = useCatalogExport()
  const exportList = async () => {
    if (ex.live) {
      const ok = await ex.exportXlsx()
      if (ok) toast.success(t("exported"), { description: `lab-test-catalog-${stamp()}.xlsx` })
      else toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
      return
    }
    const file = `lab-test-catalog-${stamp()}.xlsx`
    const head = (["code", "test", "section", "tube", "tat", "price", "active"] as const).map((k) => t(`col.${k}`))
    const body = sample.map((x) => [x.code, b(x.name), fmt.section(x.section), b(TUBES[x.tube].full), fmt.tat(x.tatH), String(x.price), x.active ? "✓" : "—"])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: file })
  }
  return (
    <LabFrame
      actions={
        ex.canExport && (
          <Button variant="outline" onClick={exportList}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("lab"), href: "/lab" }]} />
      <TestCatalog />
    </LabFrame>
  )
}

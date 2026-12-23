"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { CATALOG_TOTAL, CATALOG_TYPES, MODALITY } from "./data"
import { AddExamDialog } from "./dialogs/add-exam"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF } from "./href"
import { Latin } from "./parts"
import { imgCan } from "./roles"
import { setExamActive, useImagingCatalog } from "./store"
import { useImgText } from "./text"
import type { CatalogExam } from "./types"

type Filter = "all" | "ct" | "mr" | "xr" | "us" | "other"
const FILTERS: Filter[] = ["all", "ct", "mr", "xr", "us", "other"]
const inFilter = (c: CatalogExam, f: Filter) => f === "all" || (f === "other" ? !["ct", "mr", "xr", "us"].includes(c.modality) : c.modality === f)
const PAGE = 10
const DOT = { none: "bg-muted-foreground/40", prep: "bg-warning", safety: "bg-info" }

/**
 * Imaging · Exam catalog: every exam with its code, type, prep, report time, price (before VAT) and an Active switch
 * (inactive exams can't be ordered). Search, type filter (CT · MRI · X-ray · Ultrasound · Other types), Add exam
 * (2 steps). Actions: Export.
 */
export function Catalog() {
  const t = useTranslations("imaging.catalog")
  const tn = useTranslations("shell.nav")
  const { b, ar } = useImgText()
  const catalog = useImagingCatalog()
  const billing = isModuleEnabled("billing")
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [shown, setShown] = React.useState(PAGE)
  const [adding, setAdding] = React.useState(false)
  const q = query.trim().toLowerCase()
  const rows = catalog.filter((c) => inFilter(c, filter) && (!q || [c.code, c.nameEn].some((v) => v.toLowerCase().includes(q)) || c.nameAr.includes(query.trim())))
  const total = q || filter !== "all" ? rows.length : Math.max(CATALOG_TOTAL, catalog.length)
  const reportIn = (h: number) => (h >= 24 ? t("days", { n: Math.round(h / 24) }) : t("hours", { n: h }))
  const name = (c: CatalogExam) => (ar ? c.nameAr : c.nameEn)

  const exportList = () => {
    const file = `imaging-catalog-${stamp()}.xlsx`
    const head = (["code", "exam", "type", "prep", "report", "price", "active"] as const).map((k) => t(`col.${k}`))
    const body = catalog.map((c) => [c.code, name(c), b(MODALITY[c.modality].type), c.prep ? b(c.prep) : "", reportIn(c.routineReportH), String(c.price), c.active ? t("yes") : t("no")])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: file })
  }
  const toggle = (c: CatalogExam, v: boolean) => {
    setExamActive(c.code, v)
    toast.success(t(v ? "on" : "off", { exam: name(c) }), { description: t(v ? "onText" : "offText") })
  }

  return (
    <ImagingFrame
      actions={
        imgCan("export") && (
          <Button data-flow="im-cat-export" variant="outline" onClick={exportList}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
      <section aria-labelledby="img-cat" data-tour="list" className="@container/ct flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ct:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="img-cat" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("text", { n: Math.max(CATALOG_TOTAL, catalog.length), types: CATALOG_TYPES })}</p>
          </div>
          {imgCan("catalog") && (
            <Button data-flow="im-add-exam" size="sm" onClick={() => setAdding(true)}>
              <Icon name="add" size={20} />
              {t("add")}
            </Button>
          )}
        </header>
        <div className="flex flex-col gap-2 @4xl/ct:flex-row @4xl/ct:items-center">
          <Input data-flow="im-cat-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/ct:w-75" />
          <div className="-mx-1 overflow-x-auto px-1 @4xl/ct:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="w-max *:h-6" options={FILTERS.map((f) => ({ value: f, label: t(`type.${f}`) }))} />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon="scan" title={t("empty")} description={t("emptyText")} className="py-12" />
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border @4xl/ct:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[96px]" />
                  <col />
                  <col className="w-[120px]" />
                  <col className="w-[220px]" />
                  <col className="w-[96px]" />
                  {billing && <col className="w-[100px]" />}
                  <col className="w-[76px]" />
                </colgroup>
                <thead className="bg-muted">
                  <tr>
                    {(["code", "exam", "type", "prep", "report", ...(billing ? ["price"] : []), "active"] as ("code" | "price")[]).map((k) => (
                      <th key={k} className={cn("h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4", k === "price" && "text-end")}>
                        {t(`col.${k}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, shown).map((c) => (
                    <tr key={c.code} data-flow={c.custom ? "im-cat-added" : undefined} className={cn("border-t", !c.active && "text-muted-foreground")}>
                      <td className="px-2 py-2.5 ps-4 text-xs">
                        <Latin>{c.code}</Latin>
                      </td>
                      <td className="px-2 py-2.5 font-medium">{name(c)}</td>
                      <td className="px-2 py-2.5 text-muted-foreground">{b(MODALITY[c.modality].type)}</td>
                      <td className="px-2 py-2.5">
                        <span className="flex items-center gap-2 text-xs">
                          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[c.prepTone ?? "none"])} />
                          {c.prep ? b(c.prep) : "—"}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground tabular-nums">{reportIn(c.routineReportH)}</td>
                      {billing && <td className="px-2 py-2.5 text-end tabular-nums">{c.price.toLocaleString("en")}</td>}
                      <td className="px-2 py-2.5 pe-4">
                        <Switch data-flow="im-cat-active" checked={c.active} onCheckedChange={(v) => toggle(c, v)} disabled={!imgCan("catalog")} aria-label={t("activeFor", { exam: name(c) })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/ct:hidden">
              {rows.slice(0, shown).map((c) => (
                <li key={c.code} data-flow={c.custom ? "im-cat-added" : undefined} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm font-medium", !c.active && "text-muted-foreground")}>{name(c)}</span>
                    <span className="text-xs text-muted-foreground">
                      <bdi>
                        {[b(MODALITY[c.modality].type), c.prep ? b(c.prep) : null, reportIn(c.routineReportH), billing ? t("sar", { n: c.price.toLocaleString("en") }) : null].filter(Boolean).join(" · ")} · <Latin>{c.code}</Latin>
                      </bdi>
                    </span>
                  </div>
                  <Switch data-flow="im-cat-active" checked={c.active} onCheckedChange={(v) => toggle(c, v)} disabled={!imgCan("catalog")} aria-label={t("activeFor", { exam: name(c) })} />
                </li>
              ))}
            </ul>
            <footer className="flex items-center gap-3">
              <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: Math.min(shown, rows.length), total })}</span>
              {rows.length > shown && (
                <Button variant="outline" size="sm" onClick={() => setShown((s) => s + PAGE)}>
                  {t("showMore")}
                </Button>
              )}
            </footer>
          </>
        )}
      </section>
      {adding && <AddExamDialog onOpenChange={setAdding} />}
    </ImagingFrame>
  )
}

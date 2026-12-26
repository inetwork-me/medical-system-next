"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { exportImagingExams, setImagingExamActive, type ApiImagingExam, type ApiImagingExamOptions, type ApiImagingTypeFilter } from "@/lib/api"
import { moduleById } from "@/config/modules"
import { bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { saveBlob, stamp } from "@/lib/export/files"
import { isModuleEnabled, moduleHome } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { MODALITY } from "./data"
import { ImagingFrame } from "./frame"
import { Latin } from "./parts"
import { imgCan } from "./roles"
import { useExams } from "./use-exams"

/** The Add exam dialog, loaded when the button is pressed. */
const AddExamLive = dynamic(() => import("./dialogs/add-exam-live").then((m) => m.AddExamLive), { ssr: false })

const FILTERS: ("all" | ApiImagingTypeFilter)[] = ["all", "ct", "mr", "xr", "us", "other"]
const DOT = { none: "bg-muted-foreground/40", prep: "bg-warning", safety: "bg-info" }

/**
 * Exam catalog on the API: search, type filter and paging run on the server, 10 rows at a time. The Active switch is saved before it moves; who may
 * not change the catalog reads "Yes" or "No" in its place.
 */
export function CatalogLive() {
  const t = useTranslations("imaging.catalog")
  const tl = useTranslations("imaging.catalog.live")
  const tn = useTranslations("shell.nav")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const ar = locale === "ar"
  const canEdit = holdsPermission("imaging.catalog.edit")
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<"all" | ApiImagingTypeFilter>("all")
  const [adding, setAdding] = React.useState(false)
  const [options, setOptions] = React.useState<ApiImagingExamOptions | null>(null)
  const [saving, setSaving] = React.useState<string[]>([])
  const [exporting, setExporting] = React.useState(false)
  const search = query.trim()
  const type = filter === "all" ? null : filter
  const { rows, meta, phase, more, moreFailed, showMore, replace, reload } = useExams(search, type)
  const billing = meta?.billing ?? isModuleEnabled("billing")

  const name = (x: ApiImagingExam) => (ar ? x.name_ar : x.name_en)
  const prep = (x: ApiImagingExam) => (ar ? x.prep_ar : x.prep_en)
  const typeName = (x: ApiImagingExam) => bi(MODALITY[x.modality].type, locale)
  const reportIn = (minutes: number) => {
    const h = minutes / 60
    return h >= 24 ? t("days", { n: Math.round(h / 24) }) : t("hours", { n: Math.round(h * 10) / 10 })
  }

  const exportList = async () => {
    setExporting(true)
    try {
      saveBlob(await exportImagingExams({ search, type }, ar ? "ar" : "en"), `imaging-catalog-${stamp()}.xlsx`)
      toast.success(t("exported"), { description: `imaging-catalog-${stamp()}.xlsx` })
    } catch {
      toast.error(tl("exportFailed"), { description: tl("exportFailedText"), retry: () => void exportList() })
    }
    setExporting(false)
  }
  const toggle = async (x: ApiImagingExam, on: boolean) => {
    setSaving((s) => [...s, x.code])
    try {
      replace((await setImagingExamActive(x.code, on)).data)
      toast.success(t(on ? "on" : "off", { exam: name(x) }), { description: t(on ? "onText" : "offText") })
    } catch {
      toast.error(tl("switchFailed", { exam: name(x) }), { description: tl("switchFailedText"), retry: () => void toggle(x, on) })
    }
    setSaving((s) => s.filter((c) => c !== x.code))
  }
  const active = (x: ApiImagingExam) =>
    canEdit ? (
      <Switch checked={x.active} onCheckedChange={(v) => void toggle(x, v)} disabled={saving.includes(x.code)} aria-label={t("activeFor", { exam: name(x) })} />
    ) : (
      <span className="text-sm">{t(x.active ? "yes" : "no")}</span>
    )
  const addButton = (
    <Button data-flow="im-add-exam" size="sm" onClick={() => setAdding(true)}>
      <Icon name="add" size={20} />
      {t("add")}
    </Button>
  )

  return (
    <ImagingFrame
      actions={
        imgCan("export") && (
          <Button variant="outline" onClick={() => void exportList()} disabled={exporting}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: moduleHome(moduleById("imaging")) }]} />
      <section aria-labelledby="img-cat" data-tour="list" className="@container/ct flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ct:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="img-cat" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            {meta ? <p className="text-xs text-muted-foreground">{t("text", { n: meta.counts.exams, types: meta.counts.types })}</p> : phase === "loading" && <Skeleton className="h-4 w-32" />}
          </div>
          {canEdit && addButton}
        </header>
        <div className="flex flex-col gap-2 @4xl/ct:flex-row @4xl/ct:items-center">
          <Input data-flow="im-cat-search" type="search" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/ct:w-75" />
          <div className="-mx-1 overflow-x-auto px-1 @4xl/ct:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="w-max *:h-6" options={FILTERS.map((f) => ({ value: f, label: t(`type.${f}`) }))} />
          </div>
        </div>

        {phase === "error" ? (
          <EmptyState
            icon="danger"
            title={tl("loadFailed")}
            description={tl("loadFailedText")}
            className="py-12"
            actions={
              <Button variant="outline" size="sm" onClick={reload}>
                {tc("tryAgain")}
              </Button>
            }
          />
        ) : phase === "loading" ? (
          <div className="flex flex-col gap-2" role="status" aria-label={tl("loading")}>
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          meta?.counts.exams === 0 ? (
            <EmptyState icon="scan" title={t("emptyAll")} className="py-12" actions={canEdit ? addButton : undefined} />
          ) : (
            <EmptyState icon="scan" title={t("empty")} description={t("emptyText")} className="py-12" />
          )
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
                  {rows.map((x) => (
                    <tr key={x.code} className={cn("border-t", !x.active && "text-muted-foreground")}>
                      <td className="px-2 py-2.5 ps-4 text-xs">
                        <Latin>{x.code}</Latin>
                      </td>
                      <td className="px-2 py-2.5 font-medium">{name(x)}</td>
                      <td className="px-2 py-2.5 text-muted-foreground">{typeName(x)}</td>
                      <td className="px-2 py-2.5">
                        <span className="flex items-center gap-2 text-xs">
                          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[x.prep_tone])} />
                          {prep(x) || "—"}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground tabular-nums">{reportIn(x.routine_report_minutes)}</td>
                      {billing && <td className="px-2 py-2.5 text-end tabular-nums">{x.price_sar === null ? "—" : x.price_sar.toLocaleString("en")}</td>}
                      <td className="px-2 py-2.5 pe-4">{active(x)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/ct:hidden">
              {rows.map((x) => (
                <li key={x.code} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm font-medium", !x.active && "text-muted-foreground")}>{name(x)}</span>
                    <span className="text-xs text-muted-foreground">
                      <bdi>
                        {[typeName(x), prep(x), reportIn(x.routine_report_minutes), billing && x.price_sar !== null ? t("sar", { n: x.price_sar.toLocaleString("en") }) : null].filter(Boolean).join(" · ")} · <Latin>{x.code}</Latin>
                      </bdi>
                    </span>
                  </div>
                  {active(x)}
                </li>
              ))}
            </ul>
            <footer className="flex items-center gap-3">
              <span className="flex-1 text-xs text-muted-foreground">
                {t("showing", { shown: rows.length, total: meta?.total ?? rows.length })}
                {moreFailed && <span className="ms-2 text-destructive">{tl("loadFailed")}</span>}
              </span>
              {meta && meta.page < meta.last_page && (
                <Button variant="outline" size="sm" onClick={showMore} disabled={more}>
                  {t("showMore")}
                </Button>
              )}
            </footer>
          </>
        )}
      </section>
      {adding && (
        <AddExamLive
          options={options}
          onOptions={setOptions}
          billing={billing}
          onOpenChange={setAdding}
          onSaved={(next) => {
            setOptions((o) => (o ? { ...o, next_codes: next } : o))
            reload()
          }}
        />
      )}
    </ImagingFrame>
  )
}

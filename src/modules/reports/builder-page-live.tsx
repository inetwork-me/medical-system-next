"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { useRouter } from "@/i18n/navigation"
import { createReport, updateReport, type ApiBuilderCatalog, type ApiBuilderReport } from "@/lib/api"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useRepAccess } from "./access"
import { BuilderPreview, BuilderShell, BuilderSteps, ReportNotFound, useBuilderText, withoutFilter, type FilterRow } from "./builder"
import type { BuilderCfg } from "./builder-data"
import { canRun, cfgOfDefinition, definitionOf, newLiveReport, sameDefinition } from "./builder-live"
import { useBuilderCatalog, useBuilderPreview, useBuilderReport } from "./builder-source"
import type { ReportFilters } from "./data"
import { FiltersDialog } from "./filters"
import { LIBRARY_HREF, reportHref } from "./href"
import { forgetTabCounts } from "./overview-source"
import { useB } from "./parts"
import { SaveReportForm, type SaveFields } from "./save-dialog"
import { reportIdOf } from "./saved-report-live"
import { forgetFilters } from "./store"

/* ------------------------------------------------------------------ save */

/** The Save dialog on the API: a new report or a copy is added, the user's own report is replaced in place. */
function LiveSaveDialog({ cfg, catalog, editing, onOpenChange }: { cfg: BuilderCfg; catalog: ApiBuilderCatalog; editing: ApiBuilderReport | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("reports.save")
  const tt = useTranslations("shell.tabs.reports")
  const b = useB()
  const x = useBuilderText()
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const own = !!editing?.own

  const save = (fields: SaveFields) => {
    if (busy) return
    setBusy(true)
    const input = { ...definitionOf(cfg), name: fields.name, purpose: fields.purpose || null, folder: fields.folder, visibility: fields.who }
    const asked = editing ? updateReport(editing.id, input) : createReport(input)
    asked.then(
      ({ data }) => {
        const id = String(data.id)
        forgetFilters(`report:${id}`)
        if (data.action !== "updated") forgetTabCounts()
        onOpenChange(false)
        toast.success(t("toast"), { description: t("toastText", { folder: tt(data.folder) }) })
        router.push(reportHref(id))
      },
      () => {
        setBusy(false)
        toast.error(t("live.failed"), { description: t("live.failedText"), retry: () => save(fields) })
      }
    )
  }

  return (
    <SaveReportForm
      initial={{
        name: editing ? b(editing.name) : x.suggested(cfg),
        purpose: editing ? b(editing.description) : "",
        folder: editing?.folder ?? catalog.sources.find((s) => s.id === cfg.source)?.folder ?? "operations",
        who: own && editing ? editing.visibility : "team",
      }}
      owner={editing && !own ? (editing.owner ?? undefined) : undefined}
      wide={catalog.can.share}
      busy={busy}
      onSave={save}
      onOpenChange={onOpenChange}
    />
  )
}

/* ------------------------------------------------------------------ the builder */

function LiveBuilder({ catalog, editing }: { catalog: ApiBuilderCatalog; editing: ApiBuilderReport | null }) {
  const t = useTranslations("reports.builder")
  const tl = useTranslations("reports.viewer.live")
  const b = useB()
  const [start] = React.useState<BuilderCfg>(() => (editing ? cfgOfDefinition(editing.definition) : newLiveReport()))
  const [cfg, setCfg] = React.useState<BuilderCfg>(start)
  const [dlg, setDlg] = React.useState<"filters" | "save" | null>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const runs = canRun(catalog.sources, cfg)
  const preview = useBuilderPreview(cfg, runs)

  const run = async () => {
    const res = await preview.run()
    if (res) toast.success(t("runToast"), { description: t("runToastText", { n: res.rows, s: res.seconds.toFixed(1) }) })
  }
  const removeFilter = (key: FilterRow["key"]) => {
    setCfg((c) => withoutFilter(c, key))
    toast.info(t("removed"), { description: t("removedText") })
  }
  const applyFilters = (f: ReportFilters) => setCfg((c) => ({ ...c, filters: f, dated: true }))

  const shown = preview.shown
  const p = shown?.data.period
  // "Last month" is the design's word; for another period the column says which days it compares with.
  const last = p && p.compare && !p.whole_month ? tl("daysBefore", { n: (Date.parse(p.to) - Date.parse(p.from)) / 86_400_000 + 1 }) : undefined
  const notice = !runs ? "unavailable" : preview.state === "error" ? "error" : !shown ? "loading" : undefined

  return (
    <>
      <BuilderShell
        title={editing ? b(editing.name) : t("newTitle")}
        editing={!!editing}
        back={editing ? reportHref(String(editing.id)) : LIBRARY_HREF}
        running={preview.running}
        off={runs ? undefined : "unavailable"}
        onRun={run}
        onSave={() => setDlg("save")}
        onStartOver={() => setCfg(start)}
      >
        <BuilderSteps cfg={cfg} catalog={catalog.sources} onChange={setCfg} onFilters={() => setDlg("filters")} onRemoveFilter={removeFilter} />
        <BuilderPreview
          // The figures keep the settings they were asked with; the chart type is drawn at once.
          cfg={shown && !notice ? { ...shown.cfg, chart: cfg.chart } : cfg}
          rows={shown?.data.rows ?? []}
          table={shown?.data.table ?? []}
          total={shown?.data.table_total}
          last={last}
          name={editing ? b(editing.name) : undefined}
          dirty={!editing || !sameDefinition(cfg, start)}
          busy={preview.state === "loading"}
          notice={notice}
          onRetry={() => void preview.run()}
        />
      </BuilderShell>
      {dlg === "filters" && <FiltersDialog scope="builder" initial={cfg.filters} onApply={applyFilters} onOpenChange={close} />}
      {dlg === "save" && <LiveSaveDialog cfg={cfg} catalog={catalog} editing={editing} onOpenChange={close} />}
    </>
  )
}

/** The page's shape while the catalog and the edited report load. */
function Opening({ editing, back }: { editing: boolean; back: string }) {
  const t = useTranslations("reports.builder")
  return (
    <BuilderShell title={editing ? t("editTitle") : t("newTitle")} editing={editing} back={back} off="loading">
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </BuilderShell>
  )
}

/**
 * Report builder on the real session (REP-08): the steps from the API's catalog, the preview from the same engine as the saved report
 * page, and the save. A role without `reports.report.create` sees "no access" and nothing is asked; the API refuses it as well. So does
 * a finance report opened for editing by a role without the finance area.
 */
export function LiveBuilderPage() {
  const t = useTranslations("reports.frame")
  const tl = useTranslations("reports.viewer.live")
  const tc = useTranslations("common.actions")
  const allowed = useRepAccess().can("build")
  const raw = useSearchParams().get("id")
  const id = reportIdOf(raw)
  const catalog = useBuilderCatalog(allowed)
  const report = useBuilderReport(id, allowed)

  if (!allowed || (id !== null && report.state === "denied")) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
        </div>
      </PageContainer>
    )
  }
  if ((raw && id === null) || (id !== null && report.state === "missing")) return <ReportNotFound />

  const back = id !== null ? reportHref(String(id)) : LIBRARY_HREF
  const reportFailed = id !== null && report.state === "error"
  if (catalog.failed || reportFailed) {
    const retry = () => {
      if (catalog.failed) catalog.reload()
      if (reportFailed) report.reload()
    }
    return (
      <PageContainer>
        <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border bg-card p-5">
          <p className="text-sm font-medium text-foreground">{tl("loadFailed")}</p>
          <p className="text-xs text-muted-foreground">{tl("loadFailedText")}</p>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={retry}>
            {tc("tryAgain")}
          </Button>
        </div>
      </PageContainer>
    )
  }
  if (!catalog.data || (id !== null && !report.data)) return <Opening editing={id !== null} back={back} />
  return <LiveBuilder key={id ?? "new"} catalog={catalog.data} editing={id !== null ? report.data : null} />
}

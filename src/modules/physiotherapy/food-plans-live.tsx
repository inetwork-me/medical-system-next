"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { exportPhysioFoodTemplates, listPhysioFoodTemplates, setPhysioFoodTemplateActive, type ApiPhysioFoodGoal, type ApiPhysioFoodTemplate } from "@/lib/api"
import { moduleById } from "@/config/modules"
import { cn } from "@/lib/utils"
import { saveBlob, stamp } from "@/lib/export/files"
import { moduleHome } from "@/lib/modules"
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
import { PhysioFrame } from "./frame"
import { DotLabel, Latin } from "./parts"
import { ptCan } from "./roles"
import { useLibrary } from "./use-library"

/** The Add food plan dialog, loaded when the button is pressed. */
const AddFoodPlanLive = dynamic(() => import("./dialogs/add-food-plan-live").then((m) => m.AddFoodPlanLive), { ssr: false })

const FILTERS: ("all" | ApiPhysioFoodGoal)[] = ["all", "weight", "muscle", "bone", "diabetes", "other"]
const GOAL_DOT: Record<ApiPhysioFoodGoal, string> = { weight: "violet", muscle: "violet", bone: "amber", diabetes: "amber", other: "amber" }
const fmt = (n: number) => n.toLocaleString("en-US")
const load = (search: string, goal: ApiPhysioFoodGoal | null, page: number, signal: AbortSignal) => listPhysioFoodTemplates({ search, goal }, page, signal)

/**
 * Food plan templates on the API: search, goal filter and paging run on the server, 10 rows at a time. The Active switch is saved before it moves; who
 * may not change the templates reads "Yes" or "No" in its place. A template without meals says so (D393).
 */
export function FoodPlansLive() {
  const t = useTranslations("physiotherapy.foodplans")
  const tl = useTranslations("physiotherapy.foodplans.live")
  const tn = useTranslations("shell.nav")
  const tc = useTranslations("common.actions")
  const ar = useLocale() === "ar"
  const canEdit = holdsPermission("physiotherapy.food_templates.edit")
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<"all" | ApiPhysioFoodGoal>("all")
  const [adding, setAdding] = React.useState(false)
  const [saving, setSaving] = React.useState<string[]>([])
  const [exporting, setExporting] = React.useState(false)
  const search = query.trim()
  const goal = filter === "all" ? null : filter
  const { rows, meta, phase, more, moreFailed, showMore, replace, reload } = useLibrary(load, search, goal)

  const name = (x: ApiPhysioFoodTemplate) => (ar ? x.name_ar : x.name_en)

  // "by {name}, dietitian" for one, "{n} dietitians" for several, left out for none.
  const titleLine = () => {
    if (!meta) return ""
    const { counts, dietitians } = meta
    const values = { n: counts.templates, patients: counts.patients }
    const one = ar ? dietitians.name_ar : dietitians.name_en
    if (dietitians.count === 1 && one) return t("text", { ...values, name: one })
    return dietitians.count > 1 ? `${tl("text", values)} · ${t("byMany", { n: dietitians.count })}` : tl("text", values)
  }

  const exportList = async () => {
    setExporting(true)
    try {
      const file = `physiotherapy-food-plans-${stamp()}.xlsx`
      saveBlob(await exportPhysioFoodTemplates({ search, goal }, ar ? "ar" : "en"), file)
      toast.success(t("exported"), { description: file })
    } catch {
      toast.error(tl("exportFailed"), { description: tl("exportFailedText"), retry: () => void exportList() })
    }
    setExporting(false)
  }
  const toggle = async (x: ApiPhysioFoodTemplate, on: boolean) => {
    setSaving((s) => [...s, x.code])
    try {
      replace((await setPhysioFoodTemplateActive(x.code, on)).data)
      toast.success(t(on ? "on" : "off", { name: name(x) }), { description: t(on ? "onText" : "offText") })
    } catch {
      toast.error(tl("switchFailed", { name: name(x) }), { description: tl("switchFailedText"), retry: () => void toggle(x, on) })
    }
    setSaving((s) => s.filter((c) => c !== x.code))
  }
  const active = (x: ApiPhysioFoodTemplate) =>
    canEdit ? (
      <Switch checked={x.active} onCheckedChange={(v) => void toggle(x, v)} disabled={saving.includes(x.code)} aria-label={t("activeFor", { name: name(x) })} />
    ) : (
      <span className="text-sm">{t(x.active ? "yes" : "no")}</span>
    )
  const addButton = (
    <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
      <Icon name="add" size={20} />
      {t("add")}
    </Button>
  )

  return (
    <PhysioFrame
      actions={
        ptCan("export") && (
          <Button variant="outline" onClick={() => void exportList()} disabled={exporting}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("physiotherapy"), href: moduleHome(moduleById("physiotherapy")) }]} />
      <section aria-labelledby="pt-fp" data-tour="list" className="@container/fp flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/fp:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="pt-fp" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            {meta ? (
              <p className="text-xs text-muted-foreground">{titleLine()}</p>
            ) : (
              phase === "loading" && <Skeleton className="h-4 w-40" />
            )}
          </div>
          {canEdit && addButton}
        </header>
        <div className="flex flex-col gap-2 @4xl/fp:flex-row @4xl/fp:items-center">
          <Input type="search" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/fp:w-75" />
          <div className="-mx-1 overflow-x-auto px-1 @4xl/fp:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="w-max *:h-6" options={FILTERS.map((f) => ({ value: f, label: f === "all" ? t("all") : t(`goal.${f}`) }))} />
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
          meta?.counts.templates === 0 ? (
            <EmptyState icon="health" title={t("emptyAll")} className="py-12" actions={canEdit ? addButton : undefined} />
          ) : (
            <EmptyState
              icon="health"
              title={t("empty")}
              description={t("emptyText")}
              className="py-12"
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("")
                    setFilter("all")
                  }}
                >
                  {tl("clear")}
                </Button>
              }
            />
          )
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border @4xl/fp:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[88px]" />
                  <col />
                  <col className="w-[130px]" />
                  <col className="w-[140px]" />
                  <col className="w-[96px]" />
                  <col className="w-[96px]" />
                  <col className="w-[72px]" />
                </colgroup>
                <thead className="bg-muted">
                  <tr>
                    {(["code", "plan", "goal", "kcal", "protein", "patients", "active"] as const).map((k) => (
                      <th key={k} className="h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4">
                        {t(`col.${k}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.code} className={cn("border-t", !x.active && "text-muted-foreground")}>
                      <td className="px-2 py-2.5 ps-4 text-muted-foreground">
                        <Latin>{x.code}</Latin>
                      </td>
                      <td className="truncate px-2 py-2.5 font-medium">
                        {name(x)}
                        {!x.has_meals && <span className="block text-xs font-normal text-muted-foreground">{t("noMeals")}</span>}
                      </td>
                      <td className="truncate px-2 py-2.5 text-muted-foreground">{t(`goal.${x.goal}`)}</td>
                      <td className="px-2 py-2.5">
                        <DotLabel tone={GOAL_DOT[x.goal]} className="tabular-nums">
                          {t("kcal", { n: fmt(x.kcal) })}
                        </DotLabel>
                      </td>
                      <td className="px-2 py-2.5 tabular-nums">{t("grams", { n: x.protein_g })}</td>
                      <td className="px-2 py-2.5 tabular-nums">{x.patients}</td>
                      <td className="px-2 py-2.5 pe-4">{active(x)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/fp:hidden">
              {rows.map((x) => (
                <li key={x.code} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm font-medium", !x.active && "text-muted-foreground")}>{name(x)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>
                        {[t(`goal.${x.goal}`), t("kcal", { n: fmt(x.kcal) }), t("grams", { n: x.protein_g }), t("patientsN", { n: x.patients })].join(" · ")} · <Latin>{x.code}</Latin>
                      </bdi>
                    </span>
                    {!x.has_meals && <span className="text-xs text-muted-foreground">{t("noMeals")}</span>}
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
      {adding && <AddFoodPlanLive code={meta?.next_code ?? ""} onOpenChange={setAdding} onSaved={reload} />}
    </PhysioFrame>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { DIETITIAN } from "./data"
import { AddFoodPlanDialog, GOALS } from "./dialogs/add-food-plan"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF } from "./href"
import { DotLabel, Latin } from "./parts"
import { ptCan } from "./roles"
import { setTemplateActive, useTemplates } from "./store"
import { usePtText } from "./text"
import type { FoodGoal, FoodPlanTemplate } from "./types"

type Filter = "all" | FoodGoal
const FILTERS: Filter[] = ["all", ...GOALS]
const PAGE = 10
const GOAL_DOT: Record<FoodGoal, string> = { weight: "violet", muscle: "violet", bone: "amber", diabetes: "amber", other: "amber" }
const fmt = (n: number) => n.toLocaleString("en-US")

/**
 * Physiotherapy · Food plans: the dietitian's templates — code, food plan, goal, calories, protein, patients on it and an
 * Active switch (inactive templates can't be assigned). Search by name or code, goal filter, Add food plan. Export.
 */
export function FoodPlans() {
  const t = useTranslations("physiotherapy.foodplans")
  const tn = useTranslations("shell.nav")
  const { ar, staffName } = usePtText()
  const list = useTemplates()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [shown, setShown] = React.useState(PAGE)
  const [adding, setAdding] = React.useState(false)
  const q = query.trim().toLowerCase()
  const rows = list.filter((x) => (filter === "all" || x.goal === filter) && (!q || [x.code, x.nameEn].some((v) => v.toLowerCase().includes(q)) || x.nameAr.includes(query.trim())))
  const patients = list.reduce((s, x) => s + x.patients, 0)
  const name = (x: FoodPlanTemplate) => (ar ? x.nameAr : x.nameEn)

  const exportList = () => {
    const file = `physiotherapy-food-plans-${stamp()}.xlsx`
    const head = (["code", "plan", "goal", "kcal", "protein", "patients", "active"] as const).map((k) => t(`col.${k}`))
    const body = list.map((x) => [x.code, name(x), t(`goal.${x.goal}`), String(x.kcal), String(x.proteinG), String(x.patients), x.active ? t("yes") : t("no")])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: file })
  }
  const toggle = (x: FoodPlanTemplate, v: boolean) => {
    setTemplateActive(x.code, v)
    toast.success(t(v ? "on" : "off", { name: name(x) }), { description: t(v ? "onText" : "offText") })
  }

  return (
    <PhysioFrame
      actions={
        ptCan("export") && (
          <Button variant="outline" onClick={exportList} data-flow="py-fp-export">
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      <section aria-labelledby="pt-fp" data-tour="list" className="@container/fp flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/fp:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="pt-fp" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("text", { n: list.length, patients, name: staffName(DIETITIAN.key) })}</p>
          </div>
          {ptCan("library") && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-flow="py-fp-add">
              <Icon name="add" size={20} />
              {t("add")}
            </Button>
          )}
        </header>
        <div className="flex flex-col gap-2 @4xl/fp:flex-row @4xl/fp:items-center">
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/fp:w-75" />
          <div className="-mx-1 overflow-x-auto px-1 @4xl/fp:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="w-max *:h-6" options={FILTERS.map((f) => ({ value: f, label: f === "all" ? t("all") : t(`goal.${f}`) }))} />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon="health" title={t("empty")} description={t("emptyText")} className="py-12" />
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
                  {rows.slice(0, shown).map((x) => (
                    <tr key={x.code} className={cn("border-t", !x.active && "text-muted-foreground")}>
                      <td className="px-2 py-2.5 ps-4 text-muted-foreground">
                        <Latin>{x.code}</Latin>
                      </td>
                      <td className="truncate px-2 py-2.5 font-medium">{name(x)}</td>
                      <td className="truncate px-2 py-2.5 text-muted-foreground">{t(`goal.${x.goal}`)}</td>
                      <td className="px-2 py-2.5">
                        <DotLabel tone={GOAL_DOT[x.goal]} className="tabular-nums">
                          {t("kcal", { n: fmt(x.kcal) })}
                        </DotLabel>
                      </td>
                      <td className="px-2 py-2.5 tabular-nums">{t("grams", { n: x.proteinG })}</td>
                      <td className="px-2 py-2.5 tabular-nums">{x.patients}</td>
                      <td className="px-2 py-2.5 pe-4">
                        <Switch checked={x.active} onCheckedChange={(v) => toggle(x, v)} disabled={!ptCan("library")} aria-label={t("activeFor", { name: name(x) })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/fp:hidden">
              {rows.slice(0, shown).map((x) => (
                <li key={x.code} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm font-medium", !x.active && "text-muted-foreground")}>{name(x)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>
                        {[t(`goal.${x.goal}`), t("kcal", { n: fmt(x.kcal) }), t("grams", { n: x.proteinG }), t("patientsN", { n: x.patients })].join(" · ")} · <Latin>{x.code}</Latin>
                      </bdi>
                    </span>
                  </div>
                  <Switch checked={x.active} onCheckedChange={(v) => toggle(x, v)} disabled={!ptCan("library")} aria-label={t("activeFor", { name: name(x) })} />
                </li>
              ))}
            </ul>
            {rows.length > shown && (
              <footer className="flex items-center gap-3">
                <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown, total: rows.length })}</span>
                <Button variant="outline" size="sm" onClick={() => setShown((s) => s + PAGE)}>
                  {t("showMore")}
                </Button>
              </footer>
            )}
          </>
        )}
      </section>
      {adding && <AddFoodPlanDialog onOpenChange={setAdding} />}
    </PhysioFrame>
  )
}

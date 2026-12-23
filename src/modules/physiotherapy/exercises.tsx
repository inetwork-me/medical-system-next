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
import { AREA_COUNT, LIBRARY_TOTAL } from "./data"
import { AddExerciseDialog } from "./dialogs/add-exercise"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF } from "./href"
import { DotLabel, Latin } from "./parts"
import { ptCan } from "./roles"
import { setExerciseActive, useExercises } from "./store"
import { usePtText } from "./text"
import type { Exercise } from "./types"

type Filter = "all" | "knee" | "back_neck" | "shoulder" | "balance" | "other"
const FILTERS: Filter[] = ["all", "knee", "back_neck", "shoulder", "balance", "other"]
const MAIN = ["knee", "back_neck", "shoulder", "balance"]
const inFilter = (e: Exercise, f: Filter) => f === "all" || (f === "other" ? !MAIN.includes(e.area) : e.area === f)
const PAGE = 10
/** Equipment dot: what the patient needs at home (none / small kit / gym kit / a rule). */
const EQUIP_DOT: Record<string, string> = { Wall: "violet", "Step 15 cm": "violet", "Resistance band": "bg-slate-500", "Fast 6 h": "bg-amber-200", Chair: "bg-green-500" }

/**
 * Physiotherapy · Exercise library: code, exercise, area, equipment, dose, level and an Active switch (inactive
 * exercises can't be prescribed). Search by name or code, area filter (Knee · Back & neck · Shoulder · Balance · Other
 * areas), Add exercise (2 steps). Actions: Export.
 */
export function Exercises() {
  const t = useTranslations("physiotherapy.exercises")
  const ta = useTranslations("physiotherapy.area")
  const tn = useTranslations("shell.nav")
  const { b, ar } = usePtText()
  const list = useExercises()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [shown, setShown] = React.useState(PAGE)
  const [adding, setAdding] = React.useState(false)
  const q = query.trim().toLowerCase()
  const rows = list.filter((e) => inFilter(e, filter) && (!q || [e.code, e.nameEn].some((v) => v.toLowerCase().includes(q)) || e.nameAr.includes(query.trim())))
  const all = Math.max(LIBRARY_TOTAL, list.length)
  const total = q || filter !== "all" ? rows.length : all
  const name = (e: Exercise) => (ar ? e.nameAr : e.nameEn)
  const equip = (e: Exercise) => (e.equipment.length ? e.equipment.map(b).join(t("sep")) : t("none"))
  const dot = (e: Exercise) => EQUIP_DOT[e.equipment[0]?.en ?? ""] ?? "amber"

  const exportList = () => {
    const file = `physiotherapy-exercises-${stamp()}.xlsx`
    const head = (["code", "exercise", "area", "equipment", "dose", "level", "active"] as const).map((k) => t(`col.${k}`))
    const body = list.map((e) => [e.code, name(e), ta(e.area), equip(e), b(e.defaultDose.text), t(`level.${e.level}`), e.active ? t("yes") : t("no")])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: file })
  }
  const toggle = (e: Exercise, v: boolean) => {
    setExerciseActive(e.code, v)
    toast.success(t(v ? "on" : "off", { name: name(e) }), { description: t(v ? "onText" : "offText") })
  }

  return (
    <PhysioFrame
      actions={
        ptCan("export") && (
          <Button variant="outline" onClick={exportList} data-flow="py-ex-export">
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("pageTitle")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      <section aria-labelledby="pt-ex" data-tour="list" className="@container/ex flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ex:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="pt-ex" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("text", { n: all, areas: AREA_COUNT })}</p>
          </div>
          {ptCan("library") && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-flow="py-ex-add">
              <Icon name="add" size={20} />
              {t("add")}
            </Button>
          )}
        </header>
        <div className="flex flex-col gap-2 @4xl/ex:flex-row @4xl/ex:items-center">
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/ex:w-75" data-flow="py-ex-search" />
          <div className="-mx-1 overflow-x-auto px-1 @4xl/ex:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="w-max *:h-6" options={FILTERS.map((f) => ({ value: f, label: f === "all" ? t("all") : f === "other" ? t("other") : ta(f) }))} />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon="activity" title={t("empty")} description={t("emptyText")} className="py-12" />
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border @4xl/ex:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[88px]" />
                  <col />
                  <col className="w-[130px]" />
                  <col className="w-[150px]" />
                  <col className="w-[150px]" />
                  <col className="w-[84px]" />
                  <col className="w-[72px]" />
                </colgroup>
                <thead className="bg-muted">
                  <tr>
                    {(["code", "exercise", "area", "equipment", "dose", "level", "active"] as const).map((k) => (
                      <th key={k} className="h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4">
                        {t(`col.${k}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, shown).map((e) => (
                    <tr key={e.code} className={cn("border-t", !e.active && "text-muted-foreground")}>
                      <td className="px-2 py-2.5 ps-4 text-muted-foreground">
                        <Latin>{e.code}</Latin>
                      </td>
                      <td className="truncate px-2 py-2.5 font-medium">{name(e)}</td>
                      <td className="truncate px-2 py-2.5 text-muted-foreground">{ta(e.area)}</td>
                      <td className="px-2 py-2.5">
                        <DotLabel tone={dot(e)} className="max-w-full truncate">
                          {equip(e)}
                        </DotLabel>
                      </td>
                      <td className="truncate px-2 py-2.5 tabular-nums">
                        <bdi>{b(e.defaultDose.text)}</bdi>
                      </td>
                      <td className="px-2 py-2.5">{t(`level.${e.level}`)}</td>
                      <td className="px-2 py-2.5 pe-4">
                        <Switch checked={e.active} onCheckedChange={(v) => toggle(e, v)} disabled={!ptCan("library")} aria-label={t("activeFor", { name: name(e) })} data-flow="py-ex-active" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/ex:hidden">
              {rows.slice(0, shown).map((e) => (
                <li key={e.code} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm font-medium", !e.active && "text-muted-foreground")}>{name(e)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>
                        {[ta(e.area), b(e.defaultDose.text), t(`level.${e.level}`)].join(" · ")} · <Latin>{e.code}</Latin>
                      </bdi>
                    </span>
                  </div>
                  <Switch checked={e.active} onCheckedChange={(v) => toggle(e, v)} disabled={!ptCan("library")} aria-label={t("activeFor", { name: name(e) })} data-flow="py-ex-active" />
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
      {adding && <AddExerciseDialog onOpenChange={setAdding} />}
    </PhysioFrame>
  )
}

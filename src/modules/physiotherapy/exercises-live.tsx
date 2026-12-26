"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { exportPhysioExercises, listPhysioExercises, setPhysioExerciseActive, type ApiPhysioAreaFilter, type ApiPhysioEquipment, type ApiPhysioExercise } from "@/lib/api"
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

/** The Add exercise dialog, loaded when the button is pressed. */
const AddExerciseLive = dynamic(() => import("./dialogs/add-exercise-live").then((m) => m.AddExerciseLive), { ssr: false })

const FILTERS: ("all" | ApiPhysioAreaFilter)[] = ["all", "knee", "back_neck", "shoulder", "balance", "other"]
const EQUIPMENT = { mat: "mat", ankle_weight: "ankleWeight", band: "band", ball: "ball" } as const satisfies Record<ApiPhysioEquipment, string>
const load = (search: string, area: ApiPhysioAreaFilter | null, page: number, signal: AbortSignal) => listPhysioExercises({ search, area }, page, signal)

/**
 * Exercise library on the API: search, area filter and paging run on the server, 10 rows at a time. The Active switch is saved before it moves; who
 * may not change the library reads "Yes" or "No" in its place.
 */
export function ExercisesLive() {
  const t = useTranslations("physiotherapy.exercises")
  const tl = useTranslations("physiotherapy.exercises.live")
  const te = useTranslations("physiotherapy.addEx.equip")
  const ta = useTranslations("physiotherapy.area")
  const tn = useTranslations("shell.nav")
  const tc = useTranslations("common.actions")
  const ar = useLocale() === "ar"
  const canEdit = holdsPermission("physiotherapy.library.edit")
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<"all" | ApiPhysioAreaFilter>("all")
  const [adding, setAdding] = React.useState(false)
  const [saving, setSaving] = React.useState<string[]>([])
  const [exporting, setExporting] = React.useState(false)
  const search = query.trim()
  const area = filter === "all" ? null : filter
  const { rows, meta, phase, more, moreFailed, showMore, replace, reload } = useLibrary(load, search, area)

  const name = (e: ApiPhysioExercise) => (ar ? e.name_ar : e.name_en)
  const equip = (e: ApiPhysioExercise) => (e.equipment.length ? e.equipment.map((k) => te(EQUIPMENT[k])).join(t("sep")) : t("none"))
  const dose = (e: ApiPhysioExercise) => `${e.sets} × ${e.reps}`

  const exportList = async () => {
    setExporting(true)
    try {
      const file = `physiotherapy-exercises-${stamp()}.xlsx`
      saveBlob(await exportPhysioExercises({ search, area }, ar ? "ar" : "en"), file)
      toast.success(t("exported"), { description: file })
    } catch {
      toast.error(tl("exportFailed"), { description: tl("exportFailedText"), retry: () => void exportList() })
    }
    setExporting(false)
  }
  const toggle = async (e: ApiPhysioExercise, on: boolean) => {
    setSaving((s) => [...s, e.code])
    try {
      replace((await setPhysioExerciseActive(e.code, on)).data)
      toast.success(t(on ? "on" : "off", { name: name(e) }), { description: t(on ? "onText" : "offText") })
    } catch {
      toast.error(tl("switchFailed", { name: name(e) }), { description: tl("switchFailedText"), retry: () => void toggle(e, on) })
    }
    setSaving((s) => s.filter((c) => c !== e.code))
  }
  const active = (e: ApiPhysioExercise) =>
    canEdit ? (
      <Switch checked={e.active} onCheckedChange={(v) => void toggle(e, v)} disabled={saving.includes(e.code)} aria-label={t("activeFor", { name: name(e) })} />
    ) : (
      <span className="text-sm">{t(e.active ? "yes" : "no")}</span>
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
      <PageTitle title={t("pageTitle")} crumbs={[{ label: tn("physiotherapy"), href: moduleHome(moduleById("physiotherapy")) }]} />
      <section aria-labelledby="pt-ex" data-tour="list" className="@container/ex flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ex:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="pt-ex" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            {meta ? (
              <p className="text-xs text-muted-foreground">{meta.counts.all_have_video ? t("text", { n: meta.counts.exercises, areas: meta.counts.areas }) : tl("text", { n: meta.counts.exercises, areas: meta.counts.areas })}</p>
            ) : (
              phase === "loading" && <Skeleton className="h-4 w-40" />
            )}
          </div>
          {canEdit && addButton}
        </header>
        <div className="flex flex-col gap-2 @4xl/ex:flex-row @4xl/ex:items-center">
          <Input type="search" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/ex:w-75" />
          <div className="-mx-1 overflow-x-auto px-1 @4xl/ex:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="w-max *:h-6" options={FILTERS.map((f) => ({ value: f, label: f === "all" ? t("all") : f === "other" ? t("other") : ta(f) }))} />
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
          meta?.counts.exercises === 0 ? (
            <EmptyState icon="activity" title={t("emptyAll")} className="py-12" actions={canEdit ? addButton : undefined} />
          ) : (
            <EmptyState
              icon="activity"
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
                  {rows.map((e) => (
                    <tr key={e.code} className={cn("border-t", !e.active && "text-muted-foreground")}>
                      <td className="px-2 py-2.5 ps-4 text-muted-foreground">
                        <Latin>{e.code}</Latin>
                      </td>
                      <td className="truncate px-2 py-2.5 font-medium">{name(e)}</td>
                      <td className="truncate px-2 py-2.5 text-muted-foreground">{ta(e.area)}</td>
                      <td className="px-2 py-2.5">
                        <DotLabel tone={e.equipment[0] === "band" ? "bg-slate-500" : "amber"} className="max-w-full truncate">
                          {equip(e)}
                        </DotLabel>
                      </td>
                      <td className="truncate px-2 py-2.5 tabular-nums">
                        <bdi>{dose(e)}</bdi>
                      </td>
                      <td className="px-2 py-2.5">{t(`level.${e.level}`)}</td>
                      <td className="px-2 py-2.5 pe-4">{active(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/ex:hidden">
              {rows.map((e) => (
                <li key={e.code} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm font-medium", !e.active && "text-muted-foreground")}>{name(e)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>
                        {[ta(e.area), dose(e), t(`level.${e.level}`)].join(" · ")} · <Latin>{e.code}</Latin>
                      </bdi>
                    </span>
                  </div>
                  {active(e)}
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
      {adding && <AddExerciseLive onOpenChange={setAdding} onSaved={reload} />}
    </PhysioFrame>
  )
}

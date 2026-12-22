/*
 * The pure parts of the report builder on the real session (REP-08): what the catalog lets each step offer, what a change of source or
 * measure keeps, and the definition the API takes. No React, so the unit tests run them as they are.
 */
import type { ApiBuilderSource, ApiReportDefinition } from "../../lib/api/reports-builder.ts"
import type { BuilderCfg, GroupBy } from "./builder-data.ts"
import { liveDefaults, liveFilters } from "./operations-range.ts"

/** An option of a step; one that has no data yet stays visible, switched off. */
export type Offer<T extends string> = { id: T; available: boolean }

const sourceOf = (catalog: ApiBuilderSource[], id: string) => catalog.find((s) => s.id === id)

export function measuresOf(catalog: ApiBuilderSource[], source: string): Offer<BuilderCfg["measure"]>[] {
  return (sourceOf(catalog, source)?.measures ?? []).map((m) => ({ id: m.id as BuilderCfg["measure"], available: m.available }))
}

/** Every grouping of the source as drawn; the ones the chosen measure cannot run with are switched off. */
export function groupingsOf(catalog: ApiBuilderSource[], source: string, measure: string): Offer<GroupBy>[] {
  const s = sourceOf(catalog, source)
  const runs = s?.measures.find((m) => m.id === measure)?.groups ?? []
  return (s?.groups ?? []).map((g) => ({ id: g as GroupBy, available: runs.includes(g) }))
}

const runnable = (catalog: ApiBuilderSource[], source: string, measure: string) =>
  groupingsOf(catalog, source, measure)
    .filter((g) => g.available)
    .map((g) => g.id)

/** Whether the API can run these settings today (an older report may use a source that is not connected yet). */
export function canRun(catalog: ApiBuilderSource[], c: Pick<BuilderCfg, "source" | "measure" | "groupBy" | "thenBy">): boolean {
  const groups = runnable(catalog, c.source, c.measure)
  return groups.includes(c.groupBy) && (c.thenBy === "none" || groups.includes(c.thenBy))
}

/** Another measure keeps the groupings it can run with; the others fall back to the first one, and to no Then by. */
export function withMeasure(catalog: ApiBuilderSource[], c: BuilderCfg, measure: BuilderCfg["measure"]): BuilderCfg {
  const groups = runnable(catalog, c.source, measure)
  const groupBy = groups.includes(c.groupBy) || groups.length === 0 ? c.groupBy : groups[0]
  const thenBy = c.thenBy !== "none" && c.thenBy !== groupBy && groups.includes(c.thenBy) ? c.thenBy : "none"
  return { ...c, measure, groupBy, thenBy }
}

/** Another source keeps what still fits and picks the first measure and grouping that run. */
export function withLiveSource(catalog: ApiBuilderSource[], c: BuilderCfg, source: BuilderCfg["source"]): BuilderCfg {
  const measures = measuresOf(catalog, source)
    .filter((m) => m.available)
    .map((m) => m.id)
  const measure = measures.includes(c.measure) ? c.measure : (measures[0] ?? c.measure)
  return withMeasure(catalog, { ...c, source, status: sourceOf(catalog, source)?.status ? c.status : false }, measure)
}

/** The builder's opening settings: no-show rate by clinic, this month so far, in the user's own branch. */
export function newLiveReport(): BuilderCfg {
  return { source: "appointments", measure: "noShowRate", groupBy: "clinic", thenBy: "none", filters: liveDefaults(), dated: true, status: true, chart: "bars" }
}

/** The body of a preview and of a save. A preset range (this month) is sent on today's dates. */
export function definitionOf(c: BuilderCfg): ApiReportDefinition {
  const f = liveFilters(c.filters)
  return {
    source: c.source,
    measure: c.measure,
    group_by: c.groupBy,
    then_by: c.thenBy === "none" ? null : c.thenBy,
    chart: c.chart,
    dated: c.dated,
    status: c.status,
    filters: { period: f.period, from: f.from, to: f.to, compare: f.compare, branch: f.branch, clinic: f.clinic, doctor: f.doctor, payer: f.payer },
  }
}

export function cfgOfDefinition(d: ApiReportDefinition): BuilderCfg {
  return {
    source: d.source as BuilderCfg["source"],
    measure: d.measure as BuilderCfg["measure"],
    groupBy: d.group_by as GroupBy,
    thenBy: (d.then_by as GroupBy | null) ?? "none",
    filters: d.filters,
    dated: d.dated,
    status: d.status,
    chart: d.chart,
  }
}

/** The part of a definition that changes the figures: another chart type draws the same preview without asking again. */
export function previewKey(d: ApiReportDefinition): string {
  const f = d.filters
  return JSON.stringify([d.source, d.measure, d.group_by, d.then_by, d.dated, d.status, f.period, f.from, f.to, f.compare, f.branch, f.clinic, f.doctor, f.payer])
}

export function sameDefinition(a: BuilderCfg, z: BuilderCfg): boolean {
  return a.chart === z.chart && previewKey(definitionOf(a)) === previewKey(definitionOf(z))
}

"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  enterStockCount,
  finishStockCount,
  getStockCountOptions,
  startStockCount,
  type ApiStockCount,
  type ApiStockCountBranch,
  type ApiStockCountLine,
  type ApiStockCountPage,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useHalalas, useItemProblem, usePeopleNames } from "./count-text"
import { CheckRow } from "./form-parts"
import { KvRows, Note, num } from "./parts"

/* The dialogs of the Counts page on the API. A failed save keeps the dialog open with everything typed. */

type DialogProps = { onOpenChange: (open: boolean) => void }

/** A text that tells of something not running yet, with "Not available yet" under it. */
function NotYet({ children }: { children: React.ReactNode }) {
  const tv = useTranslations("common.availability")
  return (
    <span>
      {children}
      <span className="block text-xs">{tv("notAvailable")}</span>
    </span>
  )
}

function useDialogActions({ onOpenChange, saving, save, label, flow, disabled }: DialogProps & { saving: boolean; save: () => void; label: string; flow?: string; disabled?: boolean }) {
  const ta = useTranslations("stock.actions")
  return {
    onOpenChange: (o: boolean) => !saving && onOpenChange(o),
    secondary: (
      <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
        {ta("cancel")}
      </Button>
    ),
    primary: (
      <Button onClick={save} disabled={saving || disabled} data-flow={flow}>
        {label}
      </Button>
    ),
  }
}

/** Start a stock count. The branches, their areas and the people who can count come with one read when the dialog opens. */
export function StartCountLive({ onOpenChange, onStarted }: DialogProps & { onStarted: (page: ApiStockCountPage) => void }) {
  const t = useTranslations("stock.dialog.count")
  const tl = useTranslations("stock.count.live")
  const tt = useTranslations("stock.toast")
  const ar = useLocale() === "ar"
  const { name, names } = usePeopleNames()
  const [branches, setBranches] = React.useState<ApiStockCountBranch[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const [branchId, setBranchId] = React.useState<number | null>(null)
  const [areaId, setAreaId] = React.useState<number | null>(null)
  const [counters, setCounters] = React.useState<number[]>([])
  const [blind, setBlind] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  /** The branch the API said has a count: someone started one after this dialog opened. */
  const [taken, setTaken] = React.useState<number | null>(null)
  const [problem, setProblem] = React.useState<"empty" | "failed" | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getStockCountOptions(ctl.signal).then(
      ({ data }) => {
        if (ctl.signal.aborted) return
        const first = data.branches.find((b) => b.id === data.session_branch_id) ?? data.branches[0]
        setBranches(data.branches)
        setBranchId(first?.id ?? null)
        setAreaId(first?.areas[0]?.id ?? null)
      },
      () => !ctl.signal.aborted && setFailed(true)
    )
    return () => ctl.abort()
  }, [tick])

  const label = (x: { name_en: string; name_ar: string }) => (ar ? x.name_ar : x.name_en)
  const br = branches?.find((b) => b.id === branchId)
  const errBranch = br && (br.has_open_count || taken === br.id) ? t("errRunning", { branch: label(br) }) : undefined
  const errCounters = counters.length ? undefined : t("errCounters")

  const pickBranch = (id: number) => {
    setBranchId(id)
    setAreaId(branches?.find((b) => b.id === id)?.areas[0]?.id ?? null)
    setCounters([])
    setProblem(null)
  }
  const save = () => {
    setTried(true)
    setProblem(null)
    if (!br || errBranch || errCounters || saving) return
    setSaving(true)
    startStockCount({ branch_id: br.id, area_id: areaId, counters, blind }).then(
      (page) => {
        onStarted(page)
        toast.success(tt("countStarted"), { description: <NotYet>{tt("countStartedText", { names: names(br.people.filter((p) => counters.includes(p.id))) })}</NotYet> })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.code === "count_running") return setTaken(br.id)
        setProblem(e instanceof ApiError && e.code === "count_empty" ? "empty" : "failed")
      }
    )
  }
  const actions = useDialogActions({ onOpenChange, saving, save, label: t("start"), disabled: !br })

  return (
    <ResponsiveDialog open icon="clipboard-tick" title={t("title")} description={t("sub")} width="sm:max-w-140" {...actions}>
      {failed ? (
        <div className="flex flex-col items-start gap-3">
          <Note tone="destructive">{tl("errorText")}</Note>
          <Button
            variant="outline"
            onClick={() => {
              setFailed(false)
              setTick((n) => n + 1)
            }}
          >
            {tl("retry")}
          </Button>
        </div>
      ) : !branches ? (
        <div aria-hidden className="flex flex-col gap-3">
          <Skeleton className="h-14" />
          <Skeleton className="h-20" />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("branch")} required error={tried ? errBranch : undefined}>
              {(c) => (
                <Select value={branchId === null ? "" : String(branchId)} onValueChange={(v) => pickBranch(Number(v))}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {label(b)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("area")} required>
              {(c) => (
                <Select value={areaId === null ? "all" : String(areaId)} onValueChange={(v) => setAreaId(v === "all" ? null : Number(v))}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {br?.areas.length ? (
                      br.areas.map((a) => (
                        <SelectItem key={a.id} value={String(a.id)}>
                          {label(a)}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="all">{tl("allProducts")}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <Field label={t("counters")} error={tried ? errCounters : undefined}>
            {() => (
              <div className="flex max-h-48 flex-wrap gap-x-5 gap-y-2.5 overflow-y-auto rounded-[10px] border p-3">
                {br?.people.map((p) => (
                  <CheckRow key={p.id} checked={counters.includes(p.id)} onChange={(v) => setCounters((xs) => (v ? [...xs, p.id] : xs.filter((x) => x !== p.id)))}>
                    {name(p)}
                  </CheckRow>
                ))}
                {!br?.people.length && <span className="text-sm text-muted-foreground">{tl("noPeople")}</span>}
              </div>
            )}
          </Field>
          <CheckRow checked={blind} onChange={setBlind}>
            {t("blind")}
          </CheckRow>
          <Note>{t("note")}</Note>
          {problem && <Note tone="destructive">{tl(problem === "empty" ? "empty" : "saveFailed")}</Note>}
        </>
      )}
    </ResponsiveDialog>
  )
}

/**
 * Finish the count. Above the limit the stock waits for approval; without the update the count only closes. The limit looks at short plus extra without sign,
 * the line above it shows the net value as the design does.
 */
export function FinishCountLive({ c, onOpenChange, onDone, onStale }: DialogProps & { c: ApiStockCount; onDone: (page: ApiStockCountPage) => void; onStale: () => void }) {
  const t = useTranslations("stock.dialog.finish")
  const tl = useTranslations("stock.count.live")
  const tt = useTranslations("stock.toast")
  const ar = useLocale() === "ar"
  const money = useHalalas()
  const itemProblem = useItemProblem()
  const [update, setUpdate] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const { items, net_halalas: net, sum_halalas: sum } = c.differences ?? { items: 0, net_halalas: 0, sum_halalas: 0 }
  const left = c.total - c.counted
  const approval = update && sum > c.limit_halalas

  const save = () => {
    if (saving) return
    setSaving(true)
    setProblem(null)
    finishStockCount(c.id, update).then(
      (page) => {
        onDone(page)
        if (page.status === "awaiting_approval") toast.success(tt("countApproval"), { description: tt("countApprovalText") })
        else if (page.status === "finished") toast.success(tt("countFinished"), { description: tt(update ? "countFinishedText" : "countFinishedNoUpdate", { n: items }) })
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        const refused = e instanceof ApiError && e.code.startsWith("count_")
        setProblem((e instanceof ApiError && itemProblem(e.code, e.product)) || tl(refused ? "changed" : "saveFailed"))
        if (refused) onStale()
      }
    )
  }
  const actions = useDialogActions({ onOpenChange, saving, save, label: update ? t("confirm") : t("confirmOnly"), flow: "st-finish-confirm" })
  const diffText = items === 0 ? t("diffsNone") : t(net <= 0 ? "diffsN" : "diffsExtra", { n: num(items), value: money(net) })

  return (
    <ResponsiveDialog
      open
      icon="clipboard-tick"
      title={t("title", { branch: ar ? c.branch.name_ar : c.branch.name_en })}
      description={c.area ? (ar ? c.area.name_ar : c.area.name_en) : tl("allProducts")}
      width="sm:max-w-140"
      {...actions}
    >
      <KvRows
        boxed
        flow="st-finish-summary"
        rows={[
          [t("counted"), t("countedN", { counted: num(c.counted), total: num(c.total) })],
          [t("diffs"), diffText],
        ]}
      />
      <div data-flow="st-finish-update">
        <CheckRow checked={update} onChange={setUpdate}>
          {t("update")}
        </CheckRow>
      </div>
      {left > 0 && <Note tone="warning">{t("notAll", { n: num(left) })}</Note>}
      {approval ? (
        <Note tone="warning">{t("approval", { amount: money(c.limit_halalas) })}</Note>
      ) : (
        <Note>
          <NotYet>{t("note")}</NotYet>
        </Note>
      )}
      {problem && <Note tone="destructive">{problem}</Note>}
    </ResponsiveDialog>
  )
}

/** "0", "12" to a whole number; NaN for anything else, also for an empty field. */
const parseCount = (s: string) => (/^\d{1,7}$/.test(s.trim()) ? Number(s.trim()) : NaN)

/** Enter the counted and the damaged number of one item. On a phone this is a sheet at the bottom, with the fields and Save in reach of one hand. */
export function EnterCountLive({
  countId,
  line,
  onOpenChange,
  onSaved,
  onStale,
}: DialogProps & { countId: number; line: ApiStockCountLine; onSaved: (line: ApiStockCountLine, count: ApiStockCount) => void; onStale: () => void }) {
  const t = useTranslations("stock.count")
  const tl = useTranslations("stock.count.live")
  const ta = useTranslations("stock.actions")
  const ar = useLocale() === "ar"
  const [counted, setCounted] = React.useState(line.counted === null || line.recount ? "" : String(line.counted))
  const [damaged, setDamaged] = React.useState(line.damaged === null || line.recount ? "0" : String(line.damaged))
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<"changed" | "saveFailed" | null>(null)
  const n = parseCount(counted)
  const bad = parseCount(damaged)

  const save = () => {
    setTried(true)
    setProblem(null)
    if (Number.isNaN(n) || Number.isNaN(bad) || saving) return
    setSaving(true)
    enterStockCount(countId, line.id, n, bad).then(
      ({ data }) => {
        onSaved(data.line, data.count)
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        const refused = e instanceof ApiError && e.code.startsWith("count_")
        setProblem(refused ? "changed" : "saveFailed")
        if (refused) onStale()
      }
    )
  }
  const actions = useDialogActions({ onOpenChange, saving, save, label: ta("save") })
  const onKeyDown = (e: React.KeyboardEvent) => e.key === "Enter" && save()

  return (
    <ResponsiveDialog open icon="clipboard-tick" title={t("enter")} description={ar ? line.name_ar : line.name_en} width="sm:max-w-140" {...actions}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("col.counted")} required error={tried && Number.isNaN(n) ? tl("errNumber") : undefined}>
          <Input autoFocus inputMode="numeric" dir="ltr" maxLength={7} value={counted} onChange={(e) => setCounted(e.target.value)} onKeyDown={onKeyDown} />
        </Field>
        <Field label={t("damagedLabel")} error={tried && Number.isNaN(bad) ? tl("errNumber") : undefined}>
          <Input inputMode="numeric" dir="ltr" maxLength={7} value={damaged} onChange={(e) => setDamaged(e.target.value)} onKeyDown={onKeyDown} />
        </Field>
      </div>
      {problem && <Note tone="destructive">{tl(problem)}</Note>}
    </ResponsiveDialog>
  )
}

"use client"

import { patientHref } from "@/modules/patients/href"
import * as React from "react"
import { useTranslations } from "next-intl"
import { toast } from "@/components/ds/toast"

import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import type { Bi } from "@/lib/mock/bi"
import { bareMrn } from "@/lib/mrn"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { MobileActionBar, PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { ButtonGroup } from "@/components/ds/button-group"
import { Button } from "@/components/ui/button"
import { TODAY, type Tag } from "../data"
import { CORE_REQUIRED, optionLabel, toLocal, type EditForm } from "../edit/form"
import { useText } from "../profile/use-patient"

/**
 * Patients · Merge patients (1440 / 768 / 390) + Merge confirmation + "Files merged" toast (Undo).
 * ?a = main file (kept), ?b = file closed into it. For each field the user picks which value stays;
 * matching values are shown as "Same"; visits, invoices and files from both files are always kept.
 *  · xl  compare (fill) · After merge + note (280)        · md  After merge on top, compare below
 *  · <md top bar (close · "Merge files"), compact rows, After merge, fixed "Merge files" bar
 */

export type RowKey = "name" | "mobile" | "nationalId" | "birth" | "address" | "insurance" | "guardian"
export const PICK_ROWS: RowKey[] = ["name", "mobile", "nationalId", "birth", "address", "insurance", "guardian"]

/** One of the two files as the page needs it. `invoices` and `files` are null while Billing and the documents are not built ("Not available yet"). */
export type Side = { id: string; mrn: string; name: Bi; age: number; visits: number; tags: Tag[]; banned: boolean; archived: boolean }
export type Facts = { patient: Side; form: EditForm; invoices: number | null; files: number | null }

export type Pick = "keep" | "drop"
/** What the confirmed merge hands to its source: the value chosen on each row that differs, the merged file and the totals shown. */
export type CommitArgs = {
  picks: Partial<Record<RowKey, Pick>>
  merged: EditForm
  after: { visits: number; invoices: number | null; files: number | null }
  missing: number
  acknowledged: boolean
}
export type Committed = { undo: () => Promise<boolean> }
/** Runs the merge; null = it failed and both files are unchanged. */
export type Commit = (args: CommitArgs) => Promise<Committed | null>

/** Fields carried over from the closed file when its value is chosen (the sample build). */
export const ROW_FIELDS: Record<RowKey, (keyof EditForm)[]> = {
  name: ["nameEn", "nameAr"],
  mobile: ["mobile", "whatsapp", "sameWhatsapp"],
  nationalId: ["idType", "idNumber"],
  birth: ["birthDate"],
  address: ["city", "district", "street", "postal"],
  insurance: ["insurer", "insuranceClass", "policy", "expiry", "selfPay"],
  guardian: ["guardianName", "guardianRelation", "guardianMobile", "guardianId"],
}

const groupId = (v: string) => {
  const d = v.replace(/\s/g, "")
  return /^\d{10}$/.test(d) ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : v
}

/** Invalid pair: a file is missing or both are the same. */
export function EmptyPair({ same }: { same: boolean }) {
  const t = useTranslations("patients.merge")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="people"
          title={same ? t("sameFile") : t("missing.title")}
          description={t("missing.text")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href="/patients?chip=duplicate">{t("missing.action")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

/** Loading: the compare table as skeleton rows. */
export function MergeSkeleton() {
  return (
    <PageContainer>
      <div aria-busy className="grid items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
          <Skeleton className="h-6 w-64" />
          <div className="grid grid-cols-[150px_1fr_1fr] gap-3">
            <span />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="grid grid-cols-[150px_1fr_1fr] items-center gap-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    </PageContainer>
  )
}

export function MergeView({ keep, drop, commit, live = false }: { keep: Facts; drop: Facts; commit: Commit; live?: boolean }) {
  const t = useTranslations("patients.merge")
  const ta = useTranslations("common.availability")
  const { b, n } = useText()
  const dates = useDates()
  const router = useRouter()
  const [confirm, setConfirm] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const minor = keep.patient.age < 18 || drop.patient.age < 18

  /** Display value of a row for one file (null = empty). */
  const show = (f: Facts, k: RowKey): string | null => {
    const x = f.form
    switch (k) {
      case "name":
        return b({ en: x.nameEn, ar: x.nameAr }) || null
      case "mobile":
        return toLocal(x.mobile)
      case "nationalId":
        return x.idNumber ? groupId(x.idNumber) : null
      case "birth":
        return x.birthDate ? dates.short(x.birthDate) : null
      case "address": {
        if (!x.street.trim()) return null
        const city = optionLabel("city", x.city)
        return [city && b(city), x.district, x.street].filter(Boolean).join(" · ")
      }
      case "insurance": {
        if (x.selfPay) return t("selfPay")
        const ins = optionLabel("insurer", x.insurer)
        // An insurer name that is not one of the known options is shown as it is stored.
        if (!ins) return x.insurer.trim() || null
        const name = b({ en: ins.en.replace(" Arabia", ""), ar: ins.ar.replace(" العربية", "") })
        if (x.expiry && x.expiry < TODAY) return t("expired", { insurer: name, year: x.expiry.slice(0, 4) })
        const cls = optionLabel("insuranceClass", x.insuranceClass)
        return [name, cls && b(cls)].filter(Boolean).join(" · ")
      }
      case "guardian":
        return x.guardianName.trim() || null
    }
  }
  /** Comparison key (both languages for names, so "Al-Dosari" vs "Aldosari" counts as different). */
  const key = (f: Facts, k: RowKey) => (k === "name" ? `${f.form.nameEn}|${f.form.nameAr}` : (show(f, k) ?? ""))
  const rows = PICK_ROWS.filter((k) => k !== "guardian" || minor)
  const same = (k: RowKey) => key(keep, k) === key(drop, k)

  const [picks, setPicks] = React.useState<Record<RowKey, Pick>>(() =>
    Object.fromEntries(PICK_ROWS.map((k) => [k, !show(keep, k) && show(drop, k) ? "drop" : "keep"])) as Record<RowKey, Pick>
  )

  // Kept file after the merge.
  const merged: EditForm = { ...keep.form }
  for (const k of rows) if (!same(k) && picks[k] === "drop") for (const f of ROW_FIELDS[k]) Object.assign(merged, { [f]: drop.form[f] })
  // The sample build counts three fields; the real session counts the ten core fields of the file (as the edit page does).
  const missing = live
    ? CORE_REQUIRED.filter((k) => String(merged[k] ?? "").trim() === "").length
    : [!merged.idNumber.trim(), !merged.street.trim(), !toLocal(merged.mobile)].filter(Boolean).length
  const completeness = Math.round(((10 - missing) / 10) * 100)
  const add = (x: number | null, y: number | null) => (x === null || y === null ? null : x + y)
  const after = {
    visits: keep.patient.visits + drop.patient.visits,
    invoices: add(keep.invoices, drop.invoices),
    files: add(keep.files, drop.files),
  }
  /** A number, or "Not available yet" where there is no source yet (D49): never a zero that looks real. */
  const count = (v: number | null) => (v === null ? ta("notAvailable") : n(v))
  const warnings = [keep.patient.banned && "banned", keep.patient.archived && "archived"].filter(Boolean) as ("banned" | "archived")[]

  const doMerge = async () => {
    setBusy(true)
    setFailed(false)
    const picked: Partial<Record<RowKey, Pick>> = {}
    for (const k of rows) if (!same(k)) picked[k] = picks[k]
    const done = await commit({ picks: picked, merged, after, missing, acknowledged: warnings.length > 0 })
    setBusy(false)
    setConfirm(false)
    if (!done) {
      setFailed(true)
      return
    }
    const vars = { drop: bareMrn(drop.patient.mrn), keep: bareMrn(keep.patient.mrn) }
    toast.success(t("toast.title"), {
      description: t("toast.text", vars),
      action: {
        label: t("toast.undo"),
        onClick: async function undo() {
          if (await done.undo()) toast.info(t("toast.undone"), { description: t("toast.undoneText", vars) })
          else toast.error(t("live.undoFailed"), { description: t("live.undoFailedText"), retry: () => void undo() })
        },
      },
    })
    router.push(patientHref(keep.patient.id))
  }

  /** "Invoices · files" of one file; one label when neither has a source yet. */
  const pair = (f: Facts) => (f.invoices === null && f.files === null ? ta("notAvailable") : `${count(f.invoices)} · ${count(f.files)}`)

  return (
    <>
      {/* Mobile top bar */}
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" aria-label={t("cancel")} asChild>
          <Link href={patientHref(keep.patient.id)}>
            <Icon name="close-circle" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      </div>

      <PageContainer className="gap-4 md:gap-6">
        <MergeTitle />
        {failed && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-sm font-medium">{t("live.mergeFailed")}</p>
              <p className="text-xs text-muted-foreground">{t("live.mergeFailedText")}</p>
            </div>
          </div>
        )}
        <div className="hidden items-center justify-end gap-3 md:flex">
          <ButtonGroup>
            <Button variant="outline" asChild>
              <Link href={patientHref(keep.patient.id)}>
                <Icon name="close-circle" size={20} />
                {t("cancel")}
              </Link>
            </Button>
            <Button data-flow="pt-merge" onClick={() => setConfirm(true)}>
              <Icon name="people" size={20} />
              {t("merge")}
            </Button>
          </ButtonGroup>
        </div>

        <div className="grid items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <section
            aria-labelledby="merge-title"
            className="@container/cmp order-2 flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:order-2 md:p-6 xl:order-1"
          >
            <header className="flex flex-col gap-1">
              <h2 id="merge-title" className="text-lg font-semibold">
                {t("choose")}
              </h2>
              <p className="text-xs text-muted-foreground">{t("chooseText")}</p>
            </header>

            {/* File heads */}
            <div data-flow="pt-merge-heads" className="grid grid-cols-2 gap-3 @min-[36rem]/cmp:grid-cols-[150px_1fr_1fr]">
              <span className="hidden @min-[36rem]/cmp:block" />
              {[
                { f: keep, tone: "success" as const, label: t("mainFile") },
                { f: drop, tone: "warning" as const, label: t("closed") },
              ].map(({ f, tone, label }) => (
                <div key={f.patient.id} className="flex min-w-0 flex-col gap-1 rounded-lg bg-muted p-3">
                  <div className="flex flex-col gap-1.5 @min-[36rem]/cmp:flex-row @min-[36rem]/cmp:items-center">
                    <bdi dir="ltr" className="flex-1 text-sm font-medium rtl:text-right">
                      MRN {bareMrn(f.patient.mrn)}
                    </bdi>
                    <StatusBadge tone={tone}>{label}</StatusBadge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {t("meta", { name: b(f.patient.name), age: t("years", { n: f.patient.age }) })}
                  </span>
                </div>
              ))}
            </div>

            {/* Rows */}
            <div data-flow="pt-merge-rows" className="flex flex-col gap-4">
              {rows.map((k) => {
                const isSame = same(k)
                const label = t(`rows.${k}`)
                return (
                  <div
                    key={k}
                    role={isSame ? undefined : "radiogroup"}
                    aria-label={isSame ? undefined : label}
                    className="grid gap-1.5 @min-[36rem]/cmp:grid-cols-[150px_1fr_1fr] @min-[36rem]/cmp:items-center @min-[36rem]/cmp:gap-3"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="flex-1 text-xs font-medium @min-[36rem]/cmp:text-muted-foreground">{label}</span>
                      {isSame && (
                        <StatusBadge tone="success" className="@min-[36rem]/cmp:hidden">
                          {t("same")}
                        </StatusBadge>
                      )}
                    </div>
                    {isSame ? (
                      <>
                        <Static value={show(keep, k)} selected />
                        <div className="hidden @min-[36rem]/cmp:block">
                          <Static value={show(drop, k)} />
                        </div>
                      </>
                    ) : (
                      <>
                        <Choice value={show(keep, k)} on={picks[k] === "keep"} onPick={() => setPicks((p) => ({ ...p, [k]: "keep" }))} />
                        <Choice value={show(drop, k)} on={picks[k] === "drop"} onPick={() => setPicks((p) => ({ ...p, [k]: "drop" }))} />
                      </>
                    )}
                  </div>
                )
              })}
              {/* Always both */}
              {(
                [
                  ["visits", n(keep.patient.visits), n(drop.patient.visits)],
                  ["invoicesFiles", pair(keep), pair(drop)],
                ] as const
              ).map(([k, va, vb]) => (
                <div key={k} className="grid gap-1.5 @min-[36rem]/cmp:grid-cols-[150px_1fr_1fr] @min-[36rem]/cmp:items-center @min-[36rem]/cmp:gap-3">
                  <span className="text-xs font-medium @min-[36rem]/cmp:text-muted-foreground">{t(`rows.${k}`)}</span>
                  <Static value={va} selected both />
                  <Static value={vb} selected both />
                </div>
              ))}
            </div>
          </section>

          <aside className="order-3 flex flex-col gap-4 md:order-1 xl:sticky xl:top-22 xl:order-2">
            <section data-flow="pt-merge-after" className="flex flex-col gap-4 rounded-xl border bg-card p-5" aria-labelledby="after-title">
              <div className="flex flex-col gap-0.5">
                <h2 id="after-title" className="text-lg font-semibold">
                  {t("after.title")}
                </h2>
                <bdi dir="ltr" className="text-xs text-muted-foreground tabular-nums rtl:text-right">
                  MRN {bareMrn(keep.patient.mrn)}
                </bdi>
              </div>
              <dl className="flex flex-col gap-4 text-xs">
                {(
                  [
                    ["visits", n(after.visits)],
                    ["invoices", count(after.invoices)],
                    ["files", count(after.files)],
                    ["completeness", `${completeness}%`],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2">
                    <dt className="flex-1 text-muted-foreground">{t(`after.${k}`)}</dt>
                    <dd
                      className={cn(
                        "text-sm font-medium tabular-nums",
                        k === "completeness" && (completeness === 100 ? "text-success" : "text-warning-soft-foreground"),
                        (k === "invoices" ? after.invoices : k === "files" ? after.files : 0) === null && "text-xs font-normal text-muted-foreground"
                      )}
                    >
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <div className="flex flex-col gap-1.5 rounded-xl bg-info-soft p-4 text-info-soft-foreground">
              <p className="text-sm font-medium">{t("note.title")}</p>
              <p className="text-xs">{t(live ? "live.noteText" : "note.text", { drop: bareMrn(drop.patient.mrn), keep: bareMrn(keep.patient.mrn), who: keep.patient.age < 18 ? "guardian" : "patient" })}</p>
            </div>
          </aside>
        </div>
      </PageContainer>

      <MobileActionBar>
        <Button data-flow="pt-merge" size="lg" onClick={() => setConfirm(true)}>
          <Icon name="people" size={20} />
          {t("merge")}
        </Button>
      </MobileActionBar>

      <ResponsiveDialog
        open={confirm}
        onOpenChange={setConfirm}
        icon="people"
        tone="warning"
        title={t("confirm.title")}
        description={t("confirm.text", { drop: bareMrn(drop.patient.mrn), keep: bareMrn(keep.patient.mrn) })}
        secondary={
          <Button variant="outline" onClick={() => setConfirm(false)} disabled={busy}>
            {t("cancel")}
          </Button>
        }
        primary={
          <Button data-flow="pt-merge-confirm" onClick={doMerge} disabled={busy}>
            <Icon name="tick-circle" size={20} />
            {t("confirm.action")}
          </Button>
        }
      >
        <dl className="overflow-hidden rounded-lg bg-muted">
          {(
            [
              [t("confirm.visits"), n(drop.patient.visits)],
              [t("confirm.invoices"), count(drop.invoices)],
              [t("confirm.files"), count(drop.files)],
              [t("confirm.kept"), <bdi key="k" dir="ltr">{`MRN ${bareMrn(keep.patient.mrn)}`}</bdi>],
            ] as [string, React.ReactNode][]
          ).map(([k, v]) => (
            <div key={k} className="flex items-center gap-2 border-b px-3 py-2.5 text-xs last:border-0">
              <dt className="flex-1 text-muted-foreground">{k}</dt>
              <dd className="font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {warnings.length > 0 && (
          <p role="alert" className="flex items-center gap-2.5 rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground">
            <Icon name="warning-2" size={18} className="shrink-0" />
            {t("live.keptWarning", { state: warnings.join("+") })}
          </p>
        )}
        <p className="flex items-center gap-2.5 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          {t(live ? "live.undoNote" : "confirm.undoNote")}
        </p>
      </ResponsiveDialog>
    </>
  )
}

export function MergeTitle() {
  const t = useTranslations("patients")
  return (
    <PageTitle
      title={t("merge.title")}
      back="/patients?chip=duplicate"
      crumbs={[
        { label: t("title"), href: "/patients" },
        { label: t("merge.crumbDup"), href: "/patients?chip=duplicate" },
      ]}
    />
  )
}

const optionBase = "flex min-h-10 w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-start text-sm"

/** Radio card for a value (design: radio dot, accent fill + primary border when chosen). */
function Choice({ value, on, onPick }: { value: string | null; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={cn(
        optionBase,
        "cursor-pointer outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
        on ? "border-primary bg-accent" : "bg-card hover:bg-muted"
      )}
    >
      <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", on ? "border-primary" : "border-input")} aria-hidden>
        {on && <span className="size-2 rounded-full bg-primary" />}
      </span>
      <Value v={value} />
    </button>
  )
}

/** Non-choice value: matching ("Same") or always kept ("both"). */
function Static({ value, selected, both }: { value: string | null; selected?: boolean; both?: boolean }) {
  return (
    <div className={cn(optionBase, selected ? "border-primary bg-accent" : "bg-card")}>
      <Icon name="tick-circle" size={16} className={cn("shrink-0", both ? "text-success" : "text-muted-foreground")} />
      <Value v={value} />
    </div>
  )
}

function Value({ v }: { v: string | null }) {
  if (!v) return <span className="text-muted-foreground">—</span>
  const latin = !/[؀-ۿ]/.test(v) && /\d/.test(v)
  return latin ? (
    <bdi dir="ltr" className="min-w-0 flex-1 rtl:text-right">
      {v}
    </bdi>
  ) : (
    <span className="min-w-0 flex-1">{v}</span>
  )
}

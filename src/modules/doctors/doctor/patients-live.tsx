"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import {
  ApiError,
  exportDoctorPatients,
  listDoctorPatients,
  type ApiDoctorPatientRow,
  type ApiDoctorPatients,
  type ApiDoctorPatientsFilter,
} from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { saveBlob, stamp } from "@/lib/export/files"
import { isModuleEnabled } from "@/lib/modules"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { PAYERS, type Payer } from "@/modules/records/visits-data"
import { patientHref } from "@/modules/patients/href"
import { useSignedInPermission } from "../permissions"
import { ltr, useDoctorText } from "../text"
import { DoctorPage, LiveDoctorHeader, useDoctorKey } from "./frame"

/*
 * Doctor page · Patients on the real session (DOC-08). The same card as the sample (patients.tsx): the server searches,
 * filters, counts and pages. Search waits 150 ms after the last key. "Show more" reads the next server page and adds it below.
 * Follow-up due and the Overdue badge need a follow-up date nobody records yet, and the condition chip needs a diagnosis from
 * the visit notes (not built): they stay on the screen, switched off, and say "Not available yet" (D49).
 */

const PER_PAGE = 10
const SEARCH_WAIT_MS = 150

type Loaded = { key: string; rows: ApiDoctorPatientRow[]; meta: ApiDoctorPatients["meta"]; page: number }

/** One filter and search at a time. A change reads page 1 again (the request in flight is aborted); "more" adds the next page. */
function usePatients(doctor: number | null, filter: ApiDoctorPatientsFilter, search: string, enabled: boolean) {
  const tl = useTranslations("doctors.patients")
  const key = `${doctor}|${filter}|${search}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [meta, setMeta] = React.useState<ApiDoctorPatients["meta"] | null>(null)
  const [counts, setCounts] = React.useState<ApiDoctorPatients["meta"]["counts"]>(null)
  const [failed, setFailed] = React.useState<{ key: string; status: number } | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (doctor === null || !enabled) return
    const ctl = new AbortController()
    listDoctorPatients(doctor, { filter, search }, 1, PER_PAGE, ctl.signal)
      .then((res) => {
        setFailed(null)
        setMeta(res.meta)
        if (res.meta.counts) setCounts(res.meta.counts)
        setLoaded({ key, rows: res.data, meta: res.meta, page: 1 })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailed({ key, status: e instanceof ApiError ? e.status : 0 })
      })
    return () => ctl.abort()
  }, [doctor, key, attempt, filter, search, enabled])

  const more = React.useCallback(
    function again() {
      if (doctor === null || !loaded || loaded.key !== key || loadingMore) return
      setLoadingMore(true)
      listDoctorPatients(doctor, { filter, search }, loaded.page + 1, PER_PAGE)
        .then((res) => setLoaded((cur) => (cur && cur.key === key ? { ...cur, rows: [...cur.rows, ...res.data], meta: res.meta, page: res.meta.page } : cur)))
        .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
        .finally(() => setLoadingMore(false))
    },
    [doctor, loaded, key, loadingMore, filter, search, tl]
  )

  const current = loaded && loaded.key === key ? loaded : null
  return {
    rows: current?.rows ?? null,
    total: current ? current.meta.total : null,
    meta: current?.meta ?? meta,
    counts,
    failed: failed && failed.key === key ? failed.status : null,
    loadingMore,
    more,
    reload: () => {
      setFailed(null)
      setAttempt((n) => n + 1)
    },
  }
}

/** "Dr. Khaled" / "د. خالد": the title and the first word of the name (the name may already start with it). */
function shortName(name: string, locale: string) {
  const plain = name.replace(/^(Dr\.|د\.)\s*/, "")
  return `${locale === "ar" ? "د." : "Dr."} ${plain.split(/\s+/)[0] ?? ""}`.trim()
}

const initialsOf = (name: string) => {
  const w = name.replace(/^(Dr\.|د\.)\s*/, "").split(/\s+/).filter(Boolean)
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? (w.at(-1)?.[0] ?? "") : ""}`.toUpperCase()
}

const slug = (s: string) => s.toLowerCase().replace(/^dr\.?\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")

export function LivePatients() {
  const key = useDoctorKey()
  const doctor = /^\d+$/.test(key) ? Number(key) : null
  const t = useTranslations("doctors.patients")
  const tp = useTranslations("doctors.page")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const { dates } = useDoctorText()
  const canView = useSignedInPermission(["doctors.patients.view"])
  const canExport = useSignedInPermission(["doctors.patients.export"])

  const [filter, setFilter] = React.useState<ApiDoctorPatientsFilter>("all")
  const [text, setText] = React.useState("")
  const [search, setSearch] = React.useState("")
  React.useEffect(() => {
    const id = window.setTimeout(() => setSearch(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const data = usePatients(doctor, filter, search, canView)
  const meta = data.meta
  const rows = data.rows
  const shown = rows?.length ?? 0
  const counts = data.counts
  const name = meta ? (locale === "ar" ? meta.doctor.name_ar || meta.doctor.name_en : meta.doctor.name_en || meta.doctor.name_ar) : ""
  const clear = () => {
    setText("")
    setSearch("")
    setFilter("all")
  }

  const exportList = async () => {
    if (doctor === null || !meta) return
    const file = `patients-${slug(meta.doctor.name_en) || doctor}-${stamp()}.xlsx`
    try {
      const blob = await exportDoctorPatients(doctor, { filter, search }, locale === "ar" ? "ar" : "en")
      saveBlob(blob, file)
      toast.success(t("exported"), { description: t("exportedText", { file }) })
    } catch (e) {
      if (e instanceof ApiError && e.code === "export_too_large") toast.warning(t("exportTooMany"), { description: t("exportTooManyText") })
      else toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
    }
  }

  const age = (p: ApiDoctorPatientRow) => (p.age === null ? "—" : p.age < 1 ? t("underOne") : t("years", { n: p.age }))
  const payer = (p: ApiDoctorPatientRow) => {
    const known = p.payer ? PAYERS[p.payer as Payer] : undefined
    return known ? (locale === "ar" ? known.ar : known.en) : (p.payer ?? "—")
  }
  const pname = (p: ApiDoctorPatientRow) => (locale === "ar" ? p.patient.name_ar || p.patient.name_en : p.patient.name_en || p.patient.name_ar)
  const next = (p: ApiDoctorPatientRow) => (p.next_visit ? dates.short(p.next_visit) : "—")
  const fileHref = (p: ApiDoctorPatientRow) => patientHref(String(p.patient.id))
  const bookHref = (p: ApiDoctorPatientRow) => `/appointments/new?doctor=${doctor}&patient=${encodeURIComponent(p.patient.mrn)}`

  const menu = (p: ApiDoctorPatientRow) => (
    <ActionMenu
      title={pname(p)}
      align="end"
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={t("menu")}>
          <Icon name="more" size={16} />
        </Button>
      }
      groups={[
        [
          { key: "open", icon: "user", label: t("open"), href: fileHref(p) },
          ...(isModuleEnabled("appointments") ? [{ key: "book", icon: "calendar-add" as const, label: t("book"), href: bookHref(p) }] : []),
        ],
      ]}
    />
  )

  const link = (p: ApiDoctorPatientRow, className?: string) => (
    <Link href={fileHref(p)} className={cn("rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}>
      {pname(p)}
    </Link>
  )

  const header = meta ? <LiveDoctorHeader name={{ en: meta.doctor.name_en, ar: meta.doctor.name_ar }} doctorKey={key} /> : null

  if (doctor === null || data.failed === 404) {
    return (
      <DoctorPage>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="people" title={tp("notFoundTitle")} description={tp("notFoundText")} className="py-16" />
        </div>
      </DoctorPage>
    )
  }
  if (!canView || data.failed === 403) {
    return (
      <DoctorPage>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
        </div>
      </DoctorPage>
    )
  }

  return (
    <>
      {header}
      <DoctorPage>
        <Widget
          title={meta ? t("title", { name: shortName(name, locale) }) : <Skeleton className="h-5 w-48" />}
          description={meta ? t(meta.doctor.female ? "textF" : "text") : undefined}
          className="gap-4 p-4 md:p-5"
          action={
            canExport ? (
              <Button variant="ghost" size="sm" className="-me-2 shrink-0" onClick={() => void exportList()} disabled={!meta || data.total === 0}>
                <Icon name="export" size={16} />
                {t("export")}
              </Button>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-2 @4xl/widget:flex-row @4xl/widget:items-center">
            <Input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              startIcon={<Icon name="search-normal-1" size={16} />}
              className="@4xl/widget:w-70"
            />
            <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] @4xl/widget:ms-auto @4xl/widget:me-0 @4xl/widget:px-0">
              <Segmented
                size="sm"
                value={filter}
                onValueChange={setFilter}
                aria-label={t("filter.label")}
                className="min-w-full @4xl/widget:min-w-0"
                options={[
                  { value: "all", label: ltr(t("filter.all", { n: (counts?.all ?? 0).toLocaleString("en") })) },
                  { value: "due", label: ltr(t("filter.due", { n: "—" })), disabled: !(meta?.follow_up_available ?? false) },
                  { value: "new", label: ltr(t("filter.new", { n: counts?.new ?? 0 })) },
                ]}
              />
              {!(meta?.follow_up_available ?? false) && (
                <span className="mt-1 block text-[11px] leading-none text-muted-foreground">
                  {t("dueNote")} · {ta("notAvailable")}
                </span>
              )}
            </div>
          </div>

          {data.failed !== null ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
              <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-sm font-medium">{t("loadFailed")}</p>
                <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
              </div>
              <Button variant="outline" onClick={data.reload}>
                {tc("tryAgain")}
              </Button>
            </div>
          ) : rows === null ? (
            <div aria-busy aria-live="polite" className="overflow-hidden rounded-lg border">
              {Array.from({ length: PER_PAGE }).map((_, i) => (
                <SkeletonRow key={i} className="border-b last:border-0" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon="profile-2user"
              title={t("empty")}
              description={t("emptyText")}
              className="py-10"
              actions={
                <Button variant="outline" onClick={clear}>
                  {t("clear")}
                </Button>
              }
            />
          ) : (
            <>
              <div className="hidden overflow-hidden rounded-lg border @4xl/widget:block">
                <table className="w-full table-fixed text-sm">
                  <thead className="bg-muted text-xs text-muted-foreground">
                    <tr className="h-10">
                      <th scope="col" className="ps-4 text-start font-medium">{t("col.patient")}</th>
                      <th scope="col" className="w-20 px-3 text-start font-medium">{t("col.age")}</th>
                      <th scope="col" className="w-33 px-3 text-start font-medium">{t("col.last")}</th>
                      <th scope="col" className="w-33 px-3 text-start font-medium">{t("col.next")}</th>
                      <th scope="col" className="w-40 px-3 text-start font-medium">
                        {t("col.condition")}
                        <span className="block text-[11px] leading-tight font-normal">{ta("notAvailable")}</span>
                      </th>
                      <th scope="col" className="w-28 px-3 text-start font-medium">{t("col.payer")}</th>
                      <th scope="col" className="w-12 pe-4">
                        <span className="sr-only">{t("menu")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((p) => (
                      <tr key={p.patient.id}>
                        <td className="py-2.5 ps-4">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Avatar size="sm">
                              <AvatarFallback>{initialsOf(pname(p))}</AvatarFallback>
                            </Avatar>
                            <div className="flex min-w-0 flex-col">
                              {link(p, "truncate font-medium")}
                              <span className="truncate text-xs text-muted-foreground tabular-nums">{p.patient.mrn}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 tabular-nums">{ltr(age(p))}</td>
                        <td className="px-3 tabular-nums">{dates.short(p.last_visit)}</td>
                        <td className="px-3 tabular-nums">{p.overdue ? <StatusBadge tone="destructive">{t("overdue")}</StatusBadge> : next(p)}</td>
                        <td className="px-3 text-muted-foreground">—</td>
                        <td className="px-3 text-muted-foreground">{payer(p)}</td>
                        <td className="pe-4 text-end">{menu(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="flex flex-col divide-y @4xl/widget:hidden">
                {rows.map((p) => (
                  <li key={p.patient.id} className="flex items-start gap-2.5 py-3">
                    <Avatar size="sm">
                      <AvatarFallback>{initialsOf(pname(p))}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                      {link(p, "text-sm font-medium")}
                      <span className="text-xs text-muted-foreground tabular-nums">{ltr(`${age(p)} · ${p.patient.mrn}`)}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{t("lastVisit", { date: dates.short(p.last_visit) })}</span>
                      {p.overdue && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          <StatusBadge tone="destructive">{t("overdue")}</StatusBadge>
                        </div>
                      )}
                    </div>
                    <Button variant="ghost" size="icon-sm" asChild>
                      <Link href={fileHref(p)} aria-label={t("open")}>
                        <Icon name="arrow-right-1" size={16} />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
              <footer className="flex items-center gap-3">
                <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                  {t("showing", { shown, total: data.total ?? shown })}
                </span>
                {data.total !== null && shown < data.total && (
                  <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                    {t("showMore")}
                  </Button>
                )}
              </footer>
            </>
          )}
        </Widget>
      </DoctorPage>
    </>
  )
}

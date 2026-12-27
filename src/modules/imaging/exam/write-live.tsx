"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, type ApiImagingFlag, type ApiImagingReportPage, type ApiImagingReportSection } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { IMAGING_HREF } from "../href"
import { ImgCard, Notice, ltrRun } from "../parts"
import { useImgText } from "../text"
import { CriticalBannerLive, ExamHeaderLive, ExamSideLive, useApiName } from "./header-live"
import { useImagingReport, useReportSaver } from "./write-source"

const LeaveDialog = dynamic(() => import("./write-dialogs").then((m) => m.LeaveDialog), { ssr: false })
const CriticalOffDialog = dynamic(() => import("./write-dialogs").then((m) => m.CriticalOffDialog), { ssr: false })

const FLAGS: ApiImagingFlag[] = ["normal", "mild", "abnormal", "critical"]
const TABS = ["images", "prep", "report"] as const
const TEXT_MAX = 10_000
const PLACE_MAX = 200

type Row = ApiImagingReportSection & { finding: string; place: string }

/**
 * Exam page · Write report on the real API (`/imaging/exam/write?no=…&exam=…`): one read gives the whole page. Save draft keeps the text,
 * Send for sign-off needs every section and the impression. The other pages of the exam are not on the API yet: their tabs are off.
 */
export function ExamWriteLive() {
  const t = useTranslations("imaging.write")
  const te = useTranslations("imaging.exam")
  const tc = useTranslations("common.actions")
  const tn = useTranslations("shell.nav")
  const query = useSearchParams()
  const examNo = query.get("exam") ?? ""
  const mayWrite = useHolds("imaging.reports.write")
  const maySee = useHolds("imaging.unreleased.view")
  const allowed = mayWrite && maySee
  const { page, problem, retry } = useImagingReport(examNo, allowed)
  const name = useApiName()

  const no = page?.order.no ?? query.get("no") ?? examNo
  const title = <PageTitle title={page ? te("title", { no, name: name(page.order.patient) }) : no || te("mobileTitle")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} back={IMAGING_HREF} />

  if (!allowed) {
    return (
      <>
        {title}
        <PageContainer>
          <NoAccessCard module="imaging" />
        </PageContainer>
      </>
    )
  }
  if (problem) {
    const missing = problem === "missing"
    return (
      <>
        {title}
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="scan"
              title={missing ? te("notFound") : t("loadFailed")}
              description={missing ? te("notFoundText") : t("loadFailedText")}
              className="py-16"
              actions={
                missing ? (
                  <Button variant="outline" asChild>
                    <Link href={IMAGING_HREF}>
                      <Icon name="arrow-left" size={16} />
                      {te("backToList")}
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" onClick={retry}>
                    {tc("tryAgain")}
                  </Button>
                )
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }

  return (
    <>
      {title}
      <MobileBarLive no={no} />
      {!page ? (
        <PageLive>
          <div aria-busy className="flex flex-col gap-4 md:gap-6">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </PageLive>
      ) : page.writable && page.report ? (
        <WriteForm key={page.exam.exam_no} page={page} report={page.report} />
      ) : (
        <PageLive>
          <ExamHeaderLive order={page.order} criticals={0} />
          <Notice tone="info">{t("notWritable")}</Notice>
        </PageLive>
      )}
    </>
  )
}

function PageLive({ actions, children }: { actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst className="md:flex-row md:items-center md:*:last:ms-auto" tabs={<ExamTabsLive />} actions={actions} />
      {children}
    </PageContainer>
  )
}

function WriteForm({ page, report }: { page: ApiImagingReportPage; report: NonNullable<ApiImagingReportPage["report"]> }) {
  const t = useTranslations("imaging.write")
  const te = useTranslations("imaging.exam")
  const tr = useTranslations("imaging.readFlag")
  const { ar } = useImgText()
  const name = useApiName()
  const dates = useDates()
  const router = useRouter()
  const send = useReportSaver(page.exam.exam_no, { version: report.version, lock_version: report.lock_version })

  const [rows, setRows] = React.useState<Row[]>(() => report.sections.map((s) => ({ ...s, finding: s.finding ?? "", place: s.place ?? "" })))
  const [impression, setImpression] = React.useState(report.impression ?? "")
  const [critical, setCritical] = React.useState(page.critical ?? { total: 0, next: null })
  const [tried, setTried] = React.useState(false)
  const [needCritical, setNeedCritical] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  // Set when this text can not be saved any more: somebody else saved, or the exam moved on.
  const [blocked, setBlocked] = React.useState<{ by: string | null } | "not_ready" | null>(null)
  const [asking, setAsking] = React.useState<{ keys: string[]; submit: boolean } | null>(null)
  const refs = React.useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({})
  // The table and the stacked list are both in the page; the hidden one can not take the focus.
  const compactRefs = React.useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({})
  const impressionRef = React.useRef<HTMLTextAreaElement>(null)
  const again = React.useRef<(submit: boolean) => void>(() => {})
  const here = React.useRef(true)
  React.useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const text = () => ({
    impression: impression.trim() || null,
    sections: rows.map((r) => ({ key: r.key, finding: r.finding.trim() || null, place: r.place.trim() || null, flag: r.flag })),
  })
  const now = JSON.stringify(text())
  const [saved, setSaved] = React.useState(now)
  const guard = useLeaveGuard(now !== saved)

  const title = (r: Row) => name(r) || t("col.finding")
  const normal = (r: Row) => (ar ? r.normal_ar || r.normal_en : r.normal_en || r.normal_ar)
  const isEmpty = (r: Row) => !r.finding.trim()
  const missing = rows.filter(isEmpty)
  const examName = name(page.exam)
  const set = (key: string, patch: Partial<Pick<Row, "finding" | "place" | "flag">>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const focusOn = (key: string | undefined) => {
    if (!key) return
    refs.current[key]?.focus()
    if (document.activeElement !== refs.current[key]) compactRefs.current[key]?.focus()
  }
  /** The normal text of each section, only where nothing is typed yet. */
  const applyTemplate = () => setRows((rs) => rs.map((r) => (isEmpty(r) ? { ...r, finding: normal(r) ?? "" } : r)))

  const save = async (submit: boolean, reasons: { key: string; reason: string }[] = []) => {
    const body = text()
    setSaving(true)
    try {
      const done = await send({ ...body, critical_off: reasons }, submit)
      const crit = body.sections.some((s) => s.flag === "critical")
      const told = crit ? t("submittedCritical", { exam: examName }) : null
      if (submit) {
        toast.success(t("submitted"), { description: <bdi>{told ?? t("submittedText", { exam: examName })}</bdi> })
        if (here.current) {
          guard.allow()
          router.push(IMAGING_HREF)
        }
        return
      }
      setSaved(JSON.stringify(body))
      setCritical(done.critical)
      toast.success(t("saved"), { description: <bdi>{told ?? t("savedText", { exam: examName, no: ltrRun(page.exam.exam_no) })}</bdi> })
    } catch (e) {
      const why = e instanceof ApiError ? e.refused : undefined
      if (!here.current) return
      if (why?.code === "critical_reason") return setAsking({ keys: why.keys, submit })
      if (why?.code === "critical_text") {
        setNeedCritical(true)
        return focusOn(why.keys[0])
      }
      if (why?.code === "changed") return setBlocked({ by: why.by ? name(why.by) || null : null })
      if (why || (e instanceof ApiError && e.status === 404)) return setBlocked("not_ready")
      // Try again sends what is on the screen by then, not the text of this attempt.
      toast.error(t("failed"), { description: t("failedText"), retry: () => here.current && again.current(submit) })
    } finally {
      if (here.current) setSaving(false)
    }
  }
  /** A critical flag never goes without its text, also in a draft. */
  const start = (submit: boolean) => {
    const bare = rows.find((r) => r.flag === "critical" && isEmpty(r))
    setNeedCritical(!!bare)
    if (submit) setTried(true)
    if (bare) return focusOn(bare.key)
    if (submit && missing.length) return focusOn(missing[0].key)
    if (submit && !impression.trim()) return impressionRef.current?.focus()
    void save(submit)
  }
  React.useEffect(() => {
    again.current = start
  })

  const findingInput = (r: Row, into: typeof refs, className?: string) => {
    const shared = {
      ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
        into.current[r.key] = el
      },
      dir: "auto",
      value: r.finding,
      maxLength: TEXT_MAX,
      onChange: (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(r.key, { finding: ev.target.value }),
      placeholder: t("type"),
      "aria-label": t("findingFor", { section: title(r) }),
      "aria-invalid": (isEmpty(r) && (tried || (needCritical && r.flag === "critical"))) || undefined,
    }
    // A free-text report has one field without a name.
    return name(r) ? <Input {...shared} className={className} /> : <Textarea {...shared} rows={3} />
  }
  const placeInput = (r: Row, placeholder: string, className?: string) => (
    <Input dir="auto" value={r.place} maxLength={PLACE_MAX} onChange={(ev) => set(r.key, { place: ev.target.value })} placeholder={placeholder} aria-label={t("whereFor", { section: title(r) })} className={className} />
  )
  const flagSelect = (r: Row) => <FlagSelect value={r.flag} onChange={(flag) => set(r.key, { flag })} label={t("flagFor", { section: title(r) })} />

  const { exam, compare } = page
  const where = exam.scanner ? name(exam.scanner) : "—"
  const scanLine = !exam.scanned_at
    ? te("scanLineNo", { where })
    : exam.images_count === null
      ? t("scannedAt", { time: riyadhTime(exam.scanned_at), where })
      : te("scanLine", { time: riyadhTime(exam.scanned_at), where, n: exam.images_count })
  const off = saving || blocked !== null

  return (
    <PageLive
      actions={
        <>
          <Button variant="outline" onClick={() => start(false)} disabled={off}>
            <Icon name="archive" size={24} />
            {t("save")}
          </Button>
          <Button onClick={() => start(true)} disabled={off}>
            <Icon name="send-2" size={24} />
            {t("submit")}
          </Button>
        </>
      }
    >
      <ExamHeaderLive order={page.order} criticals={critical.total} />
      <CriticalBannerLive order={page.order} critical={critical} />
      {blocked && (
        <Notice tone="destructive" title={blocked === "not_ready" ? t("notWritable") : t("changed")}>
          {blocked !== "not_ready" && blocked.by && <bdi>{blocked.by}</bdi>}
        </Notice>
      )}
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ImgCard
          title={t("title", { exam: examName })}
          text={<bdi>{`${scanLine} · ${exam.contrast ? t("withContrast") : t("noContrast")}`}</bdi>}
          action={
            report.template && (
              <Button variant="outline" size="sm" onClick={applyTemplate} disabled={blocked !== null}>
                <Icon name="document-text" size={20} />
                {t("template")}
              </Button>
            )
          }
          className="@container/wr"
        >
          {report.template && (
            <Notice tone="info">
              <bdi>
                {missing.length
                  ? t("templateLine", { name: name(report.template), k: rows.length - missing.length, n: rows.length, missing: missing.map((m) => title(m).toLowerCase()).join(", ") })
                  : t("templateDone", { name: name(report.template) })}
              </bdi>
            </Notice>
          )}

          <div className="hidden overflow-hidden rounded-lg border @3xl/wr:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[18%]" />
                <col />
                <col className="w-[20%]" />
                <col className="w-[14%]" />
                <col className="w-[18%]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["section", "finding", "where", "normal", "flag"] as const).map((k) => (
                    <th key={k} className="h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4">
                      {t(`col.${k}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={cn("border-t", isEmpty(r) && "bg-accent/50")}>
                    <td className="px-2 py-2 ps-4 font-medium text-foreground">{title(r)}</td>
                    <td className="px-2 py-2">{findingInput(r, refs, "h-8")}</td>
                    <td className="px-2 py-2">{placeInput(r, "—", "h-8")}</td>
                    <td className="px-2 py-2 text-xs text-muted-foreground">{normal(r) || "—"}</td>
                    <td className="px-2 py-2 pe-4">{flagSelect(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 @3xl/wr:hidden">
            {rows.map((r) => (
              <li key={r.key} className={cn("flex flex-col gap-2 rounded-lg border p-3", isEmpty(r) && "border-primary bg-accent/50")}>
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm font-medium">{title(r)}</span>
                  <span className="text-xs text-muted-foreground">{normal(r) ? t("normalIs", { v: normal(r) ?? "" }) : ""}</span>
                </div>
                {findingInput(r, compactRefs)}
                <div className="grid grid-cols-2 gap-2">
                  {placeInput(r, t("col.where"))}
                  {flagSelect(r)}
                </div>
              </li>
            ))}
          </ul>

          {compare && (
            <Notice tone="warning">
              <bdi>{`${tr("compare")} · ${name(compare)} · ${dates.short(new Date(compare.signed_at))}`}</bdi>
              {compare.impression && (
                <span dir="auto" className="block">
                  {compare.impression}
                </span>
              )}
            </Notice>
          )}

          <Field label={t("impression")} required error={tried && !impression.trim() ? t("needImpression") : undefined}>
            {(p) => <Textarea {...p} ref={impressionRef} dir="auto" rows={3} maxLength={TEXT_MAX} value={impression} onChange={(ev) => setImpression(ev.target.value)} />}
          </Field>
          {needCritical && rows.some((r) => r.flag === "critical" && isEmpty(r)) && (
            <p role="alert" className="text-xs text-destructive">
              {t("criticalNeedsText")}
            </p>
          )}
          {tried && missing.length > 0 && <p className="text-xs text-destructive">{t("needSections", { n: missing.length })}</p>}
        </ImgCard>
        <ExamSideLive page={page} />
      </div>
      {guard.pending !== null && <LeaveDialog onStay={guard.keep} onLeave={guard.discard} />}
      {asking && (
        <CriticalOffDialog
          sections={rows.filter((r) => asking.keys.includes(r.key)).map(title).join(", ")}
          action={t(asking.submit ? "submit" : "save")}
          onCancel={() => setAsking(null)}
          onReason={(reason) => {
            setAsking(null)
            void save(
              asking.submit,
              asking.keys.map((key) => ({ key, reason }))
            )
          }}
        />
      )}
    </PageLive>
  )
}

function FlagSelect({ value, onChange, label }: { value: ApiImagingFlag; onChange: (v: ApiImagingFlag) => void; label: string }) {
  const tf = useTranslations("imaging.flag")
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        const flag = FLAGS.find((f) => f === v)
        if (flag) onChange(flag)
      }}
    >
      <SelectTrigger className="h-8 w-full" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FLAGS.map((f) => (
          <SelectItem key={f} value={f}>
            {tf(f)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function MobileBarLive({ no }: { no: string }) {
  const t = useTranslations("imaging.exam")
  const tav = useTranslations("common.availability")
  const items = TABS.map((k): ActionItem => ({
    key: k,
    icon: k === "images" ? "gallery" : k === "prep" ? "shield-tick" : "document-text",
    disabled: true,
    label: (
      <span className="flex flex-col items-start">
        {t(`tabs.${k}`)}
        <span className="text-xs text-muted-foreground">{tav("notAvailable")}</span>
      </span>
    ),
  }))
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={IMAGING_HREF} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={no}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[items]}
      />
    </div>
  )
}

/** Exam tabs as the design; Write report belongs to Images & findings. None of the three pages is on the API yet, so all are switched off. */
function ExamTabsLive() {
  const t = useTranslations("imaging.exam.tabs")
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {TABS.map((key) => {
          const on = key === "images"
          return (
            <UnavailableTip key={key}>
              <span
                aria-disabled="true"
                aria-current={on ? "page" : undefined}
                className={cn("inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap", on ? "bg-card text-primary shadow-xs" : "text-muted-foreground opacity-50")}
              >
                {t(key)}
              </span>
            </UnavailableTip>
          )
        })}
      </div>
    </nav>
  )
}

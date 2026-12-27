"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { sendImagingReports, type ApiImagingAddendum, type ApiImagingOrderExam, type ApiImagingOrderPage, type ApiImagingOrderSection } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { IMAGING_HREF, examHref } from "../href"
import { ExamStatusBadge, FLAG_TEXT, FlagChip, ImgCard, ImgChip, Latin, ltrRun } from "../parts"
import { CriticalBannerLive, ExamHeaderLive, ExamSideLive, useApiName } from "./header-live"
import { newKey, useImagingOrderPage } from "./images-source"
import { LivePage, LiveProblem, LiveSkeleton, MobileBarLive } from "./live-frame"

const CallLive = dynamic(() => import("./live/call").then((m) => m.CallLive), { ssr: false })
const RescanLive = dynamic(() => import("./live/rescan").then((m) => m.RescanLive), { ssr: false })
const SignLive = dynamic(() => import("./live/sign").then((m) => m.SignLive), { ssr: false })
const CancelExamLive = dynamic(() => import("./live/order-dialogs").then((m) => m.CancelExamLive), { ssr: false })
const AddendumLive = dynamic(() => import("./live/order-dialogs").then((m) => m.AddendumLive), { ssr: false })
const PrintedReports = dynamic(() => import("./live/printed").then((m) => m.PrintedReports), { ssr: false })
const StartScanLive = dynamic(() => import("../start-scan-live").then((m) => m.StartScanLive), { ssr: false })

type Dialog = "call" | "rescan" | "sign" | "cancel" | "addendum" | "start"
type Exam = ApiImagingOrderExam

/**
 * Exam page · Images & findings on the real API (`/imaging/exam?no=…`): one read gives the whole page, and the server leaves out what this reader may not
 * see. Every action reads the page again. The viewer and PACS are outside services: their buttons are off and say so.
 */
export function ExamImagesLive() {
  const te = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.start")
  const tn = useTranslations("shell.nav")
  const no = useSearchParams().get("no") ?? ""
  const all = useHolds("imaging.view")
  const own = useHolds("imaging.view.own")
  const allowed = all || own
  const { page, problem, retry, reload } = useImagingOrderPage(no, allowed)
  const name = useApiName()
  const title = <PageTitle title={page ? te("title", { no: page.order.no, name: name(page.order.patient) }) : no || te("mobileTitle")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} back={IMAGING_HREF} />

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
    return (
      <>
        {title}
        <LiveProblem missing={problem === "missing"} failedTitle={ts("loadFailed")} onRetry={retry} />
      </>
    )
  }
  return (
    <>
      {title}
      {page ? (
        <OrderBody key={page.order.no} page={page} reload={reload} />
      ) : (
        <>
          <MobileBarLive no={no} />
          <LiveSkeleton no={no} />
        </>
      )}
    </>
  )
}

function OrderBody({ page, reload }: { page: ApiImagingOrderPage; reload: () => Promise<ApiImagingOrderPage | null> }) {
  const te = useTranslations("imaging.exam")
  const tw = useTranslations("imaging.write")
  const { order: o, exams, can } = page
  const [dialog, setDialog] = React.useState<Dialog | null>(null)
  const [printing, setPrinting] = React.useState<{ page: ApiImagingOrderPage; examNos: string[]; copies: number } | null>(null)
  const close = () => setDialog(null)
  const saved = () => {
    setDialog(null)
    void reload()
  }

  /** The paper is recorded with its own key, so trying again never records it twice. */
  const recordPrinted = (key: string) => {
    sendImagingReports(o.no, { request_key: key, channels: ["printed"] }).catch(() => toast.error(tw("failed"), { description: tw("loadFailedText"), retry: () => recordPrinted(key) }))
  }
  const signed = async (examNos: string[], copies: number) => {
    setDialog(null)
    const fresh = await reload()
    if (!fresh) return
    setPrinting({ page: fresh, examNos, copies })
    if (fresh.can.send) recordPrinted(newKey())
  }

  const toWrite = exams.find((e) => e.can.write)
  const mayStart = exams.some((e) => e.can.start)
  const more: ActionItem[] = [
    ...(exams.some((e) => e.can.addendum) ? [{ key: "addendum", icon: "document-text" as const, label: te("addendum.action"), onSelect: () => setDialog("addendum") }] : []),
    ...(exams.some((e) => e.can.cancel) ? [{ key: "cancel", icon: "close-circle" as const, label: te("cancel.action"), onSelect: () => setDialog("cancel"), destructive: true }] : []),
  ]
  const reported = exams.filter((e) => e.report)
  const rest = exams.filter((e) => !e.report)

  return (
    <>
      <MobileBarLive no={o.no} prep={can.prep} more={more} />
      <LivePage
        no={o.no}
        prep={can.prep}
        actions={
          <>
            {more.length > 0 && (
              <div className="hidden md:block">
                <ActionMenu
                  title={o.no}
                  trigger={
                    <Button variant="outline" size="icon" aria-label={te("more")}>
                      <Icon name="more" size={20} />
                    </Button>
                  }
                  groups={[more]}
                />
              </div>
            )}
            {exams.some((e) => e.can.rescan) && (
              <Button variant="outline" onClick={() => setDialog("rescan")}>
                <Icon name="close-circle" size={24} />
                {te("rescan")}
              </Button>
            )}
            {can.sign ? (
              <Button data-flow="im-sign" onClick={() => setDialog("sign")}>
                <Icon name="tick-circle" size={24} />
                {te("signSend")}
              </Button>
            ) : toWrite ? (
              <Button asChild>
                <Link href={examHref(o.no, "write", { exam: toWrite.exam_no })}>
                  <Icon name="edit-2" size={24} />
                  {te("write")}
                </Link>
              </Button>
            ) : mayStart ? (
              <Button data-flow="im-start-scan" onClick={() => setDialog("start")}>
                <Icon name="scan" size={24} />
                {te("startScan")}
              </Button>
            ) : null}
          </>
        }
      >
        <ExamHeaderLive order={o} progress={o.progress} criticals={page.critical?.total ?? 0} />
        {page.critical && <CriticalBannerLive order={o} critical={page.critical} onLog={can.log_call ? () => setDialog("call") : undefined} />}
        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4 md:gap-6">
            <ImagesCard exams={exams} />
            {reported.map((e) => (
              <FindingsCard key={e.exam_no} exam={e} />
            ))}
            {rest.length > 0 && <OtherExams no={o.no} exams={rest} all={reported.length === 0} onStart={() => setDialog("start")} />}
          </div>
          <ExamSideLive page={page} />
        </div>
      </LivePage>

      {dialog === "call" && <CallLive order={page} onClose={close} onSaved={saved} />}
      {dialog === "rescan" && <RescanLive order={page} onClose={close} onSaved={saved} />}
      {dialog === "cancel" && <CancelExamLive order={page} onClose={close} onSaved={saved} />}
      {dialog === "addendum" && <AddendumLive order={page} onClose={close} onSaved={saved} />}
      {dialog === "sign" && <SignLive order={page} onClose={close} onLogCall={() => setDialog("call")} onChanged={saved} onSigned={(nos, copies) => void signed(nos, copies)} />}
      {dialog === "start" && <StartScanLive order={o} onOpenChange={(open) => !open && close()} onStarted={() => void reload()} onChanged={() => void reload()} />}
      {printing && <PrintedReports order={printing.page} examNos={printing.examNos} copies={printing.copies} onDone={() => setPrinting(null)} />}
    </>
  )
}

/** "Scanned 10:31 · CT-1 SOMATOM · 214 images". */
function useScanLineLive() {
  const t = useTranslations("imaging.exam")
  const tw = useTranslations("imaging.write")
  return (e: Exam) => {
    const where = !e.scanner ? "—" : e.scanner.is_partner ? t("partner") : ltrRun([e.scanner.code, e.scanner.model].filter(Boolean).join(" "))
    if (!e.scanned_at) return t("scanLineNo", { where })
    const time = riyadhTime(e.scanned_at)
    return e.images_count === null ? tw("scannedAt", { time, where }) : t("scanLine", { time, where, n: e.images_count })
  }
}

/** Images: how many the technologist entered for each scanned exam. The images themselves are in PACS, which is not connected. */
function ImagesCard({ exams }: { exams: Exam[] }) {
  const t = useTranslations("imaging.exam.images")
  const te = useTranslations("imaging.exam")
  const tav = useTranslations("common.availability")
  const name = useApiName()
  const line = useScanLineLive()
  const scanned = exams.filter((e) => e.scanned_at)
  return (
    <ImgCard
      title={t("title")}
      text={scanned.length === 0 ? t("none") : undefined}
      action={
        <UnavailableTip reason="thirdParty">
          <ImgChip tone="info" className="opacity-50">
            {t("pacs")}
          </ImgChip>
        </UnavailableTip>
      }
    >
      {scanned.length > 0 ? (
        <>
          <ul className="flex flex-col">
            {scanned.map((e) => (
              <li key={e.exam_no} className="flex flex-col gap-0.5 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                <span className="text-sm font-medium text-foreground">
                  <bdi>{[name(e), e.images_count === null ? null : te("imagesCount", { n: e.images_count })].filter(Boolean).join(" · ")}</bdi>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{line(e)}</bdi>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <UnavailableTip reason="thirdParty">
              <Button variant="outline" disabled>
                <Icon name="maximize-4" size={20} />
                {t("open")}
              </Button>
            </UnavailableTip>
            <span className="text-xs text-muted-foreground">{tav("thirdParty")}</span>
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{t("noneText")}</p>
      )}
    </ImgCard>
  )
}

/** Findings per exam (a card per group): Finding · Result · Flag · Unit · Normal · Previous. Wide: table; compact: rows. Addenda close the last card. */
function FindingsCard({ exam: e }: { exam: Exam }) {
  const t = useTranslations("imaging.exam.findings")
  const name = useApiName()
  const line = useScanLineLive()
  const groups: { title: string; rows: ApiImagingOrderSection[] }[] = []
  for (const r of e.report?.sections ?? []) {
    const title = name({ name_en: r.group_en, name_ar: r.group_ar }) || name(e)
    const g = groups.find((x) => x.title === title)
    if (g) g.rows.push(r)
    else groups.push({ title, rows: [r] })
  }
  const normal = (r: ApiImagingOrderSection) => name({ name_en: r.normal_en, name_ar: r.normal_ar })
  const label = (r: ApiImagingOrderSection) => name(r) || t("finding")
  const addenda = e.report?.addenda ?? []

  return (
    <>
      {groups.map((g, i) => (
        <section key={g.title} className="@container/fd flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
          <header className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="text-lg font-semibold text-foreground">{g.title}</h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                <bdi>{line(e)}</bdi>
              </p>
            </div>
            <ExamStatusBadge status={e.status} />
          </header>
          <div className="hidden overflow-hidden rounded-lg border @2xl/fd:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[18%]" />
                <col className="w-[13%]" />
                <col className="w-[9%]" />
                <col className="w-[13%]" />
                <col className="w-[15%]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["finding", "result", "flag", "unit", "normal", "previous"] as const).map((k) => (
                    <th key={k} className="h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4">
                      {t(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.key} className={cn("border-t", r.flag === "critical" && "bg-destructive-soft")}>
                    <td className="px-2 py-2.5 ps-4 text-foreground">
                      {label(r)}
                      {r.place && (
                        <span dir="auto" className="block text-xs text-muted-foreground">
                          {r.place}
                        </span>
                      )}
                    </td>
                    <td dir="auto" className={cn("px-2 py-2.5 font-medium whitespace-pre-line wrap-break-word", r.flag !== "normal" ? FLAG_TEXT[r.flag] : "text-foreground")}>
                      {r.finding || "—"}
                    </td>
                    <td className="px-2 py-2.5">
                      <FlagChip flag={r.flag} />
                    </td>
                    <td className="px-2 py-2.5 text-xs text-muted-foreground">{r.unit ? <Latin>{r.unit}</Latin> : "—"}</td>
                    <td className="px-2 py-2.5 text-xs text-muted-foreground">{normal(r) || "—"}</td>
                    <td dir="auto" className="px-2 py-2.5 pe-4 text-xs wrap-break-word text-muted-foreground">
                      {r.previous || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @2xl/fd:hidden">
            {g.rows.map((r) => (
              <li key={r.key} className={cn("flex items-start gap-3 border-b py-2.5 last:border-b-0", r.flag === "critical" && "-mx-2 rounded-md bg-destructive-soft px-2")}>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{label(r)}</span>
                  <span className="text-xs text-muted-foreground">
                    <bdi>{[r.place, normal(r) ? t("normalIs", { v: normal(r) }) : null].filter(Boolean).join(" · ")}</bdi>
                  </span>
                </div>
                <div className="flex max-w-[60%] flex-col items-end gap-1">
                  <span dir="auto" className={cn("text-sm font-medium wrap-break-word whitespace-pre-line", r.flag !== "normal" ? FLAG_TEXT[r.flag] : "text-foreground")}>
                    {r.finding || "—"}
                    {r.unit && (
                      <>
                        {" "}
                        <Latin>{r.unit}</Latin>
                      </>
                    )}
                  </span>
                  {r.flag !== "normal" && <FlagChip flag={r.flag} />}
                </div>
              </li>
            ))}
          </ul>
          {i === groups.length - 1 && addenda.length > 0 && <Addenda rows={addenda} />}
        </section>
      ))}
    </>
  )
}

/** The dated and signed parts under a signed report, the oldest first; the report above them stays as it was signed. */
function Addenda({ rows }: { rows: ApiImagingAddendum[] }) {
  const t = useTranslations("imaging.exam.addendum")
  const dates = useDates()
  const name = useApiName()
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((a) => (
        <li key={a.id} className={cn("flex flex-col gap-1 rounded-lg p-3", a.critical ? "bg-destructive-soft" : "bg-muted")}>
          <span className="text-xs font-medium text-foreground tabular-nums">
            <bdi>{t("line", { name: a.signed_by ? name(a.signed_by) : "—", time: ltrRun(`${dates.short(new Date(a.signed_at))} ${riyadhTime(a.signed_at)}`) })}</bdi>
          </span>
          <span dir="auto" className="text-sm whitespace-pre-line text-foreground">
            {a.text}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Exams with nothing to show here: not reported yet, or not for this reader. */
function OtherExams({ no, exams, all, onStart }: { no: string; exams: Exam[]; all: boolean; onStart: () => void }) {
  const t = useTranslations("imaging.exam.other")
  const name = useApiName()
  const lineOf = (e: Exam) => {
    switch (e.status) {
      case "scanning":
        return t("scanning", { time: e.started_at ? riyadhTime(e.started_at) : "—" })
      case "to_report":
        return e.due_report_at ? t("toReport", { time: riyadhTime(e.due_report_at) }) : t("toReportNoDue")
      case "rescan":
        return t("rescan")
      case "ordered":
        return t("ordered")
      case "checked_in":
        return e.due_scan_at ? t("toScan", { time: riyadhTime(e.due_scan_at) }) : t("toScanNoDue")
      default:
        // The badge says it: waiting for sign-off, or reported and not for this reader.
        return null
    }
  }
  return (
    <ImgCard title={t(all ? "titleAll" : "title")} text={t(all ? "textAll" : "text", { n: exams.length })}>
      <ul className="flex flex-col">
        {exams.map((e) => (
          <li key={e.exam_no} className="flex flex-wrap items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">
                <bdi>
                  {name(e)} · <Latin>{e.exam_no}</Latin>
                </bdi>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{lineOf(e)}</span>
            </div>
            <ExamStatusBadge status={e.status} />
            {e.can.write ? (
              <Button data-flow="im-write" size="sm" variant="outline" asChild>
                <Link href={examHref(no, "write", { exam: e.exam_no })}>{t("write")}</Link>
              </Button>
            ) : e.can.start ? (
              <Button size="sm" variant="outline" onClick={onStart}>
                {t("start")}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </ImgCard>
  )
}

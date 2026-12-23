"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { OTHER_TODAY, minsBetween, timeOf } from "./data"
import { CriticalCallDialog } from "./dialogs/critical-call"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF } from "./href"
import { examHref } from "./href"
import { isActive, readFlag, readingQueue, readyAt, uncalledCriticals } from "./machine"
import { ImgChip, Latin, Notice, PriorityChip, ReadFlagChip } from "./parts"
import { imgCan } from "./roles"
import { useImagingOrders } from "./store"
import { useImgText } from "./text"
import { PatientWho } from "./worklist"

/** Reading target: a scanned exam should be read within 1 hour. */
const TARGET_MIN = 60

/**
 * Imaging · Reading ("Exams to read"): the radiologist's queue, STAT first then oldest. A red banner while a critical
 * finding isn't called in (Log call). Each row: exam no, patient, exams, flag, when it came in, waiting (red past
 * the 1-hour target) and Read.
 */
export function Reading() {
  const t = useTranslations("imaging.reading")
  const tn = useTranslations("shell.nav")
  const tf = useTranslations("imaging.readFlag")
  const { b, examName, doctorName, ar, age } = useImgText()
  const orders = useImagingOrders()
  const queue = readingQueue(orders)
  const crit = orders.flatMap((o) => uncalledCriticals(o).map((c) => ({ o, c }))).sort((a, z) => a.c.deadline.localeCompare(z.c.deadline))
  const [calling, setCalling] = React.useState<string | null>(null)
  const total = queue.length + OTHER_TODAY.toSign
  const fmtWait = (n: number) => (n >= 60 ? t("hm", { h: Math.floor(n / 60), m: n % 60 }) : t("m", { n }))

  const exportList = () => {
    const file = `imaging-reading-${stamp()}.xlsx`
    const head = (["exam", "patient", "exams", "flags", "scanned", "waiting"] as const).map((k) => t(`col.${k}`))
    const body = queue.map((o) => [o.id, `${b(o.patient.name)} · ${o.patient.mrn}`, o.exams.filter(isActive).map(examName).join(", "), tf(readFlag(o)), timeOf(readyAt(o)), fmtWait(minsBetween(readyAt(o)))])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: file })
  }

  return (
    <ImagingFrame
      actions={
        imgCan("export") && (
          <Button data-flow="im-read-export" variant="outline" onClick={exportList}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
      {crit.length > 0 && (
        <Notice
          tone="destructive"
          flow="im-crit-banner"
          title={t("banner", { n: crit.length })}
          action={
            imgCan("logCall") && (
              <Button data-flow="im-log-call" variant="destructive" onClick={() => setCalling(crit[0].o.id)} className="shrink-0">
                <Icon name="call-calling" size={20} />
                {t("logCall")}
              </Button>
            )
          }
        >
          <bdi>{t("bannerText", { text: b(crit[0].c.finding.text), name: b(crit[0].o.patient.name), doctor: doctorName(crit[0].o.orderedBy), time: timeOf(crit[0].c.deadline) })}</bdi>
        </Notice>
      )}

      <section aria-labelledby="img-read" data-tour="list" className="@container/rd flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/rd:p-5">
        <header className="flex flex-col gap-1">
          <h2 id="img-read" className="text-lg font-semibold text-foreground">
            {t("waitingTitle")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("waitingText", { n: total })}</p>
        </header>
        {queue.length === 0 ? (
          <EmptyState icon="tick-circle" title={t("empty")} description={t("emptyText")} className="py-12" />
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border @4xl/rd:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-[118px]" />
                  <col />
                  <col className="w-[230px]" />
                  <col className="w-[150px]" />
                  <col className="w-[86px]" />
                  <col className="w-[100px]" />
                  <col className="w-[96px]" />
                </colgroup>
                <thead className="bg-muted">
                  <tr>
                    {(["exam", "patient", "exams", "flags", "scanned", "waiting"] as const).map((k) => (
                      <th key={k} className="h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4">
                        {t(`col.${k}`)}
                      </th>
                    ))}
                    <th className="pe-4">
                      <span className="sr-only">{t("col.action")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((o, i) => {
                    const wait = minsBetween(readyAt(o))
                    const critical = uncalledCriticals(o).length > 0
                    return (
                      <tr key={o.id} className={cn("border-t", critical && "bg-destructive-soft")}>
                        <td className="px-1.5 py-2.5 ps-4">
                          <span className="inline-flex items-center gap-1.5 text-xs tabular-nums" dir="ltr">
                            {o.id}
                          </span>
                          {o.priority === "stat" && <PriorityChip priority="stat" className="mt-1 flex" />}
                        </td>
                        <td className="px-1.5 py-2.5">
                          <PatientWho o={o} sub={ar ? <>{age(o.patient)} · <Latin>{o.patient.mrn}</Latin></> : `${o.patient.mrn} · ${age(o.patient)}`} />
                        </td>
                        <td className="px-1.5 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {o.exams.filter((e) => e.status === "to_sign" || e.status === "to_report" || e.status === "scanning").map((e) => (
                              <ImgChip key={e.id} className="h-6">
                                {examName(e)}
                              </ImgChip>
                            ))}
                          </div>
                        </td>
                        <td className="px-1.5 py-2.5">
                          <ReadFlagChip flag={readFlag(o)} />
                        </td>
                        <td className="px-1.5 py-2.5 text-muted-foreground tabular-nums">{timeOf(readyAt(o))}</td>
                        <td className={cn("px-1.5 py-2.5 font-medium tabular-nums", wait > TARGET_MIN ? "text-destructive" : "text-foreground")}>
                          <bdi>{fmtWait(wait)}</bdi>
                        </td>
                        <td className="px-1.5 py-2.5 pe-4 text-end">
                          <Button data-flow={i === 0 ? "im-read-first" : undefined} size="sm" variant={i === 0 ? "default" : "outline"} asChild>
                            <Link href={examHref(o.id)}>{t("read")}</Link>
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col @4xl/rd:hidden">
              {queue.map((o, i) => {
                const wait = minsBetween(readyAt(o))
                return (
                  <li key={o.id} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
                    <div className="flex items-center gap-2.5">
                      <div className="min-w-0 flex-1">
                        <PatientWho o={o} sub={<bdi><Latin>{o.id}</Latin> · {timeOf(readyAt(o))}</bdi>} />
                      </div>
                      <Button data-flow={i === 0 ? "im-read-first" : undefined} variant="ghost" size="icon-sm" asChild>
                        <Link href={examHref(o.id)} aria-label={t("openExam", { no: o.id })}>
                          <Icon name="arrow-right-1" size={24} />
                        </Link>
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PriorityChip priority={o.priority} statOnly />
                      <ReadFlagChip flag={readFlag(o)} />
                      <span className={cn("text-xs font-medium tabular-nums", wait > TARGET_MIN ? "text-destructive" : "text-muted-foreground")}>
                        <bdi>{t("waitingFor", { time: fmtWait(wait) })}</bdi>
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
            <p className="text-xs text-muted-foreground">{t("showing", { shown: queue.length, total })}</p>
          </>
        )}
      </section>
      {calling && <CriticalCallDialog orderId={calling} onOpenChange={(o) => !o && setCalling(null)} />}
    </ImagingFrame>
  )
}

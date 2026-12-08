"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { COMPARE_DATE, COMPARE_NOTE, IMG_NOW, SIGNER, templateOf } from "../data"
import { canWrite, saveDraft, submitReport } from "../machine"
import { ImgCard, Notice, ltrRun } from "../parts"
import { examHref } from "../href"
import { imgCan } from "../roles"
import { applyStep } from "../store"
import { useImgText } from "../text"
import type { FindingFlag, ReportSection } from "../types"
import { ExamPage, useExam } from "./frame"
import { ExamHeader } from "./header"
import { CriticalBanner, useScanLine } from "./images"
import { ExamSide } from "./side"

const FLAGS: FindingFlag[] = ["normal", "mild", "abnormal", "critical"]
const same = (v: string) => ({ en: v, ar: v })

/**
 * Exam page · Write report (Images & findings tab, `/imaging/exam/write?no=…&exam=…`): the template's sections
 * (Section · Finding · Where · Normal · Flag) and the Impression. Save draft keeps it; Send to sign needs every
 * section and the impression, then the exam waits for the radiologist (a Critical row starts the call clock).
 */
export function ExamWrite() {
  const t = useTranslations("imaging.write")
  const tf = useTranslations("imaging.flag")
  const { order: o } = useExam()
  const { b, examName } = useImgText()
  const dates = useDates()
  const router = useRouter()
  const line = useScanLine()
  const examId = useSearchParams().get("exam") ?? o.exams.find(canWrite)?.id ?? ""
  const e = o.exams.find((x) => x.id === examId)
  const tpl = e?.report ? templateOf(e.report.templateId) : undefined
  const [rows, setRows] = React.useState<ReportSection[]>(() => e?.report?.sections ?? [])
  const [impression, setImpression] = React.useState(() => (e?.report ? b(e.report.impression) : ""))
  const [tried, setTried] = React.useState(false)
  const firstEmpty = React.useRef<HTMLInputElement | null>(null)
  // The section that was empty when the page opened (the guided workflow points at it while it's filled in).
  const [toFill] = React.useState(() => rows.find((r) => !b(r.text).trim())?.key)

  if (!e || !canWrite(e)) {
    return (
      <ExamPage>
        <ExamHeader order={o} />
        <Notice tone="info">{t("notWritable")}</Notice>
      </ExamPage>
    )
  }

  const filled = rows.filter((r) => b(r.text).trim()).length
  const missing = rows.filter((r) => !b(r.text).trim())
  const ok = rows.length > 0 && missing.length === 0 && impression.trim().length > 0
  const set = (key: string, patch: Partial<ReportSection>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch, abnormal: (patch.flag ?? r.flag) !== "normal" } : r)))
  const applyTemplate = () => {
    const tp = templateOf("ct-chest-trauma")
    if (!tp) return
    setRows((rs) => tp.sections.map((s) => rs.find((r) => r.key === s.key) ?? { key: s.key, name: s.name, text: same(""), flag: "normal", normal: s.normal }))
  }
  const templateId = e.report?.templateId ?? "free"

  const save = () => {
    const step = applyStep(o.id, (x) => saveDraft(x, e.id, rows, same(impression), SIGNER, templateId))
    if (step.ok) toast.success(t("saved"), { description: <bdi>{t("savedText", { exam: examName(e), no: ltrRun(e.id) })}</bdi> })
  }
  const submit = () => {
    setTried(true)
    if (!ok || !imgCan("write")) {
      firstEmpty.current?.focus()
      return
    }
    const crit = rows.find((r) => r.flag === "critical")
    const step = applyStep(o.id, (x) => {
      const d = saveDraft(x, e.id, rows, same(impression), SIGNER, templateId)
      return d.ok ? submitReport(d.order, e.id, IMG_NOW, SIGNER, crit ? same(`${b(crit.name)} · ${examName(e)}`) : undefined) : d
    })
    if (!step.ok) return
    toast.success(t("submitted"), { description: <bdi>{t(crit ? "submittedCritical" : "submittedText", { exam: examName(e) })}</bdi> })
    router.push(examHref(o.id))
  }

  const compare = COMPARE_NOTE[e.id]
  const firstKey = missing[0]?.key

  return (
    <ExamPage
      actions={
        <>
          <Button variant="outline" onClick={save} disabled={!imgCan("write")}>
            <Icon name="archive" size={24} />
            {t("save")}
          </Button>
          <Button data-flow="im-w-submit" onClick={submit} disabled={!imgCan("write")}>
            <Icon name="send-2" size={24} />
            {t("submit")}
          </Button>
        </>
      }
    >
      <ExamHeader order={o} />
      <CriticalBanner order={o} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ImgCard
          title={t("title", { exam: examName(e) })}
          text={<bdi>{`${line(e)} · ${e.contrast ? t("withContrast") : t("noContrast")}`}</bdi>}
          action={
            <Button variant="outline" size="sm" onClick={applyTemplate}>
              <Icon name="document-text" size={20} />
              {t("template")}
            </Button>
          }
          className="@container/wr"
        >
          {tpl && (
            <Notice tone="info">
              <bdi>{missing.length ? t("templateLine", { name: b(tpl.name), k: filled, n: rows.length, missing: missing.map((m) => b(m.name).toLowerCase()).join(", ") }) : t("templateDone", { name: b(tpl.name) })}</bdi>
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
                {rows.map((r) => {
                  const empty = !b(r.text).trim()
                  return (
                    <tr key={r.key} className={cn("border-t", empty && "bg-accent/50")}>
                      <td className="px-2 py-2 ps-4 font-medium text-foreground">{b(r.name)}</td>
                      <td className="px-2 py-2">
                        <Input
                          data-flow={r.key === toFill ? "im-w-finding" : undefined}
                          ref={r.key === firstKey ? firstEmpty : undefined}
                          value={b(r.text)}
                          onChange={(ev) => set(r.key, { text: same(ev.target.value) })}
                          placeholder={t("type")}
                          aria-label={t("findingFor", { section: b(r.name) })}
                          aria-invalid={(tried && empty) || undefined}
                          className="h-8"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input value={r.where ? b(r.where) : ""} onChange={(ev) => set(r.key, { where: same(ev.target.value) })} placeholder="—" aria-label={t("whereFor", { section: b(r.name) })} className="h-8" />
                      </td>
                      <td className="px-2 py-2 text-xs text-muted-foreground">{r.normal ? b(r.normal) : "—"}</td>
                      <td className="px-2 py-2 pe-4">
                        <FlagSelect value={r.flag ?? "normal"} onChange={(v) => set(r.key, { flag: v })} label={t("flagFor", { section: b(r.name) })} tf={tf} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 @3xl/wr:hidden">
            {rows.map((r) => {
              const empty = !b(r.text).trim()
              return (
                <li key={r.key} className={cn("flex flex-col gap-2 rounded-lg border p-3", empty && "border-primary bg-accent/50")}>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm font-medium">{b(r.name)}</span>
                    <span className="text-xs text-muted-foreground">{r.normal ? t("normalIs", { v: b(r.normal) }) : ""}</span>
                  </div>
                  <Input data-flow={r.key === toFill ? "im-w-finding" : undefined} value={b(r.text)} onChange={(ev) => set(r.key, { text: same(ev.target.value) })} placeholder={t("type")} aria-label={t("findingFor", { section: b(r.name) })} aria-invalid={(tried && empty) || undefined} />
                  <div className="grid grid-cols-2 gap-2">
                    <Input value={r.where ? b(r.where) : ""} onChange={(ev) => set(r.key, { where: same(ev.target.value) })} placeholder={t("col.where")} aria-label={t("whereFor", { section: b(r.name) })} />
                    <FlagSelect value={r.flag ?? "normal"} onChange={(v) => set(r.key, { flag: v })} label={t("flagFor", { section: b(r.name) })} tf={tf} />
                  </div>
                </li>
              )
            })}
          </ul>

          {compare && (
            <Notice tone="warning">
              <bdi>{b(compare).replace("{date}", dates.short(COMPARE_DATE[e.id]))}</bdi>
            </Notice>
          )}

          <Field label={t("impression")} required error={tried && !impression.trim() ? t("needImpression") : undefined}>
            {(p) => <Textarea {...p} data-flow="im-w-impression" rows={3} value={impression} onChange={(ev) => setImpression(ev.target.value)} />}
          </Field>
          {tried && missing.length > 0 && <p className="text-xs text-destructive">{t("needSections", { n: missing.length })}</p>}
        </ImgCard>
        <ExamSide order={o} />
      </div>
    </ExamPage>
  )
}

function FlagSelect({ value, onChange, label, tf }: { value: FindingFlag; onChange: (v: FindingFlag) => void; label: string; tf: (k: FindingFlag) => string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as FindingFlag)}>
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

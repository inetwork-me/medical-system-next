"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { IMG_NOW, IMG_TODAY, TECHNOLOGISTS, scannerOf, timeOf } from "../data"
import { canStart, startScan } from "../machine"
import { Notice, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { applyStep, useImagingOrder } from "../store"
import { useImgText } from "../text"

export const validTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/**
 * Overlay · Start scan: patient ID with 2 identifiers, a tick per exam (exams on the first exam's scanner are ticked;
 * unticked ones stay "to scan"), technologist, time, the metal / safety switch (required for MRI). Start swaps to the
 * "scan-started" toast.
 */
export function StartScanDialog({ orderId, onOpenChange }: { orderId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.start")
  const tp = useTranslations("imaging.priority")
  const { b, examName, staffName, ar } = useImgText()
  const o = useImagingOrder(orderId)
  const startable = React.useMemo(() => (o ? o.exams.filter(canStart) : []), [o])
  const [ids, setIds] = React.useState<string[]>(() => startable.filter((e) => e.scannerId === startable[0]?.scannerId).map((e) => e.id))
  const [idOk, setIdOk] = React.useState(false)
  const [tech, setTech] = React.useState(TECHNOLOGISTS[0].key)
  const [time, setTime] = React.useState(timeOf(IMG_NOW))
  const [metal, setMetal] = React.useState(false)
  if (!o) return null

  const picked = startable.filter((e) => ids.includes(e.id))
  const left = startable.filter((e) => !ids.includes(e.id))
  const mri = picked.some((e) => e.modality === "mr")
  const parts = [...new Set(picked.map((e) => b(e.bodyPart).toLowerCase()))]
  const partsText = ar ? parts.join(" و") : parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "")
  const ok = idOk && picked.length > 0 && validTime(time) && (!mri || metal) && imgCan("scan")
  const first = staffName(tech).split(" ")[0]

  const start = () => {
    if (!ok) return
    const step = applyStep(o.id, (x) => startScan(x, ids, tech, `${IMG_TODAY}T${time}`, metal))
    if (!step.ok) return
    onOpenChange(false)
    const scanner = picked[0].scannerId
    toast.success(t("toast"), { description: <bdi>{t("toastText", { exams: picked.map(examName).join(ar ? "، " : ", "), scanner: ltrRun(scanner) })}</bdi> })
  }

  const toggle = (id: string, on: boolean) => setIds((s) => (on ? [...s, id] : s.filter((x) => x !== id)))

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: b(o.patient.name) })}
      description={<bdi>{t("text", { no: ltrRun(o.id), n: startable.length, priority: o.priority === "stat" ? ` · ${tp("stat")}` : "" })}</bdi>}
      icon="scan"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-ss-start" onClick={start} disabled={!ok}>
          <Icon name="scan" size={20} />
          {t("confirm")}
        </Button>
      }
    >
      <label data-flow="im-ss-id" className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm font-medium">
        <Checkbox checked={idOk} onCheckedChange={(v) => setIdOk(v === true)} />
        {t("identifiers")}
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-xs font-medium text-foreground">{t("exams")}</legend>
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {startable.map((e) => (
            <li key={e.id} className="border-b last:border-b-0">
              <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm">
                <Checkbox checked={ids.includes(e.id)} onCheckedChange={(v) => toggle(e.id, v === true)} />
                <span className="min-w-0 flex-1">{t(e.contrast ? "examContrast" : "examPlain", { exam: examName(e) })}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{scannerOf(e.scannerId)?.partner ? t("partner") : e.scannerId}</bdi>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("tech")} required>
          {(p) => (
            <Select value={tech} onValueChange={setTech}>
              <SelectTrigger {...p} data-flow="im-ss-tech" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TECHNOLOGISTS.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {b(s.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("time")} required>
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              maxLength={5}
              placeholder="HH:MM"
              value={time}
              onChange={(e) => setTime(e.target.value.replace(/[^\d:]/g, ""))}
              aria-invalid={!validTime(time) || undefined}
              dir="ltr"
              startIcon={<Icon name="clock" size={20} />}
              className="tabular-nums rtl:text-right"
            />
          )}
        </Field>
      </div>

      <label data-flow="im-ss-metal" className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{partsText ? t("metal", { parts: partsText }) : t("metalNone")}</span>
          <span className="text-xs text-muted-foreground">{mri ? t("metalMri") : t("metalBy", { name: first })}</span>
        </span>
        <Switch checked={metal} onCheckedChange={setMetal} />
      </label>

      {left.length > 0 && <Notice tone="info">{t(left.length === 1 ? "leftOne" : "leftMany", { exam: examName(left[0]), n: left.length })}</Notice>}
    </ResponsiveDialog>
  )
}

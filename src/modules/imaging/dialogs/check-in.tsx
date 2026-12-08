"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ButtonGroup } from "@/components/ds/button-group"
import { testOf, type LabOrder } from "@/modules/labs/data"
import { bandFor, tubesFor } from "@/modules/labs/machine"
import { addOrder as addLabOrder, nextOrderNo as nextLabNo, nextTicket as nextLabTicket } from "@/modules/labs/store"
import { B, IMG_NOW, RECEPTION, scannerOf, timeOf } from "../data"
import { checkIn, isActive, kidneyWarning } from "../machine"
import { KvRow, Latin, PriorityChip, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { applyStep, getImagingOrder, nextTicket, useImagingOrders } from "../store"
import { useImgText } from "../text"
import type { ImagingOrder } from "../types"

type Scanned = { id: string; state: "in" | "already" | "held"; at: string }

/** A quick kidney test as a Lab order (only while Lab is on): kidney function, STAT, collected in the lab room. */
function orderKidneyTest(o: ImagingOrder): string {
  const no = nextLabNo()
  const p = o.patient
  const lab: LabOrder = {
    no,
    patient: { patientId: p.patientId, initials: p.initials, name: p.name, mrn: p.mrn, sex: p.sex, ageMonths: p.ageMonths, payer: p.payer },
    doctorId: o.orderedBy,
    clinicId: o.clinicId,
    priority: "stat",
    tests: ["kidney"],
    tubes: tubesFor(["kidney"]),
    panels: [
      {
        test: "kidney",
        state: "waiting",
        results: (testOf("kidney")?.analytes ?? []).map((a) => {
          const band = bandFor(a, p)
          return { analyte: a.key, value: null, unit: a.unit, refLow: band?.low, refHigh: band?.high, flag: null }
        }),
      },
    ],
    fasting: false,
    note: B(`Before contrast · ${o.id}`, `قبل الصبغة · ${o.id}`),
    place: "room",
    createdAt: IMG_NOW,
    ticket: nextLabTicket(),
    queuedAt: IMG_NOW,
    calls: [],
    events: [{ at: IMG_NOW, kind: "ordered", by: o.orderedBy }],
    verifyCode: `${no.slice(-3)}-KDN`,
  }
  addLabOrder(lab)
  return no
}

/**
 * Overlay · Check in patients (imaging reception): scan the wristband (or type the MRN) and each patient is checked in
 * the moment it's read. A contrast exam without a kidney test from the last 3 months stops first: "Check this
 * patient before the scan" — Do a quick kidney test first (a Lab order when Lab is on; otherwise it's ticked here)
 * or Don't scan today. Done swaps to the "patients-checked-in" toast.
 */
export function CheckInDialog({ initialMrn, onOpenChange }: { initialMrn?: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.checkIn")
  const { b, examName, age, doctorName } = useImgText()
  const orders = useImagingOrders()
  const [mrn, setMrn] = React.useState(initialMrn ?? "")
  const [error, setError] = React.useState<string | null>(null)
  const [held, setHeld] = React.useState<string | null>(null)
  const [list, setList] = React.useState<Scanned[]>([])
  const labOn = isModuleEnabled("lab")
  const can = imgCan("scan")

  const doCheckIn = (o: ImagingOrder, note?: { en: string; ar: string }) => {
    const step = applyStep(o.id, (x) => checkIn(x, IMG_NOW, RECEPTION, nextTicket(), note))
    if (step.ok) setList((l) => [{ id: o.id, state: "in", at: IMG_NOW }, ...l.filter((x) => x.id !== o.id)])
  }

  const add = () => {
    const v = mrn.trim().toUpperCase().replace(/^(\d)/, "MRN-$1")
    if (!v) return
    const o = orders.find((x) => x.patient.mrn.toUpperCase() === v && x.exams.some((e) => isActive(e) && e.status !== "reported"))
    if (!o) {
      setError(t("notFound", { mrn: v }))
      return
    }
    setError(null)
    setMrn("")
    if (!o.exams.some((e) => e.status === "ordered")) {
      const at = o.exams.map((e) => e.checkedInAt).filter(Boolean).sort()[0] ?? IMG_NOW
      setList((l) => [{ id: o.id, state: "already", at }, ...l.filter((x) => x.id !== o.id)])
      return
    }
    if (kidneyWarning(o)) {
      setHeld(o.id)
      return
    }
    doCheckIn(o)
  }

  const heldOrder = held ? getImagingOrder(held) : undefined
  const warn = heldOrder ? kidneyWarning(heldOrder) : null

  const quickTest = () => {
    if (!heldOrder) return
    if (labOn) {
      const no = orderKidneyTest(heldOrder)
      doCheckIn(heldOrder, B(`Quick kidney test ordered · ${no}`, `انطلب تحليل كلى سريع · ${no}`))
      toast.success(t("labToast"), { description: <bdi>{t("labToastText", { no: ltrRun(no), name: b(heldOrder.patient.name) })}</bdi> })
    } else {
      doCheckIn(heldOrder, B("Quick kidney test done at reception", "انسوّى تحليل كلى سريع عند الاستقبال"))
    }
    setHeld(null)
  }
  const notToday = () => {
    if (!heldOrder) return
    setList((l) => [{ id: heldOrder.id, state: "held", at: IMG_NOW }, ...l])
    toast.message(t("heldToast", { name: b(heldOrder.patient.name) }), { description: t("heldToastText", { doctor: doctorName(heldOrder.orderedBy) }) })
    setHeld(null)
  }

  const done = list.filter((x) => x.state === "in").length
  const finish = () => {
    onOpenChange(false)
    if (done) toast.success(t("toast", { n: done }), { description: t("toastText") })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="scan-barcode"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("close")}
        </Button>
      }
      primary={
        <Button data-flow="im-ci-done" onClick={finish} disabled={!done}>
          {t("done", { n: done })}
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-primary/50 bg-accent/40 p-4 text-center">
        <Icon name="scan-barcode" size={28} className="text-primary" />
        <span className="text-sm font-medium text-foreground">{t("ready")}</span>
        <span className="text-xs text-muted-foreground">{t("readyText")}</span>
      </div>

      <Field label={t("mrn")} error={error ?? undefined}>
        {(p) => (
          <div className="flex gap-2">
            <Input
              {...p}
              data-flow="im-ci-mrn"
              value={mrn}
              onChange={(e) => setMrn(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="MRN-15530"
              dir="ltr"
              className="flex-1 tabular-nums rtl:text-right"
              disabled={!can}
            />
            <Button data-flow="im-ci-add" variant="outline" onClick={add} disabled={!can || !mrn.trim()}>
              {t("add")}
            </Button>
          </div>
        )}
      </Field>

      {heldOrder && warn && (
        <section data-flow="im-ci-warn" className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-warning-soft-foreground" aria-live="polite">
          <div className="flex items-start gap-2.5">
            <Icon name="warning-2" size={20} className="mt-px shrink-0" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{t("warnTitle")}</span>
              <span className="text-xs">
                <bdi>
                  {b(heldOrder.patient.name)} · {heldOrder.exams.filter((e) => e.contrast).map(examName).join(" · ")} · <Latin>{heldOrder.id}</Latin>
                </bdi>
              </span>
            </div>
          </div>
          <dl className="flex flex-col rounded-md bg-card p-3 text-foreground">
            <KvRow label={t("room")}>
              <bdi>{heldOrder.exams[0].scannerId === "PARTNER" ? t("partner") : `${heldOrder.exams[0].scannerId} · ${scannerOf(heldOrder.exams[0].scannerId)?.model ?? ""}`}</bdi>
            </KvRow>
            <KvRow label={t("lastKidney")} tone="text-destructive">
              {warn.months === null ? t("noKidney") : <bdi>{t("kidneyAgo", { n: warn.months, egfr: warn.egfr ?? 0 })}</bdi>}
            </KvRow>
            <KvRow label={t("why")}>{t("whyText")}</KvRow>
          </dl>
          <ButtonGroup stack="sm">
            <Button variant="destructive" onClick={notToday}>
              {t("notToday")}
            </Button>
            <Button data-flow="im-ci-quick" onClick={quickTest}>{labOn ? t("quickTest") : t("quickTestTick")}</Button>
          </ButtonGroup>
        </section>
      )}

      {list.length > 0 && (
        <section data-flow="im-ci-list" className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-foreground">{t("scannedNow", { n: list.length })}</h3>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {list.map((x) => {
              const o = orders.find((y) => y.id === x.id)
              if (!o) return null
              return (
                <li key={x.id} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                  <Avatar size="sm">
                    <AvatarFallback>{o.patient.initials}</AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{b(o.patient.name)}</span>
                      <PriorityChip priority={o.priority} statOnly />
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>
                        {o.exams.filter(isActive).slice(0, 2).map(examName).join(" · ")} · {age(o.patient)} · <Latin>{o.id}</Latin>
                      </bdi>
                    </span>
                  </div>
                  <span className={x.state === "in" ? "text-xs font-medium text-success" : x.state === "held" ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
                    <bdi>{t(`state.${x.state}`, { time: timeOf(x.at) })}</bdi>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </ResponsiveDialog>
  )
}

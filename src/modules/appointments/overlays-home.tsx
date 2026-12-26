"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { bi, type Bi } from "@/lib/mock/bi"
import { GROUP_ROW, primaryFirst } from "@/lib/button-order"
import { useHomeVisits } from "@/lib/home-visits"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { PATIENTS as BILL_PATIENTS, vatRuleOf, type Invoice, type InvoiceLine, type PatientKey as BillKey } from "@/modules/billing/data"
import { nextInvoiceNo, recordPayment, totals } from "@/modules/billing/rules"
import { addInvoice, getInvoices, saveInvoice } from "@/modules/billing/store"
import { addHomeVisitRecord, recordsKeyOf } from "@/modules/records/store"
import { blockedForSale, sellOrderCompare } from "@/modules/stock/rules"
import { dispenseFromBatch, useBatches, useProduct } from "@/modules/stock/store"
import { collectIntoCustody } from "@/modules/treasury/cash-store"
import { addDays, hhmm, isClosed, NOW_MIN, servicesFor, TODAY, type Appointment, type HomeStatus } from "./data"
import { homeTimeFree, mapsHref, useAddress } from "./home"
import { roleOf, travelMin, useAddressText } from "./home-ui"
import { KV, useFacts } from "./overlay-facts"
import type { OverlayKind } from "./overlays"
import { useAppointmentActions, useAppointmentsOn, type LiveAppointment } from "./store"
import { clinicName } from "@/modules/clinics/data"

/**
 * Overlays · Appointment details · Home visit (v13.0): end sheet on md+, bottom sheet on mobile. Blue status badge with
 * the ETA, details rows, the address card (Open in Maps · Call), the timeline Booked → Reminder sent → On the way →
 * Arrived → Completed (future steps dimmed), and the primary action that follows the status: On my way → Arrived →
 * Complete visit. Complete home visit records the vaccine / session, takes the fee and updates Stock, Records, Billing
 * and Treasury — each part skipped when that module is off for the branch.
 */

const STAFF_PERSON: Record<string, string> = { nh: "huda", pt: "bandar" }
const VACCINE = "vaxigrip-tetra"
const BRANCH = "olaya"
/** v15.2: the Home healthcare clinic's name from the Clinics seed. */
const HOME_CARE: Bi = clinicName("homecare")

/** Where the shot went (stored on the record in both languages). */
const SITES: Record<string, Bi> = {
  leftArm: { en: "Left arm · deltoid", ar: "الذراع اليسار · العضلة الدالية" },
  rightArm: { en: "Right arm · deltoid", ar: "الذراع اليمين · العضلة الدالية" },
  leftThigh: { en: "Left thigh · vastus lateralis", ar: "الفخذ اليسار · العضلة الجانبية" },
  rightThigh: { en: "Right thigh · vastus lateralis", ar: "الفخذ اليمين · العضلة الجانبية" },
}
const EXERCISES = ["kneeBends", "quadSets", "bridges", "balance", "walking", "stairs", "hamstring", "shoulder"] as const

/** About when the nurse gets there: the visit time, or later if they left late (drive time from the distance). */
export const etaOf = (a: Appointment) => {
  const h = a.home!
  return h.onTheWayAt === undefined ? a.start : Math.max(a.start, h.onTheWayAt + travelMin(h.km))
}
/** "Now" for a step: the clock today; on a demo day it's when the step would happen around the visit. */
const stepTime = (a: Appointment, step: "onTheWay" | "arrived" | "completed") => {
  if (a.date === TODAY) return NOW_MIN
  const h = a.home!
  if (step === "onTheWay") return a.start - travelMin(h.km)
  if (step === "arrived") return etaOf(a) - 2
  return (h.arrivedAt ?? a.start) + a.duration + 5
}
/** 150 · 172.50 (no decimals when whole). */
const money = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/* ================================================================== details */

export function HomeDetailsSheet({ a, open: isOpen, onOpenChange, onAction }: { a: LiveAppointment; open: boolean; onOpenChange: (o: boolean) => void; onAction: (k: OverlayKind) => void }) {
  const t = useTranslations("appointments.home")
  const to = useTranslations("appointments.ov")
  const tl = useTranslations("appointments.list")
  const locale = useLocale()
  const mobile = useIsMobile()
  const dates = useDates()
  const f = useFacts(a)
  const h = a.home!
  const address = useAddress(h.addressId)
  const addr = useAddressText()
  const { homeStep } = useAppointmentActions()
  const role = roleOf(a.doctor)
  const status: HomeStatus | "cancelled" = a.status === "cancelled" ? "cancelled" : h.status
  const live = status === "booked" || status === "onTheWay"
  const eta = hhmm(etaOf(a))

  const badgeTone: StatusTone = status === "completed" ? "success" : status === "notHome" || status === "cancelled" ? "destructive" : "info"
  const badge =
    status === "completed"
      ? t("details.badge.completed", { time: hhmm(h.completedAt ?? a.start + a.duration) })
      : status === "arrived"
        ? t("details.badge.arrived", { role, time: hhmm(h.arrivedAt ?? a.start) })
        : t(`details.badge.${status}`, { role, time: eta })

  const staffShort = t(`staffShort.${a.doctor === "pt" ? "pt" : "nh"}`)
  const onMyWay = () => {
    const at = stepTime(a, "onTheWay")
    homeStep(a.id, { status: "onTheWay", onTheWayAt: at })
    toast.success(t("toast.onTheWay"), {
      description: t("toast.onTheWayText", { staff: staffShort, role, time: hhmm(Math.max(a.start, at + travelMin(h.km))) }),
      action: { label: tl("toast.undo"), onClick: () => homeStep(a.id, { status: "booked", onTheWayAt: undefined }) },
    })
  }
  const arrived = () => {
    const at = stepTime(a, "arrived")
    const from = a.status
    homeStep(a.id, { status: "arrived", arrivedAt: at }, "arrived")
    toast.success(t("toast.arrived"), {
      description: t("toast.arrivedText", { staff: staffShort, role, time: hhmm(at) }),
      action: { label: tl("toast.undo"), onClick: () => homeStep(a.id, { status: "onTheWay", arrivedAt: undefined }, from) },
    })
  }

  const header = (
    <>
      <span className="text-lg font-semibold">{f.name}</span>
      <span className="text-xs text-muted-foreground">{t("details.meta", { mrn: f.mrn, age: f.age })}</span>
    </>
  )

  const next =
    status === "booked" ? (
      <Button onClick={onMyWay}>
        <Icon name="routing-2" size={24} />
        {t("details.onMyWay")}
      </Button>
    ) : status === "onTheWay" ? (
      <Button onClick={arrived}>
        <Icon name="house" size={24} />
        {t("details.arrived")}
      </Button>
    ) : status === "arrived" ? (
      <Button onClick={() => onAction("complete")}>
        <Icon name="tick-circle" size={24} />
        {t("details.complete")}
      </Button>
    ) : (
      <Button asChild>
        <Link href={`/appointments/new?doctor=${a.doctor}${f.p ? `&patient=${f.p.id}` : ""}`}>
          <Icon name="calendar-add" size={24} />
          {to("details.rebook")}
        </Link>
      </Button>
    )
  const reschedule = live && (
    <Button variant="outline" onClick={() => onAction("reschedule")}>
      <Icon name="calendar-2" size={24} />
      {to("details.reschedule")}
    </Button>
  )

  // Timeline: done steps, then the next one (amber, dimmed) and the rest (dimmed) as "Not yet".
  const order: HomeStatus[] = ["booked", "onTheWay", "arrived", "completed"]
  const reached = status === "notHome" || status === "cancelled" ? order.indexOf(h.arrivedAt !== undefined ? "arrived" : h.onTheWayAt !== undefined ? "onTheWay" : "booked") : order.indexOf(status)
  const reminded = a.reminded && h.bookedOn < a.date
  type Step = { key: string; icon: IconName; title: string; meta: string; done: boolean; bad?: boolean }
  const steps: Step[] = [
    { key: "booked", icon: "calendar-tick", title: t("details.ev.booked", { via: f.via }), meta: t("details.ev.bookedMeta", { who: f.bookedBy, date: dates.dayMonth(f.bookedOn) }), done: true },
    { key: "reminder", icon: "sms", title: t("details.ev.reminder"), meta: reminded ? t("details.ev.reminderMeta", { date: dates.dayMonth(addDays(a.date, -1)) }) : t("details.ev.notYet"), done: reminded },
    { key: "onTheWay", icon: "routing-2", title: t("details.ev.onTheWay", { role }), meta: h.onTheWayAt !== undefined ? t("details.ev.onTheWayMeta", { time: hhmm(h.onTheWayAt) }) : t("details.ev.notYet"), done: reached >= 1 },
    { key: "arrived", icon: "profile-2user", title: t("details.ev.arrived", { role }), meta: h.arrivedAt !== undefined ? t("details.ev.arrivedMeta", { time: hhmm(h.arrivedAt) }) : t("details.ev.notYet"), done: reached >= 2 },
    ...(status === "notHome"
      ? [{ key: "notHome", icon: "close-circle" as IconName, title: t("details.ev.notHome"), meta: dates.dayMonth(a.date), done: true, bad: true }]
      : status === "cancelled"
        ? [{ key: "cancelled", icon: "close-circle" as IconName, title: to("details.ev.cancelled"), meta: dates.dayMonth(a.date), done: true, bad: true }]
        : [{ key: "completed", icon: "tick-square" as IconName, title: t("details.ev.completed"), meta: h.completedAt !== undefined ? t("details.ev.completedMeta", { time: hhmm(h.completedAt) }) : t("details.ev.notYet"), done: reached >= 3 }]),
  ]
  const ended = status === "notHome" || status === "cancelled"
  const shown = ended ? steps.filter((s) => s.done) : steps
  const lastDone = shown.reduce((i, s, k) => (s.done ? k : i), -1)

  const body = (
    <div className="flex flex-col gap-4">
      <StatusBadge tone={badgeTone}>{badge}</StatusBadge>
      <KV
        rows={[
          [to("details.dateTime"), `${f.when} · ${f.range}`],
          [t("details.staff"), f.doctor],
          [t("details.where"), address ? addr.short(address) : "—"],
          [to("details.service"), f.reason],
          [to("details.insurance"), f.plan ? t("details.insured", { plan: f.plan, fee: h.fee }) : t("details.selfPay", { fee: h.fee })],
          [to("details.bookedBy"), to("details.bookedByValue", { who: f.bookedBy, date: dates.dayMonth(f.bookedOn), via: t(`details.bookedVia.${f.via}`) })],
        ]}
      />
      {address && (
        <section className="flex flex-col gap-2 rounded-lg border p-3" aria-label={t("details.address")}>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Icon name="house" size={20} className="text-primary" />
            {t("details.address")}
          </span>
          <span className="text-sm font-medium">{addr.street(address)}</span>
          <span className="text-xs text-muted-foreground">{[bi(h.access, locale), h.phone && `\u2066${h.phone}\u2069`].filter(Boolean).join(" · ")}</span>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="outline" size="sm" asChild>
              <a href={mapsHref(address)} target="_blank" rel="noopener noreferrer">
                <Icon name="routing-2" size={24} />
                {t("details.openMaps")}
              </a>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href={`tel:${h.phone.replace(/\s+/g, "")}`}>
                <Icon name="call" size={24} />
                {t("details.call")}
              </a>
            </Button>
          </div>
        </section>
      )}
      <span className="text-xs font-medium">{t("details.timeline")}</span>
      <ol className="flex flex-col">
        {shown.map((s, i) => {
          const current = i === lastDone && !s.bad
          const upNext = !s.done && i === lastDone + 1
          return (
            <li key={s.key} className={cn("flex gap-2.5 py-1.5", !s.done && "opacity-60")}>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full",
                  s.bad ? "bg-destructive-soft text-destructive-soft-foreground" : current ? "bg-success-soft text-success-soft-foreground" : upNext ? "bg-warning-soft text-warning-soft-foreground" : "bg-muted text-muted-foreground"
                )}
              >
                <Icon name={current ? "tick-circle" : s.icon} size={14} />
              </span>
              <span className="flex min-w-0 flex-col text-xs">
                <span className={cn("font-medium", !s.done && "text-muted-foreground")}>{s.title}</span>
                <span className="text-muted-foreground">{s.meta}</span>
              </span>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        {live && (
          <Button variant="outline" size="sm" onClick={() => onAction("sms")}>
            <Icon name="sms" size={24} />
            {to("details.sendReminder")}
          </Button>
        )}
        {(live || status === "arrived") && (
          <Button variant="outline" size="sm" onClick={() => onAction("notHome")}>
            <Icon name="close-circle" size={24} />
            {t("details.notHome")}
          </Button>
        )}
        {live && (
          <Button variant="outline" size="sm" onClick={() => onAction("cancel")}>
            {to("details.cancelAppt")}
          </Button>
        )}
      </div>
    </div>
  )

  if (mobile) {
    return (
      <Drawer open={isOpen} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerHeader className="items-start text-start">
            <DrawerTitle className="flex flex-col gap-1">{header}</DrawerTitle>
            <DrawerDescription className="sr-only">{f.range}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-2">{body}</div>
          <div className="flex flex-col gap-2 p-4 *:h-10 *:w-full">
            {next}
            {reschedule}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent side="end" showCloseButton={false} className="w-110 gap-5 p-6 sm:max-w-110">
        <div className="flex items-start gap-3">
          <SheetTitle className="flex min-w-0 flex-1 flex-col gap-1">{header}</SheetTitle>
          <SheetDescription className="sr-only">{f.range}</SheetDescription>
          <Button variant="ghost" size="icon-sm" aria-label={to("close")} onClick={() => onOpenChange(false)}>
            <Icon name="close-circle" size={24} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
        <div className="flex justify-end">
          <div className={cn(GROUP_ROW, "gap-2")}>
            {primaryFirst(
              <>
                {reschedule}
                {next}
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/* ================================================================== complete home visit */

type Pay = "mada" | "cash" | "later"

export function CompleteHomeVisitDialog({ a, onOpenChange }: { a: LiveAppointment; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("appointments.home.complete")
  const th = useTranslations("appointments.home")
  const to = useTranslations("appointments.ov")
  const locale = useLocale()
  const dates = useDates()
  const f = useFacts(a)
  const h = a.home!
  const settings = useHomeVisits()
  const on = useAppointmentsOn()
  const { homeStep, collect, book } = useAppointmentActions()
  const role = roleOf(a.doctor)
  const first = th(`staffFirst.${a.doctor === "pt" ? "pt" : "nh"}`)
  const vaccine = h.kind === "vaccine"

  // Modular: each part only when its module is on for the branch.
  // The batches here are the sample ones: off on the API session until home visits run on it.
  const sample = useAuthMode() !== "api"
  const stockOn = sample && isTabEnabled("stock", "batches")
  const billingOn = isModuleEnabled("billing")
  const treasuryOn = isModuleEnabled("treasury")
  const recordsOn = isModuleEnabled("records")

  const product = useProduct(VACCINE)
  const allBatches = useBatches()
  const batches = React.useMemo(() => allBatches.filter((b) => b.productId === VACCINE && b.branch === BRANCH && b.qty > 0 && !blockedForSale(b)).sort(sellOrderCompare), [allBatches])
  const askBatch = vaccine && stockOn
  const [batchId, setBatchId] = React.useState<string | undefined>(() => batches[0]?.id)
  const batch = batches.find((b) => b.id === batchId)
  const [site, setSite] = React.useState("leftArm")
  const [observed, setObserved] = React.useState(true)
  const [session, setSession] = React.useState("")
  const [exercises, setExercises] = React.useState<string[]>([])
  const [painBefore, setPainBefore] = React.useState<string | undefined>(undefined)
  const [painAfter, setPainAfter] = React.useState<string | undefined>(undefined)
  const [nextOn, setNextOn] = React.useState(false)
  const [nextDate, setNextDate] = React.useState<string | undefined>(undefined)
  const [pay, setPay] = React.useState<Pay>("mada")
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)

  const nextFree = (() => {
    if (!nextDate) return false
    if (nextDate <= a.date || isClosed(nextDate)) return false
    return homeTimeFree(a.doctor, nextDate, a.start, a.duration, on(nextDate), settings.bufferMin)
  })()
  const errors = {
    batch: askBatch && !batch ? (batches.length ? t("batchRequired") : t("noBatch", { name: product ? bi(product.short, locale) : "—" })) : undefined,
    session: !vaccine && !session.trim() ? t("sessionRequired") : undefined,
    exercises: !vaccine && !exercises.length ? t("exercisesRequired") : undefined,
    next: !vaccine && nextOn ? (!nextDate ? t("nextRequired") : !nextFree ? t("nextTaken", { staff: f.doctor, time: hhmm(a.start) }) : undefined) : undefined,
  }
  const bad = Object.values(errors).some(Boolean)
  const exp = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`

  const confirm = () => {
    setTried(true)
    if (bad) return
    const done = stepTime(a, "completed")
    const at = `${a.date}T${hhmm(done)}`
    const svc = servicesFor(a.doctor).find((s) => s.key === h.service)
    const pid = f.p?.id ?? ""

    // Stock: one dose off the batch she used.
    if (askBatch && batch) dispenseFromBatch(batch.id, 1, a.id)

    // Medical records: the vaccination entry (or the session) on the patient's file.
    if (recordsOn) {
      const key = recordsKeyOf(pid, a.patient?.en)
      const name = svc?.name ?? { en: "Home visit", ar: "زيارة منزلية" }
      const text: Bi = vaccine
        ? {
            en: `Home visit · ${product?.short.en ?? "Flu vaccine"}${batch ? ` lot ${batch.batchNo}` : ""} · ${SITES[site].en}${observed ? " · no reaction" : ""}`,
            ar: `زيارة منزلية · ${product?.short.ar ?? "لقاح الإنفلونزا"} · ${SITES[site].ar}${observed ? " · ما فيه أعراض" : ""}${batch ? ` · ${batch.batchNo}` : ""}`,
          }
        : {
            en: `Home visit · ${name.en} · ${exercises.length} exercises${painBefore && painAfter ? ` · pain ${painBefore} → ${painAfter}` : ""}`,
            ar: `زيارة منزلية · ${name.ar} · ${exercises.length} تمارين${painBefore && painAfter ? ` · الألم ${painBefore} ← ${painAfter}` : ""}`,
          }
      addHomeVisitRecord(
        key,
        { date: a.date, text },
        vaccine
          ? {
              ref: a.id,
              date: a.date,
              vaccine: product?.short ?? name,
              lot: batch?.batchNo,
              expiry: batch?.expiry,
              site: SITES[site],
              observed,
              by: { en: f.doctor, ar: f.doctor },
              where: HOME_CARE,
              note: note.trim() || undefined,
            }
          : undefined
      )
    }

    // Billing: the invoice for the visit (service + home visit fee), paid now or left open.
    let amount = h.fee
    if (billingOn) {
      const entry = Object.entries(BILL_PATIENTS).find(([, p]) => ("patientId" in p && p.patientId === pid) || p.name.en === a.patient?.en)
      if (entry) {
        const [key, p] = entry as [BillKey, (typeof BILL_PATIENTS)[BillKey]]
        const file = "file" in p ? p.file : undefined
        const rule = vatRuleOf(file?.vat ?? "standard")
        const insured = file?.payer === "insurance"
        const line = (code: string, item: Bi, price: number): InvoiceLine => ({ serviceCode: code, item, qty: 1, price, vatRate: rule.rate, vatRule: rule.key, source: { kind: "procedure", ref: a.id } })
        // Insured: the payer covers the service on the visit claim; the home visit fee is the patient's.
        const lines = [
          ...(!insured && svc ? [line(`HV-${svc.key.toUpperCase()}`, svc.name, svc.fee)] : []),
          line("HV-FEE", { en: `Home visit fee · ${h.km} km`, ar: `رسوم زيارة منزلية · ${h.km} كم` }, h.fee),
        ]
        const all = getInvoices()
        const existing = all.find((x) => x.visitId === a.id)
        const uuid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `hv-${Date.now().toString(16)}`
        let inv: Invoice = existing
          ? { ...existing, lines }
          : {
              no: nextInvoiceNo(
                all.map((x) => x.no),
                at
              ),
              issuedAt: at,
              patient: key,
              visitId: a.id,
              visitAt: `${a.date}T${hhmm(a.start)}`,
              clinic: HOME_CARE,
              doctor: "",
              payer: "cash",
              lines,
              copay: { pct: 100 },
              payments: [],
              zatca: { uuid, hash: `sha256:${uuid.replace(/-/g, "").slice(0, 16)}`, qr: "", status: "pending", type: "simplified" },
              events: [],
              note: insured && svc ? { en: `${svc.name.en}: billed to the insurer on the visit claim`, ar: `${svc.name.ar}: على التأمين في مطالبة الزيارة` } : undefined,
            }
        amount = totals(inv).balance
        if (pay !== "later" && amount > 0)
          inv = recordPayment(inv, {
            invoiceNo: inv.no,
            amount,
            method: pay === "mada" ? "mada" : "cash",
            terminal: pay === "mada" ? `HV-${first}` : undefined,
            by: STAFF_PERSON[a.doctor] ?? "",
            byName: { en: f.doctor, ar: f.doctor },
            at,
            smsReceipt: true,
          })
        if (existing) saveInvoice(inv)
        else addInvoice(inv)
      }
    }
    // Treasury: cash goes into the nurse's custody until she hands it in.
    if (pay === "cash" && treasuryOn) collectIntoCustody({ person: STAFF_PERSON[a.doctor] ?? "huda", amount, note: { en: `${f.name} · ${a.id}`, ar: `${f.name} · ${a.id}` } })
    if (pay !== "later") collect(a.id)

    homeStep(a.id, { status: "completed", completedAt: done }, "completed")

    // Physio: the next session at the same time.
    let nextText = ""
    if (!vaccine && nextOn && nextDate) {
      book({
        id: `hv-${nextDate}-${a.doctor}-${a.start}-${pid || a.id}`,
        date: nextDate,
        doctor: a.doctor,
        start: a.start,
        duration: a.duration,
        patient: a.patient,
        reason: a.reason,
        status: "booked",
        home: { ...h, status: "booked", onTheWayAt: undefined, arrivedAt: undefined, completedAt: undefined, bookedOn: TODAY, bookedVia: "desk", bookedBy: { en: first, ar: first } },
      })
      nextText = th("toast.nextBooked", { date: `${dates.weekdayShort(nextDate)} ${dates.dayMonth(nextDate)}`, time: hhmm(a.start) })
    }

    onOpenChange(false)
    const parts = [
      recordsOn ? (vaccine ? th("toast.vaccineAdded", { name: f.first }) : th("toast.sessionAdded", { name: f.first })) : th("toast.visitSaved"),
      pay === "later" ? (billingOn ? th("toast.billLater", { n: money(amount) }) : "") : th("toast.collected", { n: money(amount) }),
      nextText,
    ].filter(Boolean)
    toast.success(th("toast.done"), { description: parts.join(" · ") })
  }

  const pain = (label: string, value: string | undefined, set: (v: string) => void) => (
    <Field label={label}>
      {(p) => (
        <Select value={value} onValueChange={set}>
          <SelectTrigger {...p} className="w-full">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 11 }, (_, n) => (
              <SelectItem key={n} value={String(n)}>
                {t("painValue", { n })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="house"
      title={t("title")}
      description={t("sub", { name: f.name, kind: h.kind, role, time: hhmm(h.arrivedAt ?? a.start) })}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {to("cancel")}
        </Button>
      }
      primary={
        <Button onClick={confirm}>
          <Icon name="tick-circle" size={24} />
          {t("confirm")}
        </Button>
      }
    >
      {vaccine ? (
        <>
          {askBatch && (
            <Field label={t("batch")} required error={tried ? errors.batch : undefined}>
              {(p) => (
                <Select value={batch?.id} onValueChange={setBatchId}>
                  <SelectTrigger {...p} className="w-full">
                    <SelectValue placeholder={t("batchPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {batches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {t("batchOption", { name: product ? bi(product.short, locale) : b.productId, lot: b.batchNo, exp: exp(b.expiry) })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label={t("site")} required>
            {(p) => (
              <Select value={site} onValueChange={setSite}>
                <SelectTrigger {...p} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(SITES).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {bi(v, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={observed} onCheckedChange={(v) => setObserved(v === true)} />
            {t("observed")}
          </label>
        </>
      ) : (
        <>
          <Field label={t("sessionNotes")} required error={tried ? errors.session : undefined}>
            <Textarea value={session} onChange={(e) => setSession(e.target.value)} placeholder={t("sessionPlaceholder")} className="min-h-16" />
          </Field>
          <fieldset className="flex flex-col gap-1.5" aria-invalid={(tried && !!errors.exercises) || undefined}>
            <legend className="mb-1.5 text-xs font-medium">
              {t("exercises")}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {EXERCISES.map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                  <Checkbox checked={exercises.includes(k)} onCheckedChange={(v) => setExercises((xs) => (v === true ? [...xs, k] : xs.filter((x) => x !== k)))} />
                  {t(`ex.${k}`)}
                </label>
              ))}
            </div>
            {tried && errors.exercises && <p className="text-xs text-destructive">{errors.exercises}</p>}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            {pain(t("painBefore"), painBefore, setPainBefore)}
            {pain(t("painAfter"), painAfter, setPainAfter)}
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <Checkbox checked={nextOn} onCheckedChange={(v) => setNextOn(v === true)} className="mt-0.5" />
            <span className="flex flex-col gap-0.5">
              {t("next")}
              <span className="text-xs text-muted-foreground">{t("nextText", { time: hhmm(a.start), staff: f.doctor })}</span>
            </span>
          </label>
          {nextOn && (
            <Field label={t("nextDate")} required error={tried ? errors.next : undefined}>
              {(p) => (
                <DatePicker
                  {...p}
                  value={nextDate ? new Date(`${nextDate}T12:00:00`) : undefined}
                  onChange={(d) => setNextDate(d ? iso(d) : undefined)}
                  placeholder={t("nextDatePlaceholder")}
                />
              )}
            </Field>
          )}
        </>
      )}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium" id="hv-fee">
          {t("fee", { n: h.fee })}
        </span>
        <RadioGroup value={pay} onValueChange={(v) => setPay(v as Pay)} className="gap-2" aria-labelledby="hv-fee">
          <RadioOption value="mada" title={t("pay.mada", { name: first })} />
          <RadioOption value="cash" title={treasuryOn ? t("pay.cash", { name: first }) : t("pay.cashOnly")} />
          {billingOn && <RadioOption value="later" title={t("pay.later")} />}
        </RadioGroup>
      </div>
      <Field label={t("note")}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} />
      </Field>
      {tried && bad && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          {t("errors")}
        </p>
      )}
    </ResponsiveDialog>
  )
}

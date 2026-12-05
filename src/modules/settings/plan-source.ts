"use client"

import * as React from "react"

import {
  ApiError,
  buyAddon,
  changePlan,
  getPlan,
  invoicesPdf,
  type ApiAddonId,
  type ApiBilling,
  type ApiPlanDef,
  type ApiSubInvoice,
  type PlanPage,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { useAuthMode } from "@/components/shell/session"
import { daysBetween, userCounts } from "./checks"
import { ADDONS, PAYMENT, PLAN, PLANS, SET_TODAY, SUB_INVOICES, YEARLY_MONTHS, type AddonId, type PlanId, type SubInvoice } from "./data"
import { savePlan, useBranches, usePlan, useUsers, writeAudit } from "./store"
import type { Bi } from "@/lib/mock/bi"

/** What a plan is (name, price, what it holds). `branches` empty means any number. */
export type PlanDef = { name: Bi; monthly: number; branches: number | null; users: number; inpatients?: boolean }

/** The page's data in one shape, from the API or from the sample build. */
export type PlanView = {
  id: PlanId
  def: PlanDef
  billing: "yearly" | "monthly"
  /** YYYY-MM-DD */
  renews: string
  /** The centre's today (the server's date on the real session). */
  today: string
  daysLeft: number
  yearlyMonths: number
  termDays: Record<"yearly" | "monthly", number>
  plans: Record<PlanId, PlanDef>
  users: { used: number; limit: number }
  branches: { used: number; limit: number | null }
  sms: { used: number; quota: number }
  whatsapp: { used: number; quota: number }
  storageGb: { used: number; quota: number }
  /** False while the plan's SMS, WhatsApp and storage figures are not confirmed (D58): the page labels them. */
  figuresConfirmed: boolean
  /** The add-ons that are on. */
  addons: AddonId[]
  prices: Record<AddonId, number>
  payment: { method: Bi; email: string | null; vat: string | null }
  invoices: SubInvoice[]
  /** How many invoices there are in all (the list shows the newest; the PDF holds every one). */
  invoicesTotal: number
}

export type ChangeResult = { ok: true; invoiceNo: string | null } | { ok: false; kind: "fit" | "same" | "failed" }
export type BuyResult = { ok: true; invoiceNo: string } | { ok: false; kind: "failed" }

export type PlanSource = {
  view: PlanView | null
  state: "loading" | "error" | "ready"
  reload: () => void
  /** True on the real session; false in the sample build. */
  live: boolean
  change: (plan: PlanId, billing: "yearly" | "monthly") => Promise<ChangeResult>
  buy: (addon: AddonId) => Promise<BuyResult>
  /** Download one invoice, or all when no number is given. Only on the real session: the sample build makes its own file. */
  download: (no?: string) => Promise<boolean>
}

const ADDON_OF: Record<ApiAddonId, AddonId> = { eyes_dental: "eyesDental", extra_branch: "extraBranch", sms_bundle: "smsBundle" }
const API_ADDON: Record<AddonId, ApiAddonId> = { eyesDental: "eyes_dental", extraBranch: "extra_branch", smsBundle: "sms_bundle" }

const PAYMENT_METHODS: Record<string, Bi> = { bank_transfer_sadad: PAYMENT.method }

const toDef = (p: ApiPlanDef): PlanDef => ({ name: { en: p.name_en, ar: p.name_ar }, monthly: p.monthly_price, branches: p.max_branches, users: p.max_users, inpatients: p.inpatients || undefined })
const toInvoice = (i: ApiSubInvoice): SubInvoice => ({ no: i.no, amount: i.amount, date: i.issued_on, what: { en: i.description_en, ar: i.description_ar }, paid: i.paid })

/** API page → the page's view. */
function toView(res: PlanPage): PlanView {
  const { data: d, meta } = res
  const plans = Object.fromEntries(d.plans.map((p) => [p.id, toDef(p)])) as Record<PlanId, PlanDef>
  const prices = Object.fromEntries(d.addons.map((a) => [ADDON_OF[a.id], a.price])) as Record<AddonId, number>
  return {
    id: d.plan.id,
    def: toDef(d.plan),
    billing: d.billing,
    renews: d.renews_on,
    today: meta.today,
    daysLeft: d.days_left,
    yearlyMonths: meta.yearly_months,
    termDays: meta.term_days,
    plans,
    users: d.usage.users,
    branches: d.usage.branches,
    sms: d.usage.sms,
    whatsapp: d.usage.whatsapp,
    storageGb: d.usage.storage_gb,
    figuresConfirmed: d.usage.figures_confirmed,
    addons: d.addons.filter((a) => a.on).map((a) => ADDON_OF[a.id]),
    prices,
    payment: { method: PAYMENT_METHODS[d.payment.method] ?? { en: d.payment.method, ar: d.payment.method }, email: d.payment.invoice_email, vat: d.payment.vat },
    invoices: d.invoices.map(toInvoice),
    invoicesTotal: meta.invoices_total,
  }
}

/** Invoices raised this session (the seeded ones stay in data). */
const sessionInvoices = (list: SubInvoice[]) => list.filter((i) => !SUB_INVOICES.some((s) => s.no === i.no))
/** Next subscription invoice number this month (SUB-2611-022 is the last; the design's next is SUB-2611-031). */
const nextSubNo = (list: SubInvoice[]) => {
  const top = list.filter((i) => i.no.startsWith("SUB-2611-")).reduce((m, i) => Math.max(m, Number(i.no.slice(-3))), 30)
  return `SUB-2611-${String(top + 1).padStart(3, "0")}`
}

/**
 * What the change costs (positive) or leaves over to take off the next invoice (zero or negative), in whole SAR. The server
 * makes the same sum. Same billing period: the prorated price difference for the rest of the term. A new billing period
 * starts a new term today: its price less the unused part of the old term.
 */
export function planDifference(view: PlanView, target: PlanDef, billing: "yearly" | "monthly"): number {
  const price = (monthly: number, b: "yearly" | "monthly") => (b === "yearly" ? monthly * view.yearlyMonths : monthly)
  if (billing !== view.billing) {
    const oldDays = view.termDays[view.billing]
    const unused = Math.round((price(view.def.monthly, view.billing) * Math.min(Math.max(0, view.daysLeft), oldDays)) / oldDays)
    return price(target.monthly, billing) - unused
  }
  const termDays = view.termDays[billing]
  const left = Math.min(Math.max(0, view.daysLeft), termDays)
  return Math.round(((price(target.monthly, billing) - price(view.def.monthly, view.billing)) * left) / termDays)
}

/** Does the plan hold what the centre uses today? (the server checks again) */
export const planFits = (view: PlanView, target: PlanDef) => view.users.used <= target.users && (target.branches === null || view.branches.used <= target.branches + extraBranches(view))

/** Extra branches bought: the branch limit above the plan's own. */
const extraBranches = (view: PlanView) => (view.def.branches === null || view.branches.limit === null ? 0 : Math.max(0, view.branches.limit - view.def.branches))

/**
 * The plan page's data. On the real session (`api`) one GET fills every card, and Change plan and Add answer with the
 * whole page, so nothing is read again. In the sample build (`mock`) it comes from the Settings store as before.
 */
export function usePlanSource(): PlanSource {
  const mode = useAuthMode()
  const live = mode === "api"
  const mock = usePlan()
  const users = useUsers()
  const branches = useBranches()

  const [api, setApi] = React.useState<PlanView | null>(null)
  const [state, setState] = React.useState<"loading" | "error" | "ready">(live ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    getPlan(ctl.signal).then(
      (res) => {
        setApi(toView(res))
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [live, attempt])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const mockView = React.useMemo<PlanView>(() => {
    const open = branches.filter((y) => y.status === "open").length
    const extra = mock.addons.includes("extraBranch") ? 1 : 0
    return {
      id: mock.id,
      def: mock.def,
      billing: mock.billing,
      renews: mock.renews,
      today: SET_TODAY,
      daysLeft: Math.max(0, daysBetween(SET_TODAY, mock.renews)),
      yearlyMonths: YEARLY_MONTHS,
      termDays: { yearly: 365, monthly: 30 },
      plans: PLANS,
      users: { used: userCounts(users).active, limit: mock.def.users },
      branches: { used: open, limit: mock.def.branches === null ? null : mock.def.branches + extra },
      sms: mock.sms,
      whatsapp: mock.whatsapp,
      storageGb: mock.storageGb,
      figuresConfirmed: mock.id === "pro",
      addons: mock.addons,
      prices: Object.fromEntries(ADDONS.map((a) => [a.id, a.price])) as Record<AddonId, number>,
      payment: { method: PAYMENT.method, email: PAYMENT.email, vat: null },
      invoices: mock.invoices,
      invoicesTotal: mock.invoices.length,
    }
  }, [mock, users, branches])

  const view = live ? api : mockView

  const change = React.useCallback(
    async (plan: PlanId, billing: "yearly" | "monthly"): Promise<ChangeResult> => {
      if (!live) {
        const cur = mockView
        const target = PLANS[plan]
        if (!planFits(cur, target)) return { ok: false, kind: "fit" }
        if (plan === cur.id && billing === cur.billing) return { ok: false, kind: "same" }
        const diff = planDifference(cur, target, billing)
        const no = nextSubNo(cur.invoices)
        const invoice: SubInvoice = { no, amount: diff, date: SET_TODAY, what: { en: `${target.name.en} · difference to ${cur.renews}`, ar: `${target.name.ar} · الفرق لين ${cur.renews}` }, paid: false }
        savePlan(diff > 0 ? { id: plan, billing, invoices: [invoice, ...sessionInvoices(cur.invoices)] } : { id: plan, billing })
        writeAudit({
          what: { en: `Changed the plan from ${cur.def.name.en} to ${target.name.en} (${billing})${diff > 0 ? ` · invoice ${no}, SAR ${diff}` : ""}`, ar: `غيّر الباقة من ${cur.def.name.ar} إلى ${target.name.ar}` },
          where: "plan",
        })
        return { ok: true, invoiceNo: diff > 0 ? no : null }
      }
      try {
        const res = await changePlan(plan, billing as ApiBilling)
        setApi(toView(res))
        return { ok: true, invoiceNo: res.meta.invoice?.no ?? null }
      } catch (e) {
        if (e instanceof ApiError && e.code === "plan_does_not_fit") return { ok: false, kind: "fit" }
        if (e instanceof ApiError && e.code === "same_plan") return { ok: false, kind: "same" }
        return { ok: false, kind: "failed" }
      }
    },
    [live, mockView]
  )

  const buy = React.useCallback(
    async (id: AddonId): Promise<BuyResult> => {
      if (!live) {
        const a = ADDONS.find((y) => y.id === id)!
        const cur = mockView
        const no = nextSubNo(cur.invoices)
        const inv: SubInvoice = { no, amount: a.price, date: SET_TODAY, what: a.name, paid: false }
        const invoices = [inv, ...sessionInvoices(cur.invoices)]
        // An SMS bundle adds 10,000 to this month's quota; the others switch the add-on on.
        savePlan(id === "smsBundle" ? { invoices, smsExtra: cur.sms.quota - PLAN.sms.quota + 10000 } : { invoices, addons: [...cur.addons, id] })
        writeAudit({ what: { en: `Added ${a.name.en} · invoice ${no}, SAR ${a.price}`, ar: `أضاف ${a.name.ar} · فاتورة ${no}` }, where: "plan" })
        return { ok: true, invoiceNo: no }
      }
      try {
        const res = await buyAddon(API_ADDON[id])
        setApi(toView(res))
        return res.meta.invoice ? { ok: true, invoiceNo: res.meta.invoice.no } : { ok: false, kind: "failed" }
      } catch {
        return { ok: false, kind: "failed" }
      }
    },
    [live, mockView]
  )

  const download = React.useCallback(
    async (no?: string): Promise<boolean> => {
      try {
        const file = await invoicesPdf(no)
        saveBlob(file, no ? `${no}.pdf` : `subscription-invoices-${new Date().toISOString().slice(0, 10)}.pdf`)
        return true
      } catch {
        return false
      }
    },
    []
  )

  return { view, state, reload, live, change, buy, download }
}

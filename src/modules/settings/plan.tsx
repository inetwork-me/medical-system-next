"use client"

import * as React from "react"

import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { pdfDocument } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { org } from "@/lib/org"
import { tenant, tenantName } from "@/lib/tenant"
import { NabdiLogo } from "@/components/brand/nabdi-logo"
import { Field } from "@/components/ds/field"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChoiceCard, ChoiceGroup } from "@/modules/messages/parts"
import { canEditSection } from "./access"
import { ADDONS, SET_TODAY, USAGE_WARN, type AddonId, type PlanId, type SubInvoice } from "./data"
import { SettingsFrame } from "./frame"
import { IconChip, KvRows, Note, SetCard, useUserText } from "./parts"
import { planDifference, planFits, usePlanSource, type PlanSource, type PlanView } from "./plan-source"
import { writeAudit } from "./store"


/**
 * Settings · Plan and subscription: plan card (name, Yearly chip, price, renewal, Change plan), usage bars (users, branches,
 * SMS — amber over 80% —, WhatsApp, storage), add-ons (On chip or Add), payment and invoices (method, invoice email, VAT
 * number, subscription invoices with download). Header: Download invoices, Change plan.
 */
export function PlanPage() {
  const x = useUserText()
  const { t, b, n, dates } = x
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const source = usePlanSource()
  const { view, state, live } = source
  const edit = canEditSection("plan")
  const [changing, setChanging] = React.useState(false)
  const [buying, setBuying] = React.useState<AddonId | null>(null)
  const sar = (v: number) => t("plan.sar", { v: n(v) })

  const download = async (list: SubInvoice[], one?: string) => {
    if (!view) return
    if (live) {
      const ok = await source.download(one)
      if (ok) toast.info(t("toasts.pdf"), { description: t("toasts.pdfText", { n: one ? 1 : view.invoicesTotal }) })
      else toast.error(t("plan.errDownload"), { retry: () => void download(list, one) })
      return
    }
    const ar = x.locale === "ar"
    const blob = await pdfDocument(
      [
        { kind: "brand", title: b(org().name), subtitle: t("plan.invoicesTitle") },
        { kind: "kv", rows: [[t("plan.vat"), org().vat], [t("plan.invoicesTo"), view.payment.email ?? ""]] },
        {
          kind: "table",
          head: [t("plan.colNo"), t("plan.colDate"), t("plan.colWhat"), t("plan.colAmount")],
          rows: list.map((i) => [i.no, dates.short(i.date as string), b(i.what), sar(i.amount)]),
          endAlign: [3],
        },
      ],
      { dir: ar ? "rtl" : "ltr", title: t("plan.invoicesTitle") }
    )
    saveBlob(blob, list.length === 1 ? `${list[0].no}.pdf` : `subscription-invoices-${SET_TODAY}.pdf`)
    writeAudit({ kind: "export", what: { en: `Downloaded ${list.length} subscription invoice${list.length > 1 ? "s" : ""}`, ar: `حمّل ${list.length} من فواتير الاشتراك` }, where: "plan" })
    toast.info(t("toasts.pdf"), { description: t("toasts.pdfText", { n: list.length }) })
  }

  const ready = state === "ready" && view !== null
  const actions = (
    <>
      <Button variant="outline" disabled={!ready} onClick={() => view && void download(view.invoices)}>
        <Icon name="document-download" size={20} />
        {t("plan.download")}
      </Button>
      {edit && (
        <Button disabled={!ready} onClick={() => setChanging(true)}>
          {t("plan.change")}
        </Button>
      )}
    </>
  )

  return (
    <SettingsFrame section="plan" actions={actions}>
      {state === "loading" && (
        <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("plan.loading")}>
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonRow key={i} cells={[90, 60, 40]} className={i === 4 ? "border-b-0" : undefined} />
          ))}
        </div>
      )}
      {state === "error" && <EmptyState icon="danger" title={t("plan.loadError")} actions={<Button onClick={source.reload}>{tc("tryAgain")}</Button>} />}
      {ready && (
        <PlanBody
          view={view}
          live={live}
          edit={edit}
          sar={sar}
          notYet={{ third: ta("thirdParty"), unavailable: ta("notAvailable") }}
          onChange={() => setChanging(true)}
          onBuy={setBuying}
          onDownload={(i) => void download([i], i.no)}
        />
      )}
      {changing && ready && <ChangePlanDialog source={source} view={view} onOpenChange={setChanging} />}
      {buying && ready && <AddonDialog source={source} view={view} id={buying} onOpenChange={(o) => !o && setBuying(null)} />}
    </SettingsFrame>
  )
}

function PlanBody({
  view,
  live,
  edit,
  sar,
  notYet,
  onChange,
  onBuy,
  onDownload,
}: {
  view: PlanView
  live: boolean
  edit: boolean
  sar: (v: number) => string
  notYet: { third: string; unavailable: string }
  onChange: () => void
  onBuy: (id: AddonId) => void
  onDownload: (i: SubInvoice) => void
}) {
  const { t, b, l, n, dates } = useUserText()
  const { users, branches, sms, whatsapp, storageGb, figuresConfirmed } = view
  // Counters whose providers are not connected: the real session says so under the bar (D49).
  const bars: [string, number, number, string, string?][] = [
    [t("plan.users"), users.used, users.limit, t("plan.of", { used: n(users.used), max: n(users.limit) })],
    [t("plan.branches"), branches.used, branches.limit ?? branches.used, branches.limit !== null ? t("plan.of", { used: n(branches.used), max: n(branches.limit) }) : t("plan.ofAny", { used: n(branches.used) })],
    [t("plan.sms"), sms.used, sms.quota, t("plan.of", { used: n(sms.used), max: n(sms.quota) }), live ? notYet.third : undefined],
    [t("plan.whatsapp"), whatsapp.used, whatsapp.quota, t("plan.of", { used: n(whatsapp.used), max: n(whatsapp.quota) }), live ? notYet.third : undefined],
    [t("plan.storage"), storageGb.used, storageGb.quota, t("plan.storageOf", { used: n(storageGb.used), max: n(storageGb.quota / 1024) }), live ? notYet.unavailable : undefined],
  ]

  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-center md:p-5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Icon name="card" size={24} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <h2 className="text-xl font-semibold text-foreground">{b(view.def.name)}</h2>
            <span className="inline-flex h-5 items-center rounded-full bg-info-soft px-2 text-xs text-info-soft-foreground">{t(`plan.${view.billing}`)}</span>
          </span>
          <p className="text-xs text-muted-foreground">{t(view.billing === "yearly" ? "plan.lineYearly" : "plan.lineMonthly", { price: sar(view.def.monthly), date: l(dates.short(view.renews).replace(/^0/, "")) })}</p>
        </div>
        {edit && (
          <Button onClick={onChange} className="max-md:hidden">
            {t("plan.change")}
          </Button>
        )}
      </section>

      <SetCard title={t("plan.usage")} sub={t("plan.usageSub")}>
        <div className="flex flex-col gap-4">
          {bars.map(([label, used, max, text, note]) => {
            const warn = max > 0 && used / max > USAGE_WARN && label === t("plan.sms")
            const tbc = !figuresConfirmed && [t("plan.sms"), t("plan.whatsapp"), t("plan.storage")].includes(label)
            return (
              <div key={label} className="flex flex-col gap-1.5">
                <span className="flex items-center justify-between gap-3 text-sm text-foreground">
                  {label}
                  <span className={cn("text-xs", warn ? "text-warning-soft-foreground" : "text-muted-foreground")}>{text}</span>
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemax={max}>
                  <span className={cn("block h-full rounded-full", warn ? "bg-warning" : "bg-primary")} style={{ width: `${max > 0 ? Math.min(100, (used / max) * 100) : 0}%` }} />
                </span>
                {tbc && <span className="text-xs text-warning-soft-foreground">{t("plan.figureTbc")}</span>}
                {note && <span className="text-xs text-muted-foreground">{note}</span>}
              </div>
            )
          })}
        </div>
      </SetCard>

      <SetCard title={t("plan.addons")}>
        <ul className="flex flex-col divide-y">
          {ADDONS.map((a) => {
            const on = view.addons.includes(a.id)
            return (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", on ? "bg-accent text-primary" : "bg-muted text-foreground")}>
                  <Icon name={a.icon} size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{b(a.name)}</span>
                  <span className="text-xs text-muted-foreground">{t(`plan.addonPrice.${a.id}`, { price: sar(view.prices[a.id]) })}</span>
                </span>
                {on && a.per !== "once" ? (
                  <IconChip tone="success" icon="tick-circle">
                    {t("plan.on")}
                  </IconChip>
                ) : (
                  edit && (
                    <Button variant="outline" size="sm" onClick={() => onBuy(a.id)}>
                      {t("plan.add")}
                    </Button>
                  )
                )}
              </li>
            )
          })}
        </ul>
      </SetCard>

      <SetCard title={t("plan.payment")} sub={t("plan.paymentSub")}>
        <KvRows
          rows={[
            [t("plan.paysBy"), b(view.payment.method)],
            [t("plan.invoicesTo"), l(view.payment.email ?? "—")],
            [t("plan.vat"), live ? l(view.payment.vat ?? "—") : l(org().vat)],
          ]}
        />
        {view.invoices.length === 0 ? (
          <p className="rounded-lg border px-3 py-4 text-sm text-muted-foreground">{t("plan.noInvoices")}</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border px-3">
            {view.invoices.map((i) => (
              <li key={i.no} className="flex items-center gap-3 py-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                  <Icon name="receipt-2" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">
                    {l(i.no)} · {sar(i.amount)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {l(dates.short(i.date as string).replace(/^0/, ""))} · {i.paid ? t("plan.paid") : t("plan.due")}
                  </span>
                </span>
                <Button variant="ghost" size="icon" aria-label={t("plan.downloadOne", { no: i.no })} onClick={() => onDownload(i)}>
                  <Icon name="document-download" size={20} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SetCard>
      <AboutNabdi live={live} branches={branches.used} notYet={notYet.unavailable} />
    </>
  )
}

/** "15.3.0" → "15.3": the version as the product names it. */
const VERSION = (process.env.NEXT_PUBLIC_APP_VERSION ?? "").split(".").slice(0, 2).join(".")

/**
 * v15.3 · About Nabdi (under Payment and invoices, same card and rows): Nabdi owns and runs the system, the tenant holds a
 * licence. Product, version (package.json), licensed to, licence id, support (nabdiapp.com opens in a new tab); muted footer.
 */
function AboutNabdi({ live, branches, notYet }: { live: boolean; branches: number; notYet: string }) {
  const { t, l, locale } = useUserText()
  const ten = tenant()
  const name = tenantName(ten, locale)
  return (
    <SetCard title={t("plan.about")} sub={t("plan.aboutSub", { tenant: name })} end={<NabdiLogo height={24} locale={locale} className="mt-0.5" />}>
      <KvRows
        rows={[
          [t("plan.product"), t("plan.productValue")],
          [t("plan.version"), t("plan.versionValue", { v: l(VERSION) })],
          [t("plan.licensed"), t("plan.licensedValue", { tenant: name, n: live ? branches : ten.branches })],
          // D98: the licence id is not on the API yet; a real session says so instead of showing the sample id.
          [t("plan.licenceId"), live ? notYet : l(ten.licenceId)],
          [
            t("plan.support"),
            <>
              {t("plan.supportValue")} ·{" "}
              <a href="https://nabdiapp.com" target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">
                nabdiapp.com
              </a>
            </>,
          ],
        ]}
      />
      <p className="text-xs text-muted-foreground">{t("plan.copyright", { tenant: name })}</p>
    </SetCard>
  )
}

/**
 * Overlay · Change plan (Change plan): plan radio cards (Basic / Pro · Current / Hospital), billing period, a note with the
 * prorated difference for the rest of the term. Upgrade (or Switch / Downgrade). → `plan-changed`.
 */
function ChangePlanDialog({ source, view, onOpenChange }: { source: PlanSource; view: PlanView; onOpenChange: (o: boolean) => void }) {
  const x = useUserText()
  const { t, b, n } = x
  const ta = useTranslations("common.availability")
  const [pick, setPick] = React.useState<PlanId>(view.id === "hospital" ? "pro" : "hospital")
  const [billing, setBilling] = React.useState(view.billing)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const target = view.plans[pick]
  const fits = planFits(view, target)
  const same = pick === view.id && billing === view.billing
  const sar = (v: number) => t("plan.sar", { v: n(v) })
  // Prorated difference until the renewal day (the server makes the same sum).
  const diff = planDifference(view, target, billing)
  const up = target.monthly > view.def.monthly
  const fitText = t("plan.errFit", { users: n(view.users.used), branches: n(view.branches.used) })
  const error = serverError ?? (!fits ? fitText : same ? t("plan.errSame") : undefined)

  const go = async () => {
    setTried(true)
    if (error || busy) return
    setBusy(true)
    const res = await source.change(pick, billing)
    setBusy(false)
    if (!res.ok) {
      setServerError(res.kind === "fit" ? fitText : res.kind === "same" ? t("plan.errSame") : t("plan.errSave"))
      return
    }
    toast.success(up ? t("toasts.upgraded", { plan: b(target.name) }) : t("toasts.planChanged", { plan: b(target.name) }), {
      description: res.invoiceNo ? t("toasts.planInvoice", { no: x.l(res.invoiceNo) }) : t("toasts.planNext"),
    })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("plan.change")}
      description={t("plan.current", { plan: b(view.def.name) })}
      icon="card"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void go()} disabled={busy}>
          {up ? t("plan.upgrade") : pick === view.id ? t("plan.switch") : t("plan.downgrade")}
        </Button>
      }
    >
      {(tried || serverError) && error && <Note tone="destructive" icon="danger">{error}</Note>}
      <ChoiceGroup
        value={pick}
        onValueChange={(v) => {
          setPick(v as PlanId)
          setServerError(null)
        }}
        aria-label={t("plan.change")}
      >
        {(Object.keys(view.plans) as PlanId[]).map((id) => {
          const p = view.plans[id]
          return (
            <ChoiceCard
              key={id}
              value={id}
              title={
                <span className="flex items-center justify-between gap-2">
                  {b(p.name)}
                  {id === view.id && <span className="rounded-full bg-info-soft px-2 text-xs text-info-soft-foreground">{t("plan.currentChip")}</span>}
                </span>
              }
              sub={t(p.inpatients ? "plan.optionHospital" : "plan.option", { price: sar(p.monthly), branches: p.branches ?? 0, users: n(p.users) })}
            />
          )
        })}
      </ChoiceGroup>
      <Field label={t("plan.billing")}>
        {(c) => (
          <Select
            value={billing}
            onValueChange={(v) => {
              setBilling(v as "yearly" | "monthly")
              setServerError(null)
            }}
          >
            <SelectTrigger {...c} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="yearly">{t("plan.billingYearly")}</SelectItem>
              <SelectItem value="monthly">{t("plan.billingMonthly")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      {!error && <Note>{diff > 0 ? t("plan.prorated", { amount: sar(diff) }) : diff < 0 ? `${t("plan.credit", { amount: sar(-diff) })}${source.live ? ` · ${ta("notAvailable")}` : ""}` : t("plan.noDiff")}</Note>}
    </ResponsiveDialog>
  )
}

/** Add-on purchase (Add): what it costs and how it's billed; the invoice goes to finance. → `plan-changed`. */
function AddonDialog({ source, view, id, onOpenChange }: { source: PlanSource; view: PlanView; id: AddonId; onOpenChange: (o: boolean) => void }) {
  const x = useUserText()
  const { t, b, n } = x
  const ta = useTranslations("common.availability")
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const a = ADDONS.find((y) => y.id === id)!
  const sar = (v: number) => t("plan.sar", { v: n(v) })
  const go = async () => {
    if (busy) return
    setBusy(true)
    const res = await source.buy(id)
    setBusy(false)
    if (!res.ok) {
      setFailed(true)
      return
    }
    toast.success(t("toasts.addonAdded", { name: b(a.name) }), { description: t("toasts.planInvoice", { no: x.l(res.invoiceNo) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("plan.addTitle", { name: b(a.name) })}
      description={t(`plan.addonPrice.${id}`, { price: sar(view.prices[id]) })}
      icon={a.icon}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void go()} disabled={busy}>
          {t("plan.add")}
        </Button>
      }
    >
      {failed && <Note tone="destructive" icon="danger">{t("plan.errSave")}</Note>}
      <Note>
        {t(`plan.addNote.${id}`, { email: x.l(view.payment.email ?? "—") })}
        {source.live ? ` ${ta("thirdParty")}` : ""}
      </Note>
    </ResponsiveDialog>
  )
}

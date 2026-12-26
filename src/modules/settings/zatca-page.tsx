"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { exportZatcaLog, getZatca, type ApiZatcaPage } from "@/lib/api"
import { csvBlob, saveBlob } from "@/lib/export/files"
import { isTabEnabled } from "@/lib/modules"
import { can, holdsPermission } from "@/lib/permissions"
import type { ActionItem } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { mayReadInvoice } from "@/modules/billing/claims-rules"
import { invoiceHref } from "@/modules/billing/href"
import { canEditSection, canOpenSection } from "./access"
import { daysBetween, expiringUnits } from "./checks"
import { SET_TODAY, ZATCA_TODAY, ZATCA_WARNINGS, type ZatcaUnit } from "./data"
import { SettingsFrame } from "./frame"
import { KvRows, Note, SetCard, useUserText } from "./parts"
import { zatca } from "./services/integrations"
import { renewCert, useBranches, useZatcaUnits, writeAudit } from "./store"
import { useHealthCheck } from "./integrations"

/** A certificate renewed today runs a year past the old expiry. */
const nextYear = (iso: string) => `${Number(iso.slice(0, 4)) + 1}${iso.slice(4, 10)}`

/**
 * Integration · ZATCA (Integrations ›): header (phase, environment, branches, status), amber note about the expiring
 * certificate, tiles (invoices today, cleared, reported, rejected), invoicing units (one per branch: unit id, certificate
 * until, today's count, status) + Renew <branch> certificate, recent warnings (rule code + invoice). Header: Test connection,
 * Renew certificate. Mobile ⋯: Test connection, Renew certificate, Export log.
 */
export function ZatcaPage() {
  return useAuthMode() === "api" ? <LiveZatca /> : <SampleZatca />
}

/** "2026-12-26" in Riyadh, now. */
const riyadhToday = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)

/**
 * The page on the real session: one GET with the stored units, today's counts and the warnings. ZATCA is not connected (D49,
 * D224): Test connection and the one-time code are switched off, and the counts ZATCA would set carry the third-party label.
 */
function LiveZatca() {
  const x = useUserText()
  const { t, l, n, dates, locale } = x
  const tc = useTranslations("common")
  const third = tc("availability.thirdParty")
  const allowed = canOpenSection("integrations")
  const edit = canEditSection("integrations")
  const [page, setPage] = React.useState<ApiZatcaPage | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [renewing, setRenewing] = React.useState<LiveUnit | null>(null)

  React.useEffect(() => {
    if (!allowed) return
    const ctl = new AbortController()
    getZatca(ctl.signal).then(
      (res) => setPage(res.data),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [allowed, attempt])

  const units: LiveUnit[] = (page?.units ?? []).map((u) => ({
    key: String(u.branch_id),
    branch: locale === "ar" ? u.branch_ar : u.branch_en,
    unit: u.unit_code ?? "—",
    until: u.certificate_valid_until,
    days: u.days_left,
    today: u.today,
    status: u.status,
  }))
  // Soonest first; the button and the dialog take the first one with a certificate.
  const dated = units.filter((u) => u.until !== null).sort((a, z) => (a.days ?? 0) - (z.days ?? 0))
  const expiring = dated.filter((u) => u.status === "expiring")
  const soonest = expiring[0]
  const target = dated[0]
  const today = riyadhToday()
  const day = (iso: string) => l(dates.dayMonth(iso) + (iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ""))
  const invoiceOk = isTabEnabled("billing", "invoices") && mayReadInvoice(holdsPermission)

  const exportLog = async () => {
    try {
      saveBlob(await exportZatcaLog(), `zatca-${today}.csv`)
      toast.info(t("toasts.exported"), { description: t("toasts.exportedText") })
    } catch {
      toast.error(t("zatca.errExport"), { retry: () => void exportLog() })
    }
  }

  const menu: ActionItem[] = [
    {
      key: "test",
      icon: "refresh",
      label: (
        <span className="flex flex-col items-start">
          <span>{t("zatca.test")}</span>
          <span className="text-xs text-muted-foreground">{third}</span>
        </span>
      ),
      disabled: true,
    },
    edit && { key: "renew", icon: "receipt-2", label: t("zatca.renew"), onSelect: () => target && setRenewing(target), disabled: !target },
    { key: "export", icon: "export", label: t("zatca.exportLog"), onSelect: () => void exportLog() },
  ].filter(Boolean) as ActionItem[]

  return (
    <SettingsFrame
      section="integrations"
      inner="zatca"
      menu={menu}
      actions={
        <>
          <span className="self-center text-xs text-muted-foreground max-md:flex-1">{third}</span>
          <Button variant="outline" disabled title={third}>
            <Icon name="refresh" size={20} />
            {t("zatca.test")}
          </Button>
          {edit && (
            <Button onClick={() => target && setRenewing(target)} disabled={!target} title={page && !target ? third : undefined}>
              {t("zatca.renew")}
            </Button>
          )}
        </>
      }
    >
      {failed ? (
        <SetCard>
          <EmptyState
            icon="danger"
            title={t("zatca.loadError")}
            actions={
              <Button
                onClick={() => {
                  setFailed(false)
                  setAttempt((k) => k + 1)
                }}
              >
                {tc("actions.tryAgain")}
              </Button>
            }
          />
        </SetCard>
      ) : !page ? (
        <div className="flex flex-col gap-6" role="status" aria-busy="true" aria-label={t("zatca.loading")}>
          <SkeletonCard />
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[0, 1, 2, 3].map((k) => (
              <SkeletonCard key={k} />
            ))}
          </div>
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <ZatcaBody
          meta={[
            page.phase && page.environment ? t("zatca.metaLive", { phase: page.phase, environment: page.environment, n: units.length }) : t("zatca.metaBranches", { n: units.length }),
            !page.connected && third,
          ]
            .filter(Boolean)
            .join(" · ")}
          badge={
            expiring.length ? (
              <StatusBadge tone="warning">{t("zatca.expiringN", { n: expiring.length })}</StatusBadge>
            ) : units.length > 0 && units.every((u) => u.status === "ok") ? (
              <StatusBadge tone="success">{t("zatca.allOk")}</StatusBadge>
            ) : (
              <StatusBadge tone="neutral">{t("integrations.notConnected")}</StatusBadge>
            )
          }
          note={
            soonest?.until &&
            `${t((soonest.days ?? 0) < 0 ? "zatca.noteExpired" : "zatca.note", { branch: soonest.branch, date: day(soonest.until) })}${page.connected ? "" : ` (${third})`}`
          }
          tiles={[
            [t("zatca.today"), n(page.today.total), undefined],
            [t("zatca.cleared"), n(page.today.cleared), [t("zatca.clearedHint"), !page.connected && third].filter(Boolean).join(" · ")],
            [t("zatca.reported"), n(page.today.reported), [t("zatca.reportedHint"), !page.connected && third].filter(Boolean).join(" · ")],
            [t("zatca.rejected"), n(page.today.rejected), page.connected ? undefined : third],
          ]}
          units={units.map((u) => ({ ...u, unit: l(u.unit), until: u.until ? l(dates.short(u.until).replace(/^0/, "")) : "—", today: n(u.today) }))}
          renew={edit && soonest ? { branch: soonest.branch, onOpen: () => setRenewing(soonest) } : undefined}
          warnings={page.warnings.map((w) => ({
            key: w.id,
            text: locale === "ar" ? w.text_ar : w.text_en,
            invoice: w.invoice_no,
            open: invoiceOk && w.in_session_branch,
            rule: w.rule_code,
            when: w.at.slice(0, 10) === today ? l(w.at.slice(11, 16)) : x.ago(w.at),
          }))}
        />
      )}
      {renewing && <LiveRenewDialog unit={renewing} onOpenChange={(o) => !o && setRenewing(null)} />}
    </SettingsFrame>
  )
}

type LiveUnit = { key: string; branch: string; unit: string; until: string | null; days: number | null; today: number; status: UnitStatus }

/** The renew dialog on the real session: the stored unit and date. The code and Renew wait for the Fatoora portal (D49). */
function LiveRenewDialog({ unit, onOpenChange }: { unit: LiveUnit; onOpenChange: (o: boolean) => void }) {
  const { t, l, dates } = useUserText()
  const third = useTranslations("common")("availability.thirdParty")
  const date = unit.until ? l(dates.short(unit.until).replace(/^0/, "")) : "—"
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("zatca.renewTitle")}
      description={t("zatca.branchSub", { branch: unit.branch })}
      icon="receipt-2"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button disabled title={third}>
          {t("zatca.renewBtn")}
        </Button>
      }
    >
      <Note>{third}</Note>
      <KvRows
        boxed
        rows={[
          [t("zatca.unit"), `${l(unit.unit)} · ${unit.branch}`],
          [t("zatca.expires"), unit.days !== null && unit.days >= 0 ? t("zatca.expiresValue", { date, n: unit.days }) : date, unit.status === "expiring" ? "warning" : undefined],
        ]}
      />
      <Field label={t("zatca.otp")} required helper={t("zatca.otpHint")}>
        <Input dir="ltr" className="text-start tracking-widest" placeholder="000000" disabled />
      </Field>
      <Note>{t("zatca.keepsWorking")}</Note>
    </ResponsiveDialog>
  )
}

/** The page of the sample build, on the design's sample data. */
function SampleZatca() {
  const x = useUserText()
  const { t, b, l, n, dates } = x
  const units = useZatcaUnits()
  const branches = useBranches()
  const edit = canEditSection("integrations")
  const { run, busy } = useHealthCheck()
  const [renewing, setRenewing] = React.useState<ZatcaUnit | null>(null)
  const expiring = expiringUnits(units).sort((a, z) => a.certUntil.localeCompare(z.certUntil))
  const soonest = expiring[0]
  const branchName = (k: string) => {
    const br = branches.find((y) => y.key === k)
    return br ? b(br.name) : k
  }
  const day = (iso: string) => l(dates.dayMonth(iso) + (iso.slice(0, 4) !== SET_TODAY.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ""))
  const longDay = (iso: string) => l(dates.short(iso).replace(/^0/, ""))
  const total = units.reduce((s, u) => s + u.today, 0)
  // Invoice numbers open the invoice when Billing › Invoices is on and the user can see Billing.
  const invoiceOk = isTabEnabled("billing", "invoices") && can("billing", "view")

  const exportLog = () => {
    saveBlob(
      csvBlob(
        ["Branch", "Unit", "Certificate until", "Invoices today", "Warning", "Invoice", "At"],
        [
          ...units.map((u) => [branchName(u.branch), u.unit, u.certUntil, String(u.today), "", "", ""]),
          ...ZATCA_WARNINGS.map((w) => ["", "", "", "", `${w.rule} ${w.what.en}`, w.invoice, w.at.replace("T", " ")]),
        ]
      ),
      `zatca-${SET_TODAY}.csv`
    )
    writeAudit({ kind: "export", what: { en: "Exported the ZATCA log", ar: "صدّر سجل زاتكا" }, where: "integrations" })
    toast.info(t("toasts.exported"), { description: t("toasts.exportedText") })
  }

  const menu: ActionItem[] = [
    { key: "test", icon: "refresh", label: t("zatca.test"), onSelect: () => void run(["zatca"]) },
    edit && { key: "renew", icon: "receipt-2", label: t("zatca.renew"), onSelect: () => setRenewing(soonest ?? units[0]) },
    { key: "export", icon: "export", label: t("zatca.exportLog"), onSelect: exportLog },
  ].filter(Boolean) as ActionItem[]

  return (
    <SettingsFrame
      section="integrations"
      inner="zatca"
      menu={menu}
      actions={
        <>
          <Button variant="outline" onClick={() => void run(["zatca"])} disabled={busy.length > 0}>
            <Icon name="refresh" size={20} />
            {busy.length ? t("integrations.testing") : t("zatca.test")}
          </Button>
          {edit && <Button onClick={() => setRenewing(soonest ?? units[0])}>{t("zatca.renew")}</Button>}
        </>
      }
    >
      <ZatcaBody
        meta={t("zatca.meta", { n: units.length })}
        badge={expiring.length ? <StatusBadge tone="warning">{t("zatca.expiringN", { n: expiring.length })}</StatusBadge> : <StatusBadge tone="success">{t("zatca.allOk")}</StatusBadge>}
        note={soonest && t("zatca.note", { branch: branchName(soonest.branch), date: day(soonest.certUntil) })}
        tiles={[
          [t("zatca.today"), n(total), undefined],
          [t("zatca.cleared"), n(ZATCA_TODAY.cleared), t("zatca.clearedHint")],
          [t("zatca.reported"), n(ZATCA_TODAY.reported), t("zatca.reportedHint")],
          [t("zatca.rejected"), n(ZATCA_TODAY.rejected), undefined],
        ]}
        units={units.map((u) => ({ key: u.unit, branch: branchName(u.branch), unit: l(u.unit), until: longDay(u.certUntil), today: n(u.today), status: expiring.includes(u) ? "expiring" : "ok" }))}
        renew={edit && soonest ? { branch: branchName(soonest.branch), onOpen: () => setRenewing(soonest) } : undefined}
        warnings={ZATCA_WARNINGS.map((w) => ({
          key: w.invoice,
          text: b(w.what),
          invoice: w.invoice,
          open: invoiceOk,
          rule: w.rule,
          when: w.at.slice(0, 10) === SET_TODAY ? l(w.at.slice(11, 16)) : x.ago(w.at),
        }))}
      />
      {renewing && <RenewDialog unit={renewing} branch={branchName(renewing.branch)} onOpenChange={(o) => !o && setRenewing(null)} />}
    </SettingsFrame>
  )
}

type UnitStatus = "ok" | "expiring" | "none"
type UnitRow = { key: string; branch: string; unit: string; until: string; today: string; status: UnitStatus }
type WarningRow = { key: string | number; text: string; invoice: string; open: boolean; rule: string; when: string }

function UnitBadge({ status }: { status: UnitStatus }) {
  const { t } = useUserText()
  if (status === "none") return <StatusBadge tone="neutral">{t("integrations.notConnected")}</StatusBadge>
  return status === "expiring" ? <StatusBadge tone="warning">{t("zatca.renewNow")}</StatusBadge> : <StatusBadge tone="success">{t("zatca.ok")}</StatusBadge>
}

/** The cards of the page, the same for the real session and the sample build: every value comes ready to show. */
function ZatcaBody({
  meta,
  badge,
  note,
  tiles,
  units,
  renew,
  warnings,
}: {
  meta: React.ReactNode
  badge: React.ReactNode
  note?: React.ReactNode
  tiles: [label: string, value: string, hint: string | undefined][]
  units: UnitRow[]
  /** The "Renew <branch> certificate" button: only when a certificate is expiring and the user may edit. */
  renew?: { branch: string; onOpen: () => void }
  warnings: WarningRow[]
}) {
  const { t, l } = useUserText()
  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-center md:p-5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
          <Icon name="receipt-2" size={24} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-xl font-semibold text-foreground">{t("zatca.title")}</h2>
          <p className="text-xs text-muted-foreground">{meta}</p>
        </div>
        {badge}
      </section>

      {note && <Note tone="warning">{note}</Note>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map(([label, value, hint]) => (
          <div key={label} className="flex flex-col gap-1 rounded-lg bg-muted/70 px-3 py-3">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="text-lg font-semibold text-foreground tabular-nums">{value}</span>
            {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
          </div>
        ))}
      </div>

      <SetCard title={t("zatca.units")} sub={t("zatca.unitsSub")}>
        <div data-flow="se-zatca-units" className="hidden overflow-hidden rounded-lg border xl:block">
          <table className="w-full table-fixed text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="w-[34%] px-4 py-3 text-start font-normal">{t("branches.colBranch")}</th>
                <th className="w-[18%] px-3 py-3 text-start font-normal">{t("zatca.unit")}</th>
                <th className="w-[20%] px-3 py-3 text-start font-normal">{t("zatca.until")}</th>
                <th className="w-[10%] px-3 py-3 text-start font-normal">{t("zatca.todayCol")}</th>
                <th className="px-3 py-3 text-start font-normal">{t("branches.colStatus")}</th>
              </tr>
            </thead>
            <tbody>
              {units.map((u) => {
                const warn = u.status === "expiring"
                return (
                  <tr key={u.key} className="border-t">
                    <td className="px-4 py-2.5 text-foreground">{u.branch}</td>
                    <td className="px-3 py-2.5 text-xs text-foreground">{u.unit}</td>
                    <td className={warn ? "px-3 py-2.5 text-warning-soft-foreground" : "px-3 py-2.5 text-foreground"}>{u.until}</td>
                    <td className="px-3 py-2.5 text-foreground tabular-nums">{u.today}</td>
                    <td className="px-3 py-2.5"><UnitBadge status={u.status} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <ul data-flow="se-zatca-units" className="flex flex-col divide-y xl:hidden">
          {units.map((u) => {
            return (
              <li key={u.key} className="flex items-center gap-3 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                  <Icon name="receipt-2" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm text-foreground">{u.branch}</span>
                  <span className="text-xs text-muted-foreground">{u.status === "none" ? "—" : t("zatca.unitLine", { unit: u.unit, date: u.until })}</span>
                  <UnitBadge status={u.status} />
                </span>
              </li>
            )
          })}
        </ul>
        {renew && (
          <Button className="w-full md:w-fit" data-flow="se-zatca-renew" onClick={renew.onOpen}>
            {t("zatca.renewBranch", { branch: renew.branch })}
          </Button>
        )}
      </SetCard>

      <SetCard title={t("zatca.warnings")} sub={t("zatca.warningsSub")}>
        <ul className="flex flex-col divide-y">
          {warnings.map((w) => (
            <li key={w.key} className="flex items-center gap-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-warning-soft text-warning-soft-foreground">
                <Icon name="danger" size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">
                  {w.text} ·{" "}
                  {w.open ? (
                    <Link href={invoiceHref(w.invoice)} className="text-primary hover:underline">
                      {l(w.invoice)}
                    </Link>
                  ) : (
                    l(w.invoice)
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {l(w.rule)} · {w.when}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </SetCard>
    </>
  )
}

/**
 * Overlay · Renew the ZATCA certificate: unit + expiry, the one-time code from the Fatoora portal (valid 1 hour). Invoices
 * keep working while it renews. → `cert-renewed`.
 */
function RenewDialog({ unit, branch, onOpenChange }: { unit: ZatcaUnit; branch: string; onOpenChange: (o: boolean) => void }) {
  const { t, l, dates } = useUserText()
  const [otp, setOtp] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [rejected, setRejected] = React.useState(false)
  const days = daysBetween(SET_TODAY, unit.certUntil)
  const error = !/^\d{6}$/.test(otp) ? t("zatca.errOtp") : rejected ? t("zatca.errOtpRejected") : undefined

  const renew = async () => {
    setTried(true)
    if (!/^\d{6}$/.test(otp) || busy) return
    setBusy(true)
    const r = await zatca.renewCertificate(unit.unit, otp)
    setBusy(false)
    if (!r.ok) {
      setRejected(true)
      return
    }
    const until = nextYear(unit.certUntil)
    renewCert(unit.unit, until)
    writeAudit({ what: { en: `Renewed the ZATCA certificate for ${unit.unit} · valid until ${until}`, ar: `جدّد شهادة زاتكا لـ ${unit.unit} · صالحة لين ${until}` }, where: "integrations" })
    toast.success(t("toasts.certRenewed"), { description: t("toasts.certRenewedText", { branch, date: l(dates.monthYear(until)) }) })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("zatca.renewTitle")}
      description={t("zatca.branchSub", { branch })}
      icon="receipt-2"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button data-flow="se-zatca-renew-btn" onClick={() => void renew()} disabled={busy}>
          {busy ? t("zatca.renewing") : t("zatca.renewBtn")}
        </Button>
      }
    >
      {tried && error && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      <KvRows
        boxed
        rows={[
          [t("zatca.unit"), `${l(unit.unit)} · ${branch}`],
          [t("zatca.expires"), t("zatca.expiresValue", { date: l(dates.short(unit.certUntil).replace(/^0/, "")), n: days }), days <= 30 ? "warning" : undefined],
        ]}
      />
      <Field label={t("zatca.otp")} required helper={t("zatca.otpHint")} error={tried ? error : undefined}>
        <Input
          data-flow="se-zatca-otp"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          className="text-start tracking-widest"
          value={otp}
          onChange={(e) => {
            setOtp(e.target.value.replace(/\D/g, ""))
            setRejected(false)
          }}
          placeholder="000000"
        />
      </Field>
      <Note>{t("zatca.keepsWorking")}</Note>
    </ResponsiveDialog>
  )
}

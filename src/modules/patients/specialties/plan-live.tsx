"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, recordDentalPrint, requestDentalConsent, saveDentalChart, sendDentalPreApproval, signDentalConsent, type ApiDentalPlan, type ApiPatientFile } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePatientId } from "@/modules/patients/href"
import { printArea } from "../payments/overlays"
import { isPatientId, pickName, usePatientFile } from "../profile/file-source"
import { useText } from "../profile/use-patient"
import { specialtyHref } from "./data"
import { DentalActionButtons } from "./dental-actions"
import { NoDentalChart } from "./dental-chart-layout"
import { newKey, toChartRecord, useDentalPlan, useSharedTooth } from "./dental-source"
import { clinicTime } from "./dental-store"
import { ConsentCard, InsuranceCard, PlanLayout, type ConsentModel, type PlanInsuranceModel, type PreApprovalModel } from "./plan-cards"
import { WorkspaceMessage, WorkspaceNotFound, WorkspaceShell } from "./workspace"

/**
 * Patients · Dental · Treatment plan on the real session (PWS-02). The plan is written on the chart; here it is read, the pre-approval
 * request is kept and the consent is signed. Phones and roles without `patients.dental.edit` only read. No insurer, WhatsApp or SMS
 * service is connected: the request and the link are only recorded, and the cards say so.
 */
export function LiveDentalPlan() {
  const ts = useTranslations("shell")
  const dental = useTranslations("patients.page.tabs")("dental")
  const id = usePatientId()
  if (!isTabEnabled("patients", "dental"))
    return <WorkspaceMessage icon="health" title={ts("unavailable.title", { module: dental })} description={ts("unavailable.tabText", { module: ts("nav.patients") })} />
  if (!holdsPermission("records.record.view")) return <WorkspaceMessage icon="lock" title={ts("noAccess.title", { module: dental })} description={ts("noAccess.text")} />
  if (!isPatientId(id)) return <WorkspaceNotFound />
  return <Plan key={id} id={id} />
}

type Write = "preApproval" | "link" | "sign"

/** A signed-out session goes to the sign-in page by itself. */
const signedOut = (e: unknown) => e instanceof ApiError && e.status === 401
const refused = (e: unknown) => e instanceof ApiError && e.status === 409

function Plan({ id }: { id: string }) {
  const t = useTranslations("specialties")
  const tc = useTranslations("common")
  const locale = useLocale()
  const { b } = useText()
  const dates = useDates()
  const mobile = useIsMobile()
  const router = useRouter()

  const patient = usePatientFile(id)
  const dental = useDentalPlan(id)
  const [selected] = useSharedTooth(id)
  const [busy, setBusy] = React.useState<Write | "save" | null>(null)
  const [pinWrong, setPinWrong] = React.useState(false)
  /** One key per action, kept while it fails: a request that did arrive is not written twice. */
  const keys = React.useRef<Partial<Record<Write, string>>>({})

  const plan = dental.plan
  const rec = React.useMemo(() => (plan ? toChartRecord(plan) : null), [plan])

  if (patient.state === "notfound" || dental.state === "notfound") return <WorkspaceNotFound />
  if (patient.state === "error" || dental.state === "error")
    return (
      <WorkspaceMessage
        icon="danger"
        title={t("chartWs.planLoadFailedTitle")}
        description={t("chartWs.planLoadFailedText")}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              if (patient.state === "error") patient.reload()
              if (dental.state === "error") dental.reload()
            }}
          >
            {tc("actions.tryAgain")}
          </Button>
        }
      />
    )
  const file = patient.file
  if (!file || !plan || !rec) return <PlanSkeleton />

  const readOnly = mobile || !dental.canEdit
  const failed = (e: unknown, title: string, text: string, retry: () => void) => {
    if (!signedOut(e)) toast.error(title, { description: text, retry })
  }

  /** One write of this page. A refusal means the plan is not the one on the screen any more: it is loaded again. */
  const write = async (what: Write, run: (key: string, version: string) => Promise<{ data: ApiDentalPlan }>, onError: (e: unknown) => void) => {
    if (!plan.version || busy) return false
    const key = (keys.current[what] ??= newKey())
    setBusy(what)
    try {
      dental.replace((await run(key, plan.version)).data)
      delete keys.current[what]
      return true
    } catch (e) {
      if (refused(e)) {
        delete keys.current[what]
        toast.warning(t("ins.planChanged"), { description: t("ins.planChangedText") })
        dental.reload()
      } else onError(e)
      return false
    } finally {
      setBusy(null)
    }
  }

  const notConnected = tc("availability.thirdParty")
  const payer = b(rec.insurance.payerShort)
  const who = consentModel(plan, file, locale, t)

  const send = async (notifyGuardian: boolean): Promise<boolean> => {
    const ok = await write(
      "preApproval",
      (key, version) => sendDentalPreApproval(id, { key, version, notify_guardian: notifyGuardian }),
      (e) => failed(e, t("ins.sendFailed"), t("ins.sendFailedText"), () => void send(notifyGuardian)),
    )
    if (ok) toast.success(t("ins.sentTitle", { payer }), { description: `${t("ins.sentText")} ${notConnected}` })
    return ok
  }

  const sendLink = async () => {
    const ok = await write(
      "link",
      (key, version) => requestDentalConsent(id, { key, version }),
      (e) => failed(e, t("consent.linkFailed"), t("consent.failedText"), () => void sendLink()),
    )
    if (ok) toast.success(t("consent.sentTitle"), { description: `${t("consent.sentText", { name: who.signer ?? "—" })} ${notConnected}` })
  }

  const sign = async (signature: Blob | null, pin: string | null): Promise<boolean> => {
    const retry = () => void sign(signature, pin)
    if (!signature) {
      failed(null, t("consent.signFailed"), t("consent.failedText"), retry)
      return false
    }
    setPinWrong(false)
    const ok = await write(
      "sign",
      (key, version) => signDentalConsent(id, { key, version, signature, pin }),
      (e) => {
        if (e instanceof ApiError && e.fieldErrors?.pin) setPinWrong(true)
        else failed(e, t("consent.signFailed"), t("consent.failedText"), retry)
      },
    )
    if (ok) toast.success(t("consent.signedTitle"), { description: t("consent.signedText") })
    return ok
  }

  const save = async () => {
    setBusy("save")
    try {
      const res = await saveDentalChart(id)
      toast.success(t("chartWs.saved"), { description: `${pickName(locale, file.name_en, file.name_ar)} · ${dates.short(res.data.saved_at)}` })
    } catch (e) {
      failed(e, t("chartWs.saveFailed"), t("chartWs.saveFailedText"), () => void save())
    } finally {
      setBusy(null)
    }
  }

  const print = async () => {
    try {
      await recordDentalPrint(id, "plan")
    } catch (e) {
      failed(e, t("chartWs.planPrintFailed"), t("chartWs.printFailedText"), () => void print())
      return
    }
    printArea()
  }

  const person = {
    id,
    name: { en: file.name_en || file.name_ar, ar: file.name_ar || file.name_en },
    initials: file.initials,
    age: file.age,
    mrn: file.mrn,
    insurance: file.insurance ? { en: file.insurance.name_en, ar: file.insurance.name_ar } : null,
  }
  const chart = specialtyHref.dentalChart(id)
  const insurance = insuranceModel(plan)
  const preApproval = preApprovalModel(plan)

  return (
    <WorkspaceShell
      kind="dental"
      mode="plan"
      live
      person={person}
      actions={plan.started && !mobile && <DentalActionButtons onPrint={() => void print()} onSave={busy == null ? () => void save() : undefined} readOnly={readOnly} />}
    >
      {!plan.started ? (
        <NoDentalChart />
      ) : (
        <PlanLayout
          rec={rec}
          selected={selected}
          onSelect={(fdi) => router.push(specialtyHref.dentalChart(id, fdi))}
          add={readOnly ? undefined : () => router.push(chart)}
          addHref={readOnly ? undefined : chart}
          insurance={(className) => (
            <InsuranceCard insurance={insurance} preApproval={preApproval} onSend={send} busy={busy != null} readOnly={readOnly} live className={className} />
          )}
          consent={
            <ConsentCard
              consent={who}
              onSendLink={() => void sendLink()}
              onSign={(canvas, pin) => new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png")).then((png) => sign(png, pin))}
              busy={busy != null}
              disabled={!plan.version || !plan.plan.length}
              pinWrong={pinWrong}
              readOnly={readOnly}
              live
            />
          }
        />
      )}
    </WorkspaceShell>
  )
}

/* ---------------------------------------------------------------- shapes */

const SELF_PAY = { en: "Self-pay", ar: "على حسابه" }

function insuranceModel({ insurance: i }: ApiDentalPlan): PlanInsuranceModel {
  if (!i.insured) return { insured: false, payer: SELF_PAY, payerShort: SELF_PAY, className: "—", policy: "—", limit: null }
  const payer = { en: i.name_en ?? "—", ar: i.name_ar ?? "—" }
  return {
    insured: true,
    payer,
    payerShort: { en: i.short_en ?? payer.en, ar: i.short_ar ?? payer.ar },
    className: i.class?.toUpperCase() ?? "—",
    policy: i.policy ?? "—",
    // The API keeps no yearly dental limit yet, so there is nothing to work out what is left from.
    limit: null,
  }
}

function preApprovalModel({ plan, pre_approval: p }: ApiDentalPlan): PreApprovalModel | null {
  if (!p) return null
  return {
    teeth: p.teeth,
    work: plan.filter((i) => p.items.includes(i.id)).map((i) => ({ key: String(i.id), cdt: i.cdt, name: { en: i.name_en, ar: i.name_ar } })),
    amount: p.amount,
    diagnoses: p.diagnoses.map((d) => ({ code: d.code, name: { en: d.name_en, ar: d.name_ar } })),
    xrays: p.attachments.xrays,
    note: p.attachments.note,
    steps: p.steps.map((s) => ({ key: s.key, ...(s.at ? { at: clinicTime(new Date(s.at)) } : {}) })),
    current: p.current,
    status: p.status,
    notifyGuardian: p.notify_guardian,
  }
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("")

function consentModel({ consent: c }: ApiDentalPlan, file: ApiPatientFile, locale: string, t: ReturnType<typeof useTranslations<"specialties">>): ConsentModel {
  const name = pickName(locale, file.name_en, file.name_ar)
  const own = { status: c.status, pinRequired: c.pin_required }
  if (!c.minor) return { ...own, text: t("consent.adult"), signer: name, relation: t("consent.patient"), initials: file.initials }
  const g = c.guardian
  const relation = g ? (locale === "ar" ? g.relation_ar || g.relation_en : g.relation_en || g.relation_ar) : ""
  return {
    ...own,
    text: t("consent.minor", { name: name.split(" ")[0], age: file.age ?? "—", gender: file.gender ?? "male" }),
    signer: g?.name ?? null,
    relation: relation ? t("consent.guardianOf", { relation }) : t("consent.guardian"),
    initials: g ? initialsOf(g.name) : "—",
  }
}

/** The page while the patient and the plan load. */
function PlanSkeleton() {
  return (
    <main className="flex min-h-svh flex-col bg-background" role="status" aria-busy="true">
      <Skeleton className="h-16 w-full rounded-none" />
      <div className="grid items-start gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:p-4">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-full rounded-lg xl:hidden" />
          <Skeleton className="h-105 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-xl max-xl:hidden" />
      </div>
    </main>
  )
}

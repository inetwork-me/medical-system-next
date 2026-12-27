"use client"

import { usePatientId } from "@/modules/patients/href"
import * as React from "react"
import { useTranslations } from "next-intl"

import { useIsMobile } from "@/hooks/use-media-query"
import { useAuthMode } from "@/components/shell/session"
import { toast } from "@/components/ds/toast"
import { useRouter } from "@/i18n/navigation"
import { usePatient, useText } from "../profile/use-patient"
import { insuranceSummary, procedureBy, specialtyHref, type DentalRecord } from "./data"
import { DentalActions } from "./dental-actions"
import { NoDentalChart } from "./dental-chart-layout"
import { sendPreApproval, setConsent, useDentalRecord, useSelectedTooth } from "./dental-store"
import { ConsentCard, InsuranceCard, PlanLayout, type PreApprovalModel } from "./plan-cards"
import { LiveDentalPlan } from "./plan-live"
import { Workspace } from "./workspace"

/** Patients · Dental · Treatment plan: the API on the real session, the sample file in the sample build. */
export function PlanWorkspace() {
  return useAuthMode() === "api" ? <LiveDentalPlan /> : <SamplePlan />
}

function SamplePlan() {
  const id = usePatientId()
  const rec = useDentalRecord(id)
  return (
    <Workspace kind="dental" mode="plan" actions={rec && <DentalActions />}>
      {rec ? <SampleCards id={id} rec={rec} /> : <NoDentalChart />}
    </Workspace>
  )
}

function SampleCards({ id, rec }: { id: string; rec: DentalRecord }) {
  const t = useTranslations("specialties")
  const { b } = useText()
  const data = usePatient()
  const [selected, setSelected] = useSelectedTooth(id)
  const router = useRouter()
  const mobile = useIsMobile()
  if (!data) return null

  const p = rec.preApproval
  const items = p ? rec.plan.filter((i) => p.items.includes(i.id)) : []
  const preApproval: PreApprovalModel | null = p && {
    ...p,
    work: items.map((i) => ({ key: i.id, cdt: i.cdt, name: procedureBy(i.cdt)?.short ?? i.procedure })),
    amount: items.reduce((x, i) => x + i.fee, 0),
    diagnoses: [{ code: p.diagnosis, name: p.diagnosisName }],
    xrays: 2,
    note: true,
  }
  const g = rec.consent.guardian
  const signer = g ? b(g.name) : b(data.patient.name)
  const chart = specialtyHref.dentalChart(id, selected ?? undefined)
  return (
    <PlanLayout
      rec={rec}
      selected={selected}
      onSelect={(fdi) => {
        setSelected(fdi)
        router.push(specialtyHref.dentalChart(id, fdi))
      }}
      add={mobile ? undefined : () => router.push(chart)}
      addHref={chart}
      insurance={(className) => (
        <InsuranceCard
          insurance={{ ...rec.insurance, limit: rec.insurance.insured ? insuranceSummary(rec) : null }}
          preApproval={preApproval}
          readOnly={mobile}
          className={className}
          onSend={(notifyGuardian) => {
            sendPreApproval(id, notifyGuardian)
            toast.success(t("ins.sentTitle", { payer: b(rec.insurance.payerShort) }), { description: t("ins.sentText") })
            return true
          }}
        />
      )}
      consent={
        <ConsentCard
          consent={{
            status: rec.consent.status,
            text: g ? t("consent.minor", { name: b(data.patient.name).split(" ")[0], age: data.patient.age, gender: data.patient.gender }) : t("consent.adult"),
            signer,
            relation: g ? b(g.relation) : t("consent.patient"),
            initials: g?.initials ?? data.patient.initials,
            pinRequired: false,
          }}
          readOnly={mobile}
          onSendLink={() => {
            setConsent(id, "sent")
            toast.success(t("consent.sentTitle"), { description: t("consent.sentText", { name: signer }) })
          }}
          onSign={() => {
            setConsent(id, "signed")
            toast.success(t("consent.signedTitle"), { description: t("consent.signedText") })
            return true
          }}
        />
      }
    />
  )
}

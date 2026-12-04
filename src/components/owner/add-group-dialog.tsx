"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, checkOwnerSubdomain, createOwnerGroup, getOwnerJob, type OwnerBilling, type OwnerGroup, type OwnerPlanId, type SubdomainCheck } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Spinner } from "@/components/ds/spinner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export const OWNER_PLANS: OwnerPlanId[] = ["basic", "pro", "hospital"]
const BILLINGS: OwnerBilling[] = ["monthly", "yearly"]

const LABEL = /^[a-z0-9]+(-[a-z0-9]+)*$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const POLL_MS = 1500
const POLL_MAX = 400

type AddressState = { status: "idle" } | { status: "invalid" } | { status: "checking" } | { status: "error" } | { status: SubdomainCheck }
type Phase = { name: "form" } | { name: "creating" } | { name: "failed" } | { name: "lost" }

/**
 * OWN-03 · Add group. Group name (English and Arabic), address with a live check (free, taken, reserved), plan and billing
 * period, first admin name and email. Create queues the job; the dialog then asks the job state until the group database is
 * ready. The owner never types a password: the first admin gets an invitation (D12).
 */
export function AddGroupDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (group: OwnerGroup, inviteSent: boolean) => void }) {
  const t = useTranslations("owner.groups")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const [nameEn, setNameEn] = React.useState("")
  const [nameAr, setNameAr] = React.useState("")
  const [sub, setSub] = React.useState("")
  const [plan, setPlan] = React.useState<OwnerPlanId>("pro")
  const [billing, setBilling] = React.useState<OwnerBilling>("yearly")
  const [adminName, setAdminName] = React.useState("")
  const [adminEmail, setAdminEmail] = React.useState("")
  const [checked, setChecked] = React.useState<{ value: string; status: SubdomainCheck | "error" } | null>(null)
  const [emailRefused, setEmailRefused] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [phase, setPhase] = React.useState<Phase>({ name: "form" })
  const [startError, setStartError] = React.useState(false)
  const alive = React.useRef(true)

  React.useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // The live address check: after a short pause, for a well-formed label only. The answer is kept with the value it was for.
  const value = sub.trim()
  const wellFormed = value.length >= 3 && value.length <= 63 && LABEL.test(value)
  React.useEffect(() => {
    if (!wellFormed) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      checkOwnerSubdomain(value, ctl.signal).then(
        (status) => setChecked({ value, status }),
        () => {
          if (!ctl.signal.aborted) setChecked({ value, status: "error" })
        }
      )
    }, 350)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [value, wellFormed])
  const address: AddressState = value === "" ? { status: "idle" } : !wellFormed ? { status: "invalid" } : checked?.value === value ? { status: checked.status } : { status: "checking" }

  const errors = {
    nameEn: nameEn.trim() ? undefined : t("dialog.required"),
    nameAr: nameAr.trim() ? undefined : t("dialog.required"),
    adminName: adminName.trim() ? undefined : t("dialog.required"),
    adminEmail: !adminEmail.trim() ? t("dialog.required") : !EMAIL.test(adminEmail.trim()) ? t("dialog.adminEmailInvalid") : emailRefused ? t("dialog.adminEmailRefused") : undefined,
  }
  const addressError =
    address.status === "invalid" ? t("dialog.addressInvalid") : address.status === "taken" ? t("dialog.addressTaken") : address.status === "reserved" ? t("dialog.addressReserved") : address.status === "error" ? t("dialog.addressCheckFailed") : tried && address.status === "idle" ? t("dialog.required") : undefined
  const addressOk = address.status === "free"
  const addressHelper = address.status === "checking" ? t("dialog.addressChecking") : address.status === "free" ? t("dialog.addressFree", { address: `${sub.trim()}` }) : t("dialog.addressHint")

  const busy = phase.name === "creating"

  async function create() {
    setTried(true)
    setStartError(false)
    if (Object.values(errors).some(Boolean) || !addressOk) return
    setPhase({ name: "creating" })
    let jobId: string
    try {
      jobId = await createOwnerGroup({ name_en: nameEn.trim(), name_ar: nameAr.trim(), subdomain: sub.trim(), plan_id: plan, billing, admin_name: adminName.trim(), admin_email: adminEmail.trim() })
    } catch (e) {
      setPhase({ name: "form" })
      if (e instanceof ApiError && e.status === 422) {
        const f = e.fieldErrors ?? {}
        if (f.subdomain?.[0] === "taken" || f.subdomain?.[0] === "reserved") setChecked({ value: sub.trim(), status: f.subdomain[0] as SubdomainCheck })
        if (f.admin_email) setEmailRefused(true)
      } else setStartError(true)
      return
    }
    for (let i = 0; i < POLL_MAX; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS))
      if (!alive.current) return
      try {
        const job = await getOwnerJob(jobId)
        if (job.state === "done" && job.group) return onCreated(job.group, job.invite_sent)
        if (job.state === "failed") return setPhase({ name: "failed" })
      } catch (e) {
        // A 404 or a login that ended stops the wait; a network blip is tried again.
        if (e instanceof ApiError && e.status !== 0 && e.code !== "network" && e.code !== "server") return setPhase({ name: "lost" })
      }
    }
    setPhase({ name: "lost" })
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o)
      }}
      title={t("dialog.title")}
      description={t("dialog.subtitle")}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {tc("cancel")}
        </Button>
      }
      primary={
        phase.name === "form" || phase.name === "creating" ? (
          <Button onClick={() => void create()} loading={busy}>
            {busy ? t("dialog.creating") : t("dialog.create")}
          </Button>
        ) : (
          <Button onClick={() => setPhase({ name: "form" })}>{t("dialog.retry")}</Button>
        )
      }
    >
      {busy ? (
        <div role="status" className="flex flex-col items-center gap-3 py-8 text-center">
          <Spinner />
          <p className="text-sm font-medium text-foreground">{t("dialog.creating")}</p>
          <p className="text-xs text-muted-foreground">{t("dialog.creatingText")}</p>
        </div>
      ) : phase.name === "failed" || phase.name === "lost" ? (
        <div role="alert" className="flex flex-col gap-1 py-6 text-center">
          <p className="text-sm font-medium text-foreground">{phase.name === "failed" ? t("dialog.failed") : t("dialog.pollLost")}</p>
          {phase.name === "failed" && <p className="text-xs text-muted-foreground">{t("dialog.failedText")}</p>}
        </div>
      ) : (
        <>
          {startError && (
            <p role="alert" className="text-sm text-destructive">
              {t("dialog.createFailed")}
            </p>
          )}
          <Field label={t("dialog.nameEn")} required error={tried ? errors.nameEn : undefined}>
            <Input value={nameEn} onChange={(e) => setNameEn(e.target.value)} maxLength={150} dir="ltr" autoComplete="off" />
          </Field>
          <Field label={t("dialog.nameAr")} required error={tried ? errors.nameAr : undefined}>
            <Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} maxLength={150} dir="rtl" autoComplete="off" />
          </Field>
          <Field label={t("dialog.address")} required helper={addressHelper} error={addressError}>
            <Input value={sub} onChange={(e) => setSub(e.target.value.toLowerCase())} maxLength={63} dir="ltr" autoComplete="off" spellCheck={false} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("dialog.plan")} required>
              {(c) => (
                <Select value={plan} onValueChange={(v) => setPlan(v as OwnerPlanId)}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OWNER_PLANS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {t(`plan.${p}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("dialog.billing")} required>
              {(c) => (
                <Select value={billing} onValueChange={(v) => setBilling(v as OwnerBilling)}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BILLINGS.map((b) => (
                      <SelectItem key={b} value={b}>
                        {t(`billing.${b}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <p className="text-sm font-medium text-foreground">{t("dialog.adminTitle")}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("dialog.adminName")} required error={tried ? errors.adminName : undefined}>
              <Input value={adminName} onChange={(e) => setAdminName(e.target.value)} maxLength={150} autoComplete="off" dir={locale === "ar" ? "rtl" : "ltr"} />
            </Field>
            <Field label={t("dialog.adminEmail")} required error={tried || emailRefused ? errors.adminEmail : undefined}>
              <Input
                type="email"
                value={adminEmail}
                onChange={(e) => {
                  setAdminEmail(e.target.value)
                  setEmailRefused(false)
                }}
                maxLength={255}
                dir="ltr"
                autoComplete="off"
              />
            </Field>
          </div>
        </>
      )}
    </ResponsiveDialog>
  )
}

"use client"

import * as React from "react"

import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { LIMIT_REQUESTS, LIMIT_ROLES, setLimit, useLimits, type Limit, type LimitRequest, type LimitRole } from "@/lib/approval-limits"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { canEditSection } from "./access"
import { Note, useUserText } from "./parts"
import { useBranches, writeAudit } from "./store"

/** LTR isolate, so "5%" and "SAR 1,000" keep their order inside Arabic text. */
const iso = (s: string) => `⁦${s}⁩`
const fmt = (n: number) => new Intl.NumberFormat("en-US").format(n)
const AR_ORD = ["", "الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة"]
const EN_ORD = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`

/** Which limit kinds each request can use (the edit dialog's choices), in the order they read. */
const KINDS: Record<LimitRequest, Limit["kind"][]> = {
  discount: ["none", "pct", "any"],
  voucher: ["none", "sar", "any"],
  refund: ["none", "sar", "any"],
  cancelReceipt: ["none", "asks", "yes"],
  reprint: ["none", "copies", "fromCopy", "yes"],
  handover: ["none", "noteOver", "acceptReturn", "writeOffUpTo", "any"],
}
const HAS_VALUE = (k: Limit["kind"]) => k === "pct" || k === "sar" || k === "copies" || k === "fromCopy" || k === "noteOver" || k === "writeOffUpTo"
const ROLE_EN: Record<LimitRole, string> = { cashier: "Cashier", treasurer: "Treasurer", branchManager: "Branch manager", financeManager: "Finance manager" }
/** Request names for the audit line (written in both languages, like every audit entry). */
const REQ_NAME: Record<LimitRequest, { en: string; ar: string }> = {
  discount: { en: "Discount", ar: "خصم" },
  voucher: { en: "Cash voucher", ar: "سند صرف" },
  refund: { en: "Refund", ar: "استرجاع" },
  cancelReceipt: { en: "Cancel a receipt", ar: "إلغاء إيصال" },
  reprint: { en: "Reprint a receipt", ar: "إعادة طباعة" },
  handover: { en: "Handover short or over", ar: "عجز أو زيادة بالتسليم" },
}
/** The design leaves the finance chip off the Reprint and Handover rows (it's "Yes" / "Any" there). */
const CHIP_SKIP: Partial<Record<LimitRequest, LimitRole[]>> = { reprint: ["financeManager"], handover: ["financeManager"] }

function useLimitText() {
  const { t, locale } = useUserText()
  const ar = locale === "ar"
  const sar = (n: number) => (ar ? `${fmt(n)} ر.س` : `SAR ${fmt(n)}`)
  /** Desktop cell ("Up to 5%", "2 copies", "3rd copy on"). */
  const cell = (l: Limit): string => {
    switch (l.kind) {
      case "none":
        return "—"
      case "any":
        return t("limits.v.any")
      case "yes":
        return t("limits.v.yes")
      case "asks":
        return t("limits.v.askOnly")
      case "pct":
        return t("limits.v.upTo", { v: ar ? iso(`${l.value}%`) : `${l.value}%` })
      case "sar":
        return t("limits.v.upTo", { v: sar(l.value) })
      case "copies":
        return t("limits.v.copies", { n: l.value })
      case "fromCopy":
        return ar ? t("limits.v.fromCopy", { n: String(l.value) }) : t("limits.v.fromCopy", { n: EN_ORD(l.value) })
      case "noteOver":
        return t("limits.v.noteOver", { v: sar(l.value) })
      case "acceptReturn":
        return t("limits.v.acceptReturn")
      case "writeOffUpTo":
        return t("limits.v.writeOff", { v: sar(l.value) })
    }
  }
  /** Chip value ("5%", "any", "asks", "3rd on"). */
  const chip = (l: Limit): string => {
    switch (l.kind) {
      case "pct":
        return ar ? iso(`${l.value}%`) : `${l.value}%`
      case "sar":
        return sar(l.value)
      case "any":
        return t("limits.c.any")
      case "yes":
        return t("limits.c.yes")
      case "asks":
        return t("limits.c.asks")
      case "copies":
        return t("limits.v.copies", { n: l.value })
      case "fromCopy":
        return ar ? t("limits.c.fromCopy", { ord: AR_ORD[l.value] ?? String(l.value) }) : t("limits.c.fromCopy", { ord: EN_ORD(l.value) })
      case "noteOver":
        return t("limits.c.noteOver", { v: sar(l.value) })
      case "acceptReturn":
        return t("limits.c.acceptReturn")
      case "writeOffUpTo":
        return t("limits.c.writeOff", { v: sar(l.value) })
      default:
        return "—"
    }
  }
  /** The audit line's plain English ("up to 5%", "up to SAR 1,000", "none"). */
  const plain = (l: Limit): string => {
    switch (l.kind) {
      case "pct":
        return `up to ${l.value}%`
      case "sar":
        return `up to SAR ${fmt(l.value)}`
      case "copies":
        return `${l.value} copies`
      case "fromCopy":
        return `${EN_ORD(l.value)} copy on`
      case "noteOver":
        return `note over SAR ${fmt(l.value)}`
      case "writeOffUpTo":
        return `write off to SAR ${fmt(l.value)}`
      case "acceptReturn":
        return "accept or return"
      case "asks":
        return "ask only"
      default:
        return l.kind
    }
  }
  return { t, ar, cell, chip, plain }
}

/**
 * Settings › Roles and access › Approval limits (v12.1): how much each role can approve before it goes up. Desktop: a table
 * (Request × Cashier · Treasurer · Branch manager · Finance manager). Tablet and mobile: one row per request with role
 * chips (in Arabic they stack, right-aligned, Cashier first). Per branch; a row opens Edit; every change is audited.
 */
/** `live`: on the real session the card is switched off (built with Billing, SET-16; D112): its values are not on the API yet. */
export function ApprovalLimits({ live }: { live?: boolean }) {
  const { t, ar, cell, chip } = useLimitText()
  const ta = useTranslations("common.availability")
  const { b } = useUserText()
  const branches = useBranches().filter((x) => x.status !== "draft")
  const [branch, setBranch] = React.useState(branches[0]?.key ?? "olaya")
  const limits = useLimits(branch)
  const edit = canEditSection("roles")
  const [editing, setEditing] = React.useState<LimitRequest | null>(null)
  const branchName = b(branches.find((x) => x.key === branch)?.name ?? { en: branch, ar: branch })
  if (live)
    return (
      <section aria-labelledby="limits-title" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
        <header className="flex flex-col gap-1">
          <h2 id="limits-title" className="text-lg font-semibold text-foreground">
            {t("limits.title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("limits.sub")}</p>
        </header>
        <Note>{ta("notAvailable")}</Note>
      </section>
    )
  return (
    <section aria-labelledby="limits-title" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
      <header className="flex flex-col gap-3 md:flex-row md:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="limits-title" className="text-lg font-semibold text-foreground">
            {t("limits.title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("limits.sub")}</p>
        </div>
        {branches.length > 1 && (
          <Segmented size="sm" value={branch} onValueChange={setBranch} aria-label={t("limits.branch")} options={branches.map((x) => ({ value: x.key, label: b(x.name) }))} className="w-fit" />
        )}
      </header>

      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-lg border xl:block">
        <table className="w-full table-fixed text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="w-[34%] px-4 py-3 text-start font-normal">{t("limits.request")}</th>
              {LIMIT_ROLES.map((r) => (
                <th key={r} className="px-2 py-3 text-start font-normal">
                  {t(`limits.role.${r}`)}
                </th>
              ))}
              {edit && <th className="w-[72px]" aria-label={t("limits.edit")} />}
            </tr>
          </thead>
          <tbody>
            {LIMIT_REQUESTS.map((q) => (
              <tr key={q} className="border-t align-top">
                <td className="px-4 py-2.5 text-foreground">{t(`limits.req.${q}`)}</td>
                {LIMIT_ROLES.map((r) => (
                  <td key={r} className={cn("px-2 py-2.5", limits[q][r].kind === "none" ? "text-muted-foreground" : "text-foreground")}>
                    {cell(limits[q][r])}
                  </td>
                ))}
                {edit && (
                  <td className="px-2 py-1.5 text-end">
                    <Button variant="outline" size="sm" onClick={() => setEditing(q)} aria-label={`${t("limits.edit")} · ${t(`limits.req.${q}`)}`}>
                      {t("limits.edit")}
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tablet / mobile: one row per request with role chips */}
      <ul className="flex flex-col divide-y xl:hidden">
        {LIMIT_REQUESTS.map((q) => {
          const roles = LIMIT_ROLES.filter((r) => limits[q][r].kind !== "none" && !CHIP_SKIP[q]?.includes(r))
          const body = (
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="text-sm text-foreground">{t(`limits.req.${q}`)}</span>
              <span className={cn("flex gap-1.5", ar ? "flex-col items-start" : "flex-wrap")}>
                {roles.map((r) => (
                  <span key={r} className="inline-flex h-6 w-fit items-center rounded-full bg-info-soft px-2 text-xs whitespace-nowrap text-info-soft-foreground">
                    {t(`limits.chipRole.${r}`)} · {chip(limits[q][r])}
                  </span>
                ))}
              </span>
            </span>
          )
          return (
            <li key={q}>
              {edit ? (
                <button type="button" onClick={() => setEditing(q)} className="flex w-full cursor-pointer items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  {body}
                  <Icon name="edit-2" size={18} className="shrink-0 text-muted-foreground" />
                </button>
              ) : (
                <div className="flex py-3">{body}</div>
              )}
            </li>
          )
        })}
      </ul>

      <Note>{t("limits.note")}</Note>
      {editing && <EditLimitDialog request={editing} branch={branch} branchName={branchName} onOpenChange={(o) => !o && setEditing(null)} />}
    </section>
  )
}

/* ------------------------------------------------------------------ edit one request's limits */

function EditLimitDialog({ request, branch, branchName, onOpenChange }: { request: LimitRequest; branch: string; branchName: string; onOpenChange: (o: boolean) => void }) {
  const { t, cell, plain } = useLimitText()
  const current = useLimits(branch)[request]
  const [draft, setDraft] = React.useState<Record<LimitRole, { kind: Limit["kind"]; value: string }>>(
    () => Object.fromEntries(LIMIT_ROLES.map((r) => [r, { kind: current[r].kind, value: "value" in current[r] ? String(current[r].value) : "" }])) as Record<LimitRole, { kind: Limit["kind"]; value: string }>
  )
  const [tried, setTried] = React.useState(false)
  const toLimit = (r: LimitRole): Limit => {
    const d = draft[r]
    return (HAS_VALUE(d.kind) ? { kind: d.kind, value: Number(d.value) } : { kind: d.kind }) as Limit
  }
  const errors: Partial<Record<LimitRole, string>> = {}
  for (const r of LIMIT_ROLES) {
    const d = draft[r]
    if (HAS_VALUE(d.kind)) {
      const n = Number(d.value)
      if (!d.value.trim() || !Number.isFinite(n) || n <= 0) errors[r] = t("limits.errValue")
      else if (d.kind === "pct" && n > 100) errors[r] = t("limits.errPct")
    }
  }
  // A cap can't be lower than the role before it (requests route to the lowest role that covers them).
  let prev = 0
  for (const r of LIMIT_ROLES) {
    const d = draft[r]
    if ((d.kind === "pct" || d.kind === "sar") && !errors[r]) {
      const n = Number(d.value)
      if (n < prev) errors[r] = t("limits.errOrder")
      prev = Math.max(prev, n)
    }
  }
  const invalid = Object.keys(errors).length > 0
  const save = () => {
    setTried(true)
    if (invalid) return
    const lines: string[] = []
    for (const r of LIMIT_ROLES) {
      const next = toLimit(r)
      if (JSON.stringify(next) !== JSON.stringify(current[r])) {
        setLimit(branch, request, r, next)
        lines.push(`${ROLE_EN[r]}: ${plain(current[r])} → ${plain(next)}`)
      }
    }
    if (lines.length) {
      writeAudit({
        what: { en: `Changed approval limits · ${REQ_NAME[request].en} at ${branchName}: ${lines.join("; ")}`, ar: `غيّر حدود الموافقة · ${REQ_NAME[request].ar} في ${branchName}: ${lines.join("؛ ")}` },
        where: "roles",
      })
    }
    toast.success(t("limits.saved"), { description: t("limits.savedText", { request: t(`limits.req.${request}`), branch: branchName }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("limits.editTitle", { request: t(`limits.req.${request}`) })}
      description={t("limits.editSub", { branch: branchName })}
      icon="security-user"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={<Button onClick={save}>{t("limits.save")}</Button>}
    >
      <div className="flex flex-col divide-y">
        {LIMIT_ROLES.map((r) => {
          const d = draft[r]
          const set = (patch: Partial<{ kind: Limit["kind"]; value: string }>) => setDraft((x) => ({ ...x, [r]: { ...x[r], ...patch } }))
          return (
            <div key={r} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-start">
              <Field label={t(`limits.role.${r}`)}>
                {(c) => (
                  <Select value={d.kind} onValueChange={(v) => set({ kind: v as Limit["kind"] })}>
                    <SelectTrigger {...c} className="w-full">
                      <SelectValue>{t(`limits.kind.${d.kind}`)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {KINDS[request].map((k) => (
                        <SelectItem key={k} value={k}>
                          {t(`limits.kind.${k}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              {HAS_VALUE(d.kind) ? (
                <Field label={t(`limits.unit.${d.kind}`)} required error={tried ? errors[r] : undefined}>
                  <Input inputMode="numeric" value={d.value} onChange={(e) => set({ value: e.target.value.replace(/[^\d]/g, "") })} />
                </Field>
              ) : (
                <span className="hidden text-xs text-muted-foreground sm:block sm:pt-8">{cell(toLimit(r))}</span>
              )}
            </div>
          )
        })}
      </div>
      {tried && invalid ? <Note tone="destructive" icon="warning-2">{t("limits.errFix")}</Note> : <Note>{t("limits.editNote")}</Note>}
    </ResponsiveDialog>
  )
}

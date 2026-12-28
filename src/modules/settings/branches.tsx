"use client"

import * as React from "react"

import { Link } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { statusMoves, type ApiBranchStatus } from "@/lib/api"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { canEditSection } from "./access"
import { MODULE_ROWS_ALL, useBranchSource, type BranchRow, type BranchSource, type SaveResult } from "./branches-source"
import { CITIES, type FridayRule } from "./data"
import { SettingsFrame } from "./frame"
import { HomeVisitsCard } from "./home-visits"
import { Note, SetCard, useUserText } from "./parts"
import { writeAudit } from "./store"

/** Times for Opens / Closes (every half hour, 06:00–24:00). */
const TIMES = Array.from({ length: 37 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`)

const PHONE = /^(01\d{8}|05\d{8}|9200\d{5})$/

/**
 * Settings · Branches: columns branch + address, hours today, modules on (n / MODULE_ROWS.length + 1), staff, status (Open, Draft), Modules
 * (→ Modules per branch for that branch), Edit. Below xl a list; a row opens Edit. Header: Add branch.
 */
export function BranchesPage() {
  const x = useUserText()
  const { t, b, l, dates } = x
  const tc = useTranslations("common.actions")
  const source = useBranchSource()
  const { rows: branches, state } = source
  const edit = canEditSection("branches")
  const [adding, setAdding] = React.useState(false)
  const [editing, setEditing] = React.useState<string | null>(null)
  const editRow = branches.find((br) => br.key === editing)

  // Today is a Wednesday: Saturday–Thursday hours.
  const hours = (br: BranchRow) => (br.opens && br.closes && br.status === "open" ? l(`${br.opens}–${br.closes}`) : "—")
  const where = (br: BranchRow) => (br.status === "draft" && br.opening ? t("branches.opening", { date: l(dates.monthYear(br.opening)) }) : `${b(br.address)} · ${b(br.city)}`)
  const badge = (br: BranchRow) =>
    br.status === "open" ? <StatusBadge tone="success">{t("branches.open")}</StatusBadge> : br.status === "draft" ? <StatusBadge tone="neutral">{t("branches.draft")}</StatusBadge> : <StatusBadge tone="neutral">{t("branches.closed")}</StatusBadge>

  return (
    <SettingsFrame
      section="branches"
      actions={
        edit && state === "ready" ? (
          <Button onClick={() => setAdding(true)}>
            <Icon name="add" size={20} />
            {t("branches.add")}
          </Button>
        ) : undefined
      }
    >
      <SetCard title={t("branches.title")} sub={t("branches.sub")}>
        {state === "loading" && (
          <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("branches.loading")}>
            {[0, 1, 2].map((i) => (
              <SkeletonRow key={i} cells={[90, 70, 40, 64]} className={i === 2 ? "border-b-0" : undefined} />
            ))}
          </div>
        )}
        {state === "error" && (
          <EmptyState
            icon="danger"
            title={t("branches.loadError")}
            actions={<Button onClick={source.reload}>{tc("tryAgain")}</Button>}
          />
        )}
        {state === "ready" && (
          <>
        <div className="hidden overflow-hidden rounded-lg border xl:block">
          <table className="w-full table-fixed text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="w-[32%] px-4 py-3 text-start font-normal">{t("branches.colBranch")}</th>
                <th className="w-[16%] px-3 py-3 text-start font-normal">{t("branches.colHours")}</th>
                <th className="w-[13%] px-3 py-3 text-start font-normal">{t("branches.colModules")}</th>
                <th className="w-[9%] px-3 py-3 text-start font-normal">{t("branches.colStaff")}</th>
                <th className="w-[12%] px-3 py-3 text-start font-normal">{t("branches.colStatus")}</th>
                <th className="px-4 py-3">
                  <span className="sr-only">{t("users.colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {branches.map((br) => (
                <tr key={br.key} className="border-t">
                  <td className="px-4 py-2.5">
                    <div className="flex flex-col">
                      <span className="text-foreground">{b(br.name)}</span>
                      <span className="text-xs text-muted-foreground">{where(br)}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-foreground tabular-nums">{hours(br)}</td>
                  <td className="px-3 py-2.5 text-foreground tabular-nums">{l(`${br.modulesOn} / ${source.live ? 11 : MODULE_ROWS_ALL + 1}`)}</td>
                  <td className="px-3 py-2.5 text-foreground tabular-nums">{br.staff}</td>
                  <td className="px-3 py-2.5">{badge(br)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/settings/modules?branch=${br.key}`}>{t("sections.modules")}</Link>
                      </Button>
                      {edit && (
                        <Button variant="outline" size="sm" onClick={() => setEditing(br.key)}>
                          {t("branches.edit")}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-col divide-y xl:hidden">
          {branches.map((br) => (
            <li key={br.key}>
              <button
                type="button"
                disabled={!edit}
                onClick={() => setEditing(br.key)}
                className="flex w-full cursor-pointer items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                  <Icon name="location" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">{b(br.name)}</span>
                  <span className="text-xs text-muted-foreground">
                    {where(br)} · {t("branches.staff", { n: br.staff })}
                  </span>
                  {badge(br)}
                </span>
                {edit && <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground" />}
              </button>
            </li>
          ))}
        </ul>
          </>
        )}
      </SetCard>
      {/* Home visits per branch (v13.0): only while Appointments is on for the branch. */}
      {isModuleEnabled("appointments") && <HomeVisitsCard branches={branches.flatMap((r) => (r.id && r.status === "open" ? [{ id: r.id, name: r.name }] : []))} loading={state === "loading"} />}
      {adding && <AddBranchDialog source={source} onOpenChange={setAdding} />}
      {editRow && <EditBranchDialog source={source} branch={editRow} onOpenChange={(o) => !o && setEditing(null)} />}
    </SettingsFrame>
  )
}

function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2.5">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
        {children}
      </label>
    </div>
  )
}

function CitySelect({ value, onChange, ...c }: { value: string; onChange: (v: string) => void }) {
  const { b, t } = useUserText()
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...c} className="w-full">
        <SelectValue placeholder={t("invite.pick")} />
      </SelectTrigger>
      <SelectContent>
        {CITIES.map((c) => (
          <SelectItem key={c.en} value={c.en}>
            {b(c)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** What the dialogs show for a refused save: the field messages, or the plan limit, or a general failure. */
function useSaveErrors() {
  const { t } = useUserText()
  return (r: Exclude<SaveResult, { ok: true }>, limit: number | null) => {
    const f = r.kind === "fields" ? r.fields : {}
    const known = ["name", "name_en", "name_ar", "phone", "opens", "closes", "status"]
    return {
      name: f.name?.length || f.name_en?.length || f.name_ar?.length ? t("branches.errNameUsed") : undefined,
      phone: f.phone?.length ? t("branches.errPhone") : undefined,
      opens: f.opens?.length ? t("branches.errOpens") : undefined,
      closes: f.closes?.length ? t("branches.errOrder") : undefined,
      status: f.status?.length ? t("branches.errStatus") : undefined,
      limit: r.kind === "limit" ? t("branches.errLimit", { n: r.limit ?? limit ?? 0 }) : undefined,
      failed: r.kind === "failed" || (r.kind === "fields" && !Object.keys(f).some((k) => known.includes(k))) ? t("branches.errSave") : undefined,
    }
  }
}
type ServerErrors = ReturnType<ReturnType<typeof useSaveErrors>>

/**
 * Overlay · Add a branch: name, city, address, phone, copy hours from, "Copy modules and tabs from Olaya". It stays a draft
 * patients don't see until it's opened. → `branch-added`. Past the plan limit (D19) the dialog says so and links to Plan.
 */
function AddBranchDialog({ source, onOpenChange }: { source: BranchSource; onOpenChange: (o: boolean) => void }) {
  const x = useUserText()
  const { t, b } = x
  const explain = useSaveErrors()
  const branches = source.rows
  const main = source.main
  const [name, setName] = React.useState("")
  const [city, setCity] = React.useState("Riyadh")
  const [address, setAddress] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [hoursFrom, setHoursFrom] = React.useState(main?.key ?? "")
  const [copy, setCopy] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [server, setServer] = React.useState<ServerErrors | null>(null)
  const clean = name.trim()
  const key = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const errors = {
    name: !clean ? t("branches.errName") : branches.some((y) => y.name.en.toLowerCase() === clean.toLowerCase() || y.name.ar === clean || y.key === key) ? t("branches.errNameUsed") : server?.name,
    phone: phone && !PHONE.test(phone.replace(/[\s-]/g, "")) ? t("branches.errPhone") : server?.phone,
  }
  const invalid = Object.values(errors).some(Boolean)

  const save = async () => {
    setTried(true)
    setServer(null)
    if (invalid || busy) return
    setBusy(true)
    const res = await source.add({
      name: clean,
      city,
      address: address.trim() || undefined,
      phone: phone.replace(/[\s-]/g, "") || undefined,
      copy_hours_from: hoursFrom || undefined,
      copy_modules: copy,
      mockKey: key || `branch-${branches.length + 1}`,
    })
    setBusy(false)
    if (!res.ok) {
      setServer(explain(res, source.limit))
      return
    }
    if (!source.live) {
      writeAudit({ what: { en: `Added the branch ${clean} (draft)${copy && main ? ` · modules copied from ${main.name.en}` : ""}`, ar: `أضاف فرع ${clean} (مسودة)` }, where: "branches" })
    }
    toast.success(t("toasts.branchAdded"), { description: t("toasts.branchAddedText", { name: clean }) })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("branches.addTitle")}
      description={t("branches.addSub")}
      icon="location"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy}>
          {t("branches.saveDraft")}
        </Button>
      }
    >
      {server?.limit && (
        <Note tone="destructive" icon="danger">
          {server.limit}{" "}
          <Link href="/settings/plan" className="font-medium underline">
            {t("branches.limitLink")}
          </Link>
        </Note>
      )}
      {server?.failed && (
        <Note tone="destructive" icon="danger">
          {server.failed}
        </Note>
      )}
      {tried && invalid && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label={t("branches.name")} required error={tried ? errors.name : undefined}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("branches.namePh")} autoComplete="off" />
        </Field>
        <Field label={t("branches.city")} required>
          {(c) => <CitySelect {...c} value={city} onChange={setCity} />}
        </Field>
      </div>
      <Field label={t("branches.address")}>
        <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("branches.addressPh")} />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label={t("branches.phone")} error={tried ? errors.phone : undefined}>
          {(c) => (
            <div className="relative" dir="ltr">
              <Icon name="call" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input {...c} dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="011XXXXXXX" className="ps-9 text-start" />
            </div>
          )}
        </Field>
        <Field label={t("branches.hoursFrom")}>
          {(c) => (
            <Select value={hoursFrom} onValueChange={setHoursFrom}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {branches
                  .filter((y) => y.opens)
                  .map((y) => (
                    <SelectItem key={y.key} value={y.key}>
                      {b(y.name)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {main && (
        <CheckRow checked={copy} onChange={setCopy}>
          {t("branches.copyModules", { branch: b(main.name) })}
        </CheckRow>
      )}
      <Note>{t("branches.draftNote")}</Note>
    </ResponsiveDialog>
  )
}

/**
 * Overlay · Edit branch: name, city, opens, closes, Fridays (Closed / Evening only / Open), show on patient booking, and the
 * status: a draft can be opened, an open branch closed (never the main branch), a closed branch reopened. Amber note: new hours
 * start tomorrow and bookings outside them are flagged for reception. → `branch-saved`.
 */
function EditBranchDialog({ source, branch, onOpenChange }: { source: BranchSource; branch: BranchRow; onOpenChange: (o: boolean) => void }) {
  const x = useUserText()
  const { t, b, locale } = x
  const explain = useSaveErrors()
  const branches = source.rows
  const lang = locale === "ar" ? "ar" : "en"
  const [name, setName] = React.useState(branch.name[lang])
  const [city, setCity] = React.useState(branch.city.en)
  const [opens, setOpens] = React.useState(branch.opens ?? "")
  const [closes, setCloses] = React.useState(branch.closes ?? "")
  const [friday, setFriday] = React.useState<FridayRule>(branch.friday)
  const [booking, setBooking] = React.useState(branch.booking)
  const [status, setStatus] = React.useState<ApiBranchStatus>(branch.status)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [server, setServer] = React.useState<ServerErrors | null>(null)
  const clean = name.trim()
  const needHours = status === "open"
  const moves = statusMoves(branch.status, !!branch.main)
  const errors = {
    name: !clean ? t("branches.errName") : branches.some((y) => y.key !== branch.key && (y.name.en.toLowerCase() === clean.toLowerCase() || y.name.ar === clean)) ? t("branches.errNameUsed") : server?.name,
    opens: needHours && !opens ? t("branches.errOpens") : server?.opens,
    closes: needHours && !closes ? t("branches.errCloses") : opens && closes && closes <= opens ? t("branches.errOrder") : server?.closes,
  }
  const invalid = Object.values(errors).some(Boolean)
  const hoursChanged = opens !== (branch.opens ?? "") || closes !== (branch.closes ?? "") || friday !== branch.friday

  const save = async () => {
    setTried(true)
    setServer(null)
    if (invalid || busy) return
    setBusy(true)
    const res = await source.save(branch, {
      ...(clean !== branch.name[lang] ? { [lang === "ar" ? "name_ar" : "name_en"]: clean } : {}),
      ...(city !== branch.city.en ? { city } : {}),
      ...(opens !== (branch.opens ?? "") ? { opens: opens || null } : {}),
      ...(closes !== (branch.closes ?? "") ? { closes: closes || null } : {}),
      ...(friday !== branch.friday ? { friday_rule: friday } : {}),
      ...(booking !== branch.booking ? { show_on_booking: booking } : {}),
      ...(status !== branch.status ? { status } : {}),
    })
    setBusy(false)
    if (!res.ok) {
      setServer(explain(res, source.limit))
      return
    }
    if (!source.live) {
      const parts = [
        hoursChanged && `hours ${opens || "—"}–${closes || "—"}, Fridays ${friday}`,
        booking !== branch.booking && (booking ? "shown on patient booking" : "hidden from patient booking"),
        status !== branch.status && `status ${status}`,
      ].filter(Boolean)
      writeAudit({ what: { en: `Changed the ${branch.name.en} branch${parts.length ? `: ${parts.join(", ")}` : ""}`, ar: `عدّل فرع ${branch.name.ar}` }, where: "branches" })
    }
    toast.success(t("toasts.branchSaved"), {
      description: status === "open" && branch.status !== "open" ? t("toasts.branchOpened", { name: clean }) : hoursChanged ? t("toasts.branchSavedText", { name: clean }) : clean,
    })
    onOpenChange(false)
  }

  const timeSelect = (value: string, onChange: (v: string) => void, c: object) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...c} className="w-full">
        <SelectValue placeholder={t("invite.pick")} />
      </SelectTrigger>
      <SelectContent>
        {TIMES.map((tm) => (
          <SelectItem key={tm} value={tm}>
            {tm}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  const statusLabel: Record<ApiBranchStatus, string> = { open: t("branches.open"), draft: t("branches.draft"), closed: t("branches.closed") }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("branches.editTitle")}
      description={`${b(branch.name)} · ${b(branch.city)}`}
      icon="location"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy}>
          {t("branches.save")}
        </Button>
      }
    >
      {server?.failed && (
        <Note tone="destructive" icon="danger">
          {server.failed}
        </Note>
      )}
      {server?.status && (
        <Note tone="destructive" icon="danger">
          {server.status}
        </Note>
      )}
      {tried && invalid && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label={t("branches.name")} required error={tried ? errors.name : undefined}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("branches.city")} required>
          {(c) => <CitySelect {...c} value={city} onChange={setCity} />}
        </Field>
        <Field label={t("branches.opens")} required={needHours} error={tried ? errors.opens : undefined}>
          {(c) => timeSelect(opens, setOpens, c)}
        </Field>
        <Field label={t("branches.closes")} required={needHours} error={tried ? errors.closes : undefined}>
          {(c) => timeSelect(closes, setCloses, c)}
        </Field>
      </div>
      <Field label={t("branches.fridays")}>
        {(c) => (
          <Segmented<FridayRule>
            {...c}
            value={friday}
            onValueChange={setFriday}
            options={[
              { value: "closed", label: t("branches.friClosed") },
              { value: "evening", label: t("branches.friEvening") },
              { value: "open", label: t("branches.friOpen") },
            ]}
          />
        )}
      </Field>
      {moves.length > 1 && (
        <Field label={t("branches.status")}>
          {(c) => (
            <Segmented<ApiBranchStatus>
              {...c}
              value={status}
              onValueChange={setStatus}
              options={moves.map((m) => ({ value: m, label: statusLabel[m] }))}
            />
          )}
        </Field>
      )}
      <CheckRow checked={booking && status !== "closed"} onChange={setBooking}>
        {t("branches.booking")}
      </CheckRow>
      <Note tone="warning">{t("branches.hoursNote")}</Note>
    </ResponsiveDialog>
  )
}

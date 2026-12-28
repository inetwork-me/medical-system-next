"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { MODULE_FALLBACKS, moduleById, type ModuleId } from "@/config/modules"
import LINKS from "@/config/module-links.json"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { canEditSection } from "./access"
import { TONIGHT } from "./data"
import { SettingsFrame } from "./frame"
import { EYES_DENTAL_TABS, useModulesSource, type BranchOption, type ModuleRow, type ModulesSource, type RowId } from "./modules-source"
import { KvRows, Note, SetCard, useUserText } from "./parts"
import { writeAudit } from "./store"

/** Links that change when a module turns off: the nav surfaces plus every guarded link into it (scripts/module-links.mjs). */
export function linksInto(id: RowId): number {
  if (id === "eyesDental") return EYES_DENTAL_TABS.reduce((n, k) => n + ((LINKS.tabs as Record<string, number>)[k] ?? 0), 0)
  return LINKS.nav + ((LINKS.modules as Record<string, number>)[id] ?? 0)
}

function useModuleText(branches: BranchOption[]) {
  const x = useUserText()
  const ts = useTranslations("shell")
  const name = (id: RowId) => (id === "eyesDental" ? x.t("mods.eyesDental") : ts(`nav.${moduleById(id).labelKey}` as "nav.lab"))
  const icon = (id: RowId): IconName => (id === "eyesDental" ? "eye" : moduleById(id).icon)
  const branchName = (b: string) => x.b(branches.find((y) => y.key === b)!.name)
  const branchEn = (b: string) => branches.find((y) => y.key === b)!.name.en
  /** Eyes and dental is referred to the nearest open branch that still offers it, else another center. */
  const referTo = (row: ModuleRow) => (row.referTo ? x.b(row.referTo) : x.t("mods.anotherCenter"))
  const whenOff = (row: ModuleRow) =>
    row.id === "eyesDental" ? x.t("whenOff.eyesDental", { branch: referTo(row) }) : x.t(`whenOff.${row.id as Exclude<ModuleId, "dashboard" | "patients">}`)
  return { ...x, ts, name, icon, branchName, branchEn, whenOff, referTo }
}

/**
 * Settings · Modules per branch: branch switch, the rule note, one row per module — tile, name,
 * "n of m tabs" (+ open items), "When off" (its replacement), lock for Dashboard and Patients, a switch. A module with tabs
 * off shows its tab switches (any module's tabs open from "n of m tabs"). Switching a module off opens Turn off … at ….
 * A module the platform switched off for the whole group shows as off and cannot be switched on here. Header: Branches.
 * The branch is in the address (`?branch=`); without it the page opens on the session branch.
 */
export function ModulesPage() {
  const params = useSearchParams()
  const router = useRouter()
  const source = useModulesSource(params.get("branch"))
  const x = useModuleText(source.branches)
  const { t } = x
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const edit = canEditSection("modules")
  const [open, setOpen] = React.useState<Partial<Record<ModuleId, boolean>>>({})
  const [turnOff, setTurnOff] = React.useState<RowId | null>(null)
  const branch = source.branch
  const known = source.branches.some((y) => y.key === branch)
  const bn = known ? x.branchName(branch) : ""
  const rowOf = (id: RowId) => source.rows.find((r) => r.id === id)

  const pick = (b: string) => router.replace(`/settings/modules?branch=${b}`, { scroll: false })
  // A refusal the user can act on says so; anything else offers Try again.
  const failedWith = (r: Exclude<Awaited<ReturnType<ModulesSource["turnOn"]>>, { ok: true }>, retry: () => void) =>
    r.kind === "platform" ? toast.error(t("mods.offPlatform"), { retry }) : r.kind === "last_tab" ? toast.error(t("mods.errLastTab"), { retry }) : r.kind === "treasury" ? toast.warning(t("mods.errTreasury")) : r.kind === "imaging" ? toast.warning(t("mods.errImaging")) : r.kind === "physiotherapy" ? toast.warning(t("mods.errPhysiotherapy")) : r.kind === "homecare" ? toast.warning(t("mods.errHomecare")) : r.kind === "pharmacy" ? toast.warning(t("mods.errPharmacy")) : toast.error(t("mods.errSave"), { retry })

  const toggleNabdi = (on: boolean) => {
    source.nabdi.set(on)
    writeAudit({ what: { en: `Turned Nabdi booking ${on ? "on" : "off"} at ${x.branchEn(branch)}`, ar: `${on ? "فعّل" : "قفل"} الحجز عن طريق نبضي في ${bn}` }, where: "modules" })
    toast.success(t(on ? "mods.nabdiOn" : "mods.nabdiOff", { branch: bn }), { description: t("mods.nabdiText") })
  }
  const turnOn = async (id: RowId) => {
    const r = await source.turnOn(id)
    if (!r.ok) return failedWith(r, () => void turnOn(id))
    if (!source.live) writeAudit({ what: { en: `Turned ${nameEn(id)} on at ${x.branchEn(branch)}`, ar: `فعّل ${x.name(id)} في ${bn}` }, where: "modules" })
    toast.success(t("toasts.moduleOn", { module: x.name(id), branch: bn }), { description: t("toasts.moduleOnText") })
  }
  const cancel = async (id: RowId) => {
    const r = await source.cancel(id)
    if (!r.ok) return failedWith(r, () => void cancel(id))
    if (!source.live) writeAudit({ what: { en: `Cancelled turning ${nameEn(id)} off tonight`, ar: `ألغى قفل ${x.name(id)} الليلة` }, where: "modules" })
    toast.info(t("toasts.offCancelled"), { description: t("toasts.offCancelledText", { module: x.name(id), branch: bn }) })
  }
  const toggleTab = async (m: ModuleId, key: string, on: boolean) => {
    const r = await source.tab(m, key, on)
    if (!r.ok) return failedWith(r, () => void toggleTab(m, key, on))
    const tab = x.ts(`tabs.${m}.${key}` as "tabs.lab.samples")
    if (!source.live) writeAudit({ what: { en: `Turned the ${m} › ${key} tab ${on ? "on" : "off"}`, ar: `${on ? "فعّل" : "قفل"} تبويب ${tab} في ${x.name(m)}` }, where: "modules" })
    toast.success(on ? t("toasts.tabOn", { tab, branch: bn }) : t("toasts.tabOff", { tab, branch: bn }), { description: t("toasts.tabText") })
  }

  return (
    <SettingsFrame
      section="modules"
      actions={
        <Button variant="outline" asChild>
          <Link href="/settings/branches">
            <Icon name="location" size={20} />
            {t("sections.branches")}
          </Link>
        </Button>
      }
    >
      <SetCard title={t("pageTitles.modules")} sub={t("mods.sub")}>
        {source.branches.length > 0 && (
          <div data-flow="se-mod-branch">
            <Segmented
              size="sm"
              value={branch}
              onValueChange={pick}
              options={source.branches.map((y) => ({ value: y.key, label: x.b(y.name) }))}
              aria-label={t("mods.branch")}
              className="max-md:w-full md:w-fit"
            />
          </div>
        )}
        <Note icon="shield-tick">{t("mods.rule")}</Note>
        {source.state === "loading" && (
          <div className="overflow-hidden rounded-lg border" role="status" aria-busy="true" aria-label={t("mods.loading")}>
            {[0, 1, 2, 3, 4].map((i) => (
              <SkeletonRow key={i} cells={[90, 70, 40, 64]} className={i === 4 ? "border-b-0" : undefined} />
            ))}
          </div>
        )}
        {source.state === "error" && <EmptyState icon="danger" title={t("mods.loadError")} actions={<Button onClick={source.reload}>{tc("tryAgain")}</Button>} />}
        {source.state === "ready" && known && (
          <ul className="flex flex-col divide-y rounded-lg border">
            {source.rows.map((row) => {
              const id = row.id
              const locked = row.locked
              const on = row.on
              const m = id === "eyesDental" ? undefined : moduleById(id)
              const tabs = row.tabs
              const tabsOn = tabs.filter((tb) => tb.on)
              const items = row.openItems
              const showTabs = !!m && on && !locked && tabs.length > 1 && (open[m.id] ?? tabsOn.length < tabs.length)
              return (
                <li key={id} data-flow={`se-mod-row-${id}`} className={cn("flex flex-col gap-3 px-4 py-3", !on && "bg-muted/40")}>
                  <div className="flex items-center gap-3">
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", on ? "bg-accent text-primary" : "bg-muted text-muted-foreground")}>
                      <Icon name={x.icon(id)} size={20} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-4">
                      <div className="flex min-w-0 flex-col gap-0.5 md:flex-1">
                        <span className={cn("text-sm font-medium", on ? "text-foreground" : "text-muted-foreground")}>{x.name(id)}</span>
                        <span className="text-xs text-muted-foreground">
                          {locked ? (
                            t("mods.alwaysOn")
                          ) : row.notYet ? (
                            ta("notAvailable")
                          ) : row.platformOff ? (
                            t("mods.offPlatform")
                          ) : !on ? (
                            t("mods.offHere")
                          ) : tabs.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => setOpen((o) => ({ ...o, [m!.id]: !showTabs }))}
                              aria-expanded={showTabs}
                              className="cursor-pointer rounded-sm outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            >
                              {t("mods.tabsOf", { n: tabsOn.length, m: tabs.length })}
                            </button>
                          ) : (
                            t("mods.noTabs")
                          )}
                          {on && items > 0 && <> · {t(`mods.items.${id === "lab" ? "lab" : "other"}`, { n: items })}</>}
                        </span>
                        {row.scheduledAt && (
                          <span className="text-xs text-warning-soft-foreground">
                            {t("mods.offTonight", { time: x.l(row.scheduledAt) })} ·{" "}
                            {edit && (
                              <button type="button" onClick={() => cancel(id)} className="cursor-pointer underline outline-none">
                                {t("mods.cancel")}
                              </button>
                            )}
                          </span>
                        )}
                        {!locked && <span className="text-xs text-info-soft-foreground md:hidden">{t("mods.whenOffLine", { what: x.whenOff(row) })}</span>}
                      </div>
                      {!locked && (
                        <span className="hidden w-[300px] shrink-0 items-center gap-1.5 text-xs text-muted-foreground md:flex">
                          <Icon name="routing-2" size={16} className="shrink-0" />
                          {x.whenOff(row)}
                        </span>
                      )}
                    </div>
                    {locked && <Icon name="lock" size={18} className="shrink-0 text-muted-foreground" label={t("mods.alwaysOn")} />}
                    <Switch
                      data-flow={`se-mod-${id}`}
                      checked={on && !row.scheduledAt}
                      disabled={locked || !edit || row.platformOff}
                      aria-label={t("mods.switch", { module: x.name(id), branch: bn })}
                      onCheckedChange={(v) => (v ? (row.scheduledAt ? cancel(id) : turnOn(id)) : setTurnOff(id))}
                      className={cn(locked && "data-[state=checked]:bg-muted-foreground disabled:opacity-100")}
                    />
                  </div>
                  {showTabs && (
                    <div className="ms-12 grid grid-cols-2 gap-2 xl:grid-cols-4">
                      {tabs.map((tb) => {
                        const last = tb.on && tabsOn.length === 1
                        const label = x.ts(`tabs.${m!.id}.${tb.key}` as "tabs.lab.samples")
                        return (
                          <label
                            key={tb.key}
                            className={cn("flex min-w-0 items-center gap-2 rounded-md border px-2.5 py-2 text-xs", tb.on ? "bg-card text-foreground" : "bg-muted/60 text-muted-foreground")}
                          >
                            <span className="min-w-0 flex-1 leading-tight">{label}</span>
                            <Switch
                              checked={tb.on}
                              disabled={!edit || last}
                              onCheckedChange={(v) => toggleTab(m!.id, tb.key, v)}
                              aria-label={t("mods.tabSwitch", { tab: label, branch: bn })}
                            />
                          </label>
                        )
                      })}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {/* v13.6: Nabdi (outside booking system) per branch, switched like the modules above. On the real session it is switched off (D107). */}
        {source.state === "ready" && known && (
          <ul className="flex flex-col rounded-lg border">
            <li className={cn("flex items-center gap-3 px-4 py-3", !source.nabdi.on && "bg-muted/40")}>
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", source.nabdi.on ? "bg-accent text-primary" : "bg-muted text-muted-foreground")}>
                <Icon name="global" size={20} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-4">
                <div className="flex min-w-0 flex-col gap-0.5 md:flex-1">
                  <span className={cn("text-sm font-medium", source.nabdi.on ? "text-foreground" : "text-muted-foreground")}>{t("mods.nabdi")}</span>
                  <span className="text-xs text-muted-foreground">{source.nabdi.locked ? ta("thirdParty") : source.nabdi.on ? t("mods.nabdiLine") : t("mods.offHere")}</span>
                  <span className="text-xs text-info-soft-foreground md:hidden">{t("mods.whenOffLine", { what: t("mods.nabdiWhenOff") })}</span>
                </div>
                <span className="hidden w-[300px] shrink-0 items-center gap-1.5 text-xs text-muted-foreground md:flex">
                  <Icon name="routing-2" size={16} className="shrink-0" />
                  {t("mods.nabdiWhenOff")}
                </span>
              </div>
              <Switch
                checked={source.nabdi.on}
                disabled={!edit || source.nabdi.locked}
                aria-label={t("mods.switch", { module: t("mods.nabdi"), branch: bn })}
                onCheckedChange={toggleNabdi}
              />
            </li>
          </ul>
        )}
      </SetCard>
      {turnOff && rowOf(turnOff) && <TurnOffDialog source={source} row={rowOf(turnOff)!} onOpenChange={(o) => !o && setTurnOff(null)} />}
    </SettingsFrame>
  )
}

const nameEn = (id: RowId) => (id === "eyesDental" ? "Eyes and dental" : moduleById(id).labelKey)

type When = "tonight" | "now"

/**
 * Overlay · Turn off a module (module switch): summary (branch, module, open items — amber, must finish or move), what
 * happens (where its work goes, what patient files show, menu hidden at this branch only, "Nothing breaks · n links now
 * point to the replacement"), when (Tonight 23:00 / Now). Open items block "Now". → `module-off`.
 */
function TurnOffDialog({ source, row, onOpenChange }: { source: ModulesSource; row: ModuleRow; onOpenChange: (o: boolean) => void }) {
  const x = useModuleText(source.branches)
  const { t } = x
  const id = row.id
  const branch = source.branch
  const [when, setWhen] = React.useState<When>("tonight")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  // Open items the server counted when it refused (they can be newer than the page's).
  const [refused, setRefused] = React.useState<number | null>(null)
  // Why the last try failed, as a `mods` message.
  const [failed, setFailed] = React.useState<"errSave" | "errStockTransfers" | "errCustody" | null>(null)
  const bn = x.branchName(branch)
  const name = x.name(id)
  const items = refused ?? row.openItems
  const links = linksInto(id)
  const replaced = id !== "eyesDental" && !!MODULE_FALLBACKS[id].href
  const error = when === "now" && items > 0 ? t("turnOff.errNow", { n: items }) : undefined
  const toastText = id === "eyesDental" ? t("toastOff.eyesDental", { branch: x.referTo(row) }) : t(`toastOff.${id as "lab"}`)

  const go = async () => {
    setTried(true)
    setFailed(null)
    if (error || busy) return
    setBusy(true)
    const r = await source.turnOff(id, when)
    setBusy(false)
    if (!r.ok) {
      if (r.kind === "open_items") setRefused(r.n)
      else setFailed(r.kind === "transfers" ? "errStockTransfers" : r.kind === "custody" ? "errCustody" : "errSave")
      return
    }
    const br = source.branches.find((y) => y.key === branch)!.name
    if (!source.live) {
      writeAudit({
        what: {
          en: `${when === "now" ? "Turned" : `Scheduled turning`} ${nameEn(id)} off at ${br.en}${when === "now" ? "" : ` tonight ${TONIGHT}`}`,
          ar: `${when === "now" ? "قفل" : "جدول قفل"} ${name} في ${br.ar}${when === "now" ? "" : ` الليلة ${TONIGHT}`}`,
        },
        where: "modules",
      })
    }
    if (when === "now") toast.success(t("toasts.moduleOffNow", { module: name, branch: bn }), { description: toastText })
    else toast.success(t("toasts.moduleOff", { module: name, branch: bn }), { description: t("toasts.moduleOffText", { time: x.l(TONIGHT), what: toastText }) })
    onOpenChange(false)
  }

  const lines: [IconName, string][] = [
    ["routing-2", id === "eyesDental" ? t("what.eyesDental.route", { branch: x.referTo(row) }) : t(`what.${id as "lab"}.route`, { branch: bn })],
    ["document-text", id === "eyesDental" ? t("what.eyesDental.file") : t(`what.${id as "lab"}.file`)],
    ["category", t("what.menu", { module: name, branch: bn })],
  ]
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("turnOff.title", { module: name, branch: bn })}
      description={t("turnOff.sub")}
      icon="category"
      tone="warning"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button data-flow="se-off-confirm" onClick={go} disabled={busy}>
          {t("turnOff.confirm")}
        </Button>
      }
    >
      {((tried && error) || failed) && (
        <Note tone="destructive" icon="danger">
          {failed ? t(`mods.${failed}`) : t("invite.strip")}
        </Note>
      )}
      <KvRows
        boxed
        rows={[
          [t("turnOff.branch"), bn],
          [t("turnOff.module"), name],
          [id === "lab" ? t("turnOff.openOrders") : t("turnOff.openItems"), items > 0 ? t("turnOff.itemsValue", { n: items }) : t("turnOff.none"), items > 0 ? "warning" : undefined],
        ]}
      />
      <ul data-flow="se-off-what" className="flex flex-col gap-2 rounded-[10px] bg-muted/70 p-3 text-xs text-foreground">
        {lines.map(([ic, text]) => (
          <li key={ic} className="flex items-start gap-2">
            <Icon name={ic} size={16} className="mt-px shrink-0 text-primary" />
            <span>{text}</span>
          </li>
        ))}
        <li className="flex items-start gap-2">
          <Icon name="tick-circle" size={16} className="mt-px shrink-0 text-success" />
          <span>{replaced ? t("what.linksReplaced", { n: links }) : t("what.linksHidden", { n: links, branch: bn })}</span>
        </li>
      </ul>
      <Field label={t("turnOff.when")} required error={tried ? error : undefined}>
        {(c) => (
          <div data-flow="se-off-when">
            <Segmented<When>
              {...c}
              value={when}
              onValueChange={setWhen}
              options={[
                { value: "tonight", label: t("turnOff.tonight", { time: x.l(TONIGHT) }) },
                { value: "now", label: t("turnOff.now") },
              ]}
            />
          </div>
        )}
      </Field>
    </ResponsiveDialog>
  )
}

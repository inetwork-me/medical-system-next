"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { patientHref, usePatientId } from "@/modules/patients/href"
import { addPatientNote, ApiError, recordPatientProfileExport, type ApiPatientFile, type ApiPatientNote, type ApiPatientNoteType } from "@/lib/api"
import { saveBlob, stamp } from "@/lib/export/files"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { IfModule } from "@/lib/modules"
import { can, holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { tenant, tenantName } from "@/lib/tenant"
import { bareMrn } from "@/lib/mrn"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useSessionUser } from "@/components/shell/session"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { dialNumber, pickName, usePatientFile, usePatientOverview, whatsappNumber } from "./file-source"
import { CalendarGrid, Ring } from "./overview"
import { KeyValues, PCard } from "./side"
import { PATIENT_TABS, usePatientTab, type PatientTab } from "./use-patient"

/**
 * The patient file on the real session (PAT-03). The frame reads GET /api/patients/{id}; the Overview reads the overview answer.
 * What has no source yet says so (D49): the widgets of Appointments, Records (weight, visits), Billing, Lab and the patient
 * files read modules that are not built, so they keep their title and show "Not available yet"; Edit, Book visit, Merge, VIP,
 * Ban, Archive and the other tabs wait for their own stories; Send SMS waits for the SMS service. Nothing here is a made-up number.
 */

const FileCtx = React.createContext<ApiPatientFile | null>(null)

export function useFile(): ApiPatientFile {
  const f = React.useContext(FileCtx)
  if (!f) throw new Error("useFile outside LiveFrame")
  return f
}

/** Tooltip for a switched-off control: "Not available yet", or "Third-party service, not connected yet" for an outside service. */
function Unavailable({ reason = "notAvailable", children, className }: { reason?: "notAvailable" | "thirdParty"; children: React.ReactNode; className?: string }) {
  const t = useTranslations("common.availability")
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} data-unavailable className={className ?? "inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t(reason)}</TooltipContent>
    </Tooltip>
  )
}

/** A card body for data that has no source yet. */
function NotAvailable() {
  const na = useTranslations("common.availability")("notAvailable")
  return <p className="rounded-lg bg-muted p-4 text-center text-sm text-muted-foreground">{na}</p>
}

/* ================================================================== frame */

export function LiveFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations("patients.page")
  const tl = useTranslations("patients.page.live")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const id = usePatientId()
  const { state, file, reload } = usePatientFile(id)
  const tab = usePatientTab()

  // ?action=book (row menu, side sheet, wizard "Book first visit") only reached Book visit, which is not on the API yet:
  // the one-off action is dropped from the URL and nothing opens.
  const sp = useSearchParams()
  React.useEffect(() => {
    if (!sp.get("action")) return
    const url = new URL(window.location.href)
    url.searchParams.delete("action")
    window.history.replaceState(null, "", url.pathname + url.search)
  }, [sp])

  if (state === "loading") {
    return (
      <PageContainer>
        <SkeletonCard />
      </PageContainer>
    )
  }

  if (state === "error") {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={tl("loadFailedTitle")}
            description={tl("loadFailedText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={reload}>
                {tryAgain}
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  if (!file) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="profile-2user"
            title={t("notFoundTitle")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href="/patients">
                  <Icon name="arrow-left" size={16} />
                  {t("backToList")}
                </Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  return (
    <FileCtx.Provider value={file}>
      <MobileProfileBar />
      <HeaderTitle />
      <PageContainer className="gap-4 md:gap-6">
        <LiveProfileCard className="md:hidden" />
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="min-w-0 xl:flex-1">
            <LiveTabs active={tab} id={String(file.id)} />
          </div>
          {tab === "overview" && <HeadingActions />}
        </div>
        {children}
      </PageContainer>
    </FileCtx.Provider>
  )
}

function HeaderTitle() {
  const tn = useTranslations("patients")
  const ts = useTranslations("shell.tabs.patients")
  const locale = useLocale()
  const f = useFile()
  return (
    <PageTitle
      title={pickName(locale, f.name_en, f.name_ar)}
      back="/patients"
      crumbs={[
        { label: tn("title"), href: "/patients" },
        { label: ts("list"), href: "/patients" },
      ]}
    />
  )
}

function HeadingActions() {
  const t = useTranslations("patients.page")
  const f = useFile()
  return (
    <div className="hidden items-center gap-2 md:flex">
      {can("patients", "edit") && (
        <Button variant="outline" asChild>
          <Link href={patientHref(String(f.id), "edit")}>
            <Icon name="edit-2" size={20} />
            {t("edit")}
          </Link>
        </Button>
      )}
      <IfModule id="appointments">
        {can("appointments", "create") && (
          <Button asChild>
            <Link href={`/appointments/new?patient=${encodeURIComponent(f.mrn)}`}>
              <Icon name="calendar-add" size={20} />
              {t("book")}
            </Link>
          </Button>
        )}
      </IfModule>
      <MoreActions />
    </div>
  )
}

/** Mobile: profile bar in place of the app bar (back · title · more). */
function MobileProfileBar() {
  const t = useTranslations("patients.page")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href="/patients" aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <MoreActions variant="ghost" />
    </div>
  )
}

/** The profile as a PDF, built in the browser from the same answer the page shows (no clinical data). */
function useLivePdf() {
  const t = useTranslations("patients.page.pdf")
  const tTags = useTranslations("patients.tags")
  const tCard = useTranslations("patients.page.card")
  const dates = useDates()
  const locale = useLocale()
  const user = useSessionUser()
  const [busy, setBusy] = React.useState(false)

  const run = async (f: ApiPatientFile) => {
    setBusy(true)
    const name = `patient-${f.mrn}-${stamp()}.pdf`
    try {
      await recordPatientProfileExport(String(f.id), "pdf")
      const tags = [f.vip && tTags("vip"), f.status === "banned" && tCard("banned")].filter(Boolean).join(" · ")
      // The signed-in hospital and branch, never the sample one.
      const clinic = [tenantName(tenant(), locale), pickName(locale, user.branch.en, user.branch.ar)].filter(Boolean).join(" · ")
      const blocks: PdfBlock[] = [
        { kind: "brand", title: clinic, subtitle: t("generated", { date: dates.short(new Date()) }) },
        { kind: "title", text: pickName(locale, f.name_en, f.name_ar) },
        { kind: "meta", text: t("meta", { mrn: bareMrn(f.mrn), gender: t(`gender.${f.gender ?? "unset"}`), age: f.age ?? "—" }) },
        {
          kind: "kv",
          rows: [
            [t("mobile"), f.mobile ?? "—"],
            [t("region"), f.city ? pickName(locale, f.city.name_en, f.city.name_ar) : "—"],
            [t("registered"), f.registered_at ? dates.short(f.registered_at) : "—"],
            [t("tags"), tags || "—"],
          ],
        },
      ]
      saveBlob(await pdfDocument(blocks, { dir: locale === "ar" ? "rtl" : "ltr", title: `patient-${f.mrn}` }), name)
      toast.success(t("ready"), { description: t("readyText", { name }) })
    } catch {
      toast.error(t("failed"), { description: t("failedText"), retry: () => void run(f) })
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

/**
 * More actions: Print profile · Download PDF (both write their audit entry first) · Send SMS (outside service) | Mark as VIP · Merge |
 * Ban · Archive. VIP, Merge, Ban and Archive are built with the Patient list and the Merge page; here they stay visible and switched
 * off, for the roles that hold the permission (D2).
 */
function MoreActions({ variant = "outline" }: { variant?: "outline" | "ghost" }) {
  const t = useTranslations("patients")
  const tl = useTranslations("patients.page.live")
  const ta = useTranslations("common.availability")
  const f = useFile()
  const pdf = useLivePdf()

  const print = async () => {
    try {
      await recordPatientProfileExport(String(f.id), "print")
      window.print()
    } catch {
      toast.error(tl("printFailed"), { description: tl("printFailedText"), retry: () => void print() })
    }
  }
  const off = (label: string, reason: "notAvailable" | "thirdParty" = "notAvailable") => (
    <span className="flex flex-col">
      {label}
      <span className="text-xs font-normal text-muted-foreground">{ta(reason)}</span>
    </span>
  )
  const canEdit = can("patients", "edit")
  const first: ActionItem[] = [
    { key: "print", icon: "printer", label: t("page.menu.print"), onSelect: () => void print() },
    { key: "pdf", icon: "document-download", label: t("page.menu.pdf"), disabled: pdf.busy, onSelect: () => void pdf.run(f) },
    can("messages", "create") ? { key: "sms", icon: "sms", label: off(t("page.menu.sms"), "thirdParty"), disabled: true } : null,
  ].filter(Boolean) as ActionItem[]
  const second: ActionItem[] = [
    canEdit ? { key: "vip", icon: "star-1", label: off(f.vip ? t("rowMenu.unvip") : t("rowMenu.vip")), disabled: true } : null,
    can("patients", "approve") ? { key: "merge", icon: "people", label: off(t("rowMenu.merge")), disabled: true } : null,
  ].filter(Boolean) as ActionItem[]
  const third: ActionItem[] = [
    canEdit && f.status !== "banned" ? { key: "ban", icon: "lock", label: off(t("rowMenu.ban")), destructive: true, disabled: true } : null,
    canEdit ? { key: "archive", icon: "trash", label: off(t("rowMenu.archive")), destructive: true, disabled: true } : null,
  ].filter(Boolean) as ActionItem[]

  return (
    <ActionMenu
      title={t("page.more")}
      width="w-60"
      trigger={
        <Button variant={variant} size="icon" aria-label={t("page.more")}>
          <Icon name="more" size={20} />
        </Button>
      }
      groups={[first, second, third]}
    />
  )
}

/**
 * Patient tabs. The tabs that are not on the API yet stay visible, switched off and labelled. Eyes and Dental show only when the
 * branch has them on and one of its clinics uses the tool (D10); the API says which in `specialty_tabs`.
 */
function LiveTabs({ active, id }: { active: PatientTab; id: string }) {
  const t = useTranslations("patients.page")
  const tl = useTranslations("patients.page.live.tabs")
  const { specialty_tabs: specialty } = useFile()
  // The Medical, Eyes and Dental tabs need records.record.view (PAT-07, PAT-08, PAT-09); the API checks it again.
  const seesMedical = React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission("records.record.view"), () => false)
  const tabs = PATIENT_TABS.filter((k) => ((k !== "eyes" && k !== "dental") || specialty[k]) && ((k !== "medical" && k !== "eyes" && k !== "dental") || seesMedical))
  const cls =
    "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow]"
  return (
    <nav aria-label={t("tabsLabel")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {tabs.map((key) => {
          const label = key === "visits" || key === "files" ? tl(key) : t(`tabs.${key}`)
          if (key !== "overview" && key !== "visits" && key !== "activity" && key !== "files" && key !== "medical" && key !== "eyes" && key !== "dental") {
            return (
              <Unavailable key={key}>
                <span aria-disabled="true" className={cn(cls, "pointer-events-none opacity-50")}>
                  {label}
                </span>
              </Unavailable>
            )
          }
          return (
            <Link
              key={key}
              href={key === "overview" ? patientHref(id) : patientHref(id, key)}
              aria-current={active === key ? "page" : undefined}
              data-state={active === key ? "active" : "inactive"}
              className={cn(cls, "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs")}
            >
              {label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

/* ================================================================== cards */

/** Widget / Patient Profile Card: initials, name, sex · age · city, MRN + status, key facts, contact buttons. */
export function LiveProfileCard({ className }: { className?: string }) {
  const t = useTranslations("patients")
  const locale = useLocale()
  const date = useDates().short
  const f = useFile()
  const sex = f.gender ? t(`gender.single.${f.gender}`) : t("page.info.unset")
  const banned = f.status === "banned"
  const place = f.city ? pickName(locale, f.city.name_en, f.city.name_ar) : "—"
  const call = f.mobile ? `tel:${dialNumber(f.mobile)}` : null
  const wa = f.whatsapp ? `https://wa.me/${whatsappNumber(f.whatsapp)}` : null
  const contact: [IconName, string, string | null][] = [
    ["call", t("page.card.call"), call],
    ["message", t("page.card.whatsapp"), wa],
  ]

  return (
    <section className={cn("flex flex-col items-center gap-3.5 rounded-xl border bg-card p-5 text-card-foreground", className)}>
      <div className="flex size-26 items-center justify-center rounded-2xl bg-accent text-4xl font-semibold text-accent-foreground" aria-hidden>
        {f.initials}
      </div>
      <div className="flex flex-col items-center gap-0.5 text-center">
        <h2 className="text-xl font-semibold">{pickName(locale, f.name_en, f.name_ar)}</h2>
        <p className="text-xs text-muted-foreground">
          {t("page.card.meta", { gender: sex, age: f.age === null ? "—" : t("page.years", { n: f.age }), place })}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <Badge variant="secondary">
          <bdi dir="ltr">MRN {bareMrn(f.mrn)}</bdi>
        </Badge>
        {banned ? <StatusBadge tone="destructive">{t("page.card.banned")}</StatusBadge> : <StatusBadge tone="success">{t("page.card.active")}</StatusBadge>}
        {f.vip && <StatusBadge tone="info">{t("tags.vip")}</StatusBadge>}
      </div>
      <KeyValues
        className="w-full"
        rows={[
          [t("page.card.insurance"), f.insurance ? `${pickName(locale, f.insurance.name_en, f.insurance.name_ar)}${f.insurance.class ? ` · ${f.insurance.class.toUpperCase()}` : ""}` : t("page.card.none")],
          [t("page.card.bloodType"), f.blood_type ? <bdi dir="ltr">{f.blood_type}</bdi> : "—"],
          [t("page.card.since"), f.registered_at ? date(f.registered_at) : "—"],
          [t("page.card.classification"), pickName(locale, f.classification.name_en, f.classification.name_ar)],
        ]}
      />
      <div className="flex w-full items-center gap-1.5">
        <span className="flex-1 text-xs text-muted-foreground">{t("page.card.contact")}</span>
        {contact.map(([icon, label, href]) => (
          <Tooltip key={icon}>
            <TooltipTrigger asChild>
              {href ? (
                <Button variant="outline" size="icon-sm" asChild>
                  <a href={href} aria-label={label} target={icon === "message" ? "_blank" : undefined} rel="noreferrer">
                    <Icon name={icon} size={20} />
                  </a>
                </Button>
              ) : (
                <Button variant="outline" size="icon-sm" aria-label={label} disabled>
                  <Icon name={icon} size={20} />
                </Button>
              )}
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        ))}
        {can("messages", "create") && (
          <Unavailable reason="thirdParty" className="inline-flex cursor-not-allowed rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Button variant="outline" size="icon-sm" aria-label={t("page.card.sms")} disabled>
              <Icon name="sms" size={20} />
            </Button>
          </Unavailable>
        )}
      </div>
    </section>
  )
}

/** Widget / Patient Personal Info: icon tiles (accent; warning + "Missing" badge when a field is empty). */
export function LivePersonalInfo({ className }: { className?: string }) {
  const t = useTranslations("patients")
  const tb = useTranslations("common.birth")
  const locale = useLocale()
  const date = useDates().short
  const f = useFile()
  const rows: [IconName, string, React.ReactNode | null][] = [
    ["user", t("page.info.gender"), f.gender ? t(`gender.single.${f.gender}`) : null],
    [
      "calendar-2",
      t("page.info.birth"),
      f.birth_date ? `${date(f.birth_date)}${f.age === null ? "" : ` · ${t("page.years", { n: f.age })}`}${f.birth_estimated ? ` · ${tb("estimatedTag")}` : ""}` : null,
    ],
    ["call", t("page.info.phone"), f.mobile && <bdi dir="ltr">{f.mobile}</bdi>],
    ["personalcard", t("page.info.nationalId"), f.national_id && <bdi dir="ltr">{f.national_id}</bdi>],
    ["global", t("page.info.nationality"), f.nationality ? pickName(locale, f.nationality.name_en, f.nationality.name_ar) : null],
    ["location", t("page.info.address"), f.city ? pickName(locale, f.city.name_en, f.city.name_ar) : null],
  ]
  return (
    <PCard className={className} title={t("page.info.title")} description={t("page.info.complete", { done: f.completeness.complete, total: f.completeness.total })}>
      <ul className="flex flex-col gap-3.5">
        {rows.map(([icon, label, value]) => (
          <li key={label} className="flex items-center gap-3">
            <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", value ? "bg-accent text-primary" : "bg-warning-soft text-warning-soft-foreground")}>
              <Icon name={icon} size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">{label}</span>
              {value ? <span className="truncate text-sm font-medium tabular-nums">{value}</span> : <StatusBadge tone="warning">{t("page.info.missing")}</StatusBadge>}
            </div>
          </li>
        ))}
      </ul>
    </PCard>
  )
}

/** Widget / Patient Attention: Missing data → edit, Possible duplicate → merge (waits for the Merge page). */
export function LiveAttention({ className }: { className?: string }) {
  const t = useTranslations("patients.page.attention")
  const locale = useLocale()
  const f = useFile()
  const fields = new Intl.ListFormat(locale, { type: "conjunction" }).format(f.completeness.missing.map((k) => t(`fields.${k}`)))
  const alerts = [
    f.completeness.missing.length > 0 && {
      key: "missing",
      icon: "warning-2" as IconName,
      tile: "bg-warning-soft text-warning-soft-foreground",
      title: t("missingTitle"),
      text: t("missingText", { fields: fields.charAt(0).toUpperCase() + fields.slice(1) }),
      action: t("completeNow"),
      allowed: can("patients", "edit"),
      href: patientHref(String(f.id), "edit"),
    },
    f.duplicate_of && {
      key: "duplicate",
      icon: "people" as IconName,
      tile: "bg-info-soft text-info-soft-foreground",
      title: t("duplicateTitle"),
      text: t("duplicateText", { mrn: bareMrn(f.duplicate_of.mrn) }),
      action: t("reviewMerge"),
      allowed: can("patients", "approve"),
      href: null,
    },
  ].filter(Boolean) as { key: string; icon: IconName; tile: string; title: string; text: string; action: string; allowed: boolean; href: string | null }[]
  if (!alerts.length) return null
  return (
    <PCard className={className} title={t("title")} description={t("count", { count: alerts.length })}>
      <ul className="flex flex-col gap-4">
        {alerts.map((a) => (
          <li key={a.key} className="flex items-start gap-3">
            <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-md", a.tile)}>
              <Icon name={a.icon} size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-sm font-medium">{a.title}</p>
              <p className="text-xs text-muted-foreground">{a.text}</p>
              {a.allowed && a.href && (
                <Button variant="link" size="sm" className="h-7 w-fit px-0" asChild>
                  <Link href={a.href}>{a.action}</Link>
                </Button>
              )}
              {a.allowed && !a.href && (
                <Unavailable className="mt-0.5 inline-flex w-fit cursor-not-allowed rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <Button variant="link" size="sm" className="h-7 w-fit px-0" disabled>
                    {a.action}
                  </Button>
                </Unavailable>
              )}
            </div>
          </li>
        ))}
      </ul>
    </PCard>
  )
}

/** Widget / Patient Rings: only the profile ring has data here; the others read Records, Lab and Billing, which are not built. */
export function LiveRings({ className }: { className?: string }) {
  const t = useTranslations("patients.page.rings")
  const na = useTranslations("common.availability")("notAvailable")
  const f = useFile()
  const items = [
    { key: "visits", title: t("visits"), frac: 0, value: "—", caption: na },
    { key: "labs", title: t("labs"), frac: 0, value: "—", caption: na },
    { key: "paid", title: t("paid"), frac: 0, value: "—", caption: na },
    { key: "profile", title: t("profile"), frac: f.completeness.complete / f.completeness.total, value: `${f.completeness.complete}/${f.completeness.total}`, caption: t("profileCaption") },
  ]
  return (
    <div className={cn("grid grid-cols-2 gap-3 xl:@min-[30rem]/mid:grid-cols-4", className)}>
      {items.map((it, i) => {
        const hi = i === 0
        return (
          <div key={it.key} className={cn("flex flex-col items-center gap-2.5 rounded-xl px-2.5 py-3.5", hi ? "bg-accent" : "border bg-card")}>
            <p className={cn("text-center text-xs font-medium", hi ? "text-accent-foreground" : "text-foreground")}>{it.title}</p>
            <Ring frac={it.frac} hi={hi}>
              <bdi dir="ltr" className="text-lg leading-6 font-semibold tabular-nums">
                {it.value}
              </bdi>
              <span className="max-w-18 text-center text-xs leading-4 text-muted-foreground">{it.caption}</span>
            </Ring>
          </div>
        )
      })}
    </div>
  )
}

/** A widget whose figures come from a module that is not built yet: its title and "Not available yet". */
function PendingWidget({ title, className }: { title: React.ReactNode; className?: string }) {
  return (
    <PCard className={className} title={title}>
      <NotAvailable />
    </PCard>
  )
}

/* ================================================================== notes */

const NOTE_TYPES: ApiPatientNoteType[] = ["clinical", "nursing", "followup"]

/** Widget / Clinical notes: the two newest notes from the overview and Add note. */
export function LiveNotes({ className }: { className?: string }) {
  const t = useTranslations("patients.page.notes")
  const tt = useTranslations("patients.ov.note")
  const tl = useTranslations("patients.page.live")
  const date = useDates().short
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const f = useFile()
  const ov = usePatientOverview(String(f.id))
  const [adding, setAdding] = React.useState(false)
  const notes: ApiPatientNote[] = ov.data?.notes?.items ?? []

  // No records access: the API sends no notes, so the card is not shown at all (D2).
  if (ov.data && ov.data.notes === null) return null

  return (
    <>
      <PCard
        className={className}
        title={t("title")}
        description={notes.length ? t("description") : undefined}
        action={
          can("records", "create") ? (
            <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
              <Icon name="add" size={16} />
              {t("add")}
            </Button>
          ) : undefined
        }
      >
        {ov.state === "loading" ? (
          <Skeleton className="h-24 w-full rounded-lg" />
        ) : ov.state === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
            <p className="text-sm text-muted-foreground">{tl("notesLoadFailed")}</p>
            <Button variant="outline" size="sm" onClick={ov.reload}>
              {tryAgain}
            </Button>
          </div>
        ) : notes.length ? (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-1 xl:@min-[30rem]/mid:grid-cols-2">
            {notes.map((n) => (
              <li key={n.id} className="flex flex-col gap-1 rounded-lg bg-muted p-3.5">
                <p className="text-sm font-medium">{tt(`types.${n.type}`)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{t("byline", { by: n.author?.name ?? "—", date: date(n.created_at) })}</p>
                <p className="text-xs break-words whitespace-pre-wrap">{n.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-lg bg-muted p-4 text-center">
            <p className="text-sm font-medium">{t("empty")}</p>
            <p className="text-xs text-muted-foreground">{t("emptyText")}</p>
          </div>
        )}
      </PCard>
      {adding && (
        <AddNote
          file={f}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            ov.reload()
          }}
        />
      )}
    </>
  )
}

/** Dialog · Add note. The linked visit waits for Records (no visits yet): the field stays visible, switched off and labelled. */
function AddNote({ file, onClose, onSaved }: { file: ApiPatientFile; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("patients.ov.note")
  const tl = useTranslations("patients.page.live")
  const tc = useTranslations("common.actions")
  const na = useTranslations("common.availability")("notAvailable")
  const locale = useLocale()
  const [type, setType] = React.useState<ApiPatientNoteType>("clinical")
  const [text, setText] = React.useState("")
  const [shared, setShared] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)

  const save = async () => {
    setTried(true)
    if (!text.trim() || busy) return
    setBusy(true)
    setServerError(null)
    try {
      await addPatientNote(String(file.id), { type, text: text.trim(), shared_with_patient: shared })
      toast.success(t("saved"), { description: t("savedText", { name: pickName(locale, file.name_en, file.name_ar) }) })
      onSaved()
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.text?.[0]) setServerError(e.fieldErrors.text[0])
      else toast.error(tl("noteFailed"), { description: tl("noteFailedText"), retry: () => void save() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      icon="note-2"
      width="sm:max-w-130"
      title={t("title")}
      description={`${pickName(locale, file.name_en, file.name_ar)} · MRN ${bareMrn(file.mrn)}`}
      secondary={
        <Button variant="outline" onClick={onClose}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={busy}>
          <Icon name="tick-circle" size={20} />
          {busy ? tc("saving") : t("save")}
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("type")}>
          {(c) => (
            <Select value={type} onValueChange={(v) => setType(v as ApiPatientNoteType)}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NOTE_TYPES.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`types.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("visit")} helper={na}>
          {(c) => (
            <Select value="none" disabled>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("noVisit")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("text")} required helper={`${text.length} / 1000`} error={serverError ?? (tried && !text.trim() ? t("required") : undefined)}>
        <Textarea value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={t("placeholder")} className="min-h-28" />
      </Field>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={shared} onCheckedChange={(v) => setShared(v === true)} />
        {t("shared")}
      </label>
    </ResponsiveDialog>
  )
}

/* ================================================================== calendar */

/** Today as YYYY-MM-DD in the browser's day. */
const today = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function LiveCalendar({ className }: { className?: string }) {
  const na = useTranslations("common.availability")("notAvailable")
  // Appointments are not on the API yet: the month grid has no booked days, and Reschedule and Cancel (which open from a booked day) wait with it.
  return <CalendarGrid className={className} today={today()} appointments={[]} note={<p className="rounded-lg bg-muted p-3 text-center text-sm text-muted-foreground">{na}</p>} />
}

/* ================================================================== page layout */

/** Same arrangement as the sample Overview: 3 columns on xl, a 2-column grid on md, a stack below. */
export function LiveOverviewLayout() {
  const t = useTranslations("patients.page")
  const col = "contents xl:flex xl:flex-col xl:gap-6"
  return (
    <div className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-[280px_minmax(0,1fr)_280px] xl:items-start">
      <div className={col}>
        <LiveProfileCard className="hidden md:order-1 md:flex" />
        <LivePersonalInfo className="order-2 md:order-2" />
        <LiveAttention className="order-1 md:order-3 md:col-span-2" />
      </div>
      <div className={cn(col, "xl:@container/mid xl:min-w-0")}>
        <LiveRings className="order-3 md:order-4 md:col-span-2" />
        <PendingWidget title={t("weight.title")} className="order-4 md:order-5 md:col-span-2" />
        <div className="contents xl:order-6 xl:grid xl:grid-cols-1 xl:gap-6 xl:@min-[30rem]/mid:grid-cols-2">
          <PendingWidget title={t("visitsChart.title")} className="order-5 md:order-6" />
          <PendingWidget title={t("filesMini.title")} className="order-6 md:order-7" />
        </div>
        <LiveNotes className="order-7 md:order-8 md:col-span-2" />
      </div>
      <div className={col}>
        <LiveCalendar className="order-8 md:order-9" />
        <PendingWidget title={t("billing.title")} className="order-9 md:order-10" />
      </div>
    </div>
  )
}

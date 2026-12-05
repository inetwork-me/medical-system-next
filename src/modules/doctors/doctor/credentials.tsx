"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getCredentialFile } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { CRED_TONE, type CredentialType } from "../data"
import { rowStatus, useCredentialRights } from "../credentials-source"
import { RenewDialog } from "../renew-dialog"
import { ltr, useDoctorText } from "../text"
import { DoctorPage, LiveDoctorHeader, useDoctorKey } from "./frame"
import { useDoctorCredentialTab, type CredentialTabSource, type TabCredential, type TabView } from "./credentials-source"

/**
 * Doctor page · Credentials: Widget / Doctor Credentials — Licences & certificates (table when wide: credential,
 * number, issuer, expiry, status, Renew or View document; rows otherwise), then CME hours and Clinical privileges
 * (side by side when wide, stacked otherwise). On the real session the three cards come from one request and Add and
 * Renew need the doctors edit permission; in the sample build they come from the Doctors store.
 */
export function DoctorCredentials() {
  const key = useDoctorKey()
  const src = useDoctorCredentialTab(key)
  const { canRenew } = useCredentialRights()
  const view = src.view
  return (
    <>
      {src.live && view && <LiveDoctorHeader name={view.name} doctorKey={view.key} />}
      <DoctorPage>
        {src.state === "loading" ? (
          <Loading />
        ) : src.state === "error" ? (
          <LoadFailed onRetry={src.reload} />
        ) : !view ? (
          <NotFound />
        ) : (
          <>
            <Licences view={view} src={src} canEdit={canRenew} />
            <div className="@container/cr">
              <div className="grid grid-cols-1 gap-4 @5xl/cr:grid-cols-2 @5xl/cr:items-start @5xl/cr:gap-6">
                <CmeCard view={view} />
                <Privileges view={view} />
              </div>
            </div>
          </>
        )}
      </DoctorPage>
    </>
  )
}

function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
        <Skeleton className="h-5 w-48" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      </div>
    </div>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("doctors.credTab")
  const tr = useTranslations("common.actions")("tryAgain")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        description={t("loadFailedText")}
        className="py-10"
        actions={
          <Button variant="outline" onClick={onRetry}>
            {tr}
          </Button>
        }
      />
    </div>
  )
}

function NotFound() {
  const t = useTranslations("doctors.page")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="people"
        title={t("notFoundTitle")}
        description={t("notFoundText")}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href="/doctors">
              <Icon name="arrow-left" size={16} />
              {t("backToList")}
            </Link>
          </Button>
        }
      />
    </div>
  )
}

function Licences({ view, src, canEdit }: { view: TabView; src: CredentialTabSource; canEdit: boolean }) {
  const t = useTranslations("doctors.credTab")
  const ts = useTranslations("doctors.creds.status")
  const { b, dates } = useDoctorText()
  const [renewing, setRenewing] = React.useState<CredentialType | "add" | null>(null)
  const list = view.credentials
  const name = (c: TabCredential) => (c.type === "scfhs" ? `${t("full.scfhs")} · ${t(`${view.female ? "gradeF" : "grade"}.${view.grade}`)}` : t(`full.${c.type}`))
  const status = (c: TabCredential) => rowStatus(c.days)
  const label = (c: TabCredential) => (c.days < 0 ? ts("expired") : status(c) === "valid" ? ts("valid") : ts("left", { n: c.days }))

  // The scan is fetched only when the icon is pressed; the tab is opened first so the browser does not block it.
  const openScan = async (c: TabCredential) => {
    const tab = window.open("", "_blank")
    try {
      const url = URL.createObjectURL(await getCredentialFile(Number(view.key), c.type))
      if (tab) tab.location.href = url
      else window.open(url, "_blank")
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      tab?.close()
      toast.error(t("fileFailed"), { description: t("fileFailedText"), retry: () => void openScan(c) })
    }
  }

  const action = (c: TabCredential) => {
    if (status(c) !== "valid")
      return (
        canEdit && (
          <Button variant="outline" size="sm" onClick={() => setRenewing(c.type)}>
            {t("renew")}
          </Button>
        )
      )
    if (c.hasFile && c.fileUrl)
      return (
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={c.fileUrl} target="_blank" rel="noreferrer" aria-label={`${t("view")} · ${name(c)}`}>
            <Icon name="document-text" size={20} />
          </a>
        </Button>
      )
    if (c.hasFile && src.live)
      return (
        <Button variant="ghost" size="icon-sm" aria-label={`${t("view")} · ${name(c)}`} onClick={() => void openScan(c)}>
          <Icon name="document-text" size={20} />
        </Button>
      )
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={`${t("view")} · ${t("noFile")}`} title={t("noFile")}>
        <Icon name="document-text" size={20} />
      </Button>
    )
  }
  return (
    <Widget
      title={t("title")}
      description={t("text")}
      className="gap-4 p-4 md:p-5"
      action={
        canEdit && (
          <Button variant="ghost" size="sm" className="-me-2 shrink-0" onClick={() => setRenewing("add")}>
            <Icon name="add" size={16} />
            {t("add")}
          </Button>
        )
      }
    >
      <div className="hidden overflow-hidden rounded-lg border @4xl/widget:block">
        <table className="w-full table-fixed text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr className="h-10">
              <th scope="col" className="ps-4 text-start font-medium">{t("col.credential")}</th>
              <th scope="col" className="w-36 px-3 text-start font-medium">{t("col.number")}</th>
              <th scope="col" className="w-46 px-3 text-start font-medium">{t("col.issuer")}</th>
              <th scope="col" className="w-33 px-3 text-start font-medium">{t("col.expires")}</th>
              <th scope="col" className="w-36 px-3 text-start font-medium">{t("col.status")}</th>
              <th scope="col" className="w-24 pe-4">
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((c) => (
              <tr key={c.type} className="h-13">
                <td className="ps-4 font-medium">
                  <bdi>{name(c)}</bdi>
                </td>
                <td className="px-3 text-xs text-muted-foreground tabular-nums">
                  <bdi dir="ltr">{c.number}</bdi>
                </td>
                <td className="truncate px-3 text-muted-foreground">{b(c.issuer)}</td>
                <td className="px-3 tabular-nums">{dates.short(c.expires)}</td>
                <td className="px-3">
                  <StatusBadge tone={CRED_TONE[status(c)]}>{label(c)}</StatusBadge>
                </td>
                <td className="pe-4 text-end">{action(c)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col divide-y @4xl/widget:hidden">
        {list.map((c) => (
          <li key={c.type} className="flex flex-col gap-1.5 py-3">
            <span className="text-sm font-medium">
              <bdi>{name(c)}</bdi>
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">{ltr(t("line", { number: c.number, date: dates.short(c.expires) }))}</span>
            <div className="flex items-center justify-between gap-2">
              <StatusBadge tone={CRED_TONE[status(c)]}>{label(c)}</StatusBadge>
              {status(c) !== "valid" && action(c)}
            </div>
          </li>
        ))}
      </ul>
      {renewing && (
        <RenewDialog
          doctorKey={view.key}
          type={renewing === "add" ? undefined : renewing}
          onOpenChange={(o) => !o && setRenewing(null)}
          live={
            src.live
              ? {
                  number: list.find((c) => c.type === renewing)?.number ?? "",
                  expires: list.find((c) => c.type === renewing)?.expires ?? "",
                  name: view.name,
                  onRenewed: src.reload,
                  lookup: (type) => list.find((c) => c.type === type),
                }
              : undefined
          }
        />
      )}
    </Widget>
  )
}

function CmeCard({ view }: { view: TabView }) {
  const t = useTranslations("doctors.credTab")
  const { b } = useDoctorText()
  const cme = view.cme
  const earned = cme.courses.reduce((s, c) => s + c.hours, 0)
  const left = Math.max(0, cme.required - earned)
  return (
    <Widget title={t("cme")} description={t("cmeText", { cycle: cme.cycle, n: cme.required })} className="gap-3 p-4 md:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-semibold tabular-nums">{t("cmeOf", { earned, required: cme.required })}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{left ? t("cmeLeft", { n: left }) : t("cmeDone")}</span>
      </div>
      <Progress value={Math.min(100, (earned / cme.required) * 100)} className="h-1.5" aria-label={t("cmeOf", { earned, required: cme.required })} />
      <ul className="flex flex-col gap-1 pt-1">
        {cme.courses.map((c) => (
          <li key={c.name.en} className="flex items-center gap-2.5 py-1.5 text-sm">
            <Icon name="teacher" size={16} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">{b(c.name)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{t("hours", { n: c.hours })}</span>
          </li>
        ))}
      </ul>
    </Widget>
  )
}

function Privileges({ view }: { view: TabView }) {
  const t = useTranslations("doctors.credTab")
  const { b } = useDoctorText()
  return (
    <Widget title={t("priv")} description={t("privText")} className="gap-2 p-4 md:p-5">
      <ul className="flex flex-col">
        {view.privileges.map((p) => (
          <li key={p.name.en} className="flex items-center gap-2.5 py-2">
            <span className="min-w-0 flex-1 text-sm">{b(p.name)}</span>
            <StatusBadge tone={p.status === "approved" ? "success" : "warning"}>{t(p.status)}</StatusBadge>
          </li>
        ))}
      </ul>
    </Widget>
  )
}

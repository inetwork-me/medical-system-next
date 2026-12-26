"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import type { ApiPatientThread } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { useLive } from "./chat-live"
import { MessagesInner } from "./frame"
import { patientsHref } from "./href"
import { LoadFailed } from "./inbox-live-parts"
import { KvRows, MsgCard } from "./parts"
import { LivePatientPane, PaneSkeleton, livePatientFileHref, mayMessagePatients, useConversation } from "./patient-live"
import { LiveMessagePatientDialog } from "./patient-live-dialog"
import { localNumber } from "./patient-live-rules"
import { usePatientMsgCounts } from "./patient-live-store"

/**
 * Patient conversation on the API, where a row of the list leads on a small screen (MSG-11): the conversation and the Patient card. What
 * the patient agreed to and the next appointment are not on the API yet and say so.
 */
export function LivePatientThreadPage() {
  const { t } = useLive()
  const raw = useSearchParams().get("id") ?? ""
  const id = /^\d{1,18}$/.test(raw) ? Number(raw) : null
  if (!holdsPermission("messages.patient.read")) return <Denied />
  return id === null ? <Missing title={t("titles.patientThread")} /> : <Conversation key={id} id={id} />
}

function useTitle(title: string) {
  const { t } = useLive()
  usePageTitle({
    title,
    back: patientsHref(),
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("pm.title"), href: patientsHref() },
    ],
  })
}

/** Someone who may not read patient messages: the frame says so. */
function Denied() {
  const { t } = useLive()
  useTitle(t("titles.patientThread"))
  return <MessagesInner tab="patients" />
}

function Missing({ title }: { title: string }) {
  const { t } = useLive()
  useTitle(title)
  return (
    <MessagesInner tab="patients">
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="sms"
          title={t("pm.notFound")}
          description={t("pm.notFoundText")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={patientsHref()}>{t("pm.backToList")}</Link>
            </Button>
          }
        />
      </div>
    </MessagesInner>
  )
}

function Conversation({ id }: { id: number }) {
  const { t, l, b, personName } = useLive()
  const [dlg, setDlg] = React.useState(false)
  const { sign } = usePatientMsgCounts()
  const { data: th, error, retry, refresh } = useConversation(id)
  useTitle(th ? `${personName(th.patient)} · ${l(th.patient.mrn)}` : t("titles.patientThread"))

  // Another conversation or this one changed on the server: read it again in place.
  const seen = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (sign === null) return
    const changed = seen.current !== null && seen.current !== sign
    seen.current = sign
    if (changed) refresh()
    // Only a new `sign` starts this read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sign])

  if (error === "missing") return <Missing title={t("titles.patientThread")} />
  const fileHref = th ? livePatientFileHref(th.patient.id) : undefined
  const name = th ? personName(th.patient) : t("titles.patientThread")
  const file = th && t(th.patient.sex === "f" ? "actions.patientFileF" : "actions.patientFile")

  return (
    <>
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={patientsHref()} aria-label={t("actions.back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{name}</h1>
        {(fileHref || mayMessagePatients()) && (
          <ActionMenu
            title={name}
            trigger={
              <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
                <Icon name="more" size={20} />
              </Button>
            }
            groups={[
              [
                !!fileHref && !!file && { key: "file", icon: "profile-2user", label: file, href: fileHref },
                mayMessagePatients() && { key: "new", icon: "message-add", label: b({ en: "Message another patient", ar: "راسل مريض ثاني" }), onSelect: () => setDlg(true) },
              ],
            ]}
          />
        )}
      </div>
      <MessagesInner
        tab="patients"
        actions={
          fileHref && (
            <Button asChild>
              <Link href={fileHref}>
                <Icon name="profile-2user" size={18} />
                {file}
              </Link>
            </Button>
          )
        }
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <section className="min-w-0 rounded-[14px] border bg-card p-4 md:p-6">
            {th ? (
              <>
                <div className="hidden md:block">
                  <LivePatientPane th={th} />
                </div>
                <div className="md:hidden">
                  <LivePatientPane th={th} head={false} />
                </div>
              </>
            ) : error ? (
              <LoadFailed title={t("pmLive.openFailed")} onRetry={retry} />
            ) : (
              <PaneSkeleton />
            )}
          </section>
          {th && <SideCards th={th} />}
        </div>
      </MessagesInner>
      {dlg && <LiveMessagePatientDialog onOpenChange={setDlg} />}
    </>
  )
}

function SideCards({ th }: { th: ApiPatientThread }) {
  const { t, l, personName } = useLive()
  const tc = useTranslations("common")
  const f = th.patient.sex === "f"
  const later = <p className="text-xs text-muted-foreground">{tc("availability.notAvailable")}</p>
  return (
    <div className="flex flex-col gap-4">
      <MsgCard title={t(f ? "pside.patientF" : "pside.patient")}>
        <KvRows
          rows={[
            [t("pside.name"), personName(th.patient)],
            [t("pside.file"), l(th.patient.mrn)],
            [t("pside.mobile"), th.patient.mobile ? l(localNumber(th.patient.mobile)) : "–"],
            [t("pside.language"), t(`pm.lang.${th.language}`)],
          ]}
        />
      </MsgCard>
      <MsgCard title={t(f ? "pside.agreedF" : "pside.agreed")}>{later}</MsgCard>
      <MsgCard title={t("pside.next")}>{later}</MsgCard>
    </div>
  )
}

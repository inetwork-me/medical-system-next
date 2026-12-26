"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { ApiError, savePatientMsgConsent, type ApiPatientMsgConsent, type ApiPatientMsgSwitch, type ApiPatientThread } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { useLive } from "./chat-live"
import { MessagesInner } from "./frame"
import { patientsHref } from "./href"
import { LoadFailed } from "./inbox-live-parts"
import { KvRows, MsgCard, SwitchRow } from "./parts"
import { LivePatientPane, PaneSkeleton, liveAppointmentHref, livePatientFileHref, logFileOpened, mayMessagePatients, useConversation } from "./patient-live"
import { LiveMessagePatientDialog } from "./patient-live-dialog"
import { localNumber, riyadhIso } from "./patient-live-rules"
import { usePatientMsgCounts } from "./patient-live-store"
import { usePatientDate } from "./patient-msgs"

/**
 * Patient conversation on the API (MSG-12): the conversation, the Patient card, what the patient agreed to (changed only when the patient
 * asks; each change is logged) and the next appointment. "Offers and campaigns" is not shown: campaigns are not in this release (D29).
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
  const router = useRouter()
  const [dlg, setDlg] = React.useState(false)
  const { sign } = usePatientMsgCounts()
  const conv = useConversation(id)
  const { data: th, error, retry, refresh } = conv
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
  const apptHref = th?.appointment ? liveAppointmentHref(th.appointment.at) : undefined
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
        {(fileHref || apptHref || mayMessagePatients()) && (
          <ActionMenu
            title={name}
            trigger={
              <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
                <Icon name="more" size={20} />
              </Button>
            }
            groups={[
              [
                !!apptHref && { key: "appt", icon: "calendar", label: t("actions.openAppointment"), href: apptHref },
                !!fileHref &&
                  !!file && {
                    key: "file",
                    icon: "profile-2user",
                    label: file,
                    onSelect: () => {
                      logFileOpened(id).onClick()
                      router.push(fileHref)
                    },
                  },
                mayMessagePatients() && { key: "new", icon: "message-add", label: b({ en: "Message another patient", ar: "راسل مريض ثاني" }), onSelect: () => setDlg(true) },
              ],
            ]}
          />
        )}
      </div>
      <MessagesInner
        tab="patients"
        actions={
          <>
            {apptHref && (
              <Button variant="outline" asChild>
                <Link href={apptHref}>
                  <Icon name="calendar" size={18} />
                  {t("actions.openAppointment")}
                </Link>
              </Button>
            )}
            {fileHref && (
              <Button asChild>
                <Link href={fileHref} {...logFileOpened(id)}>
                  <Icon name="profile-2user" size={18} />
                  {file}
                </Link>
              </Button>
            )}
          </>
        }
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <section className="min-w-0 rounded-[14px] border bg-card p-4 md:p-6">
            {th ? (
              <LivePatientPane th={th} conv={conv} headClass="hidden md:flex" />
            ) : error ? (
              <LoadFailed title={t("pmLive.openFailed")} onRetry={retry} />
            ) : (
              <PaneSkeleton />
            )}
          </section>
          {th && <SideCards th={th} onConsent={(consent) => conv.change((x) => ({ ...x, consent }))} />}
        </div>
      </MessagesInner>
      {dlg && <LiveMessagePatientDialog onOpenChange={setDlg} />}
    </>
  )
}

function SideCards({ th, onConsent }: { th: ApiPatientThread; onConsent: (consent: ApiPatientMsgConsent) => void }) {
  const { t, l, personName } = useLive()
  return (
    <div className="flex flex-col gap-4">
      <MsgCard title={t(th.patient.sex === "f" ? "pside.patientF" : "pside.patient")}>
        <KvRows
          rows={[
            [t("pside.name"), personName(th.patient)],
            [t("pside.file"), l(th.patient.mrn)],
            [t("pside.mobile"), th.patient.mobile ? l(localNumber(th.patient.mobile)) : "–"],
            [t("pside.language"), t(`pm.lang.${th.language}`)],
          ]}
        />
      </MsgCard>
      <ConsentCard th={th} onConsent={onConsent} />
      <NextCard appointment={th.appointment} />
    </div>
  )
}

/** A switch saves at once. While it saves it shows the new value; a refused one goes back. */
function ConsentCard({ th, onConsent }: { th: ApiPatientThread; onConsent: (consent: ApiPatientMsgConsent) => void }) {
  const { t, dates } = useLive()
  const tc = useTranslations("common")
  const [saving, setSaving] = React.useState<{ key: ApiPatientMsgSwitch; value: boolean } | null>(null)
  const g = th.patient.sex === "f" ? "f" : "m"
  const c = saving ? { ...th.consent, [saving.key]: saving.value } : th.consent
  const off = saving !== null || !holdsPermission("messages.patient.consent")

  const change = (key: ApiPatientMsgSwitch, value: boolean) => {
    setSaving({ key, value })
    savePatientMsgConsent(th.patient.id, { switch: key, value })
      .then(({ data }) => {
        onConsent(data)
        toast.info(t("toasts.consentSaved"), { description: t("toasts.consentSavedText") })
      })
      .catch((e: unknown) => {
        if (!(e instanceof ApiError && e.status === 401)) toast.error(t("pmLive.consentFailed"), { retry: () => change(key, value) })
      })
      .finally(() => setSaving(null))
  }

  return (
    <MsgCard title={t(g === "f" ? "pside.agreedF" : "pside.agreed")} sub={c.signed_at ? t("pside.signed", { g, date: dates.short(riyadhIso(c.signed_at).slice(0, 10)) }) : t("pside.notSigned", { g })}>
      <div className="flex flex-col gap-4">
        <SwitchRow label={t("pside.reminders")} checked={c.reminders} disabled={off} onChange={(v) => change("reminders", v)} />
        <SwitchRow
          label={t("pside.whatsapp")}
          hint={
            <>
              {t("pside.whatsappHint")} · {tc("availability.thirdParty")}
            </>
          }
          checked={c.whatsapp}
          disabled={off}
          onChange={(v) => change("whatsapp", v)}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t("pside.consentNote")}</p>
    </MsgCard>
  )
}

function NextCard({ appointment: a }: { appointment: ApiPatientThread["appointment"] }) {
  const { t, l, pick, locale } = useLive()
  const ta = useTranslations("appointments")
  const pdate = usePatientDate()
  const href = a ? liveAppointmentHref(a.at) : undefined
  return (
    <MsgCard title={t("pside.next")}>
      {a ? (
        <>
          <KvRows
            rows={[
              [t("pside.when"), `${pdate(riyadhIso(a.at), locale === "ar" ? "ar" : "en")} · ${l(riyadhIso(a.at).slice(11, 16))}`],
              [t("pside.clinic"), `${pick(a.clinic_en, a.clinic_ar)} · ${pick(a.doctor_en, a.doctor_ar)}`],
              [t("pside.status"), ta(`status.${a.status}`)],
            ]}
          />
          {href && (
            <Button variant="outline" className="w-full" asChild>
              <Link href={href}>
                <Icon name="calendar" size={18} />
                {t("actions.openAppointment")}
              </Link>
            </Button>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{t("pside.noNext")}</p>
      )}
    </MsgCard>
  )
}

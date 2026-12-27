"use client"

import * as React from "react"

import { getHomecareLink, makeHomecareLink, stopHomecareLink, type ApiHomecareDayVisit, type ApiHomecareLink } from "@/lib/api"
import { SELF, type Reach } from "@/lib/patient-reach"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { useTranslations } from "next-intl"
import { useHcLive } from "../live-text"
import { ltrRun } from "../parts"

const GUARDIAN = { en: "guardian", ar: "ولي الأمر" }

/**
 * Send the tracking link on the API: the channels are shown, but SMS, WhatsApp and email are not connected, so "Send link" is off (D442) and no patient gets
 * a link. The link itself is real: its state, a new one, and stopping it. The key is never shown.
 */
export function SendLinkLive({ visit: v, unit, onOpenChange }: { visit: ApiHomecareDayVisit; unit: string; onOpenChange: (open: boolean) => void }) {
  const { t, tl, name, when, refusal } = useHcLive()
  const tc = useTranslations("common.actions")
  const [link, setLink] = React.useState<ApiHomecareLink | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tried, setTried] = React.useState(0)
  const [busy, setBusy] = React.useState<"new" | "stop" | null>(null)
  // The number is the one on the file (a guardian's for a child). Nothing is claimed about WhatsApp or the app.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: v.patient.name_en || v.patient.name_ar || "", ar: v.patient.name_ar || v.patient.name_en || "" },
    child: v.patient.minor,
    relation: v.patient.minor ? GUARDIAN : SELF,
    mobile: v.patient.phone ?? undefined,
    whatsapp: v.patient.phone ?? undefined,
    waConsent: true,
    app: false,
  }))
  const state = useSendToPatient(reach, { exclude: ["printed"] })

  React.useEffect(() => {
    const c = new AbortController()
    getHomecareLink(v.number, c.signal).then(setLink, () => {
      if (!c.signal.aborted) setFailed(true)
    })
    return () => c.abort()
  }, [v.number, tried])

  const change = async (what: "new" | "stop") => {
    setBusy(what)
    try {
      setLink(await (what === "new" ? makeHomecareLink(v.number) : stopHomecareLink(v.number)))
      toast.success(t(what === "new" ? "send.newDone" : "send.stopDone"))
    } catch (e) {
      const why = refusal(e)
      if (why) toast.warning(why)
      else toast.error(t("send.notSaved"), { retry: () => void change(what) })
    } finally {
      setBusy(null)
    }
  }

  const facts = link && [
    link.made_at && t("send.made", { time: when(link.made_at), name: name({ name_en: link.made_by_en, name_ar: link.made_by_ar }) }),
    link.made_at && (link.opened_at ? t("send.opened", { time: when(link.opened_at) }) : t("send.notOpened")),
  ]
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => busy === null && onOpenChange(o)}
      icon="routing-2"
      width="sm:max-w-140"
      title={t("send.title")}
      description={<bdi>{[name(v.patient), ltrRun(unit), ...(v.planned_at && v.status !== "at_patient" ? [t("send.arriving", { time: when(v.planned_at) })] : [])].join(" · ")}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy !== null}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Unavailable reason="thirdParty">
          <Button disabled className="w-full">
            <Icon name="routing-2" size={20} />
            {t("send.confirm")}
          </Button>
        </Unavailable>
      }
    >
      <SendToPatient
        state={state}
        disabled={{ printed: t("send.noPrinted") }}
        expiryLabel={t("send.stops")}
        fixedExpiry={t("send.whenEnds")}
        passwordSms={false}
        notice={(ch) => (ch === "printed" ? t("send.noPrinted") : t(`send.notice.${ch}`))}
      />
      <section aria-labelledby="hc-link" className="mt-4 flex flex-col gap-3 rounded-lg border p-3" aria-busy={link === null && !failed}>
        <div className="flex flex-col gap-0.5">
          <h3 id="hc-link" className="text-sm font-medium text-foreground">
            {t("send.linkTitle")}
          </h3>
          <p className="text-xs text-muted-foreground" role="status">
            {link ? (
              <bdi>{[t(`send.state.${link.state}`), ...(facts ?? [])].filter(Boolean).join(" · ")}</bdi>
            ) : failed ? (
              t("send.linkFailed")
            ) : (
              tl("loading")
            )}
          </p>
        </div>
        {failed && !link ? (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              setFailed(false)
              setTried((n) => n + 1)
            }}
          >
            {tc("tryAgain")}
          </Button>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => void change("new")} loading={busy === "new"} disabled={!link || busy !== null}>
                {t("send.newLink")}
              </Button>
              {link && (link.state === "active" || link.state === "locked") && (
                <Button variant="outline" size="sm" onClick={() => void change("stop")} loading={busy === "stop"} disabled={busy !== null}>
                  {t("send.stopLink")}
                </Button>
              )}
            </div>
            {link && link.state !== "none" && link.state !== "stopped" && <p className="text-xs text-muted-foreground">{t("send.newLinkText")}</p>}
          </>
        )}
      </section>
    </ResponsiveDialog>
  )
}

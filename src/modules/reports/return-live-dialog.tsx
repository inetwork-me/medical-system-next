"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, signOffReturn, type ApiReturnPage } from "@/lib/api"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { useB } from "./parts"
import { validPin } from "./portal"
import { useReturnPeriod } from "./return-live-parts"
import { ReturnSignView, capital } from "./return-views"
import { AUTHORITY, hijriSpanOf } from "./returns-data"
import { explainedOf, filledOf } from "./returns-live"

/**
 * Overlay · Sign off and submit on the real session. Signing off is ours and works; "Submit to MOH" waits for the authority's connection
 * and stays switched off (D49). The PIN is asked only when the clinic setting is on.
 */
export function LiveSignOffDialog({
  r,
  onOpenChange,
  onSigned,
  onMoved,
}: {
  r: ApiReturnPage
  onOpenChange: (open: boolean) => void
  onSigned: (r: ApiReturnPage) => void
  /** The return changed since it was read: the page loads it again. */
  onMoved: () => void
}) {
  const t = useTranslations("reports.submit")
  const tl = useTranslations("reports.submit.live")
  const tr = useTranslations("reports.ret")
  const tn = useTranslations("reports.returns.live")
  const ta = useTranslations("common.availability")
  const b = useB()
  const period = useReturnPeriod()
  const [checked, setChecked] = React.useState(false)
  const [pin, setPin] = React.useState("")
  const [wrong, setWrong] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  const { authority } = r
  const n = r.checks.length
  const explained = explainedOf(r.checks)
  const allExplained = explained === n
  const filled = filledOf(r.sections)
  const pinOk = !r.sign.pin_required || validPin(pin)
  const title = tn(`title.${authority}`, { period: period.title(r.period) })

  const sign = async () => {
    setTried(true)
    if (!checked || !pinOk || !allExplained || busy) return
    setBusy(true)
    try {
      const res = await signOffReturn(r.id, { confirmed: true, version: r.version, pin: r.sign.pin_required ? pin : undefined })
      onOpenChange(false)
      onSigned(res.data)
      toast.success(tl("signed"), { description: tl("signedText") })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.fieldErrors?.pin) {
        setWrong(true)
        setPin("")
      } else if (e instanceof ApiError && (e.status === 409 || e.reason === "checks_unexplained")) {
        onOpenChange(false)
        toast.warning(tr("live.moved"), { description: tr("live.movedText") })
        onMoved()
      } else {
        toast.error(tl("failed"), { description: tn("errorText"), retry: () => void sign() })
      }
    }
  }

  return (
    <ReturnSignView
      name={title}
      problem={tried && !allExplained ? t("explainFirst", { n }) : tried && (!checked || !pinOk) ? tl("missing") : undefined}
      facts={[
        [t("return"), title.split(" · ")[0]],
        [t("period"), authority === "MOH" ? `${period.long(r.period)} · ${b(hijriSpanOf(r.period.code))}` : period.long(r.period)],
        [
          t("sections"),
          <span key="s" className={filled === r.sections.length ? "text-success" : "text-warning"}>
            {filled === r.sections.length ? t("sectionsValue", { n: filled }) : tl("filled", { filled, n: r.sections.length })}
          </span>,
        ],
        [
          t("warnings"),
          <span key="w" className={cn(n ? "text-warning" : "text-foreground")}>
            {allExplained ? t("warningsAll", { n }) : t("warningsSome", { n, explained })}
          </span>,
        ],
      ]}
      confirm={{ label: t("confirm", { n }), checked, onChange: setChecked, error: tried && !checked }}
      pin={
        r.sign.pin_required
          ? {
              value: pin,
              onChange: (v) => {
                setPin(v)
                setWrong(false)
              },
              hint: t("pinHint", { role: capital(tr(`role.${AUTHORITY[authority].signer}`)) }),
              error: wrong ? t("pinWrong") : tried && !pinOk ? t("pinError") : undefined,
            }
          : undefined
      }
      portal={
        <span className="flex flex-col gap-1">
          <span>{t("portal", { portal: b(AUTHORITY[authority].portal), code: `(${ta("notAvailable")})` })}</span>
          <span>{ta("thirdParty")}</span>
        </span>
      }
      busy={busy}
      onOpenChange={onOpenChange}
      primary={
        <>
          <UnavailableTip reason="thirdParty" className="inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:w-full max-md:[&>button]:w-full">
            <Button variant="outline" disabled>
              {t(`to.${authority}`)}
            </Button>
          </UnavailableTip>
          <Button data-flow="rp-sub-send" onClick={() => void sign()} disabled={busy}>
            {busy ? tl("signing") : tl("signOff")}
          </Button>
        </>
      }
    />
  )
}

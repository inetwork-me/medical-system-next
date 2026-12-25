"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { REP_NOW } from "./data"
import { useB } from "./parts"
import { PORTALS, validPin, verifySigningPin } from "./portal"
import { ReturnSignView, capital } from "./return-views"
import { AUTHORITY, FACILITY_CODE, type OfficialReturn } from "./returns-data"
import { logReport, markSubmitted, useReturnNotes } from "./store"

const ME = "mansour"

/**
 * Overlay · Sign off and submit (Sign off and submit on the return, Submit on the tab): the return, period, sections
 * filled, warnings explained; "I checked the numbers and the two warnings"; the signing PIN (the named role only —
 * the caller only opens this for them); the note that it goes to the portal with the facility code and a reference
 * comes back. Every warning must be explained first. Submit → PIN check (stub) → portal client (stub) → the
 * reference is archived with the return, logged, and return-submitted shows it.
 */
export function SubmitReturnDialog({
  r,
  onOpenChange,
  initial,
}: {
  r: OfficialReturn
  onOpenChange: (open: boolean) => void
  /** Stories: open with the drawn state (box ticked, PIN typed) or the errors showing. */
  initial?: { checked?: boolean; pin?: string; tried?: boolean; wrong?: boolean }
}) {
  const t = useTranslations("reports.submit")
  const tr = useTranslations("reports.ret")
  const b = useB()
  const notes = useReturnNotes(r.id)
  const [checked, setChecked] = React.useState(initial?.checked ?? false)
  const [pin, setPin] = React.useState(initial?.pin ?? "")
  const [tried, setTried] = React.useState(initial?.tried ?? false)
  const [wrong, setWrong] = React.useState(initial?.wrong ?? false)
  const [busy, setBusy] = React.useState(false)
  const warnings = r.checks.length
  const explained = r.checks.filter((c) => notes[c.id]).length
  const allExplained = explained === warnings
  const role = tr(`role.${AUTHORITY[r.authority].signer}`)
  const name = b(r.title).split(" · ")[0]

  const submit = async () => {
    setTried(true)
    if (!checked || !validPin(pin) || !allExplained || busy) return
    setBusy(true)
    const pinOk = await verifySigningPin(ME, pin)
    if (!pinOk.ok) {
      setBusy(false)
      setWrong(true)
      setPin("")
      return
    }
    const res = await PORTALS[r.authority].submit(r, null)
    setBusy(false)
    if (!res.ok) {
      toast.error(t("portalDown"), { description: t("portalDownText"), retry: submit })
      return
    }
    markSubmitted(r.id, { at: REP_NOW, ref: res.reference, by: ME })
    logReport({ at: REP_NOW, kind: "submit", what: r.id, detail: res.reference })
    onOpenChange(false)
    toast.success(t(`toast.${r.authority}`), { description: t("toastText", { ref: res.reference }) })
  }

  const pinError = tried && !validPin(pin) && !wrong ? t("pinError") : wrong ? t("pinWrong") : undefined
  const missing = tried && (!checked || !validPin(pin))

  return (
    <ReturnSignView
      name={b(r.title)}
      problem={tried && !allExplained ? t("explainFirst", { n: warnings }) : missing ? t("missing") : undefined}
      facts={[
        [t("return"), name],
        [t("period"), r.span ? `${b(r.periodLong)} · ${b(r.span)}` : b(r.periodLong)],
        [t("sections"), <span key="s" className="text-success">{t("sectionsValue", { n: r.sections.length })}</span>],
        [
          t("warnings"),
          <span key="w" className={cn(warnings ? "text-warning" : "text-foreground")}>
            {allExplained ? t("warningsAll", { n: warnings }) : t("warningsSome", { n: warnings, explained })}
          </span>,
        ],
      ]}
      confirm={{ label: t("confirm", { n: warnings }), checked, onChange: setChecked, error: tried && !checked }}
      pin={{
        value: pin,
        onChange: (v) => {
          setPin(v)
          setWrong(false)
        },
        hint: t("pinHint", { role: capital(role) }),
        error: pinError,
      }}
      portal={t("portal", { portal: b(AUTHORITY[r.authority].portal), code: FACILITY_CODE })}
      busy={busy}
      onOpenChange={onOpenChange}
      primary={
        <Button data-flow="rp-sub-send" onClick={submit} disabled={busy}>
          {busy ? t("submitting") : t(`to.${r.authority}`)}
        </Button>
      }
    />
  )
}

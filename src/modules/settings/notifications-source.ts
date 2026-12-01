"use client"

import * as React from "react"

import { ApiError, getNotificationRules, putNotificationRule, putQuietHours, type ApiNotificationRule } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { RECIPIENTS, RULES, type QuietHours, type Rule } from "./notify-data"
import { saveQuiet as saveMockQuiet, saveRule as saveMockRule, useQuiet, useRules, writeAudit } from "./store"

export type SaveResult = { ok: true } | { ok: false; fields: Record<string, string[]> }

export type NotificationsSource = {
  rules: Rule[]
  quiet: QuietHours
  state: "loading" | "error" | "ready"
  reload: () => void
  live: boolean
  saveRule: (rule: Rule) => Promise<SaveResult>
  saveQuiet: (on: boolean) => Promise<SaveResult>
}

const EVENTS = Object.fromEntries(RULES.map((r) => [r.id, r.event]))

/** API row → the page's rule. The event names and the job titles are the screen's own texts (English and Arabic). */
function toRule(r: ApiNotificationRule): Rule {
  return {
    id: String(r.id),
    event: EVENTS[r.event_key],
    urgent: r.urgent || undefined,
    who: r.recipients,
    options: r.allowed_recipients,
    channels: r.channels,
    escalateAfter: r.escalate_after_minutes ?? undefined,
    escalateTo: r.escalate_to ?? undefined,
    reminder: r.reminder_plan ?? undefined,
    ignoreQuiet: r.ignore_quiet,
  }
}

function failure(e: unknown): SaveResult {
  return { ok: false, fields: e instanceof ApiError && e.fieldErrors ? e.fieldErrors : {} }
}

/**
 * The notifications page's data. On the real session (`api`) one GET fills the rules and the quiet hours and each save
 * answers with the changed row, so nothing is reloaded. In the sample build (`mock`) they come from the Settings store.
 */
export function useNotificationsSource(): NotificationsSource {
  const mode = useAuthMode()
  const mockRules = useRules()
  const mockQuiet = useQuiet()

  const [api, setApi] = React.useState<{ rules: Rule[]; quiet: QuietHours | null }>({ rules: [], quiet: null })
  const [state, setState] = React.useState<"loading" | "error" | "ready">(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    getNotificationRules(ctl.signal).then(
      (res) => {
        const q = res.data.quiet_hours
        setApi({ rules: res.data.rules.map(toRule), quiet: { on: q.enabled, from: q.from, to: q.to } })
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [mode, attempt])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const saveRule = React.useCallback(
    async (rule: Rule): Promise<SaveResult> => {
      if (mode !== "api") {
        saveMockRule(rule)
        writeAudit({
          what: {
            en: `Changed the "${rule.event.en}" rule: ${rule.who.map((k) => RECIPIENTS[k].en).join(", ")} · ${rule.channels.join(", ")}${rule.escalateTo ? ` · escalate to ${RECIPIENTS[rule.escalateTo].en} after ${rule.escalateAfter} min` : ""}`,
            ar: `عدّل قاعدة "${rule.event.ar}"`,
          },
          where: "notifications",
        })
        return { ok: true }
      }
      try {
        const res = await putNotificationRule(Number(rule.id), {
          recipients: rule.who,
          channels: rule.channels,
          ignore_quiet: !!rule.ignoreQuiet,
          ...(rule.reminder ? { reminder_plan: rule.reminder } : { escalate_after_minutes: rule.escalateAfter ?? 0, escalate_to: rule.escalateTo ?? null }),
        })
        const row = toRule(res.data)
        setApi((s) => ({ ...s, rules: s.rules.map((r) => (r.id === row.id ? row : r)) }))
        return { ok: true }
      } catch (e) {
        return failure(e)
      }
    },
    [mode]
  )

  const saveQuiet = React.useCallback(
    async (on: boolean): Promise<SaveResult> => {
      if (mode !== "api") {
        if (on !== mockQuiet.on) {
          saveMockQuiet({ ...mockQuiet, on })
          writeAudit({ what: { en: `Turned quiet hours ${on ? "on" : "off"} (${mockQuiet.from}–${mockQuiet.to})`, ar: `${on ? "فعّل" : "قفل"} ساعات الهدوء (${mockQuiet.from}–${mockQuiet.to})` }, where: "notifications" })
        }
        return { ok: true }
      }
      try {
        const res = await putQuietHours(on)
        setApi((s) => ({ ...s, quiet: { on: res.data.enabled, from: res.data.from, to: res.data.to } }))
        return { ok: true }
      } catch (e) {
        return failure(e)
      }
    },
    [mode, mockQuiet]
  )

  return {
    rules: mode === "api" ? api.rules : mockRules,
    quiet: mode === "api" ? (api.quiet ?? mockQuiet) : mockQuiet,
    state,
    reload,
    live: mode === "api",
    saveRule,
    saveQuiet,
  }
}

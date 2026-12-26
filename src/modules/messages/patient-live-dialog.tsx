"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, listMsgTemplates, searchPatientsToMessage, type ApiMsgTemplate, type ApiPatientMsgChannel, type ApiPatientMsgHit } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { SkeletonRow } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useLive } from "./chat-live"
import { LoadFailed, Off } from "./inbox-live-parts"
import { Note } from "./parts"
import { dialogErrors, fillPatientTemplate, localNumber } from "./patient-live-rules"
import { usePatientMsgCounts } from "./patient-live-store"
import { usePatientDate } from "./patient-msgs"
import { smsParts } from "./services/patient-gateway"

const SEARCH_WAIT_MS = 120
/** The templates come 25 a page; a centre keeps a few dozen, so four pages is the most the select reads. */
const TEMPLATE_PAGES = 4

const dropped = (e: unknown) => e instanceof ApiError && e.status === 401

/** The patient texts of the centre, read once when the window opens. */
function usePatientTemplates() {
  const [rows, setRows] = React.useState<ApiMsgTemplate[]>([])
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    const stop = new AbortController()
    const read = async () => {
      let all: ApiMsgTemplate[] = []
      for (let page = 1; page <= TEMPLATE_PAGES; page++) {
        const r = await listMsgTemplates({ audience: "patients", page }, stop.signal)
        if (stop.signal.aborted) return
        all = [...all, ...r.data]
        setRows(all)
        if (all.length >= r.meta.total || !r.data.length) return
      }
    }
    read().catch((e: unknown) => {
      if (!stop.signal.aborted && !dropped(e)) setFailed(true)
    })
    return () => stop.abort()
  }, [attempt])
  return {
    rows,
    failed,
    retry: () => {
      setFailed(false)
      setAttempt((n) => n + 1)
    },
  }
}

type Hits = { key: string; rows: ApiPatientMsgHit[]; failed: boolean }

/** Up to six patients that match what is typed; the last answer stays while the next one loads. */
function usePatientHits(q: string) {
  const [state, setState] = React.useState<Hits>({ key: "", rows: [], failed: false })
  const [attempt, setAttempt] = React.useState(0)
  const term = q.trim()
  const key = `${attempt}|${term}`
  React.useEffect(() => {
    if (!term) return
    const stop = new AbortController()
    const id = setTimeout(() => {
      searchPatientsToMessage(term, stop.signal)
        .then((r) => {
          if (!stop.signal.aborted) setState({ key, rows: r.data, failed: false })
        })
        .catch((e: unknown) => {
          if (!stop.signal.aborted && !dropped(e)) setState({ key, rows: [], failed: true })
        })
    }, SEARCH_WAIT_MS)
    return () => {
      clearTimeout(id)
      stop.abort()
    }
  }, [key, term])
  return { rows: term ? state.rows : [], loading: term !== "" && state.key !== key, failed: state.key === key && state.failed, retry: () => setAttempt((n) => n + 1) }
}

/**
 * Overlay · Message a patient on the API (MSG-11): find a patient, choose the channel and a template (filled in the patient's language
 * from the next appointment), write the message. Nothing can be sent until the SMS and WhatsApp service is connected: Send looks switched
 * off and says so, and pressing it only checks the two required fields.
 */
export function LiveMessagePatientDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { t, l, pick, personName } = useLive()
  const tc = useTranslations("common")
  const pdate = usePatientDate()
  const { sender } = usePatientMsgCounts()
  const templates = usePatientTemplates()
  const [patient, setPatient] = React.useState<ApiPatientMsgHit | null>(null)
  const [q, setQ] = React.useState("")
  const [channel, setChannel] = React.useState<ApiPatientMsgChannel>("whatsapp")
  const [tpl, setTpl] = React.useState("none")
  const [text, setText] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const hits = usePatientHits(q)
  const bad = dialogErrors(patient, text)

  const fill = (id: string, p: ApiPatientMsgHit | null) => {
    const x = templates.rows.find((y) => String(y.id) === id)
    if (x && p) setText(fillPatientTemplate(x, p, p.appointment, pdate))
  }
  const choose = (p: ApiPatientMsgHit) => {
    setPatient(p)
    setQ("")
    fill(tpl, p)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("patMsg.title")}
      description={t("patMsg.sub", { sender: sender ? pick(sender, sender) : "–" })}
      icon="message-add"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Off label={tc("availability.thirdParty")}>
          <Button data-flow="ms-pm-send" aria-disabled className="cursor-not-allowed opacity-50" onClick={() => setTried(true)}>
            {t("actions.send")}
          </Button>
        </Off>
      }
    >
      {tried && (bad.patient || bad.message) && <Note tone="destructive">{t("patMsg.strip")}</Note>}
      <Field label={t("patMsg.patient")} required error={tried && bad.patient ? t("patMsg.errPatient") : undefined}>
        <div className="relative">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-flow="ms-pm-patient"
            maxLength={60}
            value={patient && !q ? `${personName(patient)} · ${patient.mrn}` : q}
            onChange={(e) => {
              setQ(e.target.value)
              setPatient(null)
            }}
            placeholder={t("patMsg.patientPh")}
            aria-label={t("patMsg.patient")}
            aria-invalid={(tried && bad.patient) || undefined}
            autoComplete="off"
            className="ps-9"
          />
          {q.trim() !== "" && !patient && (
            <div aria-busy={hits.loading || undefined} className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border bg-popover p-1 shadow-md">
              {hits.failed ? (
                <LoadFailed title={t("pmLive.searchFailed")} onRetry={hits.retry} className="p-2" />
              ) : hits.rows.length ? (
                <ul data-flow="ms-pm-hits" className={cn(hits.loading && "opacity-60")}>
                  {hits.rows.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => choose(x)} className="flex w-full flex-col items-start rounded-md px-2.5 py-1.5 text-start hover:bg-muted">
                        <span className="text-sm text-foreground">{personName(x)}</span>
                        <span className="text-xs text-muted-foreground">
                          {l(x.mrn)}
                          {x.mobile && <> · {l(localNumber(x.mobile))}</>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : hits.loading ? (
                <SkeletonRow cells={[160, 80]} className="px-2.5 py-2" />
              ) : (
                <p className="px-2.5 py-2 text-xs text-muted-foreground">{t("pmLive.noPatient")}</p>
              )}
            </div>
          )}
        </div>
      </Field>
      <Field label={t("patMsg.sendBy")} required>
        {(c) => (
          <div data-flow="ms-pm-channel">
            <Segmented
              {...c}
              value={channel}
              onValueChange={setChannel}
              options={[
                { value: "whatsapp", label: t("channel.whatsapp") },
                { value: "sms", label: t("channel.sms") },
              ]}
            />
          </div>
        )}
      </Field>
      <Field label={t("patMsg.template")}>
        {(c) => (
          <Select
            value={tpl}
            onValueChange={(id) => {
              setTpl(id)
              fill(id, patient)
            }}
          >
            <SelectTrigger {...c} data-flow="ms-pm-template" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("patMsg.noTemplate")}</SelectItem>
              {templates.rows.map((x) => (
                <SelectItem key={x.id} value={String(x.id)}>
                  {pick(x.name_en, x.name_ar)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {templates.failed && <LoadFailed title={t("pmLive.templatesFailed")} onRetry={templates.retry} />}
      <Field label={t("patMsg.message")} error={tried && bad.message ? t("patMsg.errMessage") : undefined}>
        <Textarea data-flow="ms-pm-message" dir="auto" value={text} onChange={(e) => setText(e.target.value)} rows={3} />
      </Field>
      <p className="-mt-2 text-xs text-muted-foreground">{t("pm.length", smsParts(text))}</p>
      {patient && (
        <Note>
          {t(patient.sex === "f" ? "pside.agreedF" : "pside.agreed")} · {tc("availability.notAvailable")}
        </Note>
      )}
    </ResponsiveDialog>
  )
}

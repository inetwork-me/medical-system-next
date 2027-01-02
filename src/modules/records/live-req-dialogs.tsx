"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  createRecordsRequest,
  releaseRecordsRequest,
  searchRequestPatients,
  type ApiReleaseVia,
  type ApiRequestCounts,
  type ApiRequestFrom,
  type ApiRequestPart,
  type ApiRequestPatient,
  type ApiRequestPeriod,
  type ApiRequestPurpose,
  type ApiRequestRow,
  type ApiRequestStepDone,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Command, CommandEmpty, CommandItem, CommandList, CommandInput } from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { KvBox, Latin, Strip, ltrRun, useB } from "./parts"

/*
 * The two dialogs of Records > Requests for records on the API (REC-11): New request and Release. The same screens as the sample
 * dialogs in req-dialogs.tsx. The patient comes from the server as the user types; the paper goes with the fields when the request
 * is saved. Sending a secure link or an email is a third-party service that is not connected: the release is recorded, nothing is
 * sent, and the dialog says so.
 */

const FROMS: ApiRequestFrom[] = ["patient", "insurer", "court", "hospital"]
const ASKABLE: ApiRequestPart[] = ["notes", "labs", "prescriptions", "imaging"]
const PERIODS: ApiRequestPeriod[] = ["m3", "m6", "m12", "all"]
const PURPOSES: ApiRequestPurpose[] = ["secondOpinion", "insurance", "court", "care", "personal"]
const VIAS: ApiReleaseVia[] = ["link", "printed", "email"]
const EXPIRES = [1, 3, 7, 14]
/** The file types the server accepts, checked again on its content, and the size cap (SecureFileStore). */
const FILE_EXT = ["pdf", "jpg", "jpeg", "png"]
const FILE_MAX_BYTES = 10 * 1024 * 1024
const SEARCH_WAIT_MS = 150
const SEARCH_MIN = 2

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/* ------------------------------------------------------------------ patient picker */

/** The patient combobox: the server looks the patients up (name or file number) as the user types; nothing else about them is read. */
function PatientPicker({ value, onChange, invalid, id }: { value: ApiRequestPatient | null; onChange: (p: ApiRequestPatient) => void; invalid?: boolean; id?: string }) {
  const t = useTranslations("records.newRequest")
  const b = useB()
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState("")
  const [rows, setRows] = React.useState<ApiRequestPatient[]>([])
  const [state, setState] = React.useState<"idle" | "loading" | "failed">("idle")
  const term = text.trim()
  const listId = React.useId()

  React.useEffect(() => {
    if (term.length < SEARCH_MIN) return
    const ctl = new AbortController()
    const wait = window.setTimeout(() => {
      setState("loading")
      searchRequestPatients(term, ctl.signal)
        .then((res) => {
          setRows(res.data)
          setState("idle")
        })
        .catch((e: unknown) => {
          if (ctl.signal.aborted) return
          if (e instanceof ApiError && e.status === 401) return
          setState("failed")
        })
    }, SEARCH_WAIT_MS)
    return () => {
      window.clearTimeout(wait)
      ctl.abort()
    }
  }, [term])

  const shown = term.length < SEARCH_MIN ? [] : rows
  const name = (p: ApiRequestPatient) => b({ en: p.name_en, ar: p.name_ar })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-invalid={invalid || undefined}
          data-placeholder={!value || undefined}
          className="flex h-10 w-full items-center gap-2 rounded-lg border bg-background px-3 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive data-[placeholder]:text-muted-foreground"
        >
          <span className="flex-1 truncate">{value ? `${name(value)} · ${value.mrn}` : t("patientPlaceholder")}</span>
          <Icon name="arrow-down" size={16} className="text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-60 p-0">
        <Command shouldFilter={false}>
          <CommandInput value={text} onValueChange={setText} placeholder={t("patientSearch")} maxLength={100} />
          <CommandList id={listId}>
            {term.length < SEARCH_MIN ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("patientHint")}</p>
            ) : state === "loading" ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground" aria-live="polite">
                {t("patientSearching")}
              </p>
            ) : state === "failed" ? (
              <p className="px-3 py-6 text-center text-sm text-destructive">{t("patientFailed")}</p>
            ) : shown.length === 0 ? (
              <CommandEmpty>{t("patientEmpty")}</CommandEmpty>
            ) : (
              shown.map((p) => (
                <CommandItem
                  key={p.id}
                  value={String(p.id)}
                  onSelect={() => {
                    onChange(p)
                    setOpen(false)
                  }}
                >
                  <span className="flex-1 truncate">
                    {name(p)} · <Latin>{p.mrn}</Latin>
                  </span>
                </CommandItem>
              ))
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/* ------------------------------------------------------------------ new request */

const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? ""

/**
 * Overlay · New request for records on the API. Who's asking, patient, asked by, what, period, purpose, the ID / guardianship file
 * (or the insurer letter / court order). Save sends the fields and the paper in one request; the server allocates the number and
 * dates it 30 days out. The page of one request is not built, so the caller stays where it is.
 */
export function LiveNewRequestDialog({ onOpenChange, onSaved }: { onOpenChange: (open: boolean) => void; onSaved?: (row: ApiRequestRow, counts: ApiRequestCounts) => void }) {
  const t = useTranslations("records.newRequest")
  const b = useB()
  const dates = useDates()
  const allowed = useHolds("records.request.edit")
  const [from, setFrom] = React.useState<ApiRequestFrom>("patient")
  const [patient, setPatient] = React.useState<ApiRequestPatient | null>(null)
  const [askedBy, setAskedBy] = React.useState("")
  const [parts, setParts] = React.useState<ApiRequestPart[]>([])
  const [period, setPeriod] = React.useState<ApiRequestPeriod>("m12")
  const [purpose, setPurpose] = React.useState<ApiRequestPurpose>("secondOpinion")
  const [file, setFile] = React.useState<File | null>(null)
  const [fileProblem, setFileProblem] = React.useState<"type" | "size" | null>(null)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState<{ patient?: boolean; file?: boolean; other?: boolean }>({})
  const fileRef = React.useRef<HTMLInputElement>(null)
  const id = React.useId()
  const minor = !!patient?.minor
  const fileKind = from === "patient" ? (minor ? "guardian" : "id") : from === "court" ? "court" : from === "insurer" ? "insurer" : "hospital"

  const errors = {
    patient: (tried && !patient) || !!refused.patient,
    askedBy: tried && !askedBy.trim(),
    parts: tried && parts.length === 0,
    file: (tried && !file) || !!fileProblem || !!refused.file,
  }

  const save = async () => {
    setTried(true)
    setRefused({})
    if (!allowed || busy || !patient || !askedBy.trim() || parts.length === 0 || !file || fileProblem) return
    setBusy(true)
    try {
      const res = await createRecordsRequest({ from, patient_id: patient.id, asked_by: askedBy.trim(), parts, period, purpose }, file)
      onOpenChange(false)
      onSaved?.(res.data, res.meta.counts)
      toast.success(t("toast"), { description: t("toastText", { no: ltrRun(res.data.number), date: dates.dayMonth(res.data.due_at) }) })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors) {
        const keys = Object.keys(e.fieldErrors)
        setRefused({ patient: keys.includes("patient_id"), file: keys.includes("file"), other: keys.some((k) => k !== "patient_id" && k !== "file") })
        return
      }
      if (e instanceof ApiError && e.status === 401) return
      if (e instanceof ApiError && e.status === 403) {
        setRefused({ other: true })
        return
      }
      toast.error(t("saveFailed"), { description: t("saveFailedText"), retry: () => void save() })
    }
  }

  const attach = (list: FileList | null) => {
    const f = list?.[0]
    if (fileRef.current) fileRef.current.value = ""
    if (!f) return
    setRefused((r) => ({ ...r, file: false }))
    setFile(f)
    setFileProblem(!FILE_EXT.includes(extOf(f.name)) ? "type" : f.size > FILE_MAX_BYTES ? "size" : null)
  }

  const removeFile = () => {
    setFile(null)
    setFileProblem(null)
  }

  const kb = file ? Math.max(1, Math.round(file.size / 1024)) : 0

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title")}
      description={t("text")}
      icon="folder-open"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!allowed || busy}>
          {busy ? t("saving") : t("save")}
        </Button>
      }
    >
      {!allowed && (
        <Strip tone="warning" icon="warning-2">
          {t("notAllowed")}
        </Strip>
      )}
      {refused.other && (
        <Strip tone="warning" icon="warning-2">
          {t("refused")}
        </Strip>
      )}
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-from`} className="text-xs font-medium text-foreground">
          {t("who")}
          <span aria-hidden className="text-destructive">
            *
          </span>
        </span>
        <Segmented
          value={from}
          onValueChange={(v) => {
            setFrom(v)
            removeFile()
          }}
          aria-labelledby={`${id}-from`}
          options={FROMS.map((f) => ({ value: f, label: t(`from.${f}`) }))}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("patient")} required error={errors.patient ? (refused.patient ? t("patientRefused") : t("patientError")) : undefined}>
          {(fp) => (
            <PatientPicker
              id={fp.id}
              value={patient}
              invalid={errors.patient}
              onChange={(p) => {
                setPatient(p)
                setRefused((r) => ({ ...r, patient: false }))
              }}
            />
          )}
        </Field>
        <Field label={t("askedBy")} required error={errors.askedBy ? t("askedByError") : undefined}>
          <Input value={askedBy} onChange={(e) => setAskedBy(e.target.value)} maxLength={160} placeholder={t(`askedByPlaceholder.${from}`)} />
        </Field>
      </div>
      {minor && from === "patient" && patient && (
        <Strip tone="info" icon="info-circle">
          {t("minor", { name: b({ en: patient.name_en, ar: patient.name_ar }).split(" ")[0], age: patient.age ?? 0, sex: patient.gender === "female" ? "f" : "m" })}
        </Strip>
      )}
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-xs font-medium text-foreground">
          {t("what")}
          <span aria-hidden className="text-destructive">
            *
          </span>
        </legend>
        <div className="flex flex-col gap-1.5 rounded-lg border px-3 py-2.5" aria-invalid={errors.parts || undefined}>
          {ASKABLE.map((part) => (
            <label key={part} htmlFor={`${id}-${part}`} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox id={`${id}-${part}`} checked={parts.includes(part)} onCheckedChange={(v) => setParts((xs) => (v === true ? [...xs, part] : xs.filter((x) => x !== part)))} />
              {t(`parts.${part}`)}
            </label>
          ))}
        </div>
        {errors.parts && <p className="text-xs text-destructive">{t("whatError")}</p>}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("period")}>
          {(fp) => (
            <Select value={period} onValueChange={(v) => setPeriod(v as ApiRequestPeriod)}>
              <SelectTrigger {...fp} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERIODS.map((x) => (
                  <SelectItem key={x} value={x}>
                    {t(`periods.${x}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("purpose")}>
          {(fp) => (
            <Select value={purpose} onValueChange={(v) => setPurpose(v as ApiRequestPurpose)}>
              <SelectTrigger {...fp} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PURPOSES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {t(`purposes.${x}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        {file && (
          <div className="flex items-center gap-3 py-1">
            <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
              <Icon name="document-text" size={20} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm text-foreground">{file.name}</span>
              <span className="text-xs text-muted-foreground">{t("fileMetaLive", { size: kb })}</span>
            </span>
            {/* Removing a file removes the row in place: no toast, the dialog stays open. */}
            <Button variant="ghost" size="icon" className="size-8" onClick={removeFile} disabled={busy} aria-label={t("removeFile", { name: file.name })}>
              <Icon name="trash" size={22} />
            </Button>
          </div>
        )}
        {!file && (
          <Button variant="outline" className="justify-start border-dashed" onClick={() => fileRef.current?.click()} aria-invalid={errors.file || undefined}>
            <Icon name="document-upload" size={20} />
            {t(`attach.${fileKind}`)}
          </Button>
        )}
        <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" tabIndex={-1} onChange={(e) => attach(e.target.files)} />
        {errors.file && <p className="text-xs text-destructive">{fileProblem === "type" ? t("fileType") : fileProblem === "size" ? t("fileTooBig") : refused.file ? t("fileRefused") : t("fileError")}</p>}
      </div>
      <Strip tone="info" icon="info-circle">
        {t("infoLive", { n: 30 })}
      </Strip>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ release */

/**
 * Overlay · Release the records on the API. Summary, Send by (Secure link / Printed / Encrypted email), link expiry, send to, the
 * password flag. Release records the choice and writes the access event. A link or an email is not sent (third-party service, not
 * connected): the dialog says so and the toast says nothing was sent. The person who logged the request cannot release it (D17).
 */
export function LiveReleaseDialog({ row, onOpenChange, onReleased }: { row: ApiRequestRow & { steps?: ApiRequestStepDone[] }; onOpenChange: (open: boolean) => void; onReleased?: (row: ApiRequestRow, counts: ApiRequestCounts) => void }) {
  const t = useTranslations("records.release")
  const ta = useTranslations("common.availability")
  const b = useB()
  const dates = useDates()
  const review = row.steps?.find((s) => s.step === "review")
  const allowed = useHolds("records.request.approve") && row.status === "ready" && !row.logged_by_me
  const [via, setVia] = React.useState<ApiReleaseVia>("link")
  const [expires, setExpires] = React.useState(7)
  const [sendTo, setSendTo] = React.useState("")
  const [handedTo, setHandedTo] = React.useState("")
  const [passwordSms, setPasswordSms] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState<"self" | "state" | "fields" | null>(null)
  const id = React.useId()
  const name = row.patient ? b({ en: row.patient.name_en, ar: row.patient.name_ar }) : ""
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sendTo.trim())
  const mobile = /^\+?[0-9 ]{9,}$/.test(sendTo.trim())
  const toOk = via === "printed" ? !!handedTo.trim() : via === "email" ? email : email || mobile

  const release = async () => {
    setTried(true)
    setRefused(null)
    if (!allowed || !toOk || busy) return
    setBusy(true)
    try {
      const res = await releaseRecordsRequest(row.number, {
        via,
        ...(via === "link" ? { expires_days: expires, password_sms: passwordSms } : {}),
        ...(via === "printed" ? { handed_to: handedTo.trim() } : { send_to: sendTo.trim() }),
      })
      onOpenChange(false)
      onReleased?.(res.data, res.meta.counts)
      toast.success(t("toast"), { description: res.data.delivery === "handed" ? t("toastText.printed") : t("toastTextNotSent", { who: row.asked_by }) })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 401) return
      if (e instanceof ApiError && e.status === 403) return setRefused("self")
      if (e instanceof ApiError && e.status === 422) return setRefused(e.fieldErrors && Object.keys(e.fieldErrors).some((k) => k !== "request") ? "fields" : "state")
      toast.error(t("failed"), { description: t("failedText"), retry: () => void release() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title")}
      description={t("text", { name, who: row.asked_by })}
      icon="send-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void release()} disabled={!allowed || busy}>
          {busy ? t("releasing") : t("release")}
        </Button>
      }
    >
      <KvBox
        rows={[
          [
            t("request"),
            <span key="r">
              <Latin>{row.number}</Latin> · {row.asked_by}
            </span>,
          ],
          [t("copy"), row.pages !== null ? t("copyValue", { n: row.pages }) : "–"],
          [
            t("reviewedBy"),
            !row.steps ? (
              <span key="v" className="text-muted-foreground">
                {ta("notAvailable")}
              </span>
            ) : review ? (
              <span key="v" className="text-success">
                {review.by ? `${b({ en: review.by.name_en, ar: review.by.name_ar })} · ` : ""}
                {dates.dayMonth(new Date(review.at))}
              </span>
            ) : (
              <span key="v" className="text-warning-soft-foreground">
                {t("notReviewed")}
              </span>
            ),
          ],
        ]}
      />
      {(!allowed || refused) && (
        <Strip tone="warning" icon="warning-2">
          {row.logged_by_me || refused === "self" ? t("notAllowedSelf") : row.status !== "ready" || refused === "state" ? t("notReady") : refused === "fields" ? t("refusedFields") : t("notAllowed")}
        </Strip>
      )}
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-via`} className="text-xs font-medium text-foreground">
          {t("sendBy")}
          <span aria-hidden className="text-destructive">
            *
          </span>
        </span>
        <Segmented value={via} onValueChange={setVia} aria-labelledby={`${id}-via`} options={VIAS.map((v) => ({ value: v, label: t(`via.${v}`) }))} />
      </div>
      {via === "printed" ? (
        <Field label={t("handedTo")} required error={tried && !toOk ? t("handedToError") : undefined}>
          <Input value={handedTo} onChange={(e) => setHandedTo(e.target.value)} maxLength={120} placeholder={t("handedToPlaceholder")} />
        </Field>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {via === "link" && (
            <Field label={t("expires")}>
              {(fp) => (
                <Select value={String(expires)} onValueChange={(v) => setExpires(Number(v))}>
                  <SelectTrigger {...fp} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPIRES.map((d) => (
                      <SelectItem key={d} value={String(d)}>
                        {t("after", { n: d })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label={t("sendTo")} required error={tried && !toOk ? t(via === "email" ? "emailError" : "sendToError") : undefined} className={via === "email" ? "sm:col-span-2" : undefined}>
            <Input dir="ltr" value={sendTo} onChange={(e) => setSendTo(e.target.value)} maxLength={190} startIcon={<Icon name="sms" size={20} className="text-muted-foreground" />} />
          </Field>
        </div>
      )}
      {via === "link" && (
        <label htmlFor={`${id}-pw`} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox id={`${id}-pw`} checked={passwordSms} onCheckedChange={(v) => setPasswordSms(v === true)} />
          {t("passwordSms")}
        </label>
      )}
      {via !== "printed" && (
        <Strip tone="warning" icon="info-circle">
          {ta("thirdParty")}
        </Strip>
      )}
      <Strip tone="info" icon="info-circle">
        {t(via === "printed" ? "infoPrinted" : "info")}
      </Strip>
    </ResponsiveDialog>
  )
}

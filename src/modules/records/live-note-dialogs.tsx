"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, createVisitNote, searchNotePatients, type ApiNoteKind, type ApiNoteRow, type ApiRequestPatient } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Latin, useB } from "./parts"

/*
 * New visit note on the API (REC-06). The same dialog as the sample one in note-dialogs.tsx: Patient (required) and the kind of visit.
 * The patient comes from the server as the user types. Create starts a draft on the patient's open visit of today, or on a walk-in visit
 * the server opens (D122). The note page (REC-07) is not built, so after saving the user stays on the list, which shows the new draft.
 */

/** A home visit is written on the page of its ambulance (HOM-03), so it cannot be started here. */
type StartKind = Exclude<ApiNoteKind, "home_visit">
const KINDS: { value: StartKind; key: "followUp" | "newPatient" | "echo" }[] = [
  { value: "follow_up", key: "followUp" },
  { value: "new_patient", key: "newPatient" },
  { value: "echo_review", key: "echo" },
]
const SEARCH_WAIT_MS = 150
const SEARCH_MIN = 2

/** The patient combobox: the server looks the patients up (name or file number) as the user types; nothing else about them is read. */
function PatientPicker({ value, onChange, invalid, id }: { value: ApiRequestPatient | null; onChange: (p: ApiRequestPatient) => void; invalid?: boolean; id?: string }) {
  const t = useTranslations("records.newNote")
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
      searchNotePatients(term, ctl.signal)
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

/** New visit note (Visit notes header): Patient (required), Visit (kind), Start the note. `onCreated` gets the draft row. */
export function LiveNewNoteDialog({ onOpenChange, onCreated }: { onOpenChange: (open: boolean) => void; onCreated: (row: ApiNoteRow) => void }) {
  const t = useTranslations("records.newNote")
  const b = useB()
  const [patient, setPatient] = React.useState<ApiRequestPatient | null>(null)
  const [kind, setKind] = React.useState<StartKind>("follow_up")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState(false)
  const id = React.useId()

  const create = async () => {
    setTried(true)
    setRefused(false)
    if (!patient || busy) return
    setBusy(true)
    try {
      const res = await createVisitNote({ patient_id: patient.id, kind })
      const who = b({ en: patient.name_en, ar: patient.name_ar })
      onOpenChange(false)
      onCreated(res.data)
      toast.success(t("toast"), { description: t(res.meta.walk_in ? "toastWalkIn" : "toastText", { name: who }) })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 401) return
      // The server refuses a user who is not a doctor with a clinic in this branch (and an archived file): the message sits under the patient field.
      if (e instanceof ApiError && (e.status === 403 || (e.status === 422 && e.fieldErrors?.patient_id))) return setRefused(true)
      toast.error(t("saveFailed"), { description: t("saveFailedText"), retry: () => void create() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={t("title")}
      description={t("text")}
      icon="note-2"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void create()} disabled={busy}>
          {t("create")}
        </Button>
      }
    >
      <Field label={t("patient")} required error={tried && !patient ? t("patientError") : refused ? t("notAllowed") : undefined}>
        {(fp) => <PatientPicker {...fp} value={patient} onChange={setPatient} invalid={(tried && !patient) || refused} />}
      </Field>
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-k`} className="text-xs font-medium text-foreground">
          {t("kind")}
        </span>
        <Segmented value={kind} onValueChange={setKind} aria-labelledby={`${id}-k`} options={KINDS.map((k) => ({ value: k.value, label: t(`kinds.${k.key}`) }))} />
      </div>
    </ResponsiveDialog>
  )
}

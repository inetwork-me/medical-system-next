"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { API_DURATIONS, API_FREQUENCIES, ApiError, prescribeMedicine, searchMedicines, type ApiFrequency, type ApiMedication, type ApiMedicine } from "@/lib/api"
import { toast } from "@/components/ds/toast"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { pickName } from "./file-source"

/**
 * The Prescribe dialog on the real session (PAT-07): the same fields as the sample dialog. The medicine list is the server's search
 * of the catalogue (as you type); the allergy check runs on the server when Add to prescription is pressed, and a clash shows
 * the allergy error and saves nothing. Duration, refills and instructions are saved with the prescription (D10).
 */
const freqKey = (f: ApiFrequency) => (f === "as_needed" ? "asNeeded" : f)

export function PrescribeDialog({
  patientId,
  name,
  age,
  weight,
  allergies,
  onClose,
  onAdded,
}: {
  patientId: string
  name: string
  age: number | null
  weight: number | null
  allergies: string[]
  onClose: () => void
  onAdded: (m: ApiMedication) => void
}) {
  const t = useTranslations("patients.ov.rx")
  const tp = useTranslations("patients.page")
  const cancel = useTranslations("patients.ov")("cancel")
  const locale = useLocale()
  const [found, setFound] = React.useState<ApiMedicine[]>([])
  const [picked, setPicked] = React.useState<ApiMedicine | null>(null)
  const [query, setQuery] = React.useState("")
  const [dose, setDose] = React.useState("")
  const [freq, setFreq] = React.useState<ApiFrequency>("once")
  const [days, setDays] = React.useState("30")
  const [refills, setRefills] = React.useState("0")
  const [notes, setNotes] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [clash, setClash] = React.useState<string | null>(null)
  const [searchFailed, setSearchFailed] = React.useState(false)

  // The catalogue answers as the user types (a short pause first); the list starts with the first medicines.
  React.useEffect(() => {
    const ctl = new AbortController()
    const id = window.setTimeout(
      () => {
        searchMedicines(query, ctl.signal).then(
          (res) => {
            setFound(res.data)
            setSearchFailed(false)
          },
          (e) => {
            if (!(e instanceof DOMException && e.name === "AbortError")) setSearchFailed(true)
          },
        )
      },
      query ? 120 : 0,
    )
    return () => {
      window.clearTimeout(id)
      ctl.abort()
    }
  }, [query])

  const label = (m: ApiMedicine) => pickName(locale, m.name_en, m.name_ar)
  const options = React.useMemo(() => {
    const list = picked && !found.some((m) => m.id === picked.id) ? [picked, ...found] : found
    return list.map((m) => ({ value: String(m.id), label: label(m) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, picked, locale])

  const list = new Intl.ListFormat(locale, { type: "conjunction" }).format(allergies)
  const first = name.split(" ")[0]

  const confirm = async () => {
    setTried(true)
    setClash(null)
    if (!picked || !dose.trim() || busy) return
    setBusy(true)
    try {
      const res = await prescribeMedicine(patientId, {
        medicine_id: picked.id,
        dose: dose.trim(),
        frequency: freq,
        days: Number(days),
        refills: Number(refills),
        instructions: notes.trim() || null,
      })
      onAdded(res.data)
      onClose()
      toast.success(t("done"), { description: t("doneText", { med: label(picked), dose: `${dose.trim()} · ${t(`freq.${freqKey(freq)}`)}` }) })
    } catch (e) {
      if (e instanceof ApiError && e.code === "allergy_clash") setClash(e.allergy ?? "")
      else toast.error(t("failed"), { description: t("failedText"), retry: () => void confirm() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      icon="note-2"
      width="sm:max-w-140"
      title={t("title")}
      description={t("meta", { name, age: age === null ? "—" : tp("years", { n: age }), weight: weight ? tp("medical.kg", { v: weight }) : "—" })}
      secondary={
        <Button variant="outline" onClick={onClose}>
          {cancel}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={busy}>
          <Icon name="tick-circle" size={20} />
          {t("confirm")}
        </Button>
      }
    >
      {allergies.length > 0 && (
        <p className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          {t("allergies", { list })}
        </p>
      )}
      <Field
        label={t("medication")}
        required
        error={clash !== null ? t("allergyHit", { name: first, allergy: clash }) : tried && !picked ? t("required") : searchFailed ? t("searchFailed") : undefined}
      >
        {(c) => (
          <Combobox
            {...c}
            value={picked ? String(picked.id) : ""}
            onChange={(v) => {
              setPicked(found.find((m) => String(m.id) === v) ?? picked)
              setClash(null)
            }}
            onSearch={setQuery}
            options={options}
            placeholder={t("search")}
            searchPlaceholder={t("search")}
            emptyText={t("empty")}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("dose")} required error={tried && !dose.trim() ? t("required") : undefined}>
          <Input value={dose} maxLength={80} onChange={(e) => setDose(e.target.value)} placeholder={locale === "ar" ? "حبة وحدة" : "1 tablet"} />
        </Field>
        <Field label={t("frequency")} required>
          {(c) => (
            <Select value={freq} onValueChange={(v) => setFreq(v as ApiFrequency)}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {API_FREQUENCIES.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`freq.${freqKey(k)}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("duration")}>
          {(c) => (
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {API_DURATIONS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {t("days", { n })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("refills")}>
          {(c) => (
            <Select value={refills} onValueChange={setRefills}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["0", "1", "2", "3"].map((n) => (
                  <SelectItem key={n} value={n}>
                    {n === "0" ? t("none") : n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("instructions")}>
        <Textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder={t("instructionsPlaceholder")} className="min-h-16" />
      </Field>
    </ResponsiveDialog>
  )
}

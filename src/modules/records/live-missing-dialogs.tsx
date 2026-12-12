"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, getNationalities, savePatientIds, type ApiMissingRow, type ApiNationality, type ApiSavedIds } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { KvBox, Latin, Strip } from "./parts"
import { idNumberProblem, idTypeConflict } from "./visit-rules"
import { ID_TYPES, ID_TYPES_ADD, type IdType } from "./visits-data"

/* The two overlays of Visits with missing data on the API: Add nationality and Add ID number. The screens, texts and rules are the
 * mock dialogs' (nationality-dialog.tsx); a save is PATCH /api/patients/{id}/ids with the file's version, the Yakeen box is shown
 * switched off (no call is made) and the clinic and visit count come from the row. */

/** The answer of a save, with the nationality that was saved. */
export type SavedIds = ApiSavedIds["data"] & { nationality: string }

/** The nationality list, loaded once for the whole session and shared by the table and both dialogs. */
let cache: Promise<ApiNationality[]> | null = null
export function useNationalities() {
  const [list, setList] = React.useState<ApiNationality[] | null>(null)
  React.useEffect(() => {
    let live = true
    cache ??= getNationalities().then((r) => r.data)
    cache.then((l) => live && setList(l)).catch(() => {
      cache = null
    })
    return () => {
      live = false
    }
  }, [])
  return list
}

/** The name of a nationality key in the page's language (the key itself until the list is in). */
export function useNationalityName(list: ApiNationality[] | null) {
  const locale = useLocale()
  return (key: string | null) => {
    if (!key) return "—"
    const found = list?.find((n) => n.key === key)
    return found ? (locale === "ar" ? found.name_ar : found.name_en) : key
  }
}

const asIdType = (v: string | null): IdType | "" => ([...ID_TYPES_ADD, ...ID_TYPES] as string[]).includes(v ?? "") ? (v as IdType) : ""

type Props = {
  row: ApiMissingRow
  period: string
  today: string
  onOpenChange: (open: boolean) => void
  /** The save went through: the list reloads and the page shows what was saved. */
  onSaved: (saved: SavedIds, row: ApiMissingRow) => void
  /** The file changed under the person (409): the list reloads. */
  onStale: () => void
}

/** What a failed save says: the stale file, a number another patient holds, or a plain failure. Returns the text for the number field. */
function useSaveFailure(onStale: () => void, close: () => void) {
  const t = useTranslations("records.missingView.live")
  return (e: unknown, retry: () => void): string | undefined => {
    if (e instanceof ApiError && e.code === "stale_file") {
      toast.warning(t("staleFile"), { description: t("staleFileText") })
      close()
      onStale()
      return undefined
    }
    if (e instanceof ApiError && (e.reason === "id_taken" || e.fieldErrors?.id_number)) return t("idTaken")
    toast.error(t("saveFailed"), { description: t("saveFailedText"), retry })
    return undefined
  }
}

const clinicOf = (row: ApiMissingRow, locale: string) => (row.clinic ? (locale === "ar" ? row.clinic.name_ar : row.clinic.name_en) : "")
const nameOf = (row: ApiMissingRow, locale: string) => (locale === "ar" ? row.patient.name_ar : row.patient.name_en)

/** Add nationality: nationality, ID type, ID number; saves every visit of the patient in the period at once. */
export function LiveAddNationalityDialog({ row, period, onOpenChange, onSaved, onStale }: Props) {
  const t = useTranslations("records.addNationality")
  const tid = useTranslations("records.visits.id")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const nationalities = useNationalities()
  const p = row.patient
  const [nationality, setNationality] = React.useState(p.nationality ?? "")
  const [idType, setIdType] = React.useState<IdType | "">(asIdType(p.id_type))
  const [idNumber, setIdNumber] = React.useState(p.id_number ?? "")
  const [tried, setTried] = React.useState(false)
  const [taken, setTaken] = React.useState<string | undefined>()
  const [busy, setBusy] = React.useState(false)
  const failed = useSaveFailure(onStale, () => onOpenChange(false))
  const month = dates.monthName(`${period}-01`)
  const name = nameOf(row, locale)
  const onFile = !!p.id_number && idNumber === p.id_number && idType === p.id_type
  const conflict = nationality && idType ? idTypeConflict(nationality.toUpperCase(), idType) : null
  const format = idType && idNumber.trim() ? idNumberProblem(idType, idNumber) : null
  const errors = {
    nationality: !nationality ? t("errors.nationality") : undefined,
    idType: !idType ? t("errors.idType") : conflict ? t(`errors.${conflict}`) : undefined,
    idNumber: !idNumber.trim() ? t("errors.idNumber") : format ? t(`errors.format.${idType || "national"}`) : taken,
  }
  const invalid = Object.values(errors).some(Boolean)
  const he = p.gender === "female" ? "f" : "m"

  const save = async () => {
    setTried(true)
    if (invalid || busy || !idType) return
    setBusy(true)
    try {
      const res = await savePatientIds(p.id, { nationality, id_type: idType, id_number: idNumber.trim(), version: p.version, yakeen: false, period })
      onOpenChange(false)
      toast.success(t("toast"), { description: t("toastText", { n: res.data.visits_filled, left: res.data.left.nationality }) })
      onSaved({ ...res.data, nationality }, row)
    } catch (e) {
      setTaken(failed(e, () => void save()))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={
        <>
          {name} · <Latin>{p.mrn}</Latin>
        </>
      }
      icon="global"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={busy}>
          {busy ? t("checking") : t("save")}
        </Button>
      }
    >
      {tried && invalid && (
        <Strip tone="destructive" icon="info-circle">
          {t("fixStrip")}
        </Strip>
      )}
      <KvBox
        rows={[
          [
            t("patient"),
            <>
              {name} · <Latin>{p.mrn}</Latin>
            </>,
          ],
          [t("visits"), row.clinic ? t("visitsValue", { n: row.visits, month, clinic: clinicOf(row, locale).toLocaleLowerCase(locale === "ar" ? "ar" : "en") }) : t("visitsNone", { month })],
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("nationality")} required error={tried ? errors.nationality : undefined}>
          {(fp) => (
            <Select value={nationality} onValueChange={setNationality}>
              <SelectTrigger id={fp.id} aria-describedby={fp["aria-describedby"]} aria-invalid={fp["aria-invalid"]} className="w-full">
                <SelectValue placeholder={t("nationalityPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {(nationalities ?? []).map((n) => (
                  <SelectItem key={n.key} value={n.key}>
                    {locale === "ar" ? n.name_ar : n.name_en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("idType")} required error={tried ? errors.idType : undefined}>
          {(fp) => (
            <Select
              value={idType}
              onValueChange={(v) => {
                setIdType(v as IdType)
                setTaken(undefined)
              }}
            >
              <SelectTrigger id={fp.id} aria-describedby={fp["aria-describedby"]} aria-invalid={fp["aria-invalid"]} className="w-full">
                <SelectValue placeholder={t("idTypePlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {ID_TYPES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {tid(`type.${x}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={idType ? t(`number.${idType}`) : t("number.any")} required helper={onFile ? t("onFile") : undefined} error={tried ? errors.idNumber : undefined}>
        {(fp) => (
          <Input
            {...fp}
            value={idNumber}
            onChange={(e) => {
              setIdNumber(idType === "passport" ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 9) : e.target.value.replace(/\D/g, "").slice(0, 15))
              setTaken(undefined)
            }}
            inputMode={idType === "passport" ? "text" : "numeric"}
            autoComplete="off"
            dir="ltr"
          />
        )}
      </Field>
      <YakeenOff label={t("yakeen")} off={ta("thirdParty")} />
      <Strip tone="info" icon="info-circle">
        {row.visits ? t(`fills.${he}`, { n: row.visits, month }) : t("fillsNone")}
      </Strip>
    </ResponsiveDialog>
  )
}

/** "Check it with Yakeen when I save": shown, switched off, and says why (no call to Yakeen is made). */
function YakeenOff({ label, off }: { label: string; off: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <Checkbox checked={false} disabled />
      <span>{label}</span>
      <span className="text-xs">· {off}</span>
    </label>
  )
}

/** Add ID number: ID type and number for a patient whose nationality is on file. */
export function LiveAddIdDialog({ row, period, today, onOpenChange, onSaved, onStale }: Props) {
  const t = useTranslations("records.addId")
  const tn = useTranslations("records.addNationality")
  const tid = useTranslations("records.visits.id")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const mobile = useIsMobile()
  const nationalities = useNationalities()
  const nationalityName = useNationalityName(nationalities)
  const p = row.patient
  const saudi = p.nationality === "sa"
  const [idType, setIdType] = React.useState<IdType>(asIdType(p.id_type) || (saudi ? "national" : "iqama"))
  const [idNumber, setIdNumber] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [taken, setTaken] = React.useState<string | undefined>()
  const [busy, setBusy] = React.useState(false)
  const failed = useSaveFailure(onStale, () => onOpenChange(false))
  const types = mobile ? ID_TYPES_ADD.filter((x) => x !== "border") : ID_TYPES_ADD
  const month = dates.monthName(`${period}-01`)
  const name = nameOf(row, locale)
  const clinic = clinicOf(row, locale).toLocaleLowerCase(locale === "ar" ? "ar" : "en")
  const onlyToday = row.visits === 1 && row.last_day === today
  const conflict = p.nationality ? idTypeConflict(p.nationality.toUpperCase(), idType) : null
  const format = idNumber.trim() ? idNumberProblem(idType, idNumber) : null
  const error = !idNumber.trim() ? tn("errors.idNumber") : format ? t(`format.${idType}`) : conflict ? tn(`errors.${conflict}`) : taken
  const he = p.gender === "female" ? "f" : "m"

  const save = async () => {
    setTried(true)
    if (error || busy || !p.nationality) return
    setBusy(true)
    try {
      const res = await savePatientIds(p.id, { nationality: p.nationality, id_type: idType, id_number: idNumber.trim(), version: p.version, yakeen: false, period })
      onOpenChange(false)
      const n = res.data.visits_filled
      toast.success(t("toast"), { description: onlyToday ? t(`filledToday.${he}`) : t(`filled.${he}`, { n, month }) })
      onSaved({ ...res.data, nationality: p.nationality }, row)
    } catch (e) {
      setTaken(failed(e, () => void save()))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={
        <>
          {name} · <Latin>{p.mrn}</Latin>
        </>
      }
      icon="personalcard"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {tn("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={busy}>
          {busy ? tn("checking") : tn("save")}
        </Button>
      }
    >
      {tried && error && (
        <Strip tone="destructive" icon="info-circle">
          {tn("fixStrip")}
        </Strip>
      )}
      <KvBox
        rows={[
          [
            tn("patient"),
            <>
              {name} · <Latin>{p.mrn}</Latin>
            </>,
          ],
          [tn("nationality"), nationalityName(p.nationality)],
          [tn("visits"), onlyToday ? t("visitsToday", { clinic }) : row.clinic ? tn("visitsValue", { n: row.visits, month, clinic }) : tn("visitsNone", { month })],
        ]}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-foreground">
          {tn("idType")}
          <span aria-hidden className="text-destructive">
            *
          </span>
        </span>
        <Segmented
          value={idType}
          onValueChange={(v) => {
            setIdType(v)
            setTaken(undefined)
          }}
          aria-label={tn("idType")}
          options={types.map((x) => ({ value: x, label: tid(`type.${x}`) }))}
        />
      </div>
      <Field label={tn(`number.${idType}`)} required helper={t(`hint.${idType}`)} error={tried ? error : undefined}>
        {(fp) => (
          <Input
            {...fp}
            value={idNumber}
            onChange={(e) => {
              setIdNumber(idType === "passport" ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 9) : e.target.value.replace(/\D/g, "").slice(0, 10))
              setTaken(undefined)
            }}
            inputMode={idType === "passport" ? "text" : "numeric"}
            autoComplete="off"
            dir="ltr"
          />
        )}
      </Field>
      <YakeenOff label={tn("yakeen")} off={ta("thirdParty")} />
      <Strip tone="info" icon="info-circle">
        {t("note")}
      </Strip>
    </ResponsiveDialog>
  )
}

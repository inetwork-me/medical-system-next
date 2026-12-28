"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, discardSupportFile, uploadSupportFile, type ApiSupportFile } from "@/lib/api"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { patientGuess } from "./patient-guess"

/** What a new request (HLP-09) and a reply (HLP-10) share to keep patient data out (D463): the check of the text, the tick and the look at the picture. */

export const SUPPORT_ACCEPT = "image/png,image/jpeg,application/pdf"
const MAX_BYTES = 10 * 1024 * 1024

export function Check({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}

/** A text that looks like it holds an ID, a phone number or an email stops until it is changed, or the person says it is not a patient's. */
export function useNotPatient(text: string) {
  const [cleared, setCleared] = React.useState("")
  const found = React.useMemo(() => patientGuess(text), [text])
  return { found: found !== "", confirmed: found !== "" && cleared === found, blocks: found !== "" && cleared !== found, confirm: (yes: boolean) => setCleared(yes ? found : "") }
}

export function NotPatientCheck({ guess }: { guess: ReturnType<typeof useNotPatient> }) {
  const t = useTranslations("help.new")
  if (!guess.found) return null
  return (
    <Check checked={guess.confirmed} onChange={guess.confirm}>
      {t("notPatient")}
    </Check>
  )
}

type Picked = { file: ApiSupportFile; preview: string | null }

/** One file: uploaded when picked, then a picture is shown large and must be confirmed before it counts. */
export function useSupportFile() {
  const t = useTranslations("help.new")
  const tl = useTranslations("help.load")
  const [picked, setPicked] = React.useState<Picked | null>(null)
  const [checking, setChecking] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [sent, setSent] = React.useState(0)
  const [error, setError] = React.useState<string | null>(null)
  const preview = picked?.preview ?? null
  React.useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  const drop = (old: Picked | null) => {
    // One that cannot be deleted now is deleted by the server after a day.
    if (old) discardSupportFile(old.file.id).catch(() => undefined)
  }
  const pick = async (file: File | undefined) => {
    if (!file || busy) return
    if (!SUPPORT_ACCEPT.split(",").includes(file.type) || file.size > MAX_BYTES) return setError(t("fileRule"))
    setError(null)
    setBusy(true)
    setSent(0)
    try {
      const saved = (await uploadSupportFile(file, setSent)).data
      drop(picked)
      const picture = file.type.startsWith("image/")
      setPicked({ file: saved, preview: picture ? URL.createObjectURL(file) : null })
      setChecking(picture)
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) setError(t(e.reason === "file_unreadable" ? "fileUnreadable" : "fileRule"))
      else toast.error(t("fileFailed"), { description: tl("errorText"), retry: () => void pick(file) })
    } finally {
      setBusy(false)
    }
  }
  return {
    file: picked?.file ?? null,
    preview,
    checking,
    busy,
    /** Percent of the file that has gone. */
    sent,
    error,
    pick,
    look: () => setChecking(true),
    confirm: () => setChecking(false),
    remove: () => {
      drop(picked)
      setPicked(null)
      setChecking(false)
      setError(null)
    },
    /** After sending: the file belongs to the request now. */
    clear: () => {
      setPicked(null)
      setChecking(false)
      setError(null)
    },
    /** The server no longer has it. */
    gone: () => {
      setPicked(null)
      setChecking(false)
      setError(t("fileGone"))
    },
  }
}

/** The picture, large, with the question of D463. Closing it without an answer takes the picture away again. */
export function PictureCheckDialog({ upload }: { upload: ReturnType<typeof useSupportFile> }) {
  const t = useTranslations("help.new")
  if (!upload.checking || !upload.preview) return null
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && upload.remove()}
      title={t("checkPicture")}
      width="sm:max-w-3xl"
      primary={<Button onClick={upload.confirm}>{t("pictureOk")}</Button>}
      secondary={
        <Button variant="outline" onClick={upload.remove}>
          {t("removeFile")}
        </Button>
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, nothing to optimise */}
      <img src={upload.preview} alt={upload.file?.name ?? ""} className="max-h-[60vh] w-full rounded-lg border object-contain" />
    </ResponsiveDialog>
  )
}

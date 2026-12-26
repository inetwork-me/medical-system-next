"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"

const TYPES = ["pdf", "jpg", "jpeg", "png"]
const MAX_BYTES = 10 * 1024 * 1024

const problemOf = (file: File) => (!TYPES.includes(file.name.split(".").pop()?.toLowerCase() ?? "") ? "badType" : file.size > MAX_BYTES ? "tooBig" : null)

/** A real file for a voucher or a bank slip, drawn like the design's file field: PDF, JPG or PNG up to 10 MB. The server checks it again. */
export function FilePick({ label, empty, value, onChange, error }: { label: string; /** What the field says without a file. */ empty: string; value: File | null; onChange: (file: File) => void; error?: string }) {
  const t = useTranslations("treasuryCash.file")
  const ref = React.useRef<HTMLInputElement>(null)
  const [problem, setProblem] = React.useState<"badType" | "tooBig" | null>(null)
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const wrong = problemOf(file)
    setProblem(wrong)
    if (!wrong) onChange(file)
  }
  return (
    <Field label={label} error={problem ? t(problem) : error}>
      {(c) => (
        <>
          <button
            type="button"
            id={c.id}
            aria-describedby={c["aria-describedby"]}
            onClick={() => ref.current?.click()}
            className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 text-start text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Icon name="attach-circle" size={16} className="shrink-0 text-muted-foreground" />
            <span className={cn("min-w-0 flex-1 truncate", value ? "text-foreground" : "text-muted-foreground")}>{value ? <bdi>{value.name}</bdi> : empty}</span>
            <Icon name="arrow-down" size={16} className="shrink-0 text-muted-foreground" />
          </button>
          <input ref={ref} type="file" accept={TYPES.map((x) => `.${x}`).join(",")} hidden onChange={pick} />
        </>
      )}
    </Field>
  )
}

/** The name of a kept file; pressing it downloads the file. */
export function FileLink({ name, load }: { name: string; load: () => Promise<Blob> }) {
  const t = useTranslations("treasuryCash.file")
  const [busy, setBusy] = React.useState(false)
  const open = () => {
    if (busy) return
    setBusy(true)
    load().then(
      (file) => {
        setBusy(false)
        saveBlob(file, name)
      },
      () => {
        setBusy(false)
        toast.error(t("openFailed"), { retry: open })
      }
    )
  }
  return (
    <button type="button" onClick={open} aria-busy={busy} className="max-w-full cursor-pointer truncate rounded-sm text-start underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <bdi>{name}</bdi>
    </button>
  )
}

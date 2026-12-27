"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { searchCounterPatients, type ApiCounterPatientHit } from "@/lib/api"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon, type IconName } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday } from "@/modules/labs/worklist-source"
import { usePharmacyText } from "./parts"

const WAIT = 200
type Pick = { patient: number } | { prescription: number } | null

/** Change (D320): a walk-in customer first, then the patients and open prescriptions of a search by name, file number, mobile or prescription code. */
export function CounterPatientMenu({ disabled, onPick }: { disabled: boolean; onPick: (p: Pick) => void }) {
  const t = useTranslations("pharmacy.counter")
  const ta = useTranslations("pharmacy.actions")
  const mobile = useIsMobile()
  const [open, setOpen] = React.useState(false)
  const pick = (p: Pick) => {
    setOpen(false)
    onPick(p)
  }
  const button = (
    <Button variant="outline" size="sm" disabled={disabled} onClick={mobile ? () => setOpen(true) : undefined}>
      {ta("change")}
    </Button>
  )
  if (mobile)
    return (
      <>
        {button}
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>{t("pickPatient")}</DrawerTitle>
            </DrawerHeader>
            <Choices onPick={pick} />
          </DrawerContent>
        </Drawer>
      </>
    )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-2 p-2" aria-label={t("pickPatient")}>
        <Choices onPick={pick} />
      </PopoverContent>
    </Popover>
  )
}

function Choices({ onPick }: { onPick: (p: Pick) => void }) {
  const t = useTranslations("pharmacy.counter")
  const tc = useTranslations("pharmacy.counter.live")
  const { ar, day } = usePharmacyText()
  const [q, setQ] = React.useState("")
  const [found, setFound] = React.useState<{ q: string; data: ApiCounterPatientHit[] } | null>(null)
  const [failed, setFailed] = React.useState("")
  const query = q.trim()
  const asks = Array.from(query).length >= 2

  React.useEffect(() => {
    if (!asks) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      searchCounterPatients(query, c.signal).then(
        (res) => {
          if (c.signal.aborted) return
          setFound({ q: query, data: res.data })
          setFailed("")
        },
        () => {
          if (!c.signal.aborted) setFailed(query)
        }
      )
    }, WAIT)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [asks, query])

  const item = (key: string, icon: IconName, label: React.ReactNode, note: React.ReactNode, choice: Pick, inset = false) => (
    <li key={key}>
      <button type="button" onClick={() => onPick(choice)} className={`flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md py-1.5 pe-2 text-start text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent ${inset ? "ps-8" : "ps-2"}`}>
        <Icon name={icon} size={16} className="shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col">
          <bdi>{label}</bdi>
          {note && <span className="text-xs text-muted-foreground">{note}</span>}
        </span>
      </button>
    </li>
  )
  const text = (s: string) => <li className="px-2 py-2 text-sm text-muted-foreground">{s}</li>
  return (
    <>
      <Input autoFocus autoComplete="off" maxLength={100} aria-label={t("findPatient")} placeholder={t("findPatient")} value={q} onChange={(e) => setQ(e.target.value)} startIcon={<Icon name="search-normal-1" size={16} />} />
      <ul className="flex max-h-72 flex-col overflow-y-auto" aria-busy={asks && found?.q !== query}>
        {item("walkin", "user-remove", t("walkin"), null, null)}
        {!asks ? null : failed === query && found?.q !== query ? (
          text(tc("patientSearchFailed"))
        ) : found?.q !== query ? (
          <li className="flex flex-col gap-2 px-2 py-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </li>
        ) : found.data.length === 0 ? (
          text(t("noPatient"))
        ) : (
          found.data.flatMap((p) => [
            item(`p${p.id}`, "user", `${ar ? p.name_ar || p.name_en : p.name_en || p.name_ar} · ${p.mrn}`, p.prescriptions.length ? null : t("noRx"), { patient: p.id }),
            ...p.prescriptions.map((r) => item(`r${r.id}`, "clipboard-text", r.code, day(riyadhToday(Date.parse(r.written_at))), { prescription: r.id }, true)),
          ])
        )}
      </ul>
    </>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CASHIERS, TREASURER, TREASURIES, shiftExpected, type PersonId, type TreasuryId } from "./data"
import { NOTES, NOTE_OVER, countedFrom, difference, needsNote, type NoteCount, type ShortfallDecision } from "./rules"
import { acceptHandover, handOver, openShift, openShiftOf, returnHandover, useShift, useShifts } from "./store"
import { Note, num, useTreasuryText } from "./parts"

type Open = { onOpenChange: (open: boolean) => void }
const W = "sm:max-w-140"

function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="font-normal">
        {children}
      </Label>
    </div>
  )
}

/** Read-only value in a muted box (Float from, Counted with, Expected cash…). */
function Shown({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="flex min-h-9 items-center rounded-md bg-muted px-3 py-2 text-sm text-foreground">{children}</span>
    </div>
  )
}

const money = (s: string) => {
  const n = Number(s.replace(/,/g, ""))
  return Number.isFinite(n) ? n : NaN
}

/* ------------------------------------------------------------------ Open a shift */

/**
 * Open a shift (Shifts › Open a shift): the treasury (a drawer with no open shift), opening float, cashier, float from the
 * main treasury, counted with both signing on the screen, print the float receipt. Toast "Shift SH-2612-032 opened".
 */
export function OpenShiftDialog({ onOpenChange, treasury: initial }: Open & { treasury?: TreasuryId }) {
  const t = useTranslations("treasury.dlg.open")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const { b, name, money: m, treasuryFull } = useTreasuryText()
  const shifts = useShifts()
  const free = TREASURIES.filter((x) => x.type === "counter" && !openShiftOf(shifts, x.id)).map((x) => x.id)
  const [tre, setTre] = React.useState<TreasuryId | undefined>(initial && free.includes(initial) ? initial : free[0])
  const busy = new Set(TREASURIES.map((x) => openShiftOf(shifts, x.id)?.cashier).filter(Boolean))
  const cashiers = CASHIERS.filter((c) => !busy.has(c))
  const [cashier, setCashier] = React.useState<PersonId | undefined>(cashiers[0])
  const [float, setFloat] = React.useState(tre === "pharmacy" ? "300" : "500")
  const [print, setPrint] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const value = money(float)
  const errFloat = !(value > 0) ? t("errFloat") : undefined
  const save = () => {
    setTried(true)
    if (errFloat || !tre || !cashier) return
    const no = openShift({ treasury: tre, cashier, float: value })
    toast.success(tt("opened", { no }), { description: tt("openedSub", { name: name(cashier), amount: m(value, { whole: true }) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={tre ? treasuryFull(tre) : undefined}
      icon="clock"
      width={W}
      primary={
        <Button data-flow="tr-os-save" onClick={save} disabled={!tre}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      {!tre ? (
        <Note>{t("noFree")}</Note>
      ) : (
        <>
          {free.length > 1 && (
            <Field label={t("treasury")}>
              {(c) => (
                <Select value={tre} onValueChange={(v) => (setTre(v as TreasuryId), setFloat(v === "pharmacy" ? "300" : "500"))}>
                  <SelectTrigger {...c} data-flow="tr-os-treasury" className="w-full">
                    <SelectValue>{b(TREASURIES.find((x) => x.id === tre)!.name)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {free.map((id) => (
                      <SelectItem key={id} value={id}>
                        {b(TREASURIES.find((x) => x.id === id)!.name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("float")} required error={tried ? errFloat : undefined}>
              <Input data-flow="tr-os-float" inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value)} startIcon={<span className="text-xs text-muted-foreground">{b({ en: "SAR", ar: "ر.س" })}</span>} />
            </Field>
            <Field label={t("cashier")}>
              {(c) => (
                <Select value={cashier} onValueChange={(v) => setCashier(v as PersonId)}>
                  <SelectTrigger {...c} data-flow="tr-os-cashier" className="w-full">
                    <SelectValue>{cashier ? name(cashier) : "—"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {cashiers.map((id) => (
                      <SelectItem key={id} value={id}>
                        {name(id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <div data-flow="tr-os-witness" className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
              <Shown label={t("from")}>{t("fromValue", { name: name(TREASURER) })}</Shown>
              <Shown label={t("countedWith")}>{t("countedWithValue")}</Shown>
            </div>
          </div>
          <div data-flow="tr-os-print">
            <CheckRow checked={print} onChange={setPrint}>
              {t("print")}
            </CheckRow>
          </div>
          {tried && errFloat && <Note tone="destructive">{errFloat}</Note>}
        </>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Count and hand over */

const LABEL_NOTE = (n: number) => (n === 1 ? "coins" : "notes")

/**
 * Count and hand over (a cashier's open shift): expected cash, mada and cards against the terminals, the drawer counted
 * note by note (the counted cash is their sum), the short / over strip and the note a difference over SAR 100 needs.
 * Toast "Shift handed over · Abdullah will review it".
 */
export function HandOverDialog({ onOpenChange, shiftId }: Open & { shiftId: string }) {
  const t = useTranslations("treasury.dlg.hand")
  const th = useTranslations("treasury.handover")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const { money: m, name, first, treasury } = useTreasuryText()
  const sh = useShift(shiftId)
  const [counts, setCounts] = React.useState<Record<number, string>>({})
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  if (!sh) return null
  const expected = shiftExpected(sh)
  const byNote: NoteCount[] = NOTES.map((n) => ({ note: n, count: Math.max(0, Math.floor(Number(counts[n] || 0)) || 0) }))
  const counted = countedFrom(byNote)
  const anyCount = Object.values(counts).some((v) => v.trim() !== "")
  const diff = difference(counted, expected)
  const errCount = !anyCount ? t("errCount") : undefined
  const errNote = anyCount && needsNote(diff) && !note.trim() ? t("errNote") : undefined
  const save = () => {
    setTried(true)
    if (errCount || errNote) return
    handOver(sh.id, byNote, note.trim() ? { en: note.trim(), ar: note.trim() } : undefined)
    toast.success(tt("handed"), { description: tt("handedSub", { name: first(TREASURER) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={`${treasury(sh.treasury)} · ${name(sh.cashier)}`}
      icon="empty-wallet-time"
      width={W}
      primary={
        <Button data-flow="tr-hd-save" onClick={save}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      <div data-flow="tr-hd-expected" className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("expected")}>
          <bdi>{m(expected, { whole: true })}</bdi>
        </Shown>
        <Shown label={t("cards")}>{t("cardsValue", { amount: m(sh.cards.amount, { whole: true }) })}</Shown>
      </div>
      <Field label={t("byNote")} required error={tried ? errCount : undefined}>
        {() => (
          <div data-flow="tr-hd-notes" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {NOTES.map((n) => (
              <label key={n} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  <bdi>{n === 1 ? th("coinsLabel") : m(n, { whole: true })}</bdi>
                  <span className="sr-only"> {th(LABEL_NOTE(n))}</span>
                </span>
                <Input inputMode="numeric" value={counts[n] ?? ""} onChange={(e) => setCounts((c) => ({ ...c, [n]: e.target.value.replace(/[^\d]/g, "") }))} className="h-7 w-14 px-2 text-center" aria-label={n === 1 ? th("coinsLabel") : m(n, { whole: true })} />
              </label>
            ))}
          </div>
        )}
      </Field>
      <div data-flow="tr-hd-counted">
        <Shown label={t("counted")}>
          <bdi className={cn(!anyCount && "text-muted-foreground")}>{anyCount ? m(counted, { whole: true }) : "—"}</bdi>
        </Shown>
      </div>
      {anyCount && diff !== 0 && (
        <Note tone={needsNote(diff) ? "warning" : "info"} icon="warning-2">
          {t(diff < 0 ? "short" : "over", { amount: num(Math.abs(diff)), n: NOTE_OVER })}
        </Note>
      )}
      <Field label={t("note")} required={anyCount && needsNote(diff)} error={tried ? errNote : undefined}>
        <Textarea data-flow="tr-hd-note" rows={2} placeholder={t("notePh")} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {tried && (errCount || errNote) && <Note tone="destructive">{errCount ?? errNote}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Accept handover */

/**
 * Accept handover: counted, difference, the cashier's note, what happens to a shortfall (charge to cashier · write off ·
 * look into it) and an optional note. The counted cash moves to the main treasury. Toast "Handover accepted".
 */
export function AcceptHandoverDialog({ onOpenChange, shiftId }: Open & { shiftId: string }) {
  const t = useTranslations("treasury.dlg.accept")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const { money: m, signed, b, first, treasury } = useTreasuryText()
  const sh = useShift(shiftId)
  const [decision, setDecision] = React.useState<ShortfallDecision | undefined>()
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  if (!sh || !sh.counted) return null
  const counted = countedFrom(sh.counted.byNote)
  const diff = difference(counted, shiftExpected(sh))
  const errDecision = diff !== 0 && !decision ? t("errDecision") : undefined
  const save = () => {
    setTried(true)
    if (errDecision) return
    const moved = acceptHandover(sh.id, diff !== 0 ? decision : undefined, note.trim() ? { en: note.trim(), ar: note.trim() } : undefined)
    toast.success(tt("accepted"), { description: tt("acceptedSub", { amount: m(moved ?? counted, { whole: true }) }) })
    onOpenChange(false)
  }
  const options: ShortfallDecision[] = ["charge", "writeOff", "lookInto"]
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{`${treasury(sh.treasury)} · ${signed(diff)}`}</bdi>}
      icon="tick-circle"
      width={W}
      primary={
        <Button data-flow="tr-ac-save" onClick={save}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      <div data-flow="tr-ac-counted" className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("counted")}>
          <bdi>{m(counted, { whole: true })}</bdi>
        </Shown>
        <Shown label={t("difference")}>
          <bdi className={cn(diff < 0 && "text-destructive", diff > 0 && "text-warning")}>{diff === 0 ? m(0, { whole: true }) : `${signed(diff)} · ${t(diff < 0 ? "short" : "over")}`}</bdi>
        </Shown>
      </div>
      {sh.note && (
        <Shown label={t("noteOf", { name: first(sh.cashier) })}>
          <bdi>{b(sh.note)}</bdi>
        </Shown>
      )}
      {diff !== 0 && (
        <Field label={t(diff < 0 ? "shortfall" : "overage")} required error={tried ? errDecision : undefined}>
          {(c) => (
            <div data-flow="tr-ac-decision" role="radiogroup" aria-describedby={c["aria-describedby"]} className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {options.map((o) => (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={decision === o}
                  onClick={() => setDecision(o)}
                  className={cn("h-8 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none sm:px-2 sm:text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50", decision === o && "bg-card font-medium text-foreground shadow-xs")}
                >
                  {t(o)}
                </button>
              ))}
            </div>
          )}
        </Field>
      )}
      <Field label={t("note")} labelEnd={<span className="text-xs text-muted-foreground">{t("optional")}</span>}>
        <Textarea data-flow="tr-ac-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {tried && errDecision && <Note tone="destructive">{errDecision}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Return to cashier */

/** Return to cashier: what to fix, and an SMS to the cashier. Toast "Returned to Faisal · He gets an SMS with your note". */
export function ReturnHandoverDialog({ onOpenChange, shiftId, recount }: Open & { shiftId: string; recount?: boolean }) {
  const t = useTranslations("treasury.dlg.ret")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const { name, first, fem, treasury } = useTreasuryText()
  const sh = useShift(shiftId)
  const [fix, setFix] = React.useState(recount ? t("recountFix") : "")
  const [sms, setSms] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  if (!sh) return null
  const errFix = !fix.trim() ? t("errFix") : undefined
  const save = () => {
    setTried(true)
    if (errFix) return
    returnHandover(sh.id, { en: fix.trim(), ar: fix.trim() })
    toast.success(tt("returned", { name: first(sh.cashier) }), { description: tt(sms ? "returnedSub" : "returnedNoSms", { g: fem(sh.cashier) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={`${treasury(sh.treasury)} · ${name(sh.cashier)}`}
      icon="arrow-swap-horizontal"
      width={W}
      primary={
        <Button data-flow="tr-rt-save" onClick={save}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      <Field label={t("fix")} required error={tried ? errFix : undefined}>
        <Textarea data-flow="tr-rt-fix" rows={3} placeholder={t("fixPh")} value={fix} onChange={(e) => setFix(e.target.value)} />
      </Field>
      <div data-flow="tr-rt-sms">
        <CheckRow checked={sms} onChange={setSms}>
          {t("sms", { name: first(sh.cashier) })}
        </CheckRow>
      </div>
      {tried && errFix && <Note tone="destructive">{errFix}</Note>}
    </ResponsiveDialog>
  )
}

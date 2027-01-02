"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getTreasuryOpenOptions, openTreasuryShift, type ApiTreasuryOpenedShift, type ApiTreasuryOpenOptions } from "@/lib/api"
import { readSignedIn } from "@/lib/permissions"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { halalasOf, useLiveText } from "./live-parts"
import { Note } from "./parts"

/** Read-only value in a muted box. */
function Shown({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="flex min-h-9 items-center rounded-md bg-muted px-3 py-2 text-sm text-foreground">{children}</span>
    </div>
  )
}

const floatOf = (halalas: number) => (halalas > 0 ? String(halalas / 100) : "")
type Problem = { field: "treasury" | "float" | "cashier"; text: string }

/**
 * Open a shift on the real API: the free counters, the people who have no open shift and the main treasury's treasurer come from the server. A refused or
 * failed save keeps the dialog and what was typed. "Both sign on the screen" is not built (D310), so it says so.
 */
export function OpenShiftLive({ treasury: wanted, onOpenChange, onOpened }: { treasury: number | null; onOpenChange: (open: boolean) => void; onOpened: (shift: ApiTreasuryOpenedShift, print: boolean) => void }) {
  const t = useTranslations("treasury.dlg.open")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const ts = useTranslations("treasury.shift")
  const { ar, named, who, sar } = useLiveText()
  const [options, setOptions] = React.useState<ApiTreasuryOpenOptions | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [counter, setCounter] = React.useState("")
  const [cashier, setCashier] = React.useState("")
  const [float, setFloat] = React.useState("")
  const [print, setPrint] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<Problem | null>(null)
  const printId = React.useId()

  React.useEffect(() => {
    const ctl = new AbortController()
    getTreasuryOpenOptions(ctl.signal).then(
      (res) => {
        if (ctl.signal.aborted) return
        const d = res.data
        setOptions(d)
        // What was already picked stays when it is still offered.
        const keep = d.counters.find((c) => c.id === wanted) ?? d.counters[0]
        setCounter((cur) => (d.counters.some((c) => String(c.id) === cur) ? cur : keep ? String(keep.id) : ""))
        setFloat((cur) => cur || (keep ? floatOf(keep.default_float) : ""))
        // The cashier starts on the signed-in person when they can hold a drawer; otherwise it is left to choose.
        const me = readSignedIn()?.user ?? ""
        const offered = (id: string) => d.people.some((p) => String(p.id) === id)
        setCashier((cur) => (offered(cur) ? cur : offered(me) ? me : ""))
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [wanted, attempt])

  const picked = options?.counters.find((c) => String(c.id) === counter)
  const person = options?.people.find((p) => String(p.id) === cashier)
  const opening = halalasOf(float)
  const errFloat = opening === null || opening <= 0 ? t("errFloat") : null
  const floatError = problem?.field === "float" ? problem.text : tried ? errFloat : null
  const cashierError = problem?.field === "cashier" ? problem.text : tried && !person ? ts("pickCashier") : null

  const refusal = (e: ApiError): Problem | null => {
    switch (e.code) {
      case "shift_open":
        return { field: "treasury", text: ts("alreadyOpen") }
      case "handovers_wait":
        return { field: "treasury", text: ts("handoversWait") }
      case "unknown_treasury":
        return { field: "treasury", text: ts("unknownTreasury") }
      case "main_closed":
        return { field: "float", text: ts("mainClosed") }
      case "cashier_busy":
        return { field: "cashier", text: ts("cashierBusy", { name: person ? named(person) : "" }) }
      case "unknown_cashier":
        return { field: "cashier", text: ts("unknownCashier") }
      case "not_enough_cash":
        return e.cash ? { field: "float", text: ts("notEnoughCash", { amount: sar(e.cash.available), treasury: named(e.cash) }) } : null
      default:
        return e.fieldErrors?.opening ? { field: "float", text: t("errFloat") } : null
    }
  }

  const save = () => {
    setTried(true)
    if (saving || !picked || !person || opening === null || opening <= 0) return
    setProblem(null)
    setSaving(true)
    openTreasuryShift({ treasury_id: picked.id, cashier_id: person.id, opening }).then(
      (res) => {
        toast.success(tt("opened", { no: res.data.no }), { description: tt("openedSub", { name: who(res.data.cashier), amount: sar(res.data.opening) }) })
        onOpenChange(false)
        onOpened(res.data, print)
      },
      (e: unknown) => {
        setSaving(false)
        const known = e instanceof ApiError ? refusal(e) : null
        if (known) return setProblem(known)
        toast.error(ts("openFailed"), { description: ts("openFailedText"), retry: save })
      }
    )
  }

  const none = options !== null && options.counters.length === 0
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={picked ? named(picked) : undefined}
      icon="clock"
      width="sm:max-w-140"
      primary={
        <Button data-flow="tr-os-save" onClick={save} disabled={!picked} loading={saving}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[10px] bg-muted p-3 text-sm text-muted-foreground">
          <span className="flex-1">{tl("optionsFailed")}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
          >
            {tl("retry")}
          </Button>
        </div>
      ) : options === null ? (
        <div role="status" aria-busy className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[58px] w-full rounded-md" />
          ))}
        </div>
      ) : none ? (
        <Note>{t("noFree")}</Note>
      ) : (
        <>
          {options.counters.length > 1 && (
            <Field label={t("treasury")} error={problem?.field === "treasury" ? problem.text : undefined}>
              {(c) => (
                <Select
                  value={counter}
                  onValueChange={(v) => {
                    setCounter(v)
                    setProblem(null)
                    setFloat(floatOf(options.counters.find((x) => String(x.id) === v)?.default_float ?? 0))
                  }}
                >
                  <SelectTrigger {...c} data-flow="tr-os-treasury" className="w-full">
                    <SelectValue>{picked ? named(picked) : "—"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {options.counters.map((x) => (
                      <SelectItem key={x.id} value={String(x.id)}>
                        {named(x)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("float")} required error={floatError ?? undefined}>
              <Input
                data-flow="tr-os-float"
                inputMode="decimal"
                value={float}
                onChange={(e) => {
                  setFloat(e.target.value)
                  if (problem?.field === "float") setProblem(null)
                }}
                startIcon={<span className="text-xs text-muted-foreground">{ar ? "ر.س" : "SAR"}</span>}
              />
            </Field>
            <Field label={t("cashier")} required error={cashierError ?? undefined}>
              {(c) => (
                <Select
                  value={cashier}
                  onValueChange={(v) => {
                    setCashier(v)
                    if (problem?.field === "cashier") setProblem(null)
                  }}
                >
                  <SelectTrigger {...c} data-flow="tr-os-cashier" className="w-full">
                    <SelectValue>{person ? named(person) : "—"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {options.people.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {named(p)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <div data-flow="tr-os-witness" className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
              <Shown label={t("from")}>{t("fromValue", { name: who(options.main?.treasurer ?? null) })}</Shown>
              <Unavailable reason="notAvailable" align="start">
                <Shown label={t("countedWith")}>{t("countedWithValue")}</Shown>
              </Unavailable>
            </div>
          </div>
          <div data-flow="tr-os-print" className="flex items-center gap-2">
            <Checkbox id={printId} checked={print} onCheckedChange={(v) => setPrint(v === true)} />
            <Label htmlFor={printId} className="font-normal">
              {t("print")}
            </Label>
          </div>
          {/* With one free counter there is no treasury field to carry its message. */}
          {problem?.field === "treasury" && options.counters.length === 1 && <Note tone="destructive">{problem.text}</Note>}
        </>
      )}
    </ResponsiveDialog>
  )
}

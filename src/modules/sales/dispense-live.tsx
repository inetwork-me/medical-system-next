"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  getPrescriptionLabels,
  getSalesPrescription,
  moveSalesPrescription,
  type ApiRxDispense,
  type ApiRxDispenseChoice,
  type ApiRxDispenseItem,
  type ApiRxDispenseName,
  type ApiRxLabels,
} from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { holdsPermission } from "@/lib/permissions"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { useSessionUser } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney, round2 } from "@/modules/billing/money"
import { MobilePageBar } from "@/modules/stock/frame"
import { useWarningText } from "./dispense-warning"
import { Bar, Card, KvRows, Latin, Note, RxStatusBadge, ltr } from "./parts"
import { seesPrescriptions } from "./session-access"

const SwapDialog = dynamic(() => import("./dispense-dialogs-live").then((m) => m.SwapDialogLive), { ssr: false })
const DispenseFlow = dynamic(() => import("./dispense-dialogs-live").then((m) => m.DispenseFlow), { ssr: false })
const RegisterDialog = dynamic(() => import("./register-live").then((m) => m.RegisterDialogLive), { ssr: false })
const DispenseLabels = dynamic(() => import("./dispense-labels").then((m) => m.DispenseLabels), { ssr: false })

const BACK = "/sales/pharmacy"
const FREQ = { once: "once", morning: "morning", evening: "evening", night: "night", after_food: "afterFood", twice: "twice", three: "thrice", thrice: "thrice", as_needed: "asNeeded" } as const
/** The clock and the day of the clinics, whatever the computer's own zone is. */
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" })

type Failure = "missing" | "forbidden" | "failed"

/** The prescription with the choices made so far. It is read again after each choice; what is on screen stays until the answer comes. */
function useRx(no: string) {
  const td = useTranslations("sales.dispense")
  const [ask, setAsk] = React.useState<{ choices: ApiRxDispenseChoice[] }>({ choices: [] })
  const [got, setGot] = React.useState<{ ask: object; rx: ApiRxDispense } | null>(null)
  const [fail, setFail] = React.useState<{ ask: object; kind: Failure } | null>(null)
  const swapGone = React.useEffectEvent(() => {
    toast.warning(td("swapGone"))
    setAsk((a) => ({ choices: a.choices.map(({ item_id, give }) => ({ item_id, give })) }))
  })

  React.useEffect(() => {
    if (!no) return
    const ctl = new AbortController()
    getSalesPrescription(no, ask.choices, ctl.signal).then(
      ({ data }) => !ctl.signal.aborted && setGot({ ask, rx: data }),
      (e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.code === "swap_gone") return swapGone()
        const status = e instanceof ApiError ? e.status : 0
        setFail({ ask, kind: status === 404 || status === 422 ? "missing" : status === 403 ? "forbidden" : "failed" })
      }
    )
    return () => ctl.abort()
  }, [no, ask])

  const failed = fail?.ask === ask ? fail.kind : null
  return {
    rx: got?.rx ?? null,
    choices: ask.choices,
    failed: no ? failed : ("missing" as const),
    /** What is on screen is the answer to the choices as they are now. */
    fresh: got?.ask === ask,
    choose: (id: number, what: Omit<ApiRxDispenseChoice, "item_id">) =>
      setAsk((a) => ({ choices: [...a.choices.filter((c) => c.item_id !== id), { ...a.choices.find((c) => c.item_id === id), ...what, item_id: id }] })),
    again: () => setAsk((a) => ({ choices: a.choices })),
    reset: () => setAsk({ choices: [] }),
  }
}

/** Sales · Dispense on the API: one prescription with its safety check, batches, co-pay and the hand-over. */
export function DispenseLive() {
  const no = useSearchParams().get("rx") ?? ""
  if (!seesPrescriptions()) {
    return (
      <PageContainer>
        <NoAccessCard module="sales" />
      </PageContainer>
    )
  }
  return <Dispense key={no} no={no} />
}

function Dispense({ no }: { no: string }) {
  const t = useTranslations("sales.dispense")
  const ta = useTranslations("sales.actions")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  const tq = useTranslations("sales.pharmacy")
  const ts = useTranslations("sales.status.rx")
  const tl = useTranslations("pharmacy.counter.live")
  const tf = useTranslations("records.rx")
  const tr = useTranslations("patients.ov.rx.freq")
  const tc = useTranslations("common")
  const tcu = useTranslations("sales.dialog.customer")
  const locale = useLocale()
  const ar = locale === "ar"
  const dates = useDates()
  const branch = useSessionUser().branch
  const warningText = useWarningText()
  const { rx, choices, failed, fresh, choose, again, reset } = useRx(no)
  const [dlg, setDlg] = React.useState<{ kind: "dispense" } | { kind: "swap"; id: number } | { kind: "register" } | null>(null)
  const [busy, setBusy] = React.useState<"step" | "label" | null>(null)
  const [labels, setLabels] = React.useState<ApiRxLabels | null>(null)
  const crumbs = [
    { label: tn("sales"), href: "/sales" },
    { label: tp("pharmacy"), href: BACK },
  ]

  if (failed === "forbidden") {
    return (
      <PageContainer>
        <NoAccessCard module="sales" />
      </PageContainer>
    )
  }
  if (failed === "missing" || (failed && !rx)) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={BACK} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            {failed === "missing" ? (
              <EmptyState
                icon="document-text"
                title={t("notFound")}
                description={t("notFoundText")}
                className="py-16"
                actions={
                  <Button variant="outline" asChild>
                    <Link href={BACK}>{t("back")}</Link>
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon="danger"
                title={tq("errorTitle")}
                description={tq("errorText")}
                className="py-16"
                actions={
                  <Button variant="outline" onClick={again}>
                    {tc("actions.tryAgain")}
                  </Button>
                }
              />
            )}
          </div>
        </PageContainer>
      </>
    )
  }
  if (!rx) return <Loading title={t("back")} crumbs={crumbs} />

  const side = (x: { name_en: string; name_ar: string }) => (ar ? x.name_ar : x.name_en)
  const short = (x: ApiRxDispenseName) => (ar ? x.short_ar : x.short_en)
  const money = (n: number) => formatMoney(n, locale)
  const p = rx.patient
  const insurer = p.insurance ? short(p.insurance) : ""
  const sex = p.sex === "male" ? "m" : p.sex === "female" ? "f" : "other"
  const canAct = holdsPermission("sales.prescriptions.dispense") && !rx.done
  const now = rx.items.filter((i) => i.now)
  const waits = rx.items.filter((i) => !i.now && i.why === "needs_approval")
  const warnings = rx.check?.warnings ?? []
  const partly = !rx.done && rx.step === "handed_over"
  const ready = fresh && !failed && now.length > 0 && now.every((i) => i.problem === null) && rx.version !== null
  const swappable = rx.items.find((i) => i.swap)
  const swapping = dlg?.kind === "swap" ? rx.items.find((i) => i.id === dlg.id) : undefined
  const close = (o: boolean) => !o && setDlg(null)

  const often = (f: string) => {
    const k = FREQ[f as keyof typeof FREQ]
    if (!k) return f
    return k === "once" || k === "evening" ? tr(k) : tf(`freq.${k}`)
  }
  const how = (i: ApiRxDispenseItem) => [i.dose, often(i.frequency), i.days > 0 ? tf("days", { n: i.days }) : null].filter(Boolean).join(" · ")
  const sent = () => {
    if (!rx.sent_at) return <Latin>{rx.no}</Latin>
    const at = new Date(rx.sent_at)
    const day = dayOf.format(at)
    if (day === dayOf.format(new Date())) return t("rxAt", { id: ltr(rx.no), time: ltr(clock.format(at)) })
    return `${ltr(rx.no)} · ${dates.dayMonth(day)} ${ltr(clock.format(at))}`
  }

  const move = () => {
    const to = rx.next
    if (!to || busy) return
    setBusy("step")
    moveSalesPrescription(rx.no, to).then(
      () => {
        setBusy(null)
        again()
      },
      (e: unknown) => {
        setBusy(null)
        const code = e instanceof ApiError ? e.code : null
        if (code === "step_changed" || code === "prescription_closed") {
          toast.warning(t(code === "step_changed" ? "stepChanged" : "closed"))
          again()
        } else toast.error(t("stepFailed"), { retry: move })
      }
    )
  }
  const print = () => {
    if (busy) return
    setBusy("label")
    getPrescriptionLabels(rx.no, choices).then(
      ({ data }) => {
        setBusy(null)
        if (data.labels.length > 0) setLabels(data)
        else {
          toast.warning(t("planChanged"))
          again()
        }
      },
      (e: unknown) => {
        setBusy(null)
        if (e instanceof ApiError && e.code === "swap_gone") again()
        else toast.error(t("labelFailed"), { retry: print })
      }
    )
  }

  const labelButton = (
    <Button variant="outline" onClick={print} disabled={!fresh || now.length === 0} loading={busy === "label"}>
      {ta("printLabel")}
    </Button>
  )
  const dispenseButton = (
    <Button data-flow="sl-dp-dispense" onClick={() => setDlg({ kind: "dispense" })} disabled={!ready}>
      {ta("dispense")}
    </Button>
  )
  const title = side(p)
  return (
    <>
      <PageTitle title={title} crumbs={crumbs} back={BACK} />
      <MobilePageBar
        back={BACK}
        title={title}
        menuTitle={<Latin>{rx.no}</Latin>}
        items={[
          ...(canAct && swappable ? [{ key: "swap", icon: "arrow-swap-horizontal" as const, label: ta("swap"), onSelect: () => setDlg({ kind: "swap", id: swappable.id }) }] : []),
          { key: "register", icon: "lock" as const, label: ta("register"), onSelect: () => setDlg({ kind: "register" }) },
        ]}
      />
      <PageContainer className="max-md:pb-24">
        {canAct && (
          <PageHeader
            className="max-md:hidden"
            actions={
              <>
                {labelButton}
                {dispenseButton}
              </>
            }
          />
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {(rx.done || partly) && (
              <div data-flow="sl-dp-done">
                <Note>{waits.length > 0 ? t("handedOverText", { n: waits.length, insurer }) : t("handedOverAll")}</Note>
              </div>
            )}
            {!rx.done && <SafetyNote rx={rx} fresh={fresh} failed={!!failed} sex={sex} onRetry={again} text={warnings.map((w) => ({ key: w.key, text: warningText(w) }))} />}
            <div data-flow="sl-dp-items">
              <Card title={t("items")} description={t("itemsSub")}>
                <div className="flex flex-wrap items-center gap-2">
                  <RxStatusBadge status={rx.step === "handed_over" ? "handedOver" : rx.step} />
                  {canAct && rx.next && (
                    <Button variant="outline" size="sm" onClick={move} loading={busy === "step"} disabled={!fresh}>
                      {ta("next", { status: ts(rx.next) })}
                    </Button>
                  )}
                </div>
                <ul className="flex flex-col">
                  {rx.items.map((i) => {
                    const given = i.left === 0
                    const behind = i.left - (i.now ? i.qty : 0)
                    const warned = warnings.some((w) => i.product_id !== null && w.product_ids.includes(i.product_id))
                    return (
                      <li key={i.id} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
                        <div className="flex items-start justify-between gap-3">
                          <span className="text-sm text-foreground">{side(i)}</span>
                          {i.needs_approval ? (
                            <StatusBadge tone="warning">{t("needsApproval")}</StatusBadge>
                          ) : i.pct !== null && insurer ? (
                            <StatusBadge tone="success">{t("cover", { insurer, pct: i.pct })}</StatusBadge>
                          ) : null}
                        </div>
                        <span className="text-xs text-muted-foreground">{how(i)}</span>
                        <div className="flex flex-wrap gap-2">
                          {(i.batches.length > 0 ? i.batches : [null]).map((x, n) => (
                            <span key={n} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                              <Icon name="box" size={14} />
                              {x ? t("batch", { batch: ltr(x.batch_no), month: `${x.expires_on.slice(5, 7)}/${x.expires_on.slice(0, 4)}` }) : t("noBatch", { branch: ar ? branch.ar : branch.en })}
                            </span>
                          ))}
                          <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t("qty", { n: given ? i.given : i.left })}</span>
                          {!given && behind > 0 && (i.given > 0 || i.now) && <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t("leftToGive", { n: behind })}</span>}
                        </div>
                        {canAct && i.now && i.problem && (
                          <p role="alert" className="text-xs text-destructive">
                            {i.problem === "controlled_not_allowed" ? tl("controlledNo", { name: short(i) }) : i.problem === "no_price" ? tl("noPrice", { name: short(i) }) : tl("batchGone", { batch: short(i) })}
                          </p>
                        )}
                        {canAct && i.swap && (
                          <div className="flex items-center justify-between gap-3 rounded-[10px] bg-accent p-2 ps-3">
                            <span className="text-xs text-primary">{t("sameAs", { name: short(i.swap) })}</span>
                            <Button variant="outline" size="sm" onClick={() => setDlg({ kind: "swap", id: i.id })}>
                              {ta("swap")}
                            </Button>
                          </div>
                        )}
                        {i.swapped_from && <span className="text-xs text-success">{t("swapped", { name: short(i.swapped_from), amount: money(round2(i.swapped_from.price - (i.price ?? 0))) })}</span>}
                        {canAct && i.qty > 0 && (i.needs_approval || warned || i.problem !== null || i.why === "held_back") && (
                          <div className="flex flex-wrap gap-2">
                            {i.needs_approval && (
                              <Button variant={i.now ? "secondary" : "outline"} size="sm" aria-pressed={i.now} onClick={() => choose(i.id, { give: "now" })}>
                                {t("giveNow")}
                              </Button>
                            )}
                            <Button variant={i.now ? "outline" : "secondary"} size="sm" aria-pressed={!i.now} onClick={() => choose(i.id, { give: i.now || i.needs_approval ? "later" : "now" })}>
                              {t("leaveLater")}
                            </Button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Card>
            </div>
            <Card flow="sl-dp-serials" title={t("serials")} description={tc("availability.thirdParty")}>
              <Bar value={0} label={t("serials")} />
              {canAct && (
                <Button data-flow="sl-dp-scan" variant="outline" className="self-start" disabled title={tc("availability.thirdParty")}>
                  <Icon name="scan-barcode" size={18} />
                  {ta("scanNext")}
                </Button>
              )}
            </Card>
            <Card title={t("tell")}>
              <ul className="flex flex-col gap-3">
                {rx.items.map((i) => (
                  <li key={i.id} className="flex items-start gap-2 text-sm text-foreground">
                    <Icon name="tick-circle" size={18} className="shrink-0 text-success" />
                    <span>
                      {short(i)}: {how(i)}
                      {i.instructions && (
                        <>
                          {" "}
                          · <bdi>{i.instructions}</bdi>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card
              title={title}
              description={
                <>
                  {p.age !== null && p.sex ? `${t("ageSex", { age: p.age, sex: t(p.sex) })} · ` : ""}
                  <Latin>{p.mrn}</Latin>
                </>
              }
            >
              <KvRows
                boxed={false}
                rows={[
                  [t("insurance"), p.insurance ? t("insuranceText", { insurer: side(p.insurance), cls: p.insurance.class }) : tcu("cash")],
                  [t("allergies"), p.allergies.length > 0 ? <span className="text-destructive">{p.allergies.join(ar ? "، " : ", ")}</span> : p.no_known_allergies ? t("none") : "—"],
                  [t("prescription"), sent()],
                ]}
              />
            </Card>
            {waits.length > 0 && (
              <Card title={t("approval")} description={t("approvalSub", { item: waits.map(short).join(" · "), insurer })}>
                <StatusBadge tone="warning" className="self-start">
                  {tc("availability.thirdParty")}
                </StatusBadge>
                {canAct && now.length > 0 && (
                  <Button variant="outline" onClick={() => setDlg({ kind: "dispense" })} disabled={!ready}>
                    {ta("dispenseOther", { n: now.length })}
                  </Button>
                )}
              </Card>
            )}
            <div data-flow="sl-dp-copay">
              <Card title={t("pays")}>
                <KvRows
                  rows={[
                    [t("medicines"), money(rx.totals.total)],
                    ...(rx.totals.insurer_share > 0 && insurer
                      ? [[t("insurerPays", { insurer, pct: rx.totals.pct ?? 0 }), `− ${money(rx.totals.insurer_share)}`, "success"] as [string, string, "success"]]
                      : []),
                  ]}
                />
                <div className="flex items-center justify-between gap-3" aria-busy={!fresh}>
                  <span className="text-sm text-foreground">{t("copay")}</span>
                  <span className="text-xl font-semibold tabular-nums text-foreground">
                    <bdi>{money(rx.totals.patient_pays)}</bdi>
                  </span>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </PageContainer>
      {canAct && (
        <MobileActionBar>
          {labelButton}
          {dispenseButton}
        </MobileActionBar>
      )}
      {dlg?.kind === "dispense" && rx.version !== null && (
        <DispenseFlow
          rx={{ ...rx, version: rx.version }}
          choices={choices}
          onOpenChange={close}
          onDone={() => {
            setDlg(null)
            reset()
          }}
          onStale={() => {
            setDlg(null)
            again()
          }}
        />
      )}
      {swapping?.swap && (
        <SwapDialog
          key={swapping.id}
          item={swapping}
          onOpenChange={close}
          onSwap={() => {
            if (swapping.swap) choose(swapping.id, { product_id: swapping.swap.product_id, agreed: true })
            setDlg(null)
          }}
        />
      )}
      {dlg?.kind === "register" && <RegisterDialog onOpenChange={close} />}
      {labels && <DispenseLabels sheet={labels} onDone={() => setLabels(null)} />}
    </>
  )
}

/** The check of allergies and interactions as it really ran: green only when it ran and found nothing. */
function SafetyNote({ rx, fresh, failed, sex, text, onRetry }: { rx: ApiRxDispense; fresh: boolean; failed: boolean; sex: "m" | "f" | "other"; text: { key: string; text: string }[]; onRetry: () => void }) {
  const t = useTranslations("sales.dispense")
  const tc = useTranslations("common.actions")
  const body = () => {
    if (failed) {
      return (
        <div className="flex flex-wrap items-center gap-3">
          <Note tone="destructive" className="min-w-0 flex-1">
            {t("checkFailed")}
          </Note>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {tc("tryAgain")}
          </Button>
        </div>
      )
    }
    if (!fresh) {
      return (
        <p role="status" className="flex items-start gap-2 rounded-[10px] bg-muted p-3 text-xs text-muted-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          <span>{t("checking")}</span>
        </p>
      )
    }
    if (!rx.check) return null
    return (
      <>
        {text.length > 0 && <Note tone="warning">{t("warned", { n: text.length })}</Note>}
        {text.map((w) => (
          <Note key={w.key} tone="warning">
            {w.text}
          </Note>
        ))}
        {!rx.check.allergies_recorded && <Note tone="warning">{t("noAllergyRecord")}</Note>}
        {text.length === 0 && rx.check.allergies_recorded && (
          <p className="flex items-start gap-2 rounded-[10px] bg-success-soft p-3 text-xs text-success-soft-foreground">
            <Icon name="tick-circle" size={18} className="shrink-0" />
            <span>{t("checked", { sex })}</span>
          </p>
        )}
      </>
    )
  }
  return (
    <div data-flow="sl-dp-checked" className="flex flex-col gap-2">
      {body()}
    </div>
  )
}

/** The frame of the page at once, its content when it comes. */
function Loading({ title, crumbs }: { title: string; crumbs: { label: string; href: string }[] }) {
  return (
    <>
      <PageTitle title={title} crumbs={crumbs.slice(0, 1)} back={BACK} />
      <PageContainer>
        <div role="status" aria-busy className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Skeleton className="h-11 w-full rounded-[10px]" />
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Skeleton className="h-52 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        </div>
      </PageContainer>
    </>
  )
}

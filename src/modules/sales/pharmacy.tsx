"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { blockedForSale, sellOrderCompare } from "@/modules/stock/rules"
import { useBatches, useProducts } from "@/modules/stock/store"
import { HOME_BRANCH, type Rx } from "./data"
import { dispenseSplit, rxMoney } from "./rules"
import { scanSerial, usePrescription, usePrescriptions } from "./store"
import { DispenseDialog, RegisterDialog, SwapDialog } from "./dialogs"
import { MobilePageBar, PHARMACY_HREF, SalesFrame, rxHref, salesCan, usePharmacyFigures } from "./frame"
import { Bar, Card, CodeLine, KvRows, Latin, MiniStat, StatGrid, MobileList, MobileRow, Note, RxStatusBadge, Table, TD, ltr, num, useSalesText } from "./parts"

/* ================================================================== Queue */

function SourceBadge({ rx }: { rx: Rx }) {
  const t = useTranslations("sales.pharmacy")
  return (
    <StatusBadge tone={rx.source === "records" ? "info" : "neutral"} className="self-start">
      {t(rx.source)}
    </StatusBadge>
  )
}

/** Prescriptions to dispense: from Medical records (RX-…) and Wasfaty (WSF-…), New → Preparing → Pharmacist check → Ready → Handed over. */
export function PharmacyTab() {
  const t = useTranslations("sales.pharmacy")
  const ta = useTranslations("sales.actions")
  const ts = useTranslations("sales")
  const { b, branch, customer } = useSalesText()
  const products = useProducts()
  const list = usePrescriptions()
  const f = usePharmacyFigures()
  const [register, setRegister] = React.useState(false)
  const controlled = (rx: Rx) => rx.items.some((i) => products.find((p) => p.id === i.productId)?.controlled)
  const itemsText = (rx: Rx) => `${ts("items", { n: rx.items.length })} · ${controlled(rx) ? t("controlled") : b(rx.payer)}`
  const name = (rx: Rx) => (customer(rx.customerId) ? b(customer(rx.customerId)!.name) : rx.customerId)
  const pending = list.find((r) => r.approval && r.items.some((i) => i.needsApproval))
  const insurer = pending ? b(pending.payer) : ""
  const action = (rx: Rx) => (rx.status === "handedOver" ? ta("view") : ta("dispense"))
  return (
    <SalesFrame
      actions={
        <Button data-flow="sl-register" variant="outline" onClick={() => setRegister(true)}>
          <Icon name="lock" size={18} />
          {ta("register")}
        </Button>
      }
    >
      <Card title={t("title")} description={t("sub", { branch: branch(HOME_BRANCH) })}>
        <StatGrid wide>
          <MiniStat label={t("waiting")} value={num(f.waiting)} caption={f.waiting ? t("longest", { n: 14 }) : undefined} tone="warning" />
          <MiniStat label={t("ready")} value={num(f.ready)} />
          <MiniStat label={t("dispensed")} value={num(f.dispensed)} />
          <MiniStat label={t("approvals")} value={num(f.approvals)} caption={f.approvals ? t("waitingFor", { insurer }) : undefined} tone="warning" />
        </StatGrid>
        {list.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table head={[t("patient"), t("source"), t("prescribedBy"), t("items"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[10%]", "w-[21%]", "w-[15%]", "w-[15%]", "w-[112px]"]}>
              {list.map((rx) => (
                <tr key={rx.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{name(rx)}</span>
                      <Latin className="self-start text-xs text-muted-foreground">{rx.id}</Latin>
                    </div>
                  </td>
                  <td className={TD}>
                    <SourceBadge rx={rx} />
                  </td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{b(rx.prescriber)}</td>
                  <td className={cn(TD, "truncate", controlled(rx) ? "text-destructive" : "text-foreground")}>{itemsText(rx)}</td>
                  <td className={TD}>
                    <RxStatusBadge status={rx.status} />
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow={rx.status === "handedOver" ? undefined : "sl-rx-open"} variant="outline" size="sm" asChild>
                      <Link href={rxHref(rx.id)}>{action(rx)}</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <div data-flow="sl-rx-mlist">
            <MobileList>
              {list.map((rx) => (
                <MobileRow
                  key={rx.id}
                  icon="document-text"
                  tone={controlled(rx) ? "destructive" : "accent"}
                  title={name(rx)}
                  sub={
                    <>
                      <CodeLine code={rx.id}>{itemsText(rx)}</CodeLine>
                    </>
                  }
                  badge={<RxStatusBadge status={rx.status} />}
                  href={rxHref(rx.id)}
                  label={`${action(rx)} ${rx.id}`}
                />
              ))}
            </MobileList>
            </div>
          </>
        )}
      </Card>
      {register && <RegisterDialog onOpenChange={setRegister} />}
    </SalesFrame>
  )
}

/* ================================================================== Dispense page */

/** Dispense · RX-2611-0844: allergy check, items (FEFO batch, cover, generic swap), SFDA serials, counselling | patient, approval, co-pay. */
export function DispensePage() {
  const t = useTranslations("sales.dispense")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  const { b, money, branch, customer, medName, shortName, product } = useSalesText()
  const id = useSearchParams().get("rx") ?? ""
  const rx = usePrescription(id)
  const products = useProducts()
  const batches = useBatches()
  const [dlg, setDlg] = React.useState<{ kind: "dispense" } | { kind: "swap"; productId: string } | { kind: "register" } | null>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const crumbs = [
    { label: tn("sales"), href: "/sales" },
    { label: tp("pharmacy"), href: PHARMACY_HREF },
  ]
  if (!rx) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={PHARMACY_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="document-text"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={PHARMACY_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const c = customer(rx.customerId)
  const sex = c?.sex ?? "other"
  const done = rx.status === "handedOver"
  const { now, later } = dispenseSplit(rx)
  const m = rxMoney(rx.items, products)
  const pct = Math.round((m.cover ?? 0) * 100)
  const insurer = c?.insurance ? b(c.insurance.insurer) : b(rx.payer)
  const insurerShort = insurer.split(" ")[0]
  const canAct = salesCan("create") && !done
  const batchOf = (productId: string) =>
    batches
      .filter((x) => x.productId === productId && x.branch === HOME_BRANCH && !blockedForSale(x) && x.qty > 0)
      .sort(sellOrderCompare)[0]
  const allScanned = rx.serials.scanned >= rx.serials.total
  const scan = () => {
    const s = scanSerial(rx.id)
    if (s) toast.success(tt("serialScanned"), { description: tt("serialScannedText", { n: s.scanned, total: s.total }) })
  }
  const label = () => toast.info(tt("labelPrinted"), { description: tt("labelPrintedText", { n: rx.items.length, branch: branch(HOME_BRANCH) }) })
  const swappable = rx.items.find((i) => i.generic)
  const title = c ? b(c.name) : rx.id
  return (
    <>
      <PageTitle title={title} crumbs={crumbs} back={PHARMACY_HREF} />
      <MobilePageBar
        back={PHARMACY_HREF}
        title={title}
        menuTitle={<Latin>{rx.id}</Latin>}
        items={[
          canAct && swappable && { key: "swap", icon: "arrow-swap-horizontal" as const, label: ta("swap"), onSelect: () => setDlg({ kind: "swap", productId: swappable.productId }) },
          { key: "register", icon: "lock" as const, label: ta("register"), onSelect: () => setDlg({ kind: "register" }) },
        ].filter((x): x is Exclude<typeof x, false | undefined> => !!x)}
      />
      <PageContainer className="max-md:pb-24">
        {canAct && (
          <PageHeader
            className="max-md:hidden"
            actions={
              <>
                <Button variant="outline" onClick={label}>
                  {ta("printLabel")}
                </Button>
                <Button data-flow="sl-dp-dispense" onClick={() => setDlg({ kind: "dispense" })}>{ta("dispense")}</Button>
              </>
            }
          />
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {done ? (
              <div data-flow="sl-dp-done">
                <Note>{later.length || rx.later?.length ? t("handedOverText", { n: rx.later?.length ?? 0, insurer: insurerShort }) : t("handedOverAll")}</Note>
              </div>
            ) : (
              <p data-flow="sl-dp-checked" className="flex items-start gap-2 rounded-[10px] bg-success-soft p-3 text-xs text-success-soft-foreground">
                <Icon name="tick-circle" size={18} className="shrink-0" />
                <span>{t("checked", { sex })}</span>
              </p>
            )}
            <div data-flow="sl-dp-items">
            <Card title={t("items")} description={t("itemsSub")}>
              <ul className="flex flex-col">
                {rx.items.map((it) => {
                  const bt = batchOf(it.productId)
                  const p = product(it.productId)
                  const from = it.substitutedFrom ? product(it.substitutedFrom) : undefined
                  return (
                    <li key={it.productId} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-sm text-foreground">{medName(it.productId)}</span>
                        {it.needsApproval ? (
                          <StatusBadge tone="warning">{t("needsApproval")}</StatusBadge>
                        ) : it.cover ? (
                          <StatusBadge tone="success">{t("cover", { insurer: insurerShort, pct: Math.round(it.cover * 100) })}</StatusBadge>
                        ) : null}
                      </div>
                      <span className="text-xs text-muted-foreground">{b(it.dose)}</span>
                      <div className="flex flex-wrap gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          <Icon name="box" size={14} />
                          {bt ? t("batch", { batch: ltr(bt.batchNo), month: `${bt.expiry.slice(5, 7)}/${bt.expiry.slice(0, 4)}` }) : t("noBatch", { branch: branch(HOME_BRANCH) })}
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t("qty", { n: it.qty })}</span>
                      </div>
                      {it.generic && canAct && (
                        <div className="flex items-center justify-between gap-3 rounded-[10px] bg-accent p-2 ps-3">
                          <span className="text-xs text-primary">{t("sameAs", { name: shortName(it.generic) })}</span>
                          <Button data-flow="sl-dp-swap" variant="outline" size="sm" onClick={() => setDlg({ kind: "swap", productId: it.productId })}>
                            {ta("swap")}
                          </Button>
                        </div>
                      )}
                      {from && p && (
                        <span className="text-xs text-success">{t("swapped", { name: shortName(from.id), amount: money(from.prices.counter - p.prices.counter) })}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Card>
            </div>
            <Card flow="sl-dp-serials" title={t("serials")} description={t("serialsSub", { n: rx.serials.scanned, total: rx.serials.total })}>
              <Bar value={rx.serials.scanned / rx.serials.total} label={t("serials")} />
              {allScanned ? (
                <span data-flow="sl-dp-serials-done" className="text-xs text-success">{t("serialsDone")}</span>
              ) : (
                canAct && (
                  <Button data-flow="sl-dp-scan" variant="outline" className="self-start" onClick={scan}>
                    <Icon name="scan-barcode" size={18} />
                    {ta("scanNext")}
                  </Button>
                )
              )}
            </Card>
            {!!rx.counselling?.length && (
              <Card title={t("tell")}>
                <ul className="flex flex-col gap-3">
                  {rx.counselling.map((line, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                      <Icon name="tick-circle" size={18} className="shrink-0 text-success" />
                      {b(line)}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={c ? b(c.name) : rx.id} description={c && <>{c.age ? `${t("ageSex", { age: c.age, sex: c.sex === "f" ? t("female") : t("male") })} · ` : ""}<Latin>{c.mrn}</Latin></>}>
              <KvRows
                boxed={false}
                rows={[
                  [t("insurance"), c?.insurance ? t("insuranceText", { insurer: b(c.insurance.insurer), cls: c.insurance.class }) : b(rx.payer)],
                  [t("allergies"), c?.allergies ? <span className="text-destructive">{b(c.allergies)}</span> : t("none")],
                  [t("prescription"), t("rxAt", { id: ltr(rx.id), time: rx.at.slice(11, 16) })],
                ]}
              />
            </Card>
            {rx.approval && later.length > 0 && (
              <Card title={t("approval")} description={t("approvalSub", { item: shortName(rx.approval.item).split(" ")[0], insurer: insurerShort })}>
                <StatusBadge tone="warning" className="self-start">
                  {t("sent", { time: rx.approval.sentAt })}
                </StatusBadge>
                {canAct && now.length > 0 && (
                  <Button variant="outline" onClick={() => setDlg({ kind: "dispense" })}>
                    {ta("dispenseOther", { n: now.length })}
                  </Button>
                )}
              </Card>
            )}
            <div data-flow="sl-dp-copay">
            <Card title={t("pays")}>
              <KvRows
                rows={[
                  [t("medicines"), money(m.total)],
                  ...(m.insurer > 0 ? [[t("insurerPays", { insurer: insurerShort, pct }), `− ${money(m.insurer)}`, "success"] as [string, string, "success"]] : []),
                ]}
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">{t("copay")}</span>
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  <bdi>{money(m.copay)}</bdi>
                </span>
              </div>
            </Card>
            </div>
          </div>
        </div>
      </PageContainer>
      {canAct && (
        <MobileActionBar>
          <Button variant="outline" onClick={label}>
            {ta("printLabel")}
          </Button>
          <Button data-flow="sl-dp-dispense" onClick={() => setDlg({ kind: "dispense" })}>{ta("dispense")}</Button>
        </MobileActionBar>
      )}
      {dlg?.kind === "dispense" && <DispenseDialog rx={rx} customer={c} onOpenChange={close} />}
      {dlg?.kind === "swap" && <SwapDialog rx={rx} productId={dlg.productId} onOpenChange={close} />}
      {dlg?.kind === "register" && <RegisterDialog onOpenChange={close} />}
    </>
  )
}

"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission, readSignedIn } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { ApiError, getStockProduct, type ApiStockProductBatch, type ApiStockProductPage } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { MobilePageBar, PRODUCTS_HREF, stockCan } from "./frame"
import { Card, KvRows, Latin, MiniStat, MobileList, MobileRow, StatGrid, Table, TD, num } from "./parts"

/* The dialogs, loaded when one is opened. */
const AdjustLive = dynamic(() => import("./product-dialogs-live").then((m) => m.AdjustLive), { ssr: false })
const PricesLive = dynamic(() => import("./product-dialogs-live").then((m) => m.PricesLive), { ssr: false })
const ReorderLive = dynamic(() => import("./product-dialogs-live").then((m) => m.ReorderLive), { ssr: false })
const TransferDialogLive = dynamic(() => import("./transfer-dialog-live").then((m) => m.TransferDialogLive), { ssr: false })

type Dlg = "adjust" | "prices" | "reorder" | "move" | null
/** Null while the product loads: a card then shows its heading over grey bars. */
type Loaded = { p: ApiStockProductPage | null }

const side = (ar: boolean, v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
/** "2027-08-31" as the design prints an expiry: "08/2027". */
const month = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`

function Bars({ n, className = "h-10" }: { n: number; className?: string }) {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className={className} />
      ))}
    </div>
  )
}

/** One product. A read that fails after the first one keeps what is on the screen. */
function useStockProduct(id: string) {
  const [p, setP] = React.useState<ApiStockProductPage | null>(null)
  const [problem, setProblem] = React.useState<"notFound" | "error" | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getStockProduct(id, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setP(res.data)
        setProblem(null)
      },
      (e: unknown) => {
        if (!c.signal.aborted) setProblem(e instanceof ApiError && e.code === "not_found" ? "notFound" : "error")
      }
    )
    return () => c.abort()
  }, [id, tick])
  return {
    p,
    setP,
    problem: problem === "error" && p ? null : problem,
    refresh: () => setTick((n) => n + 1),
    retry: () => {
      setProblem(null)
      setTick((n) => n + 1)
    },
  }
}

function HeaderCard({ p }: Loaded) {
  const t = useTranslations("stock.product")
  const tc = useTranslations("stock.category")
  const ts = useTranslations("stock.products")
  const ar = useLocale() === "ar"
  if (!p) {
    return (
      <section aria-hidden className="flex items-center gap-4 rounded-xl border bg-card p-4 md:p-5">
        <Skeleton className="size-12 shrink-0 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-6 w-2/3 max-w-80" />
          <Skeleton className="h-3 w-1/2 max-w-60" />
          <Skeleton className="h-5 w-3/4 max-w-96" />
        </div>
      </section>
    )
  }
  const sub = ar ? p.sub_ar : p.sub_en
  const cat = sub ? `${tc(p.category)} › ${sub}` : tc(p.category)
  const meta = [cat, p.rx && t("rxOnly"), p.controlled && t("controlled"), p.cold_chain && t("cold"), p.vat_class === "zero" ? t("vat0") : t("vat15")].filter(Boolean).join(" · ")
  const chips = [ts("sku", { sku: p.sku }), p.sfda_code && ts("sfda", { code: p.sfda_code }), p.gtin && `GTIN ${p.gtin}`].filter(Boolean) as string[]
  return (
    <section className="flex items-center gap-4 rounded-xl border bg-card p-4 md:p-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
        <Icon name={p.category === "medicines" ? "drop" : "box"} size={24} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-xl font-semibold text-foreground">{side(ar, p)}</h2>
        <p className="text-xs text-muted-foreground">{meta}</p>
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {chips.map((c) => (
            <Latin key={c} className="rounded-sm bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {c}
            </Latin>
          ))}
        </div>
      </div>
    </section>
  )
}

function BatchState({ b }: { b: ApiStockProductBatch }) {
  const t = useTranslations("stock.status.batch")
  if (b.state === "expired") return <StatusBadge tone="destructive">{t("expired")}</StatusBadge>
  if (b.state === "ok") return <StatusBadge tone="success">{t("ok")}</StatusBadge>
  return <StatusBadge tone="warning">{t("sellFirst", { n: b.months_left })}</StatusBadge>
}

function ByBatch({ p }: Loaded) {
  const t = useTranslations("stock.product")
  const ar = useLocale() === "ar"
  const branch = (id: number) => {
    const b = p?.branches.find((x) => x.id === id)
    return b ? side(ar, b) : ""
  }
  return (
    <Card
      title={t("byBatch")}
      description={p ? t("byBatchSub", { n: num(p.total) }) : <span aria-hidden className="inline-block h-3 w-56 animate-pulse rounded-sm bg-muted align-middle motion-reduce:animate-none" />}
    >
      {!p ? (
        <Bars n={4} />
      ) : p.batches.length ? (
        <>
          <Table head={[t("col.batch"), t("col.branch"), t("col.expires"), t("col.qty"), t("col.status")]} cols={["w-[22%]", "w-[19%]", "w-[17%]", "w-[11%]", undefined]}>
            {p.batches.map((x) => (
              <tr key={x.id}>
                <td className={TD}>
                  <Latin>{x.batch_no}</Latin>
                </td>
                <td className={TD}>{branch(x.branch_id)}</td>
                <td className={cn(TD, "tabular-nums")}>{month(x.expires_on)}</td>
                <td className={cn(TD, "tabular-nums")}>{num(x.qty)}</td>
                <td className={TD}>
                  <BatchState b={x} />
                </td>
              </tr>
            ))}
          </Table>
          <MobileList>
            {p.batches.map((x) => (
              <MobileRow
                key={x.id}
                icon="box"
                tone="muted"
                title={t("batchRow", { batch: `⁦${x.batch_no}⁩`, branch: branch(x.branch_id) })}
                sub={t("batchSub", { date: month(x.expires_on), n: num(x.qty) })}
                badge={<BatchState b={x} />}
              />
            ))}
          </MobileList>
        </>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("noBatches")}</p>
      )}
    </Card>
  )
}

function EditButton({ onEdit, ready }: { onEdit?: () => void; ready: boolean }) {
  const ta = useTranslations("stock.actions")
  if (!onEdit) return null
  return (
    <Button variant="outline" size="sm" onClick={onEdit} disabled={!ready}>
      {ta("edit")}
    </Button>
  )
}

function Prices({ p, onEdit }: Loaded & { onEdit?: () => void }) {
  const t = useTranslations("stock.product")
  const locale = useLocale()
  const v = (n: number) => n.toFixed(2)
  // A medicine whose maximum is not known has no text on the screen yet, so the line is left out.
  const maximum = !p ? undefined : p.sfda_max_price !== null ? t("sfdaMax", { amount: formatMoney(p.sfda_max_price, locale) }) : p.category === "medicines" ? undefined : t("noSfdaMax")
  return (
    <Card title={t("prices")} description={maximum} action={onEdit && <EditButton onEdit={onEdit} ready={!!p} />}>
      {p ? (
        <StatGrid wide>
          <MiniStat label={t("price.counter")} value={v(p.prices.counter)} />
          <MiniStat label={t("price.online")} value={v(p.prices.online)} />
          <MiniStat label={t("price.business")} value={v(p.prices.business)} />
          <MiniStat
            label={t("price.cost")}
            value={p.prices.cost === null ? "—" : v(p.prices.cost)}
            caption={p.margin === null ? "—" : t("margin", { n: p.margin })}
            tone={p.margin === null ? undefined : "success"}
          />
        </StatGrid>
      ) : (
        <Bars n={1} className="h-20" />
      )}
    </Card>
  )
}

function Reorder({ p, onEdit }: Loaded & { onEdit?: () => void }) {
  const t = useTranslations("stock.product")
  const ar = useLocale() === "ar"
  return (
    <Card title={t("reorder")} description={t("perBranch")} action={onEdit && <EditButton onEdit={onEdit} ready={!!p} />}>
      {p ? (
        <KvRows rows={p.branches.map((b) => [side(ar, b), b.reorder_point === null ? "—" : t("rule", { point: b.reorder_point, qty: b.reorder_qty ?? 0 })])} />
      ) : (
        <Bars n={3} className="h-8" />
      )}
    </Card>
  )
}

/** No sales are recorded in the system yet: a dash in each figure, never a number that looks real. */
function Sold() {
  const t = useTranslations("stock.product")
  const tv = useTranslations("common.availability")
  return (
    <Card title={t("sold")} description={t("last30")}>
      <StatGrid>
        <MiniStat label={t("unitsLabel")} value="—" caption={tv("notAvailable")} />
        <MiniStat label={t("perDay")} value="—" caption={tv("notAvailable")} />
      </StatGrid>
    </Card>
  )
}

function Suppliers({ p }: Loaded) {
  const t = useTranslations("stock.product")
  const ts = useTranslations("stock")
  const locale = useLocale()
  if (p && !p.suppliers.length) return null
  const on = isTabEnabled("stock", "suppliers")
  return (
    <Card title={t("suppliers")}>
      {!p ? (
        <Bars n={2} />
      ) : (
        <ul className="flex flex-col">
          {p.suppliers.map((s) => {
            const row = t("supplierRow", { cost: s.cost === null ? "—" : formatMoney(s.cost, locale), days: s.lead_days === null ? "—" : ts("days", { n: s.lead_days }) })
            const body = (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{side(locale === "ar", s)}</span>
                  <span className="truncate text-xs text-muted-foreground">{s.is_main ? `${row} · ${t("main")}` : row}</span>
                </div>
                {on && <Icon name="arrow-right-1" size={20} className="text-muted-foreground" />}
              </>
            )
            return (
              <li key={s.id} className="border-b last:border-b-0">
                {on ? (
                  <Link href="/stock/suppliers" className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-3">{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/** The page of a product that is not there, or that could not be read. */
function Problem({ children }: { children: React.ReactNode }) {
  const t = useTranslations("stock.product")
  const tn = useTranslations("shell.nav")
  return (
    <>
      <PageTitle title={t("back")} crumbs={[{ label: tn("stock"), href: "/stock" }]} back={PRODUCTS_HREF} />
      <PageContainer>
        <div className="rounded-xl border bg-card">{children}</div>
      </PageContainer>
    </>
  )
}

function NotFound() {
  const t = useTranslations("stock.product")
  return (
    <Problem>
      <EmptyState
        icon="box"
        title={t("notFound")}
        description={t("notFoundText")}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href={PRODUCTS_HREF}>{t("back")}</Link>
          </Button>
        }
      />
    </Problem>
  )
}

/** Label of a menu entry that is switched off, with the reason under it. */
function OffLabel({ children }: { children: React.ReactNode }) {
  const tv = useTranslations("common.availability")
  return (
    <span className="flex flex-col items-start">
      <span>{children}</span>
      <span className="text-xs text-muted-foreground">{tv("notAvailable")}</span>
    </span>
  )
}

function ProductLive({ id }: { id: string }) {
  const t = useTranslations("stock.product")
  const tl = useTranslations("stock.product.live")
  const ta = useTranslations("stock.actions")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.stock")
  const ar = useLocale() === "ar"
  const { p, setP, problem, refresh, retry } = useStockProduct(id)
  const [dlg, setDlg] = React.useState<Dlg>(null)

  if (problem === "notFound") return <NotFound />
  if (problem === "error") {
    return (
      <Problem>
        <EmptyState
          icon="danger"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-16"
          actions={
            <Button variant="outline" onClick={retry}>
              {tl("retry")}
            </Button>
          }
        />
      </Problem>
    )
  }

  const close = (o: boolean) => !o && setDlg(null)
  const title = p ? (ar ? p.short_ar : p.short_en) : t("back")
  // Prices belong to the whole group: an own-branch grant changes the stock and the reorder point of the session branch only.
  const canEdit = stockCan("edit")
  const everyBranch = holdsPermission("stock.edit")
  const here = p?.branches.find((b) => b.id === p.session_branch_id)
  // Orders do not run on the API yet: switched off, and gone where the hospital turned the tab off itself.
  const hidden = readSignedIn()?.modules?.hiddenTabs ?? []
  const canOrder = stockCan("create") && !hidden.includes("stock.purchasing")
  const canMove = stockCan("create") && isTabEnabled("stock", "transfers")

  return (
    <>
      <PageTitle
        title={title}
        crumbs={[
          { label: tn("stock"), href: "/stock" },
          { label: tt("products"), href: PRODUCTS_HREF },
        ]}
        back={PRODUCTS_HREF}
      />
      <MobilePageBar
        back={PRODUCTS_HREF}
        title={title}
        items={[
          canEdit && { key: "adjust", icon: "box" as const, label: ta("adjust"), disabled: !here, onSelect: () => setDlg("adjust") },
          canOrder && { key: "order", icon: "truck" as const, label: <OffLabel>{ta("orderMore")}</OffLabel>, disabled: true },
          canMove && { key: "move", icon: "arrow-swap-horizontal" as const, label: ta("moveBranch"), disabled: !p, onSelect: () => setDlg("move") },
        ].filter((x): x is Exclude<typeof x, false> => !!x)}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {canEdit && (
                <Button variant="outline" onClick={() => setDlg("adjust")} disabled={!here}>
                  {ta("adjust")}
                </Button>
              )}
              {canOrder && (
                <Unavailable reason="notAvailable">
                  <Button disabled>{ta("orderMore")}</Button>
                </Unavailable>
              )}
            </>
          }
        />
        <div aria-busy={!p} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <HeaderCard p={p} />
            <ByBatch p={p} />
            <Prices p={p} onEdit={everyBranch ? () => setDlg("prices") : undefined} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Reorder p={p} onEdit={canEdit ? () => setDlg("reorder") : undefined} />
            <Sold />
            <Suppliers p={p} />
          </div>
        </div>
      </PageContainer>
      {p && here && dlg === "adjust" && <AdjustLive p={p} branch={here} onOpenChange={close} onSaved={setP} onStale={refresh} />}
      {p && dlg === "move" && <TransferDialogLive product={{ id: p.id, name: side(ar, p) }} onOpenChange={close} onSent={refresh} />}
      {p && dlg === "prices" && <PricesLive p={p} onOpenChange={close} onSaved={setP} />}
      {p && dlg === "reorder" && <ReorderLive p={p} branches={everyBranch ? p.branches : p.branches.filter((b) => b.id === p.session_branch_id)} onOpenChange={close} onSaved={setP} />}
    </>
  )
}

/** Stock > Products > one product on the API (`?id=12`). Anything that is not an id is a product that does not exist. */
export function ProductPageLive() {
  const id = useSearchParams().get("id") ?? ""
  return /^\d{1,15}$/.test(id) ? <ProductLive key={id} id={id} /> : <NotFound />
}

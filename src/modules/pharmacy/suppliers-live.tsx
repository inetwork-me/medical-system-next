"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { getPharmacyLookups, listPharmacySuppliers, type ApiPharmacyLookups, type ApiPharmacySupplier } from "@/lib/api"
import { can } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import { PharmacyFrame } from "./frame"
import { batchesBySupplierHref } from "./href"
import { Card, Latin, NUM, Note, TD, Table, num, usePharmacyText } from "./parts"

/** Loaded when Receive batch is pressed. */
const ReceiveBatchLive = dynamic(() => import("./receive-batch-live").then((m) => m.ReceiveBatchLive), { ssr: false })

const PER_PAGE = 20
const SKELETON_ROWS = 7

const load = async (page: number, signal: AbortSignal) => {
  const res = await listPharmacySuppliers((page - 1) * PER_PAGE, signal)
  return { data: res.data, meta: { page, last_page: res.meta.next === null ? page : page + 1, total: res.meta.total } }
}

/**
 * Pharmacy · Suppliers on the API (PHA-06): the suppliers of Stock over every branch the user may see, the most batches in stock first, 20 at a time (D84).
 * A row opens Batches & expiry with that supplier, over the same branches. Contact is the orders email of Stock (D10).
 */
export function PharmacySuppliersLive() {
  const t = useTranslations("pharmacy")
  const ts = useTranslations("pharmacy.supplierTab")
  const tl = useTranslations("pharmacy.products.live")
  const tp = useTranslations("pharmacy.products")
  const { money, pct, day, ar } = usePharmacyText()
  const router = useRouter()
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiPharmacySupplier, Awaited<ReturnType<typeof load>>>(load, 0)
  // The branches, products and suppliers of the dialog: asked for once, when Receive batch is first pressed.
  const [look, setLook] = React.useState<ApiPharmacyLookups | null>(null)
  const [asking, setAsking] = React.useState(false)
  const [receive, setReceive] = React.useState(false)

  const openReceive = () => {
    if (look) return setReceive(true)
    setAsking(true)
    getPharmacyLookups().then(
      ({ data }) => {
        setAsking(false)
        setLook(data)
        setReceive(true)
      },
      () => {
        setAsking(false)
        toast.error(ts("live.receiveFailed"), { description: tl("errorText"), retry: openReceive })
      }
    )
  }

  const name = (x: ApiPharmacySupplier) => (ar ? x.name_ar : x.name_en)
  const about = (x: ApiPharmacySupplier) => (ar ? x.about_ar : x.about_en)
  const margin = (x: ApiPharmacySupplier) => (x.margin === null ? ts("none") : pct(x.margin))
  const href = (x: ApiPharmacySupplier) => batchesBySupplierHref(String(x.id), true)
  // The supplier with the most written off among those shown (the guide opens their batches).
  const worst = rows.reduce<ApiPharmacySupplier | null>((w, x) => (x.write_offs > (w?.write_offs ?? 0) ? x : w), null)?.id

  return (
    <PharmacyFrame
      tab="suppliers"
      actions={
        can("pharmacy", "create") ? (
          <Button onClick={openReceive} disabled={asking} aria-busy={asking}>
            <Icon name="box-add" size={16} />
            {t("actions.receive")}
          </Button>
        ) : undefined
      }
    >
      <Card flow="ph-sup-table" title={ts("title")} description={ts("text")}>
        {phase === "error" ? (
          <EmptyState
            icon="danger"
            title={ts("live.errorTitle")}
            description={tl("errorText")}
            className="py-10"
            actions={
              <Button variant="outline" onClick={reload}>
                {tl("retry")}
              </Button>
            }
          />
        ) : (
          <>
            <Table
              head={[ts("col.supplier"), ts("col.batches"), ts("col.products"), ts("col.margin"), ts("col.wo"), ts("col.last"), ts("col.contact")]}
              cols={["w-[22%]", "w-[11%] num", "w-[9%] num", "w-[12%] num", "w-[11%] num", "w-[15%]", "w-[20%]"]}
            >
              {phase === "loading" &&
                Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <tr key={i} aria-hidden>
                    <td colSpan={7} className={TD}>
                      <Skeleton className="h-9" />
                    </td>
                  </tr>
                ))}
              {phase === "ready" && rows.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState icon="box" title={ts("empty")} className="py-10" />
                  </td>
                </tr>
              )}
              {rows.map((x) => (
                <tr key={x.id} className="cursor-pointer hover:bg-muted/40" onClick={() => router.push(href(x))}>
                  <td className={TD}>
                    <Link href={href(x)} data-flow={x.id === worst ? "ph-sup-worst" : undefined} onClick={(e) => e.stopPropagation()} aria-label={ts("view", { supplier: name(x) })} className="flex flex-col gap-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <span className="text-sm font-medium text-foreground hover:underline">{name(x)}</span>
                      {about(x) && <span className="text-xs text-muted-foreground">{about(x)}</span>}
                    </Link>
                  </td>
                  <td className={cn(TD, NUM)}>{num(x.batches)}</td>
                  <td className={cn(TD, NUM)}>{num(x.products)}</td>
                  <td className={cn(TD, NUM, x.margin !== null && x.margin < 0.2 && "text-warning")}>{margin(x)}</td>
                  <td className={cn(TD, NUM, x.write_offs > 0 && "text-destructive")}>{x.write_offs > 0 ? <bdi>{money(x.write_offs, { whole: true })}</bdi> : ts("none")}</td>
                  <td className={cn(TD, "ps-6 tabular-nums")}>{x.last_delivery ? day(x.last_delivery) : ts("none")}</td>
                  <td className={TD}>{x.orders_email ? <Latin className="text-xs break-all text-muted-foreground">{x.orders_email}</Latin> : ts("none")}</td>
                </tr>
              ))}
            </Table>
            {phase === "loading" ? (
              <div aria-hidden className="flex flex-col gap-2 xl:hidden">
                {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <EmptyState icon="box" title={ts("empty")} className="py-10 xl:hidden" />
            ) : (
              <ul className="flex flex-col overflow-hidden rounded-lg border xl:hidden">
                {rows.map((x) => (
                  <li key={x.id} className="border-b last:border-b-0">
                    <Link href={href(x)} data-flow={x.id === worst ? "ph-sup-worst" : undefined} className="flex items-center gap-3 px-3.5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium text-foreground">{name(x)}</span>
                        <span className="text-xs text-muted-foreground">{ts("mobileLine", { batches: num(x.batches), products: num(x.products), pct: margin(x) })}</span>
                      </div>
                      {x.write_offs > 0 && (
                        <span className="shrink-0 text-xs text-destructive tabular-nums">
                          <bdi>{money(-x.write_offs, { whole: true })}</bdi>
                        </span>
                      )}
                      <Icon name="arrow-right-1" size={18} className="shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {meta && (meta.page < meta.last_page || rows.length > PER_PAGE || moreFailed) && (
              <div className="flex flex-col items-center gap-2">
                {meta.page < meta.last_page && (
                  <Button variant="outline" onClick={showMore} disabled={more}>
                    {t("actions.showMore")}
                  </Button>
                )}
                {moreFailed && (
                  <p role="alert" className="text-xs text-destructive">
                    {ts("live.moreFailed")}
                  </p>
                )}
                <p className="text-xs text-muted-foreground tabular-nums">{tp("showing", { shown: num(rows.length), total: num(meta.total) })}</p>
              </div>
            )}
          </>
        )}
        <Note>{ts("note")}</Note>
      </Card>
      {receive && look && <ReceiveBatchLive lookups={look} onSaved={reload} onOpenChange={(o) => !o && setReceive(false)} />}
    </PharmacyFrame>
  )
}

"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { can } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { useSuppliers } from "@/modules/stock/store"
import { PHARMACY_TODAY, PNL_SUPPLIERS, SUPPLIER_CONTACT, WINDOW_DAYS, factKey } from "./data"
import { ReceiveBatchDialog } from "./dialogs"
import { PharmacyFrame } from "./frame"
import { batchesBySupplierHref } from "./href"
import { Card, Latin, NUM, Note, TD, Table, ltrRun, usePharmacyText } from "./parts"
import { inWindow, pnlBy } from "./rules"
import { useLedger, usePharmacyBatches, usePharmacyProducts, usePnl30 } from "./store"

/*
 * Pharmacy · Suppliers (tab not drawn; composed from the Products table and the P&L "By supplier" card, as the brief says):
 * one row per supplier with batches in stock, products, margin over the last 30 days, write-offs, last delivery and contact.
 * A row opens Batches & expiry filtered by that supplier.
 */

export function PharmacySuppliers() {
  const t = useTranslations("pharmacy")
  const ts = useTranslations("pharmacy.supplierTab")
  const { b, money, pct, supplier, day } = usePharmacyText()
  const router = useRouter()
  const suppliers = useSuppliers()
  const batches = usePharmacyBatches()
  const products = usePharmacyProducts()
  const { lines, writeOffs, session } = useLedger()
  const { deltaWriteOffs } = usePnl30()
  const [dlg, setDlg] = React.useState(false)

  const rows = React.useMemo(() => {
    const supplierOf = (key: string) => batches.find((x) => x.key === key)?.supplierId
    const by = (x: { productId: string; batchNo: string }) => supplierOf(factKey(x.productId, x.batchNo))
    const sample30 = pnlBy(inWindow(lines, PHARMACY_TODAY, WINDOW_DAYS), inWindow(writeOffs, PHARMACY_TODAY, WINDOW_DAYS), by)
    // The design's figures already count expired packs on the shelf: only the session's change on top of them.
    const sessionBy = pnlBy(session.lines, deltaWriteOffs, by)
    return suppliers
      .map((s) => {
        const theirs = batches.filter((x) => x.supplierId === s.id)
        const inStock = theirs.filter((x) => !x.closed && x.qty > 0)
        const productIds = new Set([...theirs.map((x) => x.productId), ...products.filter((p) => p.suppliers.some((ps) => ps.supplierId === s.id && ps.main)).map((p) => p.id)])
        const design = PNL_SUPPLIERS.find((x) => x.supplierId === s.id)
        const d = sessionBy.get(s.id)
        const revenue = design ? design.revenue + (d?.revenue ?? 0) : (sample30.get(s.id)?.revenue ?? 0)
        const profit = design ? design.profit + (d?.profit ?? 0) : (sample30.get(s.id)?.profit ?? 0)
        const wo = design ? design.writeOffs + (d?.writeOffs ?? 0) : (sample30.get(s.id)?.writeOffs ?? 0)
        const last = theirs.map((x) => x.receivedAt).filter(Boolean).sort().at(-1)
        return { s, inStock: inStock.length, products: productIds.size, margin: revenue ? profit / revenue : undefined, wo, last, contact: SUPPLIER_CONTACT[s.id] }
      })
      .filter((r) => r.inStock || r.products)
      .sort((x, y) => y.inStock - x.inStock)
  }, [suppliers, batches, products, lines, writeOffs, session, deltaWriteOffs])
  // The supplier with the most written off (the guide opens their batches).
  const worst = [...rows].sort((x, y) => y.wo - x.wo)[0]?.s.id

  return (
    <PharmacyFrame
      tab="suppliers"
      actions={
        can("pharmacy", "create") ? (
          <Button data-flow="ph-receive" onClick={() => setDlg(true)}>
            <Icon name="box-add" size={16} />
            {t("actions.receive")}
          </Button>
        ) : undefined
      }
    >
      <Card flow="ph-sup-table" title={ts("title")} description={ts("text")}>
        <Table
          head={[ts("col.supplier"), ts("col.batches"), ts("col.products"), ts("col.margin"), ts("col.wo"), ts("col.last"), ts("col.contact")]}
          cols={["w-[22%]", "w-[11%] num", "w-[9%] num", "w-[12%] num", "w-[11%] num", "w-[15%]", "w-[20%]"]}
        >
          {rows.map((r) => (
            <tr key={r.s.id} className="cursor-pointer hover:bg-muted/40" onClick={() => router.push(batchesBySupplierHref(r.s.id))}>
              <td className={TD}>
                <Link href={batchesBySupplierHref(r.s.id)} data-flow={r.s.id === worst ? "ph-sup-worst" : undefined} onClick={(e) => e.stopPropagation()} aria-label={ts("view", { supplier: supplier(r.s.id) })} className="flex flex-col gap-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <span className="text-sm font-medium text-foreground hover:underline">{supplier(r.s.id)}</span>
                  <span className="text-xs text-muted-foreground">{b(r.s.about)}</span>
                </Link>
              </td>
              <td className={cn(TD, NUM)}>{r.inStock}</td>
              <td className={cn(TD, NUM)}>{r.products}</td>
              <td className={cn(TD, NUM, r.margin !== undefined && r.margin < 0.2 && "text-warning")}>{r.margin !== undefined ? pct(r.margin) : ts("none")}</td>
              <td className={cn(TD, NUM, r.wo > 0 && "text-destructive")}>{r.wo > 0 ? <bdi>{money(r.wo, { whole: true })}</bdi> : ts("none")}</td>
              <td className={cn(TD, "ps-6 tabular-nums")}>{r.last ? day(r.last) : ts("none")}</td>
              <td className={TD}>
                {r.contact ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm text-foreground">{b(r.contact.person)}</span>
                    <Latin className="self-start text-xs text-muted-foreground">{r.contact.phone}</Latin>
                  </div>
                ) : (
                  <Latin className="text-xs text-muted-foreground">{r.s.ordersEmail}</Latin>
                )}
              </td>
            </tr>
          ))}
        </Table>
        <ul className="flex flex-col overflow-hidden rounded-lg border xl:hidden">
          {rows.map((r) => (
            <li key={r.s.id} className="border-b last:border-b-0">
              <Link href={batchesBySupplierHref(r.s.id)} data-flow={r.s.id === worst ? "ph-sup-worst" : undefined} className="flex items-center gap-3 px-3.5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{supplier(r.s.id)}</span>
                  <span className="text-xs text-muted-foreground">{ts("mobileLine", { batches: r.inStock, products: r.products, pct: r.margin !== undefined ? pct(r.margin) : ts("none") })}</span>
                  {r.contact && <span className="text-xs text-muted-foreground">{`${b(r.contact.person)} · ${ltrRun(r.contact.phone)}`}</span>}
                </div>
                {r.wo > 0 && (
                  <span className="shrink-0 text-xs text-destructive tabular-nums">
                    <bdi>{money(-r.wo, { whole: true })}</bdi>
                  </span>
                )}
                <Icon name="arrow-right-1" size={18} className="shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
        <Note>{ts("note")}</Note>
      </Card>
      {dlg && <ReceiveBatchDialog onOpenChange={(o) => !o && setDlg(false)} />}
    </PharmacyFrame>
  )
}

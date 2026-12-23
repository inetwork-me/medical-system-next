"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { RadioGroup } from "radix-ui"

import { csvBlob, saveBlob, stamp, xlsxBook, type XlsxSheet } from "@/lib/export/files"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { BRANCHES, type Product } from "@/modules/stock/data"
import { PHARMACY_TODAY } from "./data"
import { usePharmacyText } from "./parts"
import { batchPnl, expiryBucket, type PBatch } from "./rules"
import { useLedger, usePharmacyBatches, usePharmacyProducts } from "./store"

/*
 * v17.2 Pharmacy export (no design yet — built from the module's own export pattern: Patients/Billing export dialogs).
 * One dialog for batches and products: What (this batch / product · what the list shows · everything in the system),
 * Format (Excel / PDF / CSV) and one option (batches: a row per branch; products: include their batches).
 * Opened from Batches › Export, a batch row's export icon, the "Batch received" toast, Products › Export and the product page.
 * The toast lives outside any screen, so it asks through `openPharmacyExport` and the `PharmacyExportHost` on the page answers.
 */

export type ExportKind = "batches" | "products"
type Scope = "one" | "shown" | "all"
type Format = "excel" | "pdf" | "csv"
export type ExportRequest = { kind: ExportKind; one?: string; shown?: string[] }

const EVENT = "ms:ph-export"
/** Open the export dialog on whichever Pharmacy page is showing (used by toasts). */
export const openPharmacyExport = (req: ExportRequest) => window.dispatchEvent(new CustomEvent<ExportRequest>(EVENT, { detail: req }))

/** Mount once per Pharmacy page: answers `openPharmacyExport` (the received-batch toast). */
export function PharmacyExportHost() {
  const [req, setReq] = React.useState<ExportRequest | null>(null)
  React.useEffect(() => {
    const on = (e: Event) => setReq((e as CustomEvent<ExportRequest>).detail)
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return req ? <PharmacyExportDialog {...req} onOpenChange={(o) => !o && setReq(null)} /> : null
}

/**
 * The dialog. `one` = a batch key or product id (adds "This batch / product" and opens on it); `shown` = the keys / ids the
 * list shows now (adds "What the list shows"). "All" is always there.
 */
export function PharmacyExportDialog({ kind, one, shown, onOpenChange }: ExportRequest & { onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("pharmacy.export")
  const ta = useTranslations("pharmacy.actions")
  const tc = useTranslations("pharmacy.category")
  const { b, ar, supplier, pack, day, branch } = usePharmacyText()
  // Plain figures in files ("1134.50", "-67.00") so Excel and other tools read them as numbers.
  const n2 = (n: number) => n.toFixed(2)
  const batches = usePharmacyBatches()
  const products = usePharmacyProducts()
  const { lines, writeOffs } = useLedger()
  const [scope, setScope] = React.useState<Scope>(one ? "one" : shown ? "shown" : "all")
  const [fmt, setFmt] = React.useState<Format>("excel")
  const [perBranch, setPerBranch] = React.useState(false)
  const [withBatches, setWithBatches] = React.useState(true)
  const [busy, setBusy] = React.useState(false)

  const productOf = (id: string) => products.find((p) => p.id === id)
  const pName = (id: string) => {
    const p = productOf(id)
    return p ? b(p.fullName ?? p.name) : id
  }
  const oneBatch = kind === "batches" && one ? batches.find((x) => x.key === one) : undefined
  const oneProduct = kind === "products" && one ? productOf(one) : undefined

  const batchList = (s: Scope): PBatch[] =>
    s === "one" ? (oneBatch ? [oneBatch] : []) : s === "shown" && shown ? shown.map((k) => batches.find((x) => x.key === k)).filter((x): x is PBatch => !!x) : batches
  const productList = (s: Scope): Product[] =>
    s === "one" ? (oneProduct ? [oneProduct] : []) : s === "shown" && shown ? shown.map(productOf).filter((x): x is Product => !!x) : products
  const count = (s: Scope) => (kind === "batches" ? batchList(s).length : productList(s).length)

  /* ------------------------------------------------------------ rows */
  const status = (x: PBatch) => {
    if (x.closed) return t("status.closed")
    const k = expiryBucket(x, PHARMACY_TODAY)
    if (k === "expired") return t("status.expired")
    if (x.onOffer) return t("status.offer")
    return t(`status.${k === "later" ? "ok" : k}`)
  }
  const split = (x: PBatch) =>
    x.rows
      .filter((r) => r.qty > 0)
      .map((r) => `${branch(r.branch)} ${r.qty}`)
      .join(" · ")
  const batchHead = [t("col.product"), "SKU", t("col.batch"), t("col.supplier"), t("col.invoice"), t("col.received"), t("col.expiry"), perBranch ? t("col.branch") : t("col.branches"), t("col.receivedQty"), t("col.left"), t("col.cost"), t("col.price"), t("col.value"), t("col.status"), t("col.pnl")]
  const batchRows = (list: PBatch[]) =>
    list.flatMap((x) => {
      const sku = productOf(x.productId)?.sku ?? ""
      const base = (where: string, left: number) => [pName(x.productId), sku, x.batchNo, supplier(x.supplierId), x.invoice ?? "", x.receivedAt ? day(x.receivedAt) : "", pack(x.expiry), where, String(x.receivedQty), String(left), n2(x.unitCost), n2(x.sellPrice), n2(left * x.unitCost), status(x), n2(batchPnl(x.key, lines, writeOffs).profit)]
      if (!perBranch) return [base(split(x), x.qty)]
      const rows = x.rows.filter((r) => r.qty > 0)
      return rows.length ? rows.map((r) => base(branch(r.branch), r.qty)) : [base("", x.qty)]
    })

  const openOf = (id: string) => batches.filter((x) => x.productId === id && !x.closed && x.qty > 0)
  const kindWord = (p: Product) => [p.rxOnly ? t("rx") : t("otc"), p.controlled && t("controlled"), p.coldChain && t("fridge")].filter(Boolean).join(" · ")
  const mainSupplier = (p: Product) => (p.suppliers.find((s) => s.main) ?? p.suppliers[0])?.supplierId
  const productHead = [t("col.product"), "SKU", "GTIN", t("col.sfda"), t("col.category"), t("col.type"), t("col.vat"), t("col.cost"), t("col.counter"), t("col.online"), t("col.business"), t("col.maxPrice"), t("col.supplier"), t("col.stock"), t("col.openBatches"), t("col.reorder"), t("col.sold30")]
  const productRows = (list: Product[]) =>
    list.map((p) => {
      const open = openOf(p.id)
      return [
        b(p.fullName ?? p.name),
        p.sku,
        p.gtin ?? "",
        p.sfdaCode ?? "",
        tc(p.category),
        kindWord(p),
        `${p.vatRate}%`,
        n2(p.prices.cost),
        n2(p.prices.counter),
        n2(p.prices.online),
        n2(p.prices.business),
        p.sfdaMaxPrice ? n2(p.sfdaMaxPrice) : "",
        supplier(mainSupplier(p)),
        String(open.reduce((s, x) => s + x.qty, 0)),
        String(open.length),
        BRANCHES.map((br) => `${branch(br)} ${p.reorder[br].point}`).join(" · "),
        String(p.sold30),
      ]
    })

  /* ------------------------------------------------------------ files */
  const run = async () => {
    const ext = { excel: "xlsx", pdf: "pdf", csv: "csv" }[fmt]
    let base: string
    const files: string[] = []
    setBusy(true)
    try {
      if (kind === "batches") {
        const list = batchList(scope)
        base = scope === "one" && oneBatch ? `pharmacy-batch-${oneBatch.batchNo}` : `pharmacy-batches-${scope === "all" ? "all" : "shown"}-${stamp()}`
        const rows = batchRows(list)
        if (fmt === "csv") saveBlob(csvBlob(batchHead, rows), `${base}.csv`)
        else if (fmt === "excel") saveBlob(xlsxBook([{ name: t("sheetBatches"), head: batchHead, rows }], { rtl: ar }), `${base}.xlsx`)
        else saveBlob(await pdfDocument(batchPdf(list), { dir: ar ? "rtl" : "ltr", title: base }), `${base}.pdf`)
        files.push(`${base}.${ext}`)
      } else {
        const list = productList(scope)
        const own = batches.filter((x) => list.some((p) => p.id === x.productId))
        base = scope === "one" && oneProduct ? `pharmacy-product-${oneProduct.sku}` : `pharmacy-products-${scope === "all" ? "all" : "shown"}-${stamp()}`
        const rows = productRows(list)
        if (fmt === "csv") {
          saveBlob(csvBlob(productHead, rows), `${base}.csv`)
          files.push(`${base}.csv`)
          // CSV holds one table: the batches come as a second file.
          if (withBatches) {
            saveBlob(csvBlob(batchHead, batchRows(own)), `${base}-batches.csv`)
            files.push(`${base}-batches.csv`)
          }
        } else if (fmt === "excel") {
          const sheets: XlsxSheet[] = [{ name: t("sheetProducts"), head: productHead, rows }]
          if (withBatches) sheets.push({ name: t("sheetBatches"), head: batchHead, rows: batchRows(own) })
          saveBlob(xlsxBook(sheets, { rtl: ar }), `${base}.xlsx`)
          files.push(`${base}.xlsx`)
        } else {
          saveBlob(await pdfDocument(productPdf(list, own), { dir: ar ? "rtl" : "ltr", title: base }), `${base}.pdf`)
          files.push(`${base}.pdf`)
        }
      }
      onOpenChange(false)
      toast.success(t("done"), { description: t("doneText", { files: files.join(" · "), n: count(scope) }) })
    } catch {
      toast.error(t("failed"), { description: t("failedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }

  // PDF: the page is A4 portrait, so tables keep the columns people read; a single batch / product is a fact sheet.
  const batchPdf = (list: PBatch[]): PdfBlock[] => {
    const x = scope === "one" ? list[0] : undefined
    if (x) {
      return [
        { kind: "title", text: t("pdfBatch", { batch: x.batchNo }) },
        { kind: "meta", text: t("pdfMeta", { date: day(`${PHARMACY_TODAY}T12:00`) }) },
        {
          kind: "kv",
          rows: [
            [t("col.product"), pName(x.productId)],
            ["SKU", productOf(x.productId)?.sku ?? ""],
            [t("col.supplier"), supplier(x.supplierId)],
            [t("col.invoice"), x.invoice ?? "—"],
            [t("col.received"), x.receivedAt ? day(x.receivedAt) : "—"],
            [t("col.expiry"), pack(x.expiry)],
            [t("col.branches"), split(x) || "—"],
            [t("col.receivedQty"), String(x.receivedQty)],
            [t("col.left"), String(x.qty)],
            [t("col.cost"), n2(x.unitCost)],
            [t("col.price"), n2(x.sellPrice)],
            [t("col.value"), n2(x.qty * x.unitCost)],
            [t("col.status"), status(x)],
            [t("col.pnl"), n2(batchPnl(x.key, lines, writeOffs).profit)],
          ],
        },
      ]
    }
    return [
      { kind: "title", text: t("pdfBatches") },
      { kind: "meta", text: t("pdfMetaN", { n: list.length, date: day(`${PHARMACY_TODAY}T12:00`) }) },
      {
        kind: "table",
        head: [t("col.product"), t("col.batch"), t("col.supplier"), t("col.expiry"), t("col.left"), t("col.cost"), t("col.price"), t("col.status")],
        rows: list.map((y) => [pName(y.productId), y.batchNo, supplier(y.supplierId), pack(y.expiry), String(y.qty), n2(y.unitCost), n2(y.sellPrice), status(y)]),
        weights: [3, 1.4, 2, 1.3, 0.8, 1, 1, 1.3],
        endAlign: [4, 5, 6],
      },
    ]
  }
  const productPdf = (list: Product[], own: PBatch[]): PdfBlock[] => {
    const p = scope === "one" ? list[0] : undefined
    const batchTable: PdfBlock = {
      kind: "table",
      head: [t("col.batch"), t("col.expiry"), t("col.supplier"), t("col.left"), t("col.cost"), t("col.price"), t("col.status")],
      rows: own.map((y) => [y.batchNo, pack(y.expiry), supplier(y.supplierId), String(y.qty), n2(y.unitCost), n2(y.sellPrice), status(y)]),
      weights: [1.4, 1.3, 2, 0.8, 1, 1, 1.3],
      endAlign: [3, 4, 5],
    }
    if (p) {
      const row = productRows([p])[0]
      return [
        { kind: "title", text: b(p.fullName ?? p.name) },
        { kind: "meta", text: t("pdfMeta", { date: day(`${PHARMACY_TODAY}T12:00`) }) },
        { kind: "kv", rows: productHead.slice(1).map((h, i) => [h, row[i + 1] || "—"] as [string, string]) },
        ...(withBatches ? [{ kind: "title", text: t("sheetBatches") } as PdfBlock, batchTable] : []),
      ]
    }
    return [
      { kind: "title", text: t("pdfProducts") },
      { kind: "meta", text: t("pdfMetaN", { n: list.length, date: day(`${PHARMACY_TODAY}T12:00`) }) },
      {
        kind: "table",
        head: [t("col.product"), "SKU", t("col.category"), t("col.cost"), t("col.counter"), t("col.stock"), t("col.supplier")],
        rows: list.map((x) => {
          const open = openOf(x.id)
          return [b(x.fullName ?? x.name), x.sku, tc(x.category), n2(x.prices.cost), n2(x.prices.counter), String(open.reduce((s, y) => s + y.qty, 0)), supplier(mainSupplier(x))]
        }),
        weights: [3, 1, 1.3, 0.9, 0.9, 0.8, 2],
        endAlign: [3, 4, 5],
      },
      ...(withBatches ? [{ kind: "title", text: t("sheetBatches") } as PdfBlock, { ...batchTable, head: [t("col.product"), ...batchTable.head], rows: own.map((y, i) => [pName(y.productId), ...(batchTable as { rows: string[][] }).rows[i]]), weights: [2.4, 1.3, 1.2, 1.6, 0.7, 0.9, 0.9, 1.1], endAlign: [4, 5, 6] } as PdfBlock] : []),
    ]
  }

  /* ------------------------------------------------------------ UI */
  const scopes: Scope[] = [...(one ? (["one"] as const) : []), ...(shown ? (["shown"] as const) : []), "all"]
  const scopeTitle = (s: Scope) =>
    s === "one" ? (kind === "batches" ? t("oneBatch", { batch: oneBatch?.batchNo ?? "" }) : t("oneProduct", { name: oneProduct ? b(oneProduct.short) : "" })) : s === "shown" ? t("shown") : kind === "batches" ? t("allBatches") : t("allProducts")
  const scopeHint = (s: Scope) =>
    s === "one" ? (kind === "batches" && oneBatch ? `${pName(oneBatch.productId)} · ${pack(oneBatch.expiry)}` : t("oneProductHint")) : t(kind === "batches" ? "nBatches" : "nProducts", { n: count(s) })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="export"
      title={kind === "batches" ? t("titleBatches") : t("titleProducts")}
      description={kind === "batches" ? t("textBatches") : t("textProducts")}
      width="sm:max-w-125"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ph-x-confirm" onClick={run} loading={busy} disabled={count(scope) === 0}>
          {!busy && <Icon name="export" size={20} />}
          {t("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("what")}</p>
        <RadioGroup.Root data-flow="ph-x-scope" value={scope} onValueChange={(v) => setScope(v as Scope)} className="grid gap-2">
          {scopes.map((s) => (
            <RadioOption key={s} value={s} title={scopeTitle(s)} description={scopeHint(s)} />
          ))}
        </RadioGroup.Root>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("format")}</p>
        <RadioGroup.Root data-flow="ph-x-format" value={fmt} onValueChange={(v) => setFmt(v as Format)} className="grid gap-2">
          <RadioOption value="excel" title="Excel" description={t("excelHint")} />
          <RadioOption value="pdf" title="PDF" description={t("pdfHint")} />
          <RadioOption value="csv" title="CSV" description={kind === "products" && withBatches ? t("csvTwo") : t("csvHint")} />
        </RadioGroup.Root>
      </div>
      {kind === "batches" ? (
        <label data-flow="ph-x-option" className="flex cursor-pointer items-start gap-2 text-sm">
          <Checkbox checked={perBranch} onCheckedChange={(v) => setPerBranch(v === true)} className="mt-0.5" />
          <span className="flex flex-col gap-0.5">
            {t("perBranch")}
            <span className="text-xs text-muted-foreground">{t("perBranchHint")}</span>
          </span>
        </label>
      ) : (
        <label data-flow="ph-x-option" className="flex cursor-pointer items-start gap-2 text-sm">
          <Checkbox checked={withBatches} onCheckedChange={(v) => setWithBatches(v === true)} className="mt-0.5" />
          <span className="flex flex-col gap-0.5">
            {t("withBatches")}
            <span className="text-xs text-muted-foreground">{t("withBatchesHint")}</span>
          </span>
        </label>
      )}
    </ResponsiveDialog>
  )
}

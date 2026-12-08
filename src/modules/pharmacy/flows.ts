import type { FlowDef } from "@/components/flows/logic"

/*
 * Pharmacy guided workflows (v17.0 pilot): a pharmacist at the counter, step by step. Copy: messages/<locale>/pharmacy.json
 * › flows.<key>. Targets are `data-flow` hooks on the Pharmacy screens and dialogs (`ph-…`), plus the shared module tab
 * hooks (`tab-pharmacy-<tab>`). See docs/flows.md.
 */

export const PHARMACY_FLOWS: FlowDef[] = [
  {
    id: "pharmacy.sell",
    ns: "pharmacy",
    key: "sell",
    module: "pharmacy",
    tab: "counter",
    perm: "create",
    minutes: 3,
    articles: ["ph-sell-counter", "ph-change-batch"],
    steps: [
      { key: "newSale", route: "/pharmacy", target: "ph-new-sale", advance: { on: "click" } },
      { key: "search", target: "ph-search", advance: { on: "input" } },
      { key: "add", target: "ph-add", advance: { on: "click" } },
      { key: "recommended", target: "ph-recommended", advance: { on: "next" } },
      { key: "batch", target: "ph-batch", advance: { on: "click" } },
      { key: "pick", target: "ph-batch-options", advance: { on: "click" } },
      { key: "reason", target: "ph-reason", advance: { on: "input" }, optional: true },
      { key: "saveBatch", target: "ph-batch-save", advance: { on: "gone" } },
      { key: "qty", target: "ph-qty", advance: { on: "click" } },
      { key: "method", target: "ph-method", advance: { on: "click" } },
      { key: "pay", target: "ph-pay", advance: { on: "click" } },
    ],
  },
  {
    id: "pharmacy.addProduct",
    ns: "pharmacy",
    key: "addProduct",
    module: "pharmacy",
    tab: "products",
    perm: "create",
    minutes: 4,
    articles: ["ph-add-product", "ph-receive-batch"],
    steps: [
      { key: "open", route: "/pharmacy/products", target: "ph-add-product", advance: { on: "click" } },
      { key: "name", target: "ph-p-name", advance: { on: "input" } },
      { key: "barcode", target: "ph-p-barcode", advance: { on: "input" }, optional: true },
      { key: "category", target: "ph-p-category", advance: { on: "input" } },
      { key: "storage", target: "ph-p-storage", advance: { on: "input" } },
      { key: "rx", target: "ph-p-rx", advance: { on: "next" } },
      { key: "reorder", target: "ph-p-reorder", advance: { on: "input" } },
      { key: "save", target: "ph-p-save", advance: { on: "gone" } },
      { key: "receive", target: "ph-receive", advance: { on: "click" } },
      { key: "product", target: "ph-r-product", advance: { on: "next" } },
      { key: "supplier", target: "ph-r-supplier", advance: { on: "input" } },
      { key: "batchNo", target: "ph-r-batch", advance: { on: "input" } },
      { key: "expiry", target: "ph-r-expiry", advance: { on: "input", match: "^\\d{1,2}/\\d{1,2}/\\d{4}$" } },
      { key: "qty", target: "ph-r-qty", advance: { on: "input", match: "^\\d+$" } },
      { key: "cost", target: "ph-r-cost", advance: { on: "input" } },
      { key: "price", target: "ph-r-price", advance: { on: "input" } },
      { key: "saveBatch", target: "ph-r-save", advance: { on: "gone" } },
      { key: "toBatches", target: "tab-pharmacy-batches", advance: { on: "route", path: "/pharmacy/batches" } },
      { key: "inOrder", target: "ph-new-batch", advance: { on: "next" } },
    ],
  },
  {
    id: "pharmacy.writeOff",
    ns: "pharmacy",
    key: "writeOff",
    module: "pharmacy",
    tab: "batches",
    perm: "edit",
    minutes: 2,
    articles: ["ph-write-off"],
    steps: [
      { key: "expired", route: "/pharmacy/batches", target: '[data-flow="ph-view"] [value="expired"]', advance: { on: "click" } },
      { key: "writeOff", target: "ph-write-off", advance: { on: "click" } },
      { key: "confirm", target: "ph-close-confirm", advance: { on: "gone" } },
      { key: "toPnl", target: "tab-pharmacy-pnl", advance: { on: "route", path: "/pharmacy/pnl" } },
      { key: "effect", target: "ph-pnl-kpis", advance: { on: "next" } },
    ],
  },
]

import type { FlowDef } from "@/components/flows/logic"

/*
 * Stock guided workflows (v17.0 rollout): the storekeeper's jobs, step by step. Copy: messages/<locale>/stock.json ›
 * flows.<key>. Targets are `data-flow` hooks on the Stock screens and dialogs (`st-…`) and the module tab hooks. See
 * docs/flows.md.
 */
export const STOCK_FLOWS: FlowDef[] = [
  {
    id: "stock.order",
    ns: "stock",
    key: "order",
    module: "stock",
    tab: "purchasing",
    perm: "create",
    minutes: 4,
    articles: ["receive-delivery"],
    steps: [
      { key: "new", route: "/stock/purchasing", target: "st-new-po", advance: { on: "click" } },
      { key: "supplier", target: "st-po-supplier", advance: { on: "input" } },
      { key: "branch", target: "st-po-branch", advance: { on: "input" } },
      { key: "summary", target: "st-po-summary", advance: { on: "next" } },
      { key: "send", target: "st-po-send", advance: { on: "gone" } },
      { key: "open", target: "st-po-open", advance: { on: "click" } },
      { key: "receive", target: "st-po-receive", advance: { on: "click" } },
      { key: "lines", target: "st-po-lines", advance: { on: "next" } },
      { key: "confirm", target: "st-po-confirm", advance: { on: "click" } },
      { key: "check", target: "st-receipt-summary", advance: { on: "next" } },
      { key: "confirmReceipt", target: "st-receipt-confirm", advance: { on: "gone" } },
      { key: "delivery", target: "st-po-delivery", advance: { on: "next" } },
    ],
  },
  {
    id: "stock.transfer",
    ns: "stock",
    key: "transfer",
    module: "stock",
    tab: "transfers",
    perm: "create",
    minutes: 3,
    articles: ["move-stock"],
    steps: [
      { key: "new", route: "/stock/transfers", target: "st-new-transfer", advance: { on: "click" } },
      { key: "product", target: "st-tr-product", advance: { on: "input" } },
      { key: "from", target: "st-tr-from", advance: { on: "input" } },
      { key: "to", target: "st-tr-to", advance: { on: "input" } },
      { key: "qty", target: "st-tr-qty", advance: { on: "input", match: "^\\d+$" } },
      { key: "batch", target: "st-tr-batch", advance: { on: "next" } },
      { key: "cold", target: "st-tr-cold", advance: { on: "next" } },
      { key: "send", target: "st-tr-send", advance: { on: "gone" } },
      { key: "row", target: "st-tr-first", advance: { on: "next" } },
      { key: "arrive", target: "st-tr-arrive", advance: { on: "click" } },
      { key: "received", target: "st-tr-first", advance: { on: "next" } },
    ],
  },
  {
    id: "stock.count",
    ns: "stock",
    key: "count",
    module: "stock",
    tab: "counts",
    perm: "edit",
    minutes: 3,
    articles: ["stock-count"],
    steps: [
      { key: "card", route: "/stock/counts", target: "st-count-card", advance: { on: "next" } },
      { key: "diffs", target: "st-count-diffs", advance: { on: "next" } },
      { key: "recount", target: "st-recount", advance: { on: "click" } },
      { key: "finish", target: "st-finish", advance: { on: "click" } },
      { key: "summary", target: "st-finish-summary", advance: { on: "next" } },
      { key: "update", target: "st-finish-update", advance: { on: "next" } },
      { key: "confirm", target: "st-finish-confirm", advance: { on: "gone" } },
      { key: "result", target: "st-count-none", advance: { on: "next" } },
    ],
  },
]

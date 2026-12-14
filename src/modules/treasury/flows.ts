import type { FlowDef } from "@/components/flows/logic"

/*
 * Treasury guided workflows (v17.0 rollout): the cashier's shift, the treasurer's approvals and the accountant's ledger,
 * step by step. Copy: messages/<locale>/treasury.json › flows.<key>. Targets are `data-flow` hooks on the Treasury screens
 * and dialogs (`tr-…`), plus raw selectors scoped inside a hooked container (filters, a mobile list's rows). See docs/flows.md.
 */

export const TREASURY_FLOWS: FlowDef[] = [
  {
    id: "treasury.openShift",
    ns: "treasury",
    key: "openShift",
    module: "treasury",
    tab: "shifts",
    perm: "create",
    minutes: 2,
    articles: ["open-shift"],
    steps: [
      { key: "open", route: "/treasury/shifts", target: "tr-open-shift", advance: { on: "click" } },
      { key: "treasury", target: "tr-os-treasury", advance: { on: "input" }, optional: true, waitMs: 1500 },
      { key: "float", target: "tr-os-float", advance: { on: "input", match: "^[\\d,.]+$" } },
      { key: "cashier", target: "tr-os-cashier", advance: { on: "input" } },
      { key: "witness", target: "tr-os-witness", advance: { on: "next" } },
      { key: "print", target: "tr-os-print", advance: { on: "next" } },
      { key: "save", target: "tr-os-save", advance: { on: "gone" } },
      // The new shift comes first in Shifts today (the whole list fills the screen, so point at its row).
      { key: "listed", target: '[data-flow="tr-shifts"] tbody > tr:first-child, [data-flow="tr-shifts-mlist"] li:first-child', advance: { on: "next" } },
    ],
  },
  {
    id: "treasury.handOver",
    ns: "treasury",
    key: "handOver",
    module: "treasury",
    tab: "shifts",
    perm: "create",
    minutes: 3,
    articles: ["hand-over-drawer"],
    steps: [
      { key: "open", route: "/treasury/shifts", target: '[data-flow="tr-shift-open"], [data-flow="tr-shifts-mlist"] a', advance: { on: "route", path: "/treasury/shifts/shift" } },
      { key: "adds", target: "tr-ho-adds", advance: { on: "next" } },
      { key: "hand", target: "tr-hand", advance: { on: "click" } },
      { key: "expected", target: "tr-hd-expected", advance: { on: "next" } },
      { key: "count", target: "tr-hd-notes", advance: { on: "next" } },
      { key: "counted", target: "tr-hd-counted", advance: { on: "next" } },
      { key: "note", target: "tr-hd-note", advance: { on: "input" }, optional: true },
      { key: "save", target: "tr-hd-save", advance: { on: "gone" } },
      // Difference (3rd tile), keeping Counted (2nd) clear: on a phone the four tiles stack taller than the screen.
      { key: "result", target: '[data-flow="tr-ho-kpis"] > :nth-child(3)', avoid: '[data-flow="tr-ho-kpis"] > :nth-child(2)', advance: { on: "next" } },
    ],
  },
  {
    id: "treasury.approveDiscount",
    ns: "treasury",
    key: "approveDiscount",
    module: "treasury",
    tab: "requests",
    perm: "approve",
    minutes: 2,
    articles: ["approve-discount"],
    steps: [
      { key: "kpis", route: "/treasury/requests", target: "tr-rq-kpis", advance: { on: "next" } },
      { key: "discounts", target: '[data-flow="tr-rq-filters"] [value="discounts"]', advance: { on: "click" } },
      { key: "review", target: '[data-flow="tr-rq-review"], [data-flow="tr-rq-mlist"] li :is(a, button)', advance: { on: "click" } },
      { key: "summary", target: "tr-dc-summary", advance: { on: "next" } },
      { key: "limit", target: "tr-dc-limit", advance: { on: "next" } },
      { key: "note", target: "tr-dc-note", advance: { on: "input" }, optional: true },
      { key: "approve", target: "tr-dc-approve", advance: { on: "gone" } },
      // The Done today tile (last), not the whole KPI row that stacks taller than a phone screen.
      { key: "done", target: '[data-flow="tr-rq-kpis"] > :last-child', advance: { on: "next" } },
    ],
  },
  {
    id: "treasury.journalEntry",
    ns: "treasury",
    key: "journalEntry",
    module: "treasury",
    tab: "ledger",
    perm: "create",
    minutes: 3,
    steps: [
      { key: "open", route: "/treasury/ledger", target: "tr-lg-new", advance: { on: "click" } },
      { key: "when", target: "tr-je-when", advance: { on: "next" } },
      { key: "desc", target: "tr-je-desc", advance: { on: "input" } },
      { key: "lines", target: "tr-je-lines", advance: { on: "next" } },
      { key: "balance", target: "tr-je-balance", advance: { on: "next" } },
      { key: "send", target: "tr-je-send", advance: { on: "gone" } },
      { key: "pending", target: "tr-lg-pending", advance: { on: "next" } },
    ],
  },
  {
    id: "treasury.printLedger",
    ns: "treasury",
    key: "printLedger",
    module: "treasury",
    tab: "ledger",
    perm: "export",
    minutes: 2,
    articles: ["print-ledger"],
    steps: [
      { key: "account", route: "/treasury/ledger", target: "tr-lg-accounts", advance: { on: "click" } },
      { key: "period", target: "tr-lg-period", advance: { on: "next" } },
      { key: "kpis", target: "tr-lg-kpis", advance: { on: "next" } },
      { key: "export", target: "tr-lg-export", advance: { on: "click" } },
      { key: "scope", target: "tr-ex-scope", advance: { on: "next" } },
      { key: "periodKv", target: "tr-ex-period", advance: { on: "next" } },
      { key: "format", target: "tr-ex-format", advance: { on: "input" } },
      { key: "lang", target: "tr-ex-lang", advance: { on: "input" } },
      { key: "run", target: "tr-ex-run", advance: { on: "gone" } },
      { key: "verify", target: "tr-lg-more", advance: { on: "next" } },
    ],
  },
]

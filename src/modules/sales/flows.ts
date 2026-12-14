import type { FlowDef } from "@/components/flows/logic"

/*
 * Sales guided workflows (v17.0 rollout): the cashier at the counter, the pharmacist dispensing, and the sales team with
 * refill plans and business quotes, step by step. Copy: messages/<locale>/sales.json › flows.<key>. Targets are
 * `data-flow` hooks on the Sales screens and dialogs (`sl-…`), plus raw selectors scoped inside a hooked container
 * (the sale's last line, a mobile list's rows). See docs/flows.md.
 */

export const SALES_FLOWS: FlowDef[] = [
  {
    id: "sales.sell",
    ns: "sales",
    key: "sell",
    module: "sales",
    tab: "counter",
    perm: "create",
    minutes: 2,
    articles: ["sell-counter"],
    steps: [
      { key: "search", route: "/sales/counter", target: "sl-search", advance: { on: "input" } },
      { key: "add", target: "sl-tile", advance: { on: "click" } },
      { key: "qty", target: '[data-flow="sl-lines"] > li:last-child [data-flow="sl-plus"]', advance: { on: "click" } },
      { key: "totals", target: "sl-totals", advance: { on: "next" } },
      { key: "pay", target: "sl-pay", advance: { on: "click" } },
      { key: "method", target: '[data-flow="sl-pay-method"] [value="cash"]', advance: { on: "click" } },
      { key: "charge", target: "sl-charge", advance: { on: "gone" } },
    ],
  },
  {
    id: "sales.dispense",
    ns: "sales",
    key: "dispense",
    module: "sales",
    tab: "pharmacy",
    perm: "create",
    minutes: 3,
    articles: ["dispense-rx"],
    steps: [
      { key: "open", route: "/sales/pharmacy", target: '[data-flow="sl-rx-open"], [data-flow="sl-rx-mlist"] a', advance: { on: "route", path: "/sales/pharmacy/dispense" } },
      { key: "checked", target: "sl-dp-checked", advance: { on: "next" } },
      { key: "items", target: "sl-dp-items", advance: { on: "next" } },
      { key: "scan", target: "sl-dp-serials", advance: { on: "open", selector: '[data-flow="sl-dp-serials-done"]' }, optional: true, waitMs: 2000 },
      { key: "copay", target: "sl-dp-copay", advance: { on: "next" } },
      { key: "dispense", target: "sl-dp-dispense", advance: { on: "click" } },
      { key: "counselled", target: "sl-dd-counselled", advance: { on: "input" } },
      { key: "refill", target: "sl-dd-refill", advance: { on: "next" } },
      { key: "confirm", target: "sl-dd-confirm", advance: { on: "gone" } },
      { key: "handed", target: "sl-dp-done", advance: { on: "next" } },
    ],
  },
  {
    id: "sales.refillPlan",
    ns: "sales",
    key: "refillPlan",
    module: "sales",
    tab: "subscriptions",
    perm: "create",
    minutes: 2,
    articles: ["refill-plan"],
    steps: [
      { key: "add", route: "/sales/subscriptions", target: "sl-add-sub", advance: { on: "click" } },
      { key: "patient", target: "sl-as-patient", advance: { on: "input" } },
      { key: "pick", target: "sl-as-matches", advance: { on: "click" } },
      { key: "plan", target: "sl-as-plan", advance: { on: "input" } },
      { key: "starts", target: "sl-as-starts", advance: { on: "next" } },
      { key: "how", target: "sl-as-how", advance: { on: "click" } },
      { key: "pays", target: "sl-as-pays", advance: { on: "input" }, optional: true, waitMs: 1200 },
      { key: "sms", target: "sl-as-sms", advance: { on: "next" } },
      { key: "save", target: "sl-as-save", advance: { on: "gone" } },
      { key: "listed", target: "sl-subs", advance: { on: "next" } },
    ],
  },
  {
    id: "sales.quote",
    ns: "sales",
    key: "quote",
    module: "sales",
    tab: "accounts",
    perm: "create",
    minutes: 3,
    steps: [
      { key: "open", route: "/sales/accounts", target: '[data-flow="sl-acct-open"], [data-flow="sl-acct-mlist"] a', advance: { on: "route", path: "/sales/accounts/account" } },
      { key: "newQuote", target: "sl-new-quote", advance: { on: "click" } },
      { key: "name", target: "sl-q-name", advance: { on: "input" } },
      { key: "valid", target: "sl-q-valid", advance: { on: "input" } },
      { key: "addItem", target: "sl-q-add", advance: { on: "click" } },
      { key: "search", target: "sl-q-search", advance: { on: "input" }, optional: true },
      { key: "pick", target: "sl-q-items", advance: { on: "click" } },
      { key: "lines", target: "sl-q-lines", advance: { on: "next" } },
      { key: "summary", target: "sl-q-summary", advance: { on: "next" } },
      { key: "send", target: "sl-q-send", advance: { on: "gone" } },
      { key: "sent", target: "sl-quotes", advance: { on: "next" } },
    ],
  },
]

import type { FlowDef } from "@/components/flows/logic"

/*
 * Home care guided workflows (v17.0 rollout): the dispatcher's day, step by step. Copy: messages/<locale>/homeCare.json ›
 * flows.<key>. Targets are `data-flow` hooks on the Home care screens and dialogs (`hc-…`). See docs/flows.md.
 */
export const HOME_CARE_FLOWS: FlowDef[] = [
  {
    id: "homeCare.newRequest",
    ns: "homeCare",
    key: "newRequest",
    module: "homeCare",
    tab: "requests",
    perm: "create",
    minutes: 3,
    articles: ["hc-new-request"],
    steps: [
      { key: "open", route: "/home-care/requests", target: "hc-new-request", advance: { on: "click" } },
      { key: "patient", target: "hc-nr-patient", advance: { on: "input" } },
      { key: "service", target: "hc-nr-service", advance: { on: "input" } },
      { key: "priority", target: "hc-nr-priority", advance: { on: "input" } },
      { key: "when", target: "hc-nr-when", advance: { on: "next" } },
      { key: "address", target: "hc-nr-address", advance: { on: "next" } },
      { key: "needs", target: "hc-nr-needs", advance: { on: "input" } },
      { key: "create", target: "hc-nr-create", advance: { on: "gone" } },
      { key: "row", target: "hc-new-row", advance: { on: "next" } },
    ],
  },
  {
    id: "homeCare.assign",
    ns: "homeCare",
    key: "assign",
    module: "homeCare",
    tab: "requests",
    perm: "edit",
    minutes: 2,
    articles: ["hc-assign"],
    steps: [
      { key: "waiting", route: "/home-care/requests", target: '[data-flow="hc-filter"] [value="waiting"]', advance: { on: "click" } },
      { key: "assign", target: "hc-assign", advance: { on: "click" } },
      { key: "units", target: "hc-as-units", advance: { on: "next" } },
      { key: "order", target: "hc-as-order", advance: { on: "input" } },
      { key: "window", target: "hc-as-window", advance: { on: "input" } },
      { key: "tell", target: "hc-as-tell", advance: { on: "next" } },
      { key: "confirm", target: "hc-as-confirm", advance: { on: "gone" } },
      { key: "assigned", target: '[data-flow="hc-filter"] [value="assigned"]', advance: { on: "click" } },
      // The request just assigned is the newest one, so it heads the Assigned list (table row on desktop, list item on phones).
      { key: "list", target: '[data-flow="hc-requests"] tbody tr:first-child, [data-flow="hc-requests"] ul > li:first-child', advance: { on: "next" } },
    ],
  },
  {
    id: "homeCare.reorder",
    ns: "homeCare",
    key: "reorder",
    module: "homeCare",
    tab: "ambulances",
    perm: "edit",
    minutes: 2,
    articles: ["hc-reorder"],
    steps: [
      { key: "queue", route: "/home-care/ambulances", target: "hc-unit-queue-AMB-02", advance: { on: "click" } },
      { key: "list", target: "hc-queue", advance: { on: "next" } },
      // Drag-reorder can't be done by a guide click: the user drags the handle (or Tabs to it and presses ↓), then Next.
      { key: "move", target: '[data-flow="hc-queue"] [data-handle]', advance: { on: "next" }, avoid: "hc-queue" },
      { key: "told", target: "hc-queue", advance: { on: "next" } },
      { key: "status", target: "hc-status", advance: { on: "next" } },
    ],
  },
  {
    id: "homeCare.visit",
    ns: "homeCare",
    key: "visit",
    module: "homeCare",
    tab: "ambulances",
    perm: "edit",
    minutes: 3,
    articles: ["hc-send-link"],
    steps: [
      { key: "track", route: "/home-care/ambulances", target: "hc-unit-track-AMB-01", advance: { on: "click" } },
      { key: "queue", target: "hc-queue", advance: { on: "next" } },
      { key: "finish", target: "hc-progress", advance: { on: "click" } },
      { key: "leave", target: "hc-progress", advance: { on: "click" } },
      { key: "link", target: "hc-link-note", advance: { on: "next" } },
      { key: "arrive", target: "hc-progress", advance: { on: "click" } },
      { key: "done", target: "hc-progress", advance: { on: "click" } },
      { key: "after", target: "hc-queue", advance: { on: "next" } },
    ],
  },
]

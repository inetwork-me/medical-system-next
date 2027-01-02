import type { FlowDef } from "@/components/flows/logic"

/*
 * Reports guided workflows (v17.0 rollout): build a report, send one on a schedule, submit the MOH monthly return.
 * Copy: messages/<locale>/reports.json › flows.<key>. Targets are `data-flow` hooks on the Reports screens and dialogs
 * (`rp-…`), plus the shared module tab hooks. See docs/flows.md.
 */
export const REPORTS_FLOWS: FlowDef[] = [
  {
    id: "reports.build",
    ns: "reports",
    key: "build",
    module: "reports",
    tab: "library",
    perm: "create",
    minutes: 3,
    articles: ["build-report"],
    steps: [
      { key: "open", route: "/reports/library", target: "rp-new-report", advance: { on: "click" } },
      { key: "source", target: '[data-flow="rp-b-source"] [value="invoices"]', advance: { on: "click" } },
      { key: "show", target: "rp-b-show", advance: { on: "input" } },
      { key: "group", target: "rp-b-group", advance: { on: "input" } },
      { key: "chart", target: "rp-b-chart", advance: { on: "click" } },
      { key: "preview", target: "rp-b-preview", advance: { on: "next" } },
      { key: "run", target: "rp-b-run", advance: { on: "click" } },
      { key: "save", target: "rp-b-save", advance: { on: "click" } },
      { key: "name", target: "rp-s-name", advance: { on: "input" } },
      { key: "who", target: "rp-s-who", advance: { on: "click" } },
      { key: "confirm", target: "rp-s-save", advance: { on: "gone" } },
      { key: "result", target: "rp-report-chart", advance: { on: "next" } },
    ],
  },
  {
    id: "reports.schedule",
    ns: "reports",
    key: "schedule",
    module: "reports",
    tab: "schedules",
    perm: "create",
    minutes: 2,
    articles: ["schedule-report"],
    doneService: true,
    steps: [
      { key: "open", route: "/reports/schedules", target: "rp-new-schedule", advance: { on: "click" } },
      { key: "report", target: "rp-sc-report", advance: { on: "input" } },
      { key: "freq", target: "rp-sc-freq", advance: { on: "click" } },
      { key: "day", target: "rp-sc-day", advance: { on: "input" }, optional: true, waitMs: 1000 },
      { key: "time", target: "rp-sc-time", advance: { on: "input" } },
      { key: "add", target: "rp-sc-add", advance: { on: "input" } },
      { key: "pick", target: "rp-sc-match", advance: { on: "click" }, optional: true, waitMs: 1500 },
      { key: "as", target: "rp-sc-as", advance: { on: "click" } },
      { key: "save", target: "rp-sc-save", advance: { on: "gone" } },
      { key: "result", target: "rp-sch-new", advance: { on: "next" } },
    ],
  },
  {
    id: "reports.mohReturn",
    ns: "reports",
    key: "mohReturn",
    module: "reports",
    tab: "returns",
    perm: "approve",
    minutes: 4,
    articles: ["moh-return"],
    steps: [
      { key: "open", route: "/reports/returns", target: "rp-ret-moh", advance: { on: "click" } },
      { key: "checks", target: "rp-ret-checks", advance: { on: "next" } },
      { key: "addNote", target: "rp-note-add", advance: { on: "click" } },
      { key: "note", target: "rp-note", advance: { on: "input" } },
      { key: "saveNote", target: "rp-note-save", advance: { on: "gone" } },
      { key: "addNote2", target: "rp-note-add", advance: { on: "click" }, optional: true, waitMs: 1500 },
      { key: "note2", target: "rp-note", advance: { on: "input" }, optional: true, waitMs: 1500 },
      { key: "saveNote2", target: "rp-note-save", advance: { on: "gone" }, optional: true, waitMs: 1500 },
      { key: "signOff", target: "rp-sign", advance: { on: "next" } },
    ],
  },
]

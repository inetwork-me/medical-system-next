import type { FlowDef } from "@/components/flows/logic"

/*
 * Lab guided workflows (v17.0 rollout). Copy: messages/<locale>/labs.json › flows.<key>. Targets are `data-flow` hooks
 * on the Lab screens and dialogs (`lb-…`), plus the shared module tab hooks (`tab-lab-<tab>`). The sample day carries
 * the stories: two tubes in transit (Reem's, and Hessa's drawn at 06:05, past its stability limit) and LAB-0142's
 * critical potassium waiting to be called in. See docs/flows.md.
 */

export const LABS_FLOWS: FlowDef[] = [
  {
    id: "lab.receive",
    ns: "labs",
    key: "receive",
    module: "lab",
    tab: "samples",
    perm: "edit",
    minutes: 3,
    articles: ["receive-samples"],
    steps: [
      { key: "open", route: "/lab/samples", target: "lb-scan", advance: { on: "click" } },
      { key: "code", target: "lb-rc-code", advance: { on: "input", match: "^S\\d{10}-\\d{2}$" } },
      { key: "add", target: "lb-rc-add", advance: { on: "click" } },
      { key: "received", target: "lb-rc-list", advance: { on: "next" } },
      { key: "code2", target: "lb-rc-code", advance: { on: "input", match: "^S\\d{10}-\\d{2}$" } },
      { key: "add2", target: "lb-rc-add", advance: { on: "click" } },
      { key: "check", target: "lb-rc-check", advance: { on: "next" } },
      { key: "anyway", target: "lb-rc-anyway", advance: { on: "click" } },
      { key: "note", target: "lb-rc-note", advance: { on: "input" } },
      { key: "noted", target: "lb-rc-noted", advance: { on: "click" } },
      { key: "done", target: "lb-rc-done", advance: { on: "gone" } },
      { key: "tracker", target: "lb-tracker", advance: { on: "next" } },
    ],
  },
  {
    id: "lab.critical",
    ns: "labs",
    key: "critical",
    module: "lab",
    tab: "results",
    perm: "edit",
    minutes: 2,
    articles: ["critical-value"],
    steps: [
      { key: "alert", route: "/lab/results", target: "lb-crit-alert", advance: { on: "next" } },
      { key: "log", target: "lb-log-call", advance: { on: "click" } },
      { key: "details", target: "lb-cc-details", advance: { on: "next" } },
      { key: "spokeTo", target: "lb-cc-spoke", advance: { on: "input" } },
      { key: "how", target: "lb-cc-how", advance: { on: "input" } },
      { key: "time", target: "lb-cc-time", advance: { on: "input", match: "^\\d{2}:\\d{2}$" } },
      { key: "readBack", target: "lb-cc-readback", advance: { on: "input" } },
      { key: "instruction", target: "lb-cc-instruction", advance: { on: "input" }, optional: true },
      { key: "save", target: "lb-cc-save", advance: { on: "gone" } },
      { key: "queue", target: "lb-queue", advance: { on: "next" } },
    ],
  },
  {
    id: "lab.release",
    ns: "labs",
    key: "release",
    module: "lab",
    tab: "results",
    perm: "approve",
    minutes: 3,
    articles: ["release-results"],
    steps: [
      { key: "review", route: "/lab/results", target: "lb-review", advance: { on: "click" } },
      { key: "results", target: "lb-results", advance: { on: "next" } },
      { key: "validate", target: "lb-validate", advance: { on: "click" } },
      { key: "summary", target: "lb-rl-summary", advance: { on: "next" } },
      { key: "channel", target: '[data-flow="lb-rl-send"] [role=radiogroup]', advance: { on: "click" } },
      { key: "send", target: "lb-rl-send", advance: { on: "next" } },
      { key: "comment", target: "lb-rl-comment", advance: { on: "input" }, optional: true },
      { key: "release", target: "lb-rl-save", advance: { on: "gone" } },
      { key: "result", target: "lb-order-header", advance: { on: "next" } },
    ],
  },
]

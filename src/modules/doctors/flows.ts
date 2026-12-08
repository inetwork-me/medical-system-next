import type { FlowDef } from "@/components/flows/logic"

/*
 * Doctors guided workflows (v17.0 rollout): admin and HR cover leave, renew credentials and set hours. Copy:
 * messages/<locale>/doctors.json › flows.<key>. Targets are `data-flow` hooks on the Doctors screens (`dr-…`);
 * `dr-leave-new` / `dr-review-new` mark the leave request added last in this session. See docs/flows.md.
 */

export const DOCTORS_FLOWS: FlowDef[] = [
  {
    id: "doctors.leaveCover",
    ns: "doctors",
    key: "leaveCover",
    module: "doctors",
    tab: "leave",
    perm: "approve",
    minutes: 4,
    articles: ["leave-cover"],
    steps: [
      { key: "add", route: "/doctors/leave", target: "dr-add-leave", advance: { on: "click" } },
      { key: "doctor", target: "dr-l-doctor", advance: { on: "input" } },
      { key: "type", target: "dr-l-type", advance: { on: "input" } },
      { key: "from", target: "dr-l-from", advance: { on: "input", match: "^\\d{1,2}/\\d{1,2}/\\d{4}$" } },
      { key: "until", target: "dr-l-until", advance: { on: "input", match: "^\\d{1,2}/\\d{1,2}/\\d{4}$" } },
      { key: "cover", target: "dr-l-move", advance: { on: "next" } },
      { key: "send", target: "dr-l-send", advance: { on: "gone" } },
      { key: "request", target: "dr-leave-new", advance: { on: "next" } },
      { key: "review", target: "dr-review-new", advance: { on: "click" } },
      { key: "facts", target: "dr-review-facts", advance: { on: "next" } },
      { key: "approve", target: "dr-approve", advance: { on: "gone" } },
      { key: "away", target: "dr-away", advance: { on: "next" } },
    ],
  },
  {
    id: "doctors.renew",
    ns: "doctors",
    key: "renew",
    module: "doctors",
    tab: "credentials",
    perm: "edit",
    minutes: 2,
    articles: ["renew-credential"],
    steps: [
      { key: "tiles", route: "/doctors/credentials", target: "dr-cred-tiles", advance: { on: "next" } },
      { key: "renew", target: "dr-renew-scfhs", advance: { on: "click" } },
      { key: "number", target: "dr-r-number", advance: { on: "input" } },
      { key: "expiry", target: "dr-r-expiry", advance: { on: "input", match: "^\\d{1,2}/\\d{1,2}/\\d{4}$" } },
      { key: "issuer", target: "dr-r-issuer", advance: { on: "input" } },
      { key: "file", target: "dr-r-file", advance: { on: "next" } },
      { key: "save", target: "dr-r-save", advance: { on: "gone" } },
      { key: "result", target: "dr-cred-tiles", advance: { on: "next" } },
    ],
  },
  {
    id: "doctors.hours",
    ns: "doctors",
    key: "hours",
    module: "doctors",
    tab: "list",
    perm: "edit",
    minutes: 3,
    articles: ["doctor-hours"],
    steps: [
      { key: "open", route: "/doctors", target: "dr-open", advance: { on: "click" } },
      { key: "schedule", target: "dr-dtab-schedule", advance: { on: "click" } },
      { key: "edit", target: "dr-edit-hours", advance: { on: "click" } },
      { key: "applies", target: "dr-h-applies", advance: { on: "input" } },
      { key: "days", target: "dr-h-days", advance: { on: "next" } },
      { key: "end", target: "dr-h-to", advance: { on: "input" } },
      { key: "copy", target: "dr-h-copy", advance: { on: "click" } },
      { key: "summary", target: "dr-h-summary", advance: { on: "next" } },
      { key: "save", target: "dr-h-save", advance: { on: "gone" } },
      { key: "result", target: "dr-weekly", advance: { on: "next" } },
    ],
  },
]

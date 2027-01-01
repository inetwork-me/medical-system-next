import type { FlowDef } from "@/components/flows/logic"

/*
 * Clinics guided workflows (v17.0 rollout): admin adds and pauses clinics; finance changes service prices. Copy:
 * messages/<locale>/clinics.json › flows.<key>. Targets are `data-flow` hooks on the Clinics screens (`cl-…`); the clinic
 * form's fields carry `cl-f-<field>`, the clinic page tabs `cl-ctab-<tab>`. See docs/flows.md.
 */

export const CLINICS_FLOWS: FlowDef[] = [
  {
    id: "clinics.add",
    ns: "clinics",
    key: "add",
    module: "clinics",
    tab: "list",
    perm: "create",
    minutes: 3,
    steps: [
      { key: "open", route: "/clinics", target: "cl-add", advance: { on: "click" } },
      { key: "specialty", target: "cl-f-specialty", advance: { on: "input" } },
      { key: "names", target: "cl-f-nameEn", advance: { on: "input" } },
      { key: "head", target: "cl-f-head", advance: { on: "input" } },
      { key: "branch", target: "cl-f-branch", advance: { on: "input" } },
      { key: "place", target: "cl-f-place", advance: { on: "input" }, optional: true },
      { key: "ext", target: "cl-f-ext", advance: { on: "input", match: "^\\d{4}$" }, optional: true },
      { key: "booking", target: "cl-f-booking", advance: { on: "next" } },
      { key: "checklist", target: "cl-checklist", advance: { on: "next" } },
      { key: "create", target: "cl-create", advance: { on: "click" } },
      { key: "result", target: "cl-checklist", advance: { on: "next" } },
    ],
  },
  {
    id: "clinics.prices",
    ns: "clinics",
    key: "prices",
    module: "clinics",
    tab: "list",
    perm: "edit",
    minutes: 2,
    articles: ["service-prices"],
    steps: [
      { key: "open", route: "/clinics", target: "cl-open", advance: { on: "click" } },
      { key: "services", target: "cl-ctab-services", advance: { on: "click" } },
      { key: "edit", target: "cl-price-edit", advance: { on: "click" } },
      { key: "cash", target: "cl-e-cash", advance: { on: "input", match: "^\\d+$" } },
      { key: "insurers", target: "cl-e-prices", advance: { on: "next" } },
      { key: "from", target: "cl-e-from", advance: { on: "input" } },
      { key: "save", target: "cl-e-save", advance: { on: "gone" } },
      { key: "result", target: "cl-price-row", advance: { on: "next" } },
    ],
  },
  {
    id: "clinics.pause",
    ns: "clinics",
    key: "pause",
    module: "clinics",
    tab: "list",
    perm: "edit",
    minutes: 3,
    articles: ["pause-clinic"],
    doneService: true,
    steps: [
      { key: "open", route: "/clinics", target: "cl-open", advance: { on: "click" } },
      { key: "settings", target: "cl-ctab-settings", advance: { on: "click" } },
      { key: "pause", target: "cl-pause", advance: { on: "click" } },
      { key: "from", target: "cl-p-from", advance: { on: "input" } },
      { key: "until", target: "cl-p-until", advance: { on: "input" } },
      { key: "reason", target: "cl-p-reason", advance: { on: "input" } },
      { key: "bookings", target: "cl-p-move", advance: { on: "next" }, service: true },
      { key: "confirm", target: "cl-p-confirm", advance: { on: "gone" }, service: true },
      { key: "result", target: "cl-danger", advance: { on: "next" } },
    ],
  },
]

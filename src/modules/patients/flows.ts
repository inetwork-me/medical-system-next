import type { FlowDef } from "@/components/flows/logic"

/*
 * Patients guided workflows (v17.0 rollout): reception registers and messages patients; an admin merges duplicate files.
 * Copy: messages/<locale>/patients.json › flows.<key>. Targets are `data-flow` hooks on the Patients screens (`pt-…`); the
 * wizard's fields carry `pt-f-<field>` from the shared field wrapper (edit/fields.tsx). The wizard's Next / Create steps finish when
 * the next page shows, so a step that fails validation keeps the guide on Next. See docs/flows.md.
 */

export const PATIENTS_FLOWS: FlowDef[] = [
  {
    id: "patients.register",
    ns: "patients",
    key: "register",
    module: "patients",
    tab: "list",
    perm: "create",
    minutes: 4,
    articles: ["register-patient"],
    doneService: true,
    steps: [
      { key: "open", route: "/patients", target: "pt-add", advance: { on: "click" } },
      { key: "nameEn", target: "pt-f-nameEn", advance: { on: "input" } },
      { key: "nameAr", target: "pt-f-nameAr", advance: { on: "input" } },
      { key: "gender", target: "pt-f-gender", advance: { on: "click" } },
      { key: "birth", target: "pt-f-birthDate", advance: { on: "input", match: "^\\d{1,2}/\\d{1,2}/\\d{4}$" } },
      { key: "id", target: "pt-f-idNumber", advance: { on: "input", match: "^[\\d ]{12}$|^[A-Z0-9]{6,9}$" } },
      { key: "next1", target: "pt-next", advance: { on: "open", selector: '[data-flow="pt-f-mobile"]' } },
      { key: "mobile", target: "pt-f-mobile", advance: { on: "input" } },
      { key: "district", target: "pt-f-district", advance: { on: "input" } },
      { key: "street", target: "pt-f-street", advance: { on: "input" } },
      { key: "next2", target: "pt-next", advance: { on: "open", selector: '[data-flow="pt-f-payment"]' } },
      { key: "payment", target: "pt-f-payment", advance: { on: "click" }, avoid: "pt-f-insurer" },
      { key: "next3", target: "pt-next", advance: { on: "open", selector: '[data-flow="pt-review"]' } },
      { key: "review", target: "pt-review", advance: { on: "next" } },
      { key: "consent", target: "pt-f-consent", advance: { on: "input" } },
      { key: "create", target: "pt-create", advance: { on: "open", selector: '[data-flow="pt-done"]' } },
      { key: "done", target: "pt-done", advance: { on: "next" } },
    ],
  },
  {
    id: "patients.bulk",
    ns: "patients",
    key: "bulk",
    module: "patients",
    tab: "list",
    perm: "export",
    minutes: 3,
    articles: ["bulk-patients"],
    // Phones have no row boxes: a long press on a card starts picking (then taps add more), so the pick steps finish when the
    // selection bar shows, and the targets also match the mobile cards (`pt-rows` is the table body and the card list).
    steps: [
      { key: "tick1", route: "/patients", target: "pt-row-check", advance: { on: "open", selector: '[data-flow="pt-b-export"]' } },
      { key: "tick2", target: '[data-flow="pt-rows"] > :nth-child(2) [data-flow="pt-row-check"]', advance: { on: "click" } },
      { key: "tick3", target: '[data-flow="pt-rows"] > :nth-child(3) [data-flow="pt-row-check"]', advance: { on: "click" } },
      { key: "message", target: "pt-b-message", advance: { on: "click" } },
      { key: "via", target: "pt-m-via", advance: { on: "input" } },
      { key: "template", target: "pt-m-tpl", advance: { on: "input" } },
      { key: "body", target: "pt-m-body", advance: { on: "next" } },
      { key: "send", target: "pt-m-send", advance: { on: "gone" } },
      { key: "all", target: '[data-flow="pt-check-all"], li[data-flow="pt-row-check"]', advance: { on: "open", selector: '[data-flow="pt-b-export"]' } },
      { key: "export", target: "pt-b-export", advance: { on: "click" } },
      { key: "format", target: "pt-x-format", advance: { on: "click" } },
      { key: "columns", target: "pt-x-cols", advance: { on: "next" } },
      { key: "confirm", target: "pt-x-confirm", advance: { on: "gone" } },
    ],
  },
  {
    id: "patients.merge",
    ns: "patients",
    key: "merge",
    module: "patients",
    tab: "list",
    perm: "edit",
    minutes: 3,
    articles: ["merge-patients"],
    // On phones the card opens the patient's file, whose Attention card has the same Review & merge link (`pt-sheet-merge`).
    steps: [
      { key: "chip", route: "/patients", target: "pt-chip-duplicate", advance: { on: "click" } },
      { key: "view", target: "pt-row-view", advance: { on: "click" } },
      { key: "review", target: "pt-sheet-merge", advance: { on: "click" } },
      { key: "heads", target: "pt-merge-heads", advance: { on: "next" } },
      { key: "pick", target: '[data-flow="pt-merge-rows"] [role=radiogroup]', advance: { on: "click" } },
      { key: "after", target: "pt-merge-after", advance: { on: "next" } },
      { key: "merge", target: "pt-merge", advance: { on: "click" } },
      { key: "confirm", target: "pt-merge-confirm", advance: { on: "gone" } },
    ],
  },
]

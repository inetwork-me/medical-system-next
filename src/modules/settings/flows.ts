import type { FlowDef } from "@/components/flows/logic"

/*
 * Settings guided workflows (v17.0 rollout): invite a user, change what a role can do, turn a module off for a branch (and
 * back on, so the demo stays whole), renew the ZATCA certificate. Copy: messages/<locale>/settings.json › flows.<key>.
 * Targets are `data-flow` hooks on the Settings screens and dialogs (`se-…`). See docs/flows.md.
 */
export const SETTINGS_FLOWS: FlowDef[] = [
  {
    id: "settings.invite",
    ns: "settings",
    key: "invite",
    module: "settings",
    tab: "users",
    perm: "edit",
    minutes: 2,
    articles: ["invite-user"],
    doneService: true,
    steps: [
      { key: "open", route: "/settings/users", target: "se-invite", advance: { on: "click" } },
      { key: "name", target: "se-inv-name", advance: { on: "input" } },
      { key: "mobile", target: "se-inv-mobile", advance: { on: "input", match: "^05\\d{8}$" } },
      { key: "email", target: "se-inv-email", advance: { on: "input", match: "^[^\\s@]+@[^\\s@]+\\.[a-z]{2,}$" } },
      { key: "role", target: "se-inv-role", advance: { on: "input" } },
      { key: "branch", target: "se-inv-branch", advance: { on: "input" } },
      { key: "clinic", target: "se-inv-clinic", advance: { on: "input" }, optional: true },
      { key: "send", target: "se-inv-send", advance: { on: "gone" } },
      { key: "invited", target: '[data-flow="se-users-filter"] [value="invited"]', advance: { on: "click" } },
      { key: "result", target: "se-new-user", advance: { on: "next" } },
    ],
  },
  {
    id: "settings.role",
    ns: "settings",
    key: "role",
    module: "settings",
    tab: "roles",
    perm: "edit",
    minutes: 2,
    articles: ["role-permissions"],
    steps: [
      { key: "role", route: "/settings/roles?role=reception", target: "se-role-reception", advance: { on: "next" } },
      { key: "row", target: "se-mrow-patients", advance: { on: "click" }, optional: true, waitMs: 1000 },
      { key: "cell", target: "se-cell-patients-export", advance: { on: "click" } },
      { key: "sheetDone", target: "se-sheet-done", advance: { on: "gone" }, optional: true, waitMs: 1000 },
      { key: "save", target: "se-roles-save", advance: { on: "click" } },
      { key: "result", target: "se-perm-patients", advance: { on: "next" } },
    ],
  },
  {
    id: "settings.moduleOff",
    ns: "settings",
    key: "moduleOff",
    module: "settings",
    tab: "modules",
    perm: "edit",
    minutes: 3,
    articles: ["module-off"],
    steps: [
      { key: "branch", route: "/settings/modules", target: '[data-flow="se-mod-branch"] [value="jeddah"]', advance: { on: "click" } },
      { key: "switch", target: "se-mod-physiotherapy", advance: { on: "click" } },
      { key: "what", target: "se-off-what", advance: { on: "next" } },
      { key: "when", target: '[data-flow="se-off-when"] [value="now"]', advance: { on: "click" } },
      { key: "confirm", target: "se-off-confirm", advance: { on: "gone" } },
      { key: "off", target: "se-mod-row-physiotherapy", advance: { on: "next" } },
      { key: "backOn", target: "se-mod-physiotherapy", advance: { on: "click" } },
    ],
  },
  {
    id: "settings.zatca",
    ns: "settings",
    key: "zatca",
    module: "settings",
    tab: "integrations",
    perm: "edit",
    minutes: 2,
    articles: ["zatca-renew"],
    steps: [
      { key: "open", route: "/settings/integrations", target: "se-zatca-manage", advance: { on: "click" } },
      { key: "units", target: "se-zatca-units", advance: { on: "next" } },
      { key: "renew", target: "se-zatca-renew", advance: { on: "click" } },
      { key: "otp", target: "se-zatca-otp", advance: { on: "input", match: "^\\d{6}$" } },
      { key: "confirm", target: "se-zatca-renew-btn", advance: { on: "gone" } },
      { key: "result", target: "se-zatca-units", advance: { on: "next" } },
    ],
  },
]

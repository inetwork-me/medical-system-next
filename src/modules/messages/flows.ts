import type { FlowDef } from "@/components/flows/logic"

/*
 * Messages guided workflows (v17.0 rollout): reply to a patient, message a patient on WhatsApp with a template, set up a
 * shared mailbox. Copy: messages/<locale>/messages.json › flows.<key>. Targets are `data-flow` hooks on the Messages
 * screens and dialogs (`ms-…`). See docs/flows.md.
 */
export const MESSAGES_FLOWS: FlowDef[] = [
  {
    id: "messages.reply",
    ns: "messages",
    key: "reply",
    module: "messages",
    tab: "patients",
    perm: "create",
    minutes: 2,
    articles: ["reply-patient"],
    steps: [
      { key: "replies", route: "/messages/patients", target: '[data-flow="ms-pt-filter"] [value="replies"]', advance: { on: "click" } },
      { key: "thread", target: "ms-pt-row", advance: { on: "click" } },
      { key: "read", target: "ms-pt-thread", advance: { on: "next" } },
      { key: "chip", target: "ms-pt-chips", advance: { on: "click" } },
      { key: "text", target: "ms-pt-text", advance: { on: "input" }, optional: true },
      { key: "send", target: "ms-pt-send", advance: { on: "click" } },
      { key: "sent", target: "ms-pt-thread", advance: { on: "next" } },
    ],
  },
  {
    id: "messages.whatsapp",
    ns: "messages",
    key: "whatsapp",
    module: "messages",
    tab: "patients",
    perm: "create",
    minutes: 2,
    articles: ["whatsapp"],
    steps: [
      { key: "open", route: "/messages/patients", target: "ms-message-patient", advance: { on: "click" } },
      { key: "patient", target: "ms-pm-patient", advance: { on: "input" } },
      { key: "pick", target: "ms-pm-hits", advance: { on: "click" } },
      { key: "channel", target: "ms-pm-channel", advance: { on: "click" } },
      { key: "template", target: "ms-pm-template", advance: { on: "input" } },
      { key: "message", target: "ms-pm-message", advance: { on: "input" } },
      { key: "send", target: "ms-pm-send", advance: { on: "gone" } },
      { key: "sent", target: "ms-pt-thread", advance: { on: "next" } },
    ],
  },
  {
    id: "messages.sharedMailbox",
    ns: "messages",
    key: "sharedMailbox",
    module: "messages",
    tab: "accounts",
    perm: "edit",
    minutes: 3,
    articles: ["shared-mailbox"],
    steps: [
      { key: "open", route: "/messages/accounts", target: "ms-new-shared", advance: { on: "click" } },
      { key: "address", target: "ms-ns-address", advance: { on: "input" } },
      { key: "display", target: "ms-ns-display", advance: { on: "input" } },
      { key: "branch", target: "ms-ns-branch", advance: { on: "input" } },
      { key: "who", target: "ms-ns-who", advance: { on: "click" } },
      { key: "role", target: "ms-ns-role", advance: { on: "input" } },
      { key: "access", target: "ms-ns-access", advance: { on: "input" } },
      { key: "create", target: "ms-ns-create", advance: { on: "gone" } },
      { key: "result", target: "ms-new-box", advance: { on: "next" } },
    ],
  },
]

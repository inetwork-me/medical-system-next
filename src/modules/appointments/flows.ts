import type { FlowDef } from "@/components/flows/logic"

/*
 * Appointments guided workflows (v17.0 rollout, v17.1 every task): reception books, moves, cancels and runs the day; the
 * nurse runs a home visit; a manager adds time off and reads the reports. Copy: messages/<locale>/appointments.json ›
 * flows.<key>. Targets are `data-flow` hooks on the Appointments screens (`ap-…`), and for the follow-up the patient file's
 * hooks (`pt-…`), where that booking happens. `ap-fresh` is the booking made or moved last in this session (the calendar
 * rings it); `ap-booked` is any booked or confirmed clinic visit on the calendar, `ap-noshow` a missed one, `ap-home-due` a
 * home vaccination nobody has set off for yet. List rows: `ap-l-row-open` (still to come), `ap-l-row-noShow`; their menu
 * items are `ap-l-m-<action>`. See docs/flows.md.
 */

/** Sat 14 Nov: the demo day with one no-show (Dr. Khaled Mansour, 09:15). */
const MISSED_DAY = "/appointments?date=2026-11-14"
/** Wed 18 Nov: the demo day with home visits (Sara Ahmed's flu shot at 08:40 is still to go). */
const HOME_DAY = "/appointments?date=2026-11-18"

/** `hook` once no toast is showing. */
const AFTER_TOAST = (hook: string) => `body:not(:has([data-toast-id])) [data-flow="${hook}"]`
/** A report's period select: the first field of its filters row (the only one on phones). */
const PERIOD = '[data-flow="ap-rp-filters"] [role="combobox"]'
/** Waiting room column: its tab below xl, the column itself on wide screens (the first visible one is used). */
const TAB = (c: string) => `[data-flow="ap-w-tab-${c}"], [data-flow="ap-w-col-${c}"] > header`
/** Phone tabs sit under the Undo toasts of the last action: ring a tab once the toasts are gone (desktop headers right away). */
const TAB_AFTER_TOAST = (c: string) => `body:not(:has([data-toast-id])) [data-flow="ap-w-tab-${c}"], [data-flow="ap-w-col-${c}"] > header`

export const APPOINTMENTS_FLOWS: FlowDef[] = [
  {
    id: "appointments.book",
    ns: "appointments",
    key: "book",
    module: "appointments",
    tab: "calendar",
    perm: "create",
    minutes: 3,
    steps: [
      { key: "open", route: "/appointments", target: "ap-new", advance: { on: "click" } },
      { key: "search", target: "ap-n-search", advance: { on: "input" } },
      { key: "pick", target: "ap-n-results", advance: { on: "click" } },
      { key: "clinic", target: "ap-n-clinic", advance: { on: "input" } },
      { key: "doctor", target: "ap-n-doctor", advance: { on: "input" } },
      { key: "service", target: "ap-n-service", advance: { on: "input" } },
      { key: "visit", target: "ap-n-visit", advance: { on: "next" } },
      { key: "day", target: "ap-month", advance: { on: "click" } },
      { key: "time", target: "ap-slots", advance: { on: "click" } },
      { key: "reminders", target: "ap-n-reminders", advance: { on: "next" } },
      { key: "book", target: "ap-n-book", advance: { on: "click" } },
      { key: "result", target: "ap-fresh", advance: { on: "next" }, optional: true },
    ],
  },
  {
    id: "appointments.followUp",
    ns: "appointments",
    key: "followUp",
    module: "appointments",
    perm: "create",
    minutes: 2,
    articles: ["book-followup"],
    steps: [
      { key: "visits", route: "/patients/file?id=004891", target: "pt-ptab-visits", advance: { on: "click" } },
      { key: "completed", target: "pt-v-chip-completed", advance: { on: "click" } },
      { key: "open", target: "pt-v-view", advance: { on: "click" } },
      { key: "followUp", target: "pt-v-followup", advance: { on: "click" } },
      { key: "clinic", target: "pt-bk-clinic", advance: { on: "input" } },
      { key: "doctor", target: "pt-bk-doctor", advance: { on: "input" } },
      { key: "service", target: "pt-bk-service", advance: { on: "input" } },
      { key: "day", target: "pt-slot-day", advance: { on: "click" } },
      { key: "time", target: "pt-slot-times", advance: { on: "click" } },
      { key: "confirm", target: "pt-bk-confirm", advance: { on: "gone" } },
      { key: "upcoming", target: "pt-v-chip-upcoming", advance: { on: "click" } },
    ],
  },
  {
    id: "appointments.reschedule",
    ns: "appointments",
    key: "reschedule",
    module: "appointments",
    tab: "calendar",
    perm: "edit",
    minutes: 2,
    articles: ["move-bookings"],
    steps: [
      { key: "open", route: "/appointments", target: "ap-booked", advance: { on: "click" } },
      { key: "reschedule", target: "ap-d-reschedule", advance: { on: "click" } },
      { key: "current", target: "ap-r-current", advance: { on: "next" } },
      { key: "day", target: "ap-month", advance: { on: "click" } },
      { key: "time", target: "ap-slots", advance: { on: "click" } },
      { key: "confirm", target: "ap-r-confirm", advance: { on: "gone" } },
    ],
  },
  {
    id: "appointments.waitingRoom",
    ns: "appointments",
    key: "waitingRoom",
    module: "appointments",
    tab: "waiting",
    perm: "edit",
    minutes: 3,
    articles: ["waiting-room"],
    steps: [
      // Below xl the four columns are tabs. Each tab step finishes once that column's button shows: on wide screens, where
      // every column shows, at once; on tablets and phones when the tab is opened.
      { key: "tabExpected", route: "/appointments/waiting-room", target: TAB("expected"), advance: { on: "open", selector: '[data-flow="ap-w-checkin"]' } },
      { key: "checkIn", route: "/appointments/waiting-room", target: "ap-w-checkin", advance: { on: "click" } },
      { key: "pay", target: "ap-ci-pay", advance: { on: "click" } },
      { key: "room", target: "ap-ci-room", advance: { on: "input" } },
      { key: "confirm", target: "ap-ci-confirm", advance: { on: "gone" } },
      { key: "tabWaiting", target: TAB_AFTER_TOAST("waiting"), waitMs: 12000, advance: { on: "open", selector: '[data-flow="ap-w-callin"]' } },
      // The first card (longest wait), not the whole column: on a phone the column fills the screen and the card would cover it.
      { key: "waiting", target: '[data-flow="ap-w-col-waiting"] li:first-child', advance: { on: "next" } },
      { key: "callIn", target: "ap-w-callin", advance: { on: "click" } },
      { key: "tabWith", target: TAB_AFTER_TOAST("withDoctor"), waitMs: 12000, advance: { on: "open", selector: '[data-flow="ap-w-finish"]' } },
      { key: "finish", target: "ap-w-finish", advance: { on: "click" } },
      { key: "tabDone", target: TAB_AFTER_TOAST("done"), waitMs: 12000, advance: { on: "open", selector: '[data-flow="ap-w-collect"]' } },
      { key: "collect", target: "ap-w-collect", advance: { on: "click" } },
    ],
  },
  {
    id: "appointments.homeVisit",
    ns: "appointments",
    key: "homeVisit",
    module: "appointments",
    perm: "create",
    minutes: 4,
    steps: [
      { key: "search", route: "/appointments/new?clinic=homecare", target: "ap-n-search", advance: { on: "input" } },
      { key: "pick", target: "ap-n-results", advance: { on: "click" } },
      { key: "clinic", target: "ap-n-clinic", advance: { on: "input" } },
      { key: "visit", target: '[data-flow="ap-n-visit"] [value="home"]', advance: { on: "click" } },
      { key: "staff", target: "ap-n-doctor", advance: { on: "input" } },
      { key: "service", target: "ap-n-service", advance: { on: "input" } },
      { key: "address", target: "ap-n-address", advance: { on: "input" } },
      { key: "phone", target: "ap-n-phone", advance: { on: "input" } },
      { key: "access", target: "ap-n-access", advance: { on: "input" }, optional: true },
      { key: "day", target: "ap-month", advance: { on: "click" } },
      { key: "time", target: "ap-slots", advance: { on: "click" } },
      { key: "book", target: "ap-n-book", advance: { on: "click" } },
      { key: "result", target: "ap-fresh", advance: { on: "next" }, optional: true },
    ],
  },
  {
    id: "appointments.cancel",
    ns: "appointments",
    key: "cancel",
    module: "appointments",
    tab: "calendar",
    perm: "edit",
    minutes: 1,
    steps: [
      { key: "open", route: "/appointments", target: "ap-booked", advance: { on: "click" } },
      { key: "cancel", target: "ap-d-cancel", advance: { on: "click" } },
      { key: "reason", target: "ap-c-reason", advance: { on: "click" } },
      { key: "confirm", target: "ap-c-confirm", advance: { on: "gone" } },
    ],
  },
  {
    id: "appointments.browse",
    ns: "appointments",
    key: "browse",
    module: "appointments",
    tab: "calendar",
    minutes: 1,
    steps: [
      { key: "month", route: "/appointments", target: "ap-view-month", advance: { on: "click" } },
      { key: "day", target: "ap-m-days", advance: { on: "open", selector: '[data-flow="ap-day"]' } },
      { key: "board", target: "ap-day", advance: { on: "next" } },
      { key: "next", target: "ap-next", advance: { on: "click" } },
      { key: "today", target: "ap-today", advance: { on: "click" } },
    ],
  },
  {
    id: "appointments.homeRun",
    ns: "appointments",
    key: "homeRun",
    module: "appointments",
    tab: "calendar",
    perm: "edit",
    minutes: 3,
    steps: [
      { key: "open", route: HOME_DAY, target: "ap-home-due", advance: { on: "click" } },
      // On wide screens each step's toast (with Undo) sits on the panel's buttons for a few seconds: the status steps
      // say what changed and move on once it has gone.
      { key: "onWay", target: "ap-hd-onway", advance: { on: "click" } },
      { key: "onTheWay", target: "ap-hd-status", advance: { on: "open", selector: AFTER_TOAST("ap-hd-arrived") } },
      { key: "arrived", target: "ap-hd-arrived", advance: { on: "click" } },
      { key: "there", target: "ap-hd-status", advance: { on: "open", selector: AFTER_TOAST("ap-hd-complete") } },
      { key: "complete", target: "ap-hd-complete", advance: { on: "click" } },
      // Only when Stock is on for the branch.
      { key: "batch", target: "ap-hc-batch", advance: { on: "input" }, optional: true },
      { key: "site", target: "ap-hc-site", advance: { on: "input" } },
      { key: "pay", target: "ap-hc-pay", advance: { on: "click" } },
      { key: "confirm", target: "ap-hc-confirm", advance: { on: "gone" } },
    ],
  },
  {
    id: "appointments.remind",
    ns: "appointments",
    key: "remind",
    module: "appointments",
    tab: "calendar",
    perm: "edit",
    minutes: 1,
    steps: [
      { key: "open", route: "/appointments", target: "ap-booked", advance: { on: "click" } },
      { key: "remind", target: "ap-d-remind", advance: { on: "click" } },
      { key: "template", target: "ap-sms-template", advance: { on: "input" } },
      { key: "message", target: "ap-sms-text", advance: { on: "next" } },
      { key: "send", target: "ap-sms-send", advance: { on: "gone" } },
    ],
  },
  {
    id: "appointments.noShow",
    ns: "appointments",
    key: "noShow",
    module: "appointments",
    tab: "calendar",
    perm: "edit",
    minutes: 1,
    steps: [
      { key: "open", route: "/appointments", target: "ap-booked", advance: { on: "click" } },
      { key: "noShow", target: "ap-d-noshow", advance: { on: "click" } },
      { key: "confirm", target: "ap-ns-confirm", advance: { on: "gone" } },
      { key: "chip", route: "/appointments/list", target: "ap-l-chip-noShow", advance: { on: "click" } },
      { key: "result", target: "ap-l-row-noShow", advance: { on: "next" } },
    ],
  },
  {
    id: "appointments.rebook",
    ns: "appointments",
    key: "rebook",
    module: "appointments",
    tab: "calendar",
    perm: "create",
    minutes: 2,
    steps: [
      { key: "open", route: MISSED_DAY, target: "ap-noshow", advance: { on: "click" } },
      { key: "rebook", target: "ap-d-rebook", advance: { on: "click" } },
      { key: "search", target: "ap-n-search", advance: { on: "input" } },
      { key: "pick", target: "ap-n-results", advance: { on: "click" } },
      { key: "day", target: "ap-month", advance: { on: "click" } },
      { key: "time", target: "ap-slots", advance: { on: "click" } },
      { key: "book", target: "ap-n-book", advance: { on: "click" } },
      { key: "result", target: "ap-fresh", advance: { on: "next" }, optional: true },
    ],
  },
  {
    id: "appointments.exportDay",
    ns: "appointments",
    key: "exportDay",
    module: "appointments",
    tab: "list",
    perm: "export",
    minutes: 1,
    steps: [
      { key: "more", route: "/appointments/list", target: "ap-l-more", advance: { on: "click" } },
      { key: "export", target: "ap-l-export", advance: { on: "click" } },
      { key: "format", target: "ap-x-format", advance: { on: "click" } },
      { key: "confirm", target: "ap-x-confirm", advance: { on: "gone" } },
    ],
  },
  {
    id: "appointments.timeOff",
    ns: "appointments",
    key: "timeOff",
    module: "appointments",
    tab: "schedules",
    perm: "edit",
    minutes: 2,
    steps: [
      { key: "open", route: "/appointments/schedules", target: "ap-s-add", advance: { on: "click" } },
      { key: "doctor", target: "ap-to-doctor", advance: { on: "input" } },
      { key: "dates", target: "ap-to-dates", advance: { on: "input" } },
      { key: "reason", target: "ap-to-reason", advance: { on: "input" } },
      { key: "save", target: "ap-to-save", advance: { on: "gone" } },
      { key: "result", target: "ap-s-leave-new", advance: { on: "next" } },
    ],
  },
  {
    id: "appointments.noShowReport",
    ns: "appointments",
    key: "noShowReport",
    module: "appointments",
    tab: "reports",
    minutes: 2,
    steps: [
      { key: "open", route: "/appointments/reports", target: "ap-rp-open-no-shows", advance: { on: "click" } },
      { key: "period", target: PERIOD, advance: { on: "input" } },
      { key: "warn", target: "ap-rp-warn", advance: { on: "click" } },
    ],
  },
  {
    id: "appointments.reportExport",
    ns: "appointments",
    key: "reportExport",
    module: "appointments",
    tab: "reports",
    perm: "export",
    minutes: 1,
    steps: [
      { key: "open", route: "/appointments/reports", target: "ap-rp-open-volume", advance: { on: "click" } },
      { key: "period", target: PERIOD, advance: { on: "input" } },
      { key: "export", target: "ap-rp-export", advance: { on: "click" } },
    ],
  },
]

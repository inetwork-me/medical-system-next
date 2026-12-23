# Guided workflows ("Do it step by step")

This is the guide for adding guided workflows to a module.

A guided workflow walks someone through one real task, such as selling at the counter or adding a product and receiving its first batch, on the real screens:

1. It highlights the next control.
2. It says what to do.
3. It moves on by itself once the user has done it.

People start one from:

- the Help panel's **Do it step by step** section (this screen's flows);
- **Show me in the app** on a matching Help article (in the panel and on the article page);
- the Help center's **Do it step by step** card (all flows, grouped by module).

The pilot is Pharmacy: see `src/modules/pharmacy/flows.ts`.

## How it works

| Piece | File |
|---|---|
| Types and pure logic (advance checks, gating, runs), unit-tested | `src/components/flows/logic.ts`, `logic.test.ts` |
| Runner (spotlight + card) and `startFlow(id)`, mounted once in the app shell | `src/components/flows/flow-host.tsx` |
| Registry: one import per module | `src/components/flows/registry.ts` |
| A module's flows | `src/modules/<module>/flows.ts` |
| A module's flow copy | `messages/{en,ar}/<namespace>.json` › `flows.<key>` |
| Shared runner copy (Step n of N, Next, Exit…) | `messages/{en,ar}/tour.json` › `flow` |

The run is kept in `sessionStorage["ms.flow.run"]`, so a flow survives page changes and reloads. Start, done and exit events are logged to `sessionStorage["ms.flow.log"]`. Page tours don't start while a flow runs.

## Define a flow

```ts
// src/modules/billing/flows.ts
import type { FlowDef } from "@/components/flows/logic"

export const BILLING_FLOWS: FlowDef[] = [
  {
    id: "billing.claim",   // always "<module>.<key>"
    ns: "billing",         // message namespace that holds the copy
    key: "claim",          // messages › billing.json › flows.claim
    module: "billing",     // hidden when the module is off for the branch
    tab: "claims",         // hidden when this tab is off; listed first on this tab
    perm: "create",        // can(module, perm) must be true (default "view")
    minutes: 3,
    articles: ["send-claims"], // these Help articles get "Show me in the app"
    steps: [
      { key: "open", route: "/billing/claims", target: "bl-new-claim", advance: { on: "click" } },
      { key: "payer", target: "bl-payer", advance: { on: "input" } },
      // …
    ],
  },
]
```

Then add the module to `src/components/flows/registry.ts`:

```ts
import { BILLING_FLOWS } from "@/modules/billing/flows"
export const FLOWS: FlowDef[] = [...PHARMACY_FLOWS, ...BILLING_FLOWS]
```

Keep it to one import and one spread per module. Parallel agents then only touch one line each.

### Steps

| Field | Meaning |
|---|---|
| `key` | Copy key: `flows.<flow key>.steps.<key>.title` and `.text`. |
| `target` | A `data-flow` name (`"ph-search"`), or a raw CSS selector if it starts with `[`, `.` or `#`, or contains a space, e.g. `'[data-flow="ph-view"] [value="expired"]'`. The first **visible** match is used. |
| `route` | The page the step happens on. If the user is elsewhere, the guide takes them there, once per step (it tries again every 2 s, 3 times at most, while the user is still on the page they started from: a busy phone or the static demo's first load can stall the first trip). **The first step must have one**, so a flow can start from anywhere. |
| `advance` | How the step is finished (see below). |
| `optional` | If the target is missing, the step is skipped instead of showing "not available". On input steps, Next works while the field is still empty. |
| `waitMs` | How long to wait for the target to mount, counted from the last page change. Default 6000. While the guide is still on its way to the step's `route`, the clock doesn't run (up to 20 s). A step that said "not available" picks up again by itself if its target shows later. |
| `avoid` | Something the card must not sit on, e.g. the result list the step talks about (a `data-flow` name or selector). The next step's target and any toast are always kept clear. |

### Advance types

| `advance` | Finishes when… | Use for |
|---|---|---|
| `{ on: "click" }` | The target, or anything inside it, is clicked. | Buttons, tabs, list rows, radio groups, segmented controls, steppers |
| `{ on: "input", match? }` | The target is filled. Text needs a value (matching the `match` regex source, if given): the step moves on with Enter, with Next, or when the user clicks the next step's target straight away. A select (no `data-placeholder`) or a checkbox moves on as soon as its value changes, including picking a different option on a prefilled select; if the user keeps the prefilled value, they press Next. | Fields, Selects, Comboboxes, checkboxes |
| `{ on: "route", path }` | The page is at `path`. `?k=v` pairs in `path` must also be in the URL. | "Open the X tab" (target = the tab hook) |
| `{ on: "open", selector }` | `selector` appears on screen. | Something the user opens some other way |
| `{ on: "gone" }` | The target was seen and is now gone. A dialog's Save button disappears when the dialog closes; failed validation keeps the dialog open, so the step waits. | Save / Confirm in dialogs |
| `{ on: "next" }` | The user presses Next. | Read-only explanations ("This is the batch we sell first") |

## Name the `data-flow` hooks

- Use a short module prefix: `ph-` Pharmacy, `hc-` Home care, `bl-` Billing, `ap-` Appointments, `pt-` Patients, `lb-` Lab, `im-` Imaging, `py-` Physiotherapy, `st-` Stock, `sl-` Sales, `tr-` Treasury, `rc-` Records, `dr-` Doctors, `cl-` Clinics, `ms-` Messages, `rp-` Reports, `set-` Settings. Then name the control: `ph-add-product`, `ph-r-batch` (Receive › batch), `ph-close-confirm`.
- **Module tabs already have hooks:** `tab-<moduleId>-<tabKey>`, e.g. `tab-pharmacy-batches`, set in `ModuleTabsNav`.
- Put the hook on the control itself when the component passes props through:
  - DS `Button`, `Input`, `SelectTrigger` and Radix `RadioGroup.Root` all do;
  - `<PacksInput data-flow="…">` style wrappers pass it on.
- Shared components with a `flow` prop:
  - `Combobox flow="x"`: `x` on the trigger, `x-list` on the options list, `x-opt-<value>` on each option.
  - `SendToPatient flow="x"` / `SendToPatientDialog flow="x"`: `x` on the block, `x-channel`, `x-to`, `x-app` on its parts, and `x-send` on the dialog's Send button.
  - Imaging/Physio `Notice` and `ImgCard` (`PtCard`), Pharmacy's `Card` and `KpiGrid`.
  - `ActionMenu` items (`ActionItem.flow`): the hook goes on the menu item, desktop and mobile. Put a hook on the menu trigger too.
- Components that drop unknown props (`Segmented`, `Field`, other module cards) need a wrapping `<div data-flow="…">`, or a `flow` prop. Don't use `display: contents` on the wrapper: it has no box, so it can't be highlighted.
- If a control is drawn twice (a desktop table and a mobile list), put the same hook on both. Only the visible one is used.
- Dialog Save buttons: Pharmacy's `useActions({ …, flow: "ph-r-save" })` puts the hook on the primary button. Follow that pattern.

## Copy

All copy goes in the module's own namespace, so modules never touch each other's files.

```json
"flows": {
  "claim": {
    "title": "Send a claim to NPHIES",
    "summary": "…",
    "role": "Claims officer",
    "done": "…what happened, in one or two sentences…",
    "steps": { "open": { "title": "…", "text": "…" } }
  }
}
```

- Each step has a title and one or two sentences of text. Name the control exactly as the screen labels it, e.g. «استلام تشغيلة».
- Arabic:
  - Saudi tone.
  - Latin digits.
  - Codes go last in the line.
  - The button in quotes uses the on-screen label.
- `done` says what the task changed (stock, profit, who was told). It doesn't just say "Done".
- Say "the button at the bottom" for dialog primaries whose label changes, e.g. "Use B-…".

## Test a flow

1. `npm test`. `logic.test.ts` checks every registered flow:
   - the id is `<module>.<key>`;
   - the first step has a route;
   - step keys are unique;
   - steps have targets;
   - the copy exists in **en and ar** (title, summary, role, done, and every step's title and text).
2. Run the flow by hand in EN and AR at 1440 and 390. You must reach the completion card.
   - Headless: `node scripts/flow-e2e.mjs <outdir> <width> <locale> <ids,…> scripts/flow-inputs/<module>.json` with the dev server running (`FLOW_BASE` for another port). It reads the guide card's test attributes (`data-flow-run` = `<id>:<step index>:<status>`, `data-flow-step`, `data-flow-target`, `data-flow-advance`), does what each step asks with a real mouse and keyboard, and prints PASS or where it stuck, with a screenshot per flow.
   - Inputs: `{ "<flowId>.<stepKey>": "text" | {"option": "text in option"} | {"skip": true} | {"longPress": true} | {"clickFirst": ["Button text regex" | "[css selector]", …]} }`. Text steps type "Test note" by default; a picker that opens from a field gets typed into and Applied; a file drop zone gets a small PDF.
     - `longPress` holds the press 800 ms (phones start picking on a long press, Patients › bulk; on wide screens it's a plain click).
     - `clickFirst` presses those things once before the step (a toast's action, then the dialog it opens; closing a toast or calendar on phones).
   - It waits for the guide to leave /dashboard before the first step, follows the guide past skipped optional steps, closes toasts that cover a tap, and presses Next directly if the card moved under the tap.
   - Order matters: one run is one browser session, and the demo state carries from flow to flow (sessionStorage). Run a module's flows in registry order; put flows that use up demo data (write-offs, cancels, the call that clears a critical banner) where the later flows still work.
3. Check "This step isn't available here": set a run on a step whose target isn't on the page (`{ setRun: { id, i, status: "active" } }`) and wait 6 s.

## Gotchas (from the pilot)

- **Prefilled fields:** a text step whose field already has a value (the counter search opens on "amlo") is filled at once, so the user presses Next or Enter. Say "Press Next" in the copy for prefilled fields and defaults (category, supplier, reorder level).
- **Select steps:** they advance when the value **changes**. For an empty select (Change batch › reason), picking an item moves on by itself.
- **The next step's target:** when the step could be passed (a read-only step, a filled or optional field) and the user goes straight to the next step's target, the guide moves on. If that next step is a click step, both complete; otherwise (open, gone, route) the next step's own check takes over. Keep "fill" and "press" as neighbouring steps.
- **Pickers that open on press:** Radix Select, menus and popovers open on mouse *pointerdown*, so the list covers the trigger and the click lands elsewhere. The runner counts a mouse press on a `[role=combobox]` / `[aria-haspopup]` target as the click (touch opens on the click itself).
- **Card placement:** the card never covers the target, then keeps clear of the next step's target, the step's `avoid` and toasts. Phones dock it at the bottom, or the top when the target, the next button or a toast is down there (`placeCard`, `dockSide` in `logic.ts`).
- **Horizontal scrollers:** a target still off to the side after the first scroll (a tab strip or wide form on a phone) is scrolled into view again.
- **Dialogs:** the card sits above dialogs and drawers, and using it never closes them: the card is a Radix `DismissableLayer.Branch`. Focus stays trapped in the dialog, so the card's buttons work by pointer, and Esc closes both.
- **Overlays opened from a step (pickers, dialogs, sheets, select lists, menus, popovers):** the guide steps aside on its own. Any open overlay that doesn't hold the step's target hides the ring and the dim, and shrinks the card to a small "Step 5 of 17 · waiting for you…" pill clear of the overlay. On phones the pill goes to the top, or the bottom when the overlay is up there. When the overlay closes, the guide goes back to normal; if the field is now filled, the step completes as usual. A step whose target is *inside* the overlay (a field in a dialog) is highlighted normally. The ring is also hidden whenever something else covers the target's middle. Rules are in `logic.ts` (`stepAside`, `showRing`, `pillSpot`); what counts as an overlay is `LAYERS` in `flow-host.tsx`. Don't work around it per flow: don't add steps that target the inside of a picker the user opened from a field. Let them pick, and advance on the field (`input`, with `match` for dates).
- **Toasts:** they sit above the guide for a few seconds. The card keeps clear of them where it can; headless tests may still have to wait.
- **Walk-in customers can't buy prescription items.** Write the steps so the demo data actually works for the role, e.g. sell Panadol, not Amlodipine.
- **Data the flow creates:** to highlight something the flow just created (the new batch), have the module remember it (`lastReceived` in the Pharmacy store) and mark it ("Just received"). That helps real users too, not just the guide.
- **Show the real result:** to show the effect of a step, point at the figure that changes. Check the module's rules first: a write-off of expired packs doesn't change the write-offs total, because expired packs already count as a loss.

## Checklist for a module

- [ ] `src/modules/<m>/flows.ts`: a flow for **every main task** on each tab and inner page (record pages too: open a fixed demo record in the first step's route, e.g. `/patients/file?id=004891`). Quick tour in the user menu lists them per page. Each has a role, minutes, a tab (if any), `perm` and `articles`.
- [ ] The first step of each flow has a `route`. Every step has a target, unless it's a route or Next step.
- [ ] `data-flow` hooks:
  - [ ] use the module prefix;
  - [ ] are on every variant (desktop and mobile);
  - [ ] are on dialog primaries.
- [ ] Copy is in `messages/en|ar/<ns>.json` › `flows`, in Saudi-tone Arabic.
- [ ] Each flow has one registry line in `src/components/flows/registry.ts`.
- [ ] The module has a `PANEL` entry in `src/modules/help/data.ts`, and its articles carry the slugs used in `articles`.
- [ ] `npm test`, `npx tsc --noEmit`, `npx eslint src --quiet` and `npm run check:buttons` all pass.
- [ ] Every flow reaches the completion card in EN and AR, at 1440 and 390.
- [ ] Turning the module or tab off, or removing the permission, hides the flow in Help.

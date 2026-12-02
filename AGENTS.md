<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Button groups (Arabic: primary rightmost)

Any row with 2+ buttons where one is primary (filled) or red uses `<ButtonGroup>` (`src/components/ds/button-group.tsx`), `PageHeader actions` or `DialogFooter` — never a bare `flex gap-2` div.

- List the buttons **primary LAST** (the visual English order: ⋯, secondary, primary). The group renders them primary-first (`primaryFirst`, also the Tab order) and lays them out so the primary is the rightmost button in English **and** Arabic.
- A component passed as `actions` (e.g. `actions={<InboxActions />}`) can't be reordered from outside: it lists its own buttons **primary FIRST**.
- `ButtonGroup stack="sm" | "md"` stacks below that breakpoint with the primary on top; `end` packs a full-width row to the end side.
- Not for tabs, segmented controls, chips, pagination, time slots, date pickers, search + button combos, composers or spatial controls (they mirror normally).
- Check with `npm run check:buttons`.

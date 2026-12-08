import type { FlowDef } from "./logic"
import { PHARMACY_FLOWS } from "@/modules/pharmacy/flows"

/*
 * Every guided workflow, in nav order. Each module owns its list in `src/modules/<module>/flows.ts`; add one import and one
 * spread here per module (one line each, so modules can be added in parallel). See docs/flows.md.
 */
export const FLOWS: FlowDef[] = [...PHARMACY_FLOWS]

export const flowById = (id: string) => FLOWS.find((f) => f.id === id)

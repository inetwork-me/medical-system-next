import type { OwnerGroupDetail, OwnerModuleKey, OwnerTask } from "./api/owner.ts"

/** A size in bytes as a number and the unit to show it in (the unit names are in the messages). */
export type SizeParts = { value: number; unit: "kb" | "mb" | "gb" | "tb" }

/** The unit that keeps the number short: under 1 MB shows KB, up to 1 GB MB, up to 1 TB GB, else TB. One decimal below 10. */
export function sizeParts(bytes: number): SizeParts {
  const KB = 1024
  const steps: { unit: SizeParts["unit"]; size: number }[] = [
    { unit: "tb", size: KB ** 4 },
    { unit: "gb", size: KB ** 3 },
    { unit: "mb", size: KB ** 2 },
  ]
  const step = steps.find((s) => bytes >= s.size) ?? { unit: "kb" as const, size: KB }
  const raw = bytes / step.size
  return { value: raw < 10 ? Math.round(raw * 10) / 10 : Math.round(raw), unit: step.unit }
}

/** Percent of the quota used, 0 to 100, or null when there is no quota. */
export function storagePercent(used: number, quota: number | null): number | null {
  if (!quota || quota <= 0) return null
  return Math.min(100, Math.round((used / quota) * 100))
}

/** A task that is still to finish, so the page keeps asking. */
export function taskOpen(task: OwnerTask | null): boolean {
  return task !== null && (task.state === "queued" || task.state === "running")
}

/** The keys switched off in a list of module rows, in the list's order. */
export function modulesOff(modules: OwnerGroupDetail["modules"]): OwnerModuleKey[] {
  return modules.filter((m) => !m.on && !m.locked).map((m) => m.key)
}

/** True when two lists hold the same keys, in any order. */
export function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|")
}

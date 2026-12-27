import * as React from "react"

import { onSessionEnded } from "@/lib/api"
import { getPatientBulkRun, type ApiPatientBulkRun } from "@/lib/api/patients-list"
import { notifyPatientsChanged } from "./source"

/*
 * A bulk action on the real session (PAT-16). A long one runs on the server while the page stays usable: this follows it once a second and
 * hands over the result, also when the person has opened another page meanwhile. The bar reads `useBulkWorking`.
 */

const POLL_MS = 1000
/** A lost answer is asked again; after this many in a row the action counts as failed. */
const MAX_MISSES = 5
/** The server gives up long before this. */
const MAX_POLLS = 600

let runs: { n: number }[] = []
let working: number | null = null
/** Moves when the session ends, so nothing of the person who left is shown to the next one. */
let session = 0
const watchers = new Set<() => void>()
const publish = (next: typeof runs) => {
  runs = next
  working = runs.length ? runs[runs.length - 1].n : null
  for (const w of watchers) w()
}
onSessionEnded(() => {
  session += 1
  publish([])
})

const subscribe = (l: () => void) => {
  watchers.add(l)
  return () => {
    watchers.delete(l)
  }
}

/** How many patients the running action works on, or null when none runs. */
export const useBulkWorking = () => React.useSyncExternalStore(subscribe, () => working, () => null)

const pause = () => new Promise<void>((r) => setTimeout(r, POLL_MS))

async function follow(run: ApiPatientBulkRun, mine: number): Promise<ApiPatientBulkRun> {
  let misses = 0
  for (let i = 0; run.state === "running" && i < MAX_POLLS && mine === session; i++) {
    await pause()
    try {
      run = (await getPatientBulkRun(run.id)).data
      misses = 0
    } catch (e) {
      misses += 1
      if (misses >= MAX_MISSES) throw e
    }
  }
  if (run.state === "running") throw new Error("The bulk action did not end.")
  return run
}

/** Start an action or its Undo for `n` patients, wait for it, reload the list and the cards, then give the result. */
export function runBulk(n: number, start: () => Promise<{ data: ApiPatientBulkRun }>, onEnd: (run: ApiPatientBulkRun) => void, onError: () => void) {
  const mine = session
  const entry = { n }
  publish([...runs, entry])
  const leave = () => publish(runs.filter((r) => r !== entry))
  start()
    .then((res) => follow(res.data, mine))
    .then(
      (run) => {
        leave()
        if (mine !== session) return
        notifyPatientsChanged()
        onEnd(run)
      },
      () => {
        leave()
        if (mine === session) onError()
      }
    )
}

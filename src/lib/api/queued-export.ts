import { api } from "./client.ts"

type Queued = { data: { id: number; status: "queued" | "ready" | "failed" } }

const POLLS = 80
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * A file the queue makes: this asks until it is ready, two minutes at most, and gives null when it takes longer (asking again then gives the same file).
 * `signal` stops the asking when the page is left.
 */
export async function queuedExport(path: string, body: Record<string, unknown>, signal: AbortSignal): Promise<Blob | null> {
  const { id } = (await api.post<Queued>(path, body)).data
  for (let i = 0; i < POLLS; i++) {
    await wait(i < 5 ? 500 : 1600)
    signal.throwIfAborted()
    const { status } = (await api.get<Queued>(`${path}/${id}`, { signal })).data
    if (status === "ready") return api.blob(`${path}/${id}/download`, { signal })
    if (status === "failed") throw new Error("The export was not made.")
  }
  return null
}

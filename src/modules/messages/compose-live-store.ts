import { getComposeContext, getComposeStart, searchMailLinkables, type ApiComposeContext, type ApiComposeStart, type ApiMailLinkable } from "@/lib/api"
import { readSignedIn } from "@/lib/permissions"

/*
 * What New message needs to open (MSG-06). The mailboxes, signatures, templates, directory and rules are read once and kept for a few
 * minutes in memory, for this person at this branch only; a draft or a forwarded email is read every time. The server checks
 * everything again when the email is saved or sent.
 */

const KEEP_MS = 5 * 60_000

let kept: { who: string; at: number; context: ApiComposeContext } | null = null

const whoNow = () => {
  const s = readSignedIn()
  return `${s?.user ?? ""}|${s?.branch ?? ""}`
}

export type ComposeStart = { context: ApiComposeContext; start: ApiComposeStart; link: ApiMailLinkable | null }

export async function loadCompose(want: { draft?: string; forward?: string; link?: string }, signal: AbortSignal): Promise<ComposeStart> {
  const who = whoNow()
  const from = { draft: want.draft, forward: want.forward }
  const link = want.link
    ? searchMailLinkables(want.link, signal)
        .then((r) => r.data.find((x) => x.ref === want.link) ?? null)
        // The form opens without the link; the person can add it.
        .catch(() => null)
    : Promise.resolve(null)
  if (kept && kept.who === who && Date.now() - kept.at < KEEP_MS) {
    const context = kept.context
    const start = from.draft || from.forward ? (await getComposeStart(from, signal)).data : { draft: null, forward: null }
    return { context, start, link: await link }
  }
  const { draft, forward, ...context } = (await getComposeContext(from, signal)).data
  kept = { who, at: Date.now(), context }
  return { context, start: { draft, forward }, link: await link }
}

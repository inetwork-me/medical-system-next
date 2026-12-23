/** Whole minutes from `since` to `now` (epoch ms, the server's clock); undefined when the card has no such time. */
export function minutesSince(since: string | null, now: number): number | undefined {
  const from = since ? Date.parse(since) : NaN
  return Number.isNaN(from) ? undefined : Math.max(0, Math.floor((now - from) / 60_000))
}

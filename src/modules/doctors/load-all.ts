/** One page of a server list: the rows and where the list ends. */
type Page<T> = { data: T[]; meta: { last_page: number } }

/** The most pages read for one picker: 20 pages of 100 rows is far above the 200 staff a tenant is sized for. */
export const MAX_PAGES = 20

/**
 * Every row of a paged server list, for a picker that must offer all of them (never just the first page). The first page says how many
 * pages there are; the rest are read together, so the cost is two round trips whatever the length.
 */
export async function loadAll<T>(page: (n: number) => Promise<Page<T>>, max = MAX_PAGES): Promise<T[]> {
  const first = await page(1)
  const last = Math.min(first.meta.last_page, max)
  if (last <= 1) return first.data
  const rest = await Promise.all(Array.from({ length: last - 1 }, (_, i) => page(i + 2)))
  return [...first.data, ...rest.flatMap((p) => p.data)]
}

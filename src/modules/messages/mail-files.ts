/* What an email form accepts, shared by New message and the reply (the API checks the same). */

export const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"]
export const FILE_MAX = 10 * 1024 * 1024
export const FILES_MAX = 20

/** One key per form, sent with every try of Send. `randomUUID` is missing on a page without https. */
export function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-")
}

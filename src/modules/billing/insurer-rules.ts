/** Rules of the insurer page (BIL-07), free of React so the unit tests can read them. */

/** The file types the page's file field offers; the API checks the same list and the content. */
export const PAPER_TYPES = ["pdf", "xlsx", "xls", "docx", "doc", "jpg", "png"]
export const PAPER_MAX_BYTES = 10 * 1024 * 1024

/** What is wrong with a picked file, or null when it may be sent. */
export function paperProblem(file: { name: string; size: number }): "type" | "size" | null {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : ""
  if (!PAPER_TYPES.includes(ext)) return "type"
  return file.size > PAPER_MAX_BYTES ? "size" : null
}

/** The top of the claims chart: three round steps (1, 2 or 5 times a power of ten) that hold the largest month. */
export function chartTop(values: number[]): number {
  const max = Math.max(0, ...values)
  if (max === 0) return 3
  const need = max / 3
  const pow = 10 ** Math.floor(Math.log10(need))
  const step = [1, 2, 5, 10].find((s) => s * pow >= need * (1 - 1e-9)) ?? 10
  // Rounded so 0.30000000000000004 reads 0.3.
  return Number((3 * step * pow).toPrecision(6))
}

export type PreauthText = "preauthBoth" | "preauthAmount" | "preauthImaging" | "preauthNone" | "preauthDental" | "preauthAmountDental" | "preauthImagingDental" | "preauthAll"

/** The message (`billing.insurer.terms.*`) that names every pre-authorization rule of the agreement. */
export function preauthText(r: { above?: number | null; imaging?: boolean; dental?: boolean }): PreauthText {
  const amount = r.above != null
  if (r.dental) return amount ? (r.imaging ? "preauthAll" : "preauthAmountDental") : r.imaging ? "preauthImagingDental" : "preauthDental"
  return amount ? (r.imaging ? "preauthBoth" : "preauthAmount") : r.imaging ? "preauthImaging" : "preauthNone"
}

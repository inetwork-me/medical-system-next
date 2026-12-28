/** Arabic digits typed on an Arabic keyboard count as digits. */
const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, ".")

/** Digits only, at most `max`. */
export const whole = (v: string, max: number) => {
  const d = latin(v).replace(/\D/g, "")
  return d === "" ? "" : String(Math.min(Number(d), max))
}

/** Digits and one dot with one decimal, at most `max`. */
export const decimal = (v: string, max: number) => {
  const m = /^\d*\.?\d?/.exec(latin(v).replace(/[^\d.]/g, ""))?.[0] ?? ""
  return Number(m) > max ? String(max) : m
}

export const numberOrNull = (v: string) => (v === "" || v === "." ? null : Number(v))
export const textOrNull = (v: string) => v.trim() || null

/** A number with a minus sign and two decimals, as typed. The range is checked apart, so the typed text stays. */
export const signed = (v: string) => /^-?\d{0,6}(?:\.\d{0,2})?/.exec(latin(v).replace(/[^\d.-]/g, ""))?.[0] ?? ""

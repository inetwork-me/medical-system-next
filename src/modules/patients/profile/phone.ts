/** The number of the WhatsApp link: digits only, a local 05… number gets the Saudi code. */
export function whatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "")
  if (digits.startsWith("00")) return digits.slice(2)
  if (digits.startsWith("966")) return digits
  if (digits.startsWith("0")) return `966${digits.slice(1)}`
  return digits
}

/** The number of the call link: digits and a leading plus only. */
export function dialNumber(raw: string): string {
  return raw.replace(/[^\d+]/g, "")
}

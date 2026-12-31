import { useTranslations } from "next-intl"

/** How often a medicine is taken, as the Prescribe dialog of the patient file writes it. */
const FILE_TIMES = { once: "once", twice: "twice", three: "three", as_needed: "asNeeded", evening: "evening" } as const
/** The other values, written by the Prescription page of Medical records. */
const RX_TIMES = { morning: "morning", night: "night", after_food: "afterFood", thrice: "thrice" } as const
/** The Prescription page writes one of these doses; the Prescribe dialog writes a typed text, shown as it is. */
const DOSES = ["half", "one", "two"] as const

/** The words of a prescribed medicine's dose and frequency, whichever of the two screens wrote it. */
export function useMedicineText() {
  const file = useTranslations("patients.ov.rx.freq")
  const rx = useTranslations("records.rx")
  return {
    /** Tablet or capsule, by the same rule as the Prescription page. */
    dose: (form: string | null, d: string) => {
      const size = DOSES.find((x) => x === d)
      return size ? rx(`dose.${(form ?? "").toLowerCase().includes("capsule") ? "capsule" : "tablet"}.${size}`) : d
    },
    often: (f: string) => (f in FILE_TIMES ? file(FILE_TIMES[f as keyof typeof FILE_TIMES]) : f in RX_TIMES ? rx(`freq.${RX_TIMES[f as keyof typeof RX_TIMES]}`) : f),
  }
}

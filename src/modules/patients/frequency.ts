import { useTranslations } from "next-intl"

/** How often a medicine is taken, as the Prescribe dialog of the patient file writes it. */
const FILE_TIMES = { once: "once", twice: "twice", three: "three", as_needed: "asNeeded", evening: "evening" } as const
/** The other values, written by the Prescription page of Medical records. */
const RX_TIMES = { morning: "morning", night: "night", after_food: "afterFood", thrice: "thrice" } as const

/** The words of a prescribed medicine's frequency, whichever of the two screens wrote it. */
export function useFrequencyText() {
  const file = useTranslations("patients.ov.rx.freq")
  const rx = useTranslations("records.rx.freq")
  return (f: string) => (f in FILE_TIMES ? file(FILE_TIMES[f as keyof typeof FILE_TIMES]) : f in RX_TIMES ? rx(RX_TIMES[f as keyof typeof RX_TIMES]) : f)
}

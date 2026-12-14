/**
 * PACS / DICOM adapter (v14.0 · Imaging).
 *
 * This is the ONLY file that changes when a real PACS is connected. Every Imaging screen (Open viewer, the images
 * card, Copy to CD, the PACS link sent with a report) goes through these three functions; today they're mocks that
 * answer from the sample series on each exam, so the viewer, the CD request and the report links all work offline.
 *
 * When a PACS is connected: open the study with the vendor's viewer URL / WADO-RS, read the series from QIDO-RS, and
 * send the burn request to the CD/DVD robot. Keep the return shapes the same.
 */

export type PacsSeries = {
  /** Series instance UID (mock: "<examId>.<n>"). */
  uid: string
  /** "Axial · brain", "Coronal". */
  label: { en: string; ar: string }
  /** Number of images in the series. */
  count: number
  /** Placeholder look of the series (the viewer draws it; a real PACS returns image frames instead). */
  thumb: string
}

export type PacsStudy = {
  examId: string
  /** Link the viewer opens and the report carries ("PACS link"). */
  url: string
  series: PacsSeries[]
}

type SeriesSource = { label: { en: string; ar: string }; count: number; thumb: string }

/** Mock series store: Imaging registers each exam's sample series here (data.ts), the adapter answers from it. */
const SOURCE = new Map<string, SeriesSource[]>()

/** Called by the Imaging data layer; not part of the PACS contract. */
export function registerSeries(examId: string, series: SeriesSource[]) {
  SOURCE.set(examId, series)
}

/** The series of one exam (empty until the exam is scanned). */
export async function getSeries(examId: string): Promise<PacsSeries[]> {
  return (SOURCE.get(examId) ?? []).map((s, i) => ({ uid: `${examId}.${i + 1}`, label: s.label, count: s.count, thumb: s.thumb }))
}

/** Open a study: the link the in-app viewer shows (and the report sends as "PACS link"). */
export async function openStudy(examId: string): Promise<PacsStudy> {
  return { examId, url: `https://pacs.alnoor.sa/study/${encodeURIComponent(examId)}`, series: await getSeries(examId) }
}

/** Ask the CD/DVD robot to burn the study for the patient. Mock: queued right away, ready in ~10 minutes. */
export async function burnToCd(examId: string): Promise<{ examId: string; queued: true; readyInMin: number }> {
  return { examId, queued: true, readyInMin: 10 }
}

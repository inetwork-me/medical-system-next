import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamPrep } from "@/modules/imaging/exam/prep"

/** Imaging · Exam page · Prep & safety. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamPrep />
}

import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamWrite } from "@/modules/imaging/exam/write"

/** Imaging · Exam page · Write report. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamWrite />
}

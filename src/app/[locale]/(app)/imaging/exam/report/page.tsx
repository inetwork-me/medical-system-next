import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamReport } from "@/modules/imaging/exam/report"

/** Imaging · Exam page · Report. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamReport />
}

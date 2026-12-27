import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamReportRoute } from "@/modules/imaging/exam/route"

/** Imaging · Exam page · Report. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamReportRoute />
}

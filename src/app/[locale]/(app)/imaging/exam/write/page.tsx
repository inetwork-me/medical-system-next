import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamWriteRoute } from "@/modules/imaging/exam/route"

/** Imaging · Exam page · Write report. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamWriteRoute />
}

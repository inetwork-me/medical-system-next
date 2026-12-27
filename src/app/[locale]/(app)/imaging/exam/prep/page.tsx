import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamPrepRoute } from "@/modules/imaging/exam/route"

/** Imaging · Exam page · Prep & safety. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamPrepRoute />
}

import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamImagesRoute } from "@/modules/imaging/exam/route"

/** Imaging · Exam page · Images & findings. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamImagesRoute />
}

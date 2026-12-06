import { setLocaleFrom } from "@/i18n/set-locale"

import { ExamImages } from "@/modules/imaging/exam/images"

/** Imaging · Exam page · Images & findings. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ExamImages />
}

/**
 * v15.2 · Nabdi (نبضي) specialty catalogue — read-only. Mirrors Nabdi's clinical taxonomy as published on nabdiapp.com on
 * 2026-12-07, so a clinic filed under one of these shows up on Nabdi under the right specialty.
 *
 * Every clinic stores `specialtyCode` (one of the codes below) or null = "Not on Nabdi" (booked in the system only, e.g.
 * Orthopedics). The list is also the clinic specialty list when the branch has Nabdi off (`integrations.nabdi`).
 *
 * Wording: English names are cleaned up from Nabdi's ("The nose, ear, and throat" → "Nose, ear & throat"); Arabic is
 * Nabdi's word for word, except «علاج النطق واللغة والبلع» (Nabdi writes «البلعم», a typo for swallowing).
 * Nabdi's non-clinic categories live elsewhere: Medical labs → Lab module, Pharmacies → Sales and Stock; medical transport,
 * devices and companions aren't clinics. Its service chips (injections and IV fluids, dressing, vaccinations, …) are
 * services in Services & prices, not specialties.
 */
export type NabdiCategory = {
  /** Nabdi URL slug, e.g. "medicine". */
  slug: string
  nameEn: string
  nameAr: string
}

export type NabdiSpecialty = {
  /** Our stable code, e.g. "MED-PEDS". */
  code: string
  /** → NabdiCategory.slug */
  categorySlug: string
  nameEn: string
  nameAr: string
  /** Nabdi's order. */
  sort: number
}

export const NABDI_CATEGORIES: NabdiCategory[] = [
  { slug: "medicine", nameEn: "Medicine", nameAr: "طب" },
  { slug: "dentistry", nameEn: "Dentistry", nameAr: "طب الأسنان" },
  { slug: "dermatology-and-beauty", nameEn: "Dermatology & beauty", nameAr: "الجلدية وجراحات التجميل" },
  { slug: "physical-therapy", nameEn: "Physiotherapy", nameAr: "العلاج الطبيعي" },
  { slug: "occupational-therapy", nameEn: "Occupational therapy", nameAr: "العلاج الوظيفي" },
  { slug: "speech-and-communication-therapy", nameEn: "Speech & language therapy", nameAr: "علاج النطق واللغة والبلع" },
  { slug: "home-healthcare", nameEn: "Home healthcare", nameAr: "الرعاية الصحية المنزلية" },
  { slug: "psychiatry-mental-health", nameEn: "Psychiatry & mental health", nameAr: "الطب النفسي والصحة النفسية" },
  { slug: "cupping-therapy-alternative-medicine", nameEn: "Cupping & alternative medicine", nameAr: "الحجامة والطب البديل" },
]

const MEDICINE: [code: string, en: string, ar: string][] = [
  ["MED-PEDS", "Pediatrics & newborns", "طب الأطفال وحديثي الولادة"],
  ["MED-CARD", "Heart & blood vessels", "القلب والأوعية الدموية"],
  ["MED-INT", "General internal medicine", "الباطنة العامة"],
  ["MED-GI", "Digestive system, liver & endoscopy", "الجهاز الهضمي والكبد والمناظير"],
  ["MED-NEURO", "Brain & nerves", "المخ والأعصاب"],
  ["MED-NSURG", "Brain, nerve & spine surgery", "جراحة المخ والأعصاب والعمود الفقري"],
  ["MED-CTS", "Heart & chest surgery", "جراحة القلب والصدر"],
  ["MED-ONC", "Blood diseases & tumors", "أمراض الدم والأورام"],
  ["MED-ID", "Infectious diseases", "الأمراض المعدية"],
  ["MED-ENT", "Nose, ear & throat", "الأنف والأذن والحنجرة"],
  ["MED-NUT", "Therapeutic nutrition", "التغذية العلاجية"],
  ["MED-GS", "General surgery", "الجراحة العامة"],
  ["MED-RHEUM", "Rheumatism & immunity", "الروماتيزم والمناعة"],
  ["MED-CHEST", "Chest & respiratory system", "الصدر والجهاز التنفسي"],
  ["MED-FM", "Family medicine", "طب الأسرة"],
  ["MED-PAIN", "Pain medicine", "طب الألم"],
  ["MED-ER", "Emergency & intensive care", "طب الطوارئ والعناية المركزة"],
  ["MED-GER", "Geriatric medicine", "طب كبار السن"],
  ["MED-OPH", "Ophthalmology", "طب وجراحة العيون"],
  ["MED-SPORT", "Sports medicine", "الطب الرياضي"],
  ["MED-URO", "Kidneys & urinary tract", "الكلى والمسالك البولية"],
  ["MED-OBGYN", "Women & childbirth", "النساء والولادة"],
  ["MED-ENDO", "Endocrine glands & diabetes", "الغدد الصماء والسكري"],
  ["MED-VASC", "Blood vessels", "الأوعية الدموية"],
]

/** The other categories are one specialty each, named as the category. */
const SINGLE: Record<string, string> = {
  dentistry: "DEN",
  "dermatology-and-beauty": "DERM",
  "physical-therapy": "PT",
  "occupational-therapy": "OT",
  "speech-and-communication-therapy": "SLP",
  "home-healthcare": "HHC",
  "psychiatry-mental-health": "PSY",
  "cupping-therapy-alternative-medicine": "ALT",
}

export const NABDI_SPECIALTIES: NabdiSpecialty[] = [
  ...MEDICINE.map(([code, nameEn, nameAr], i) => ({ code, categorySlug: "medicine", nameEn, nameAr, sort: i + 1 })),
  ...NABDI_CATEGORIES.filter((c) => SINGLE[c.slug]).map((c, i) => ({
    code: SINGLE[c.slug],
    categorySlug: c.slug,
    nameEn: c.nameEn,
    nameAr: c.nameAr,
    sort: MEDICINE.length + i + 1,
  })),
]

export const nabdiSpecialty = (code: string | null | undefined) => (code ? NABDI_SPECIALTIES.find((s) => s.code === code) : undefined)
export const nabdiCategory = (slug: string) => NABDI_CATEGORIES.find((c) => c.slug === slug)

/** In the picker the 6 categories from Physiotherapy down share one header: Therapy «العلاج والتأهيل». */
export const THERAPY_GROUP = ["physical-therapy", "occupational-therapy", "speech-and-communication-therapy", "home-healthcare", "psychiatry-mental-health", "cupping-therapy-alternative-medicine"]

/** A catalogue entry as the API gives it (CLN-12). */
type ApiEntry = { code: string; category: "medicine" | "dentistry" | "dermatology" | "therapy"; sort: number; name_en: string; name_ar: string }
/** The API names the four groups of the picker. */
const GROUP_SLUG: Record<ApiEntry["category"], string> = { medicine: "medicine", dentistry: "dentistry", dermatology: "dermatology-and-beauty", therapy: "therapy" }

/** The catalogue of the API as the picker, its groups and its search use it. */
export const nabdiFromApi = (rows: ApiEntry[]): NabdiSpecialty[] =>
  rows.map((r) => ({ code: r.code, categorySlug: GROUP_SLUG[r.category], nameEn: r.name_en, nameAr: r.name_ar, sort: r.sort }))

export type NabdiGroup = { key: string; nameEn: string; nameAr: string; items: NabdiSpecialty[] }

/** Picker groups, in order: Medicine · Dentistry · Dermatology & beauty · Therapy. */
export function nabdiGroups(list: NabdiSpecialty[] = NABDI_SPECIALTIES): NabdiGroup[] {
  const sorted = [...list].sort((a, b) => a.sort - b.sort)
  const groups: NabdiGroup[] = NABDI_CATEGORIES.filter((c) => !THERAPY_GROUP.includes(c.slug)).map((c) => ({
    key: c.slug,
    nameEn: c.nameEn,
    nameAr: c.nameAr,
    items: sorted.filter((s) => s.categorySlug === c.slug),
  }))
  groups.push({ key: "therapy", nameEn: "Therapy", nameAr: "العلاج والتأهيل", items: sorted.filter((s) => s.categorySlug === "therapy" || THERAPY_GROUP.includes(s.categorySlug)) })
  return groups.filter((g) => g.items.length > 0)
}

/** Search key: lower case, no Arabic diacritics or tatweel, hamza forms (أ إ آ) → ا, ة → ه, ى → ي. */
export function foldSearch(text: string) {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
}

/** Specialties whose EN or AR name contains the query (diacritics and hamza forms ignored). */
export function searchNabdi(query: string, list: NabdiSpecialty[] = NABDI_SPECIALTIES) {
  const q = foldSearch(query)
  if (!q) return list
  return list.filter((s) => foldSearch(s.nameEn).includes(q) || foldSearch(s.nameAr).includes(q))
}

/** Third stat box on the clinic card: therapy categories → Therapists, MED-NUT → Dietitians, ALT → Practitioners, else Doctors. */
export type StaffLabel = "doctors" | "therapists" | "dietitians" | "practitioners"
const THERAPISTS = ["physical-therapy", "occupational-therapy", "speech-and-communication-therapy"]
export function staffLabelOf(code: string | null | undefined): StaffLabel {
  if (code === "MED-NUT") return "dietitians"
  if (code === "ALT") return "practitioners"
  const s = nabdiSpecialty(code)
  return s && THERAPISTS.includes(s.categorySlug) ? "therapists" : "doctors"
}

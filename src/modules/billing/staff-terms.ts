import type { Bi } from "@/lib/mock/bi"
import type { Clause, Contract } from "./data"
import { formatMoney } from "./money"

/*
 * v13.4 · Employee (staff) contracts: their terms, pay and the clauses the paper prints. Kept apart from the partner and
 * insurer pieces so they can move to an HR module without rewriting Billing (staff-data, staff-form, staff-terms).
 */

const bi = (en: string, ar: string): Bi => ({ en, ar })
const num = (n: number) => new Intl.NumberFormat("en-US").format(n)
const sar = (n: number) => bi(formatMoney(n, "en", { whole: true }), formatMoney(n, "ar", { whole: true }))

export type Employment = "full" | "part" | "locum"
export const EMPLOYMENTS: Employment[] = ["full", "part", "locum"]

export type StaffTerms = {
  /** Full time / part time / locum (Employment). */
  employment?: Employment
  jobTitle?: Bi
  /** Clinic key (Clinics core entity). */
  clinic?: string
  /** "48 h a week" as typed. */
  workingHours?: string
  /** Register with GOSI from the start date. */
  gosi?: boolean
  /** HR is reminded this many days before the end when the contract doesn't renew itself. */
  reminderDays?: number
  basic: number
  housing: number
  transport: number
  allowances: { label: Bi; amount: number }[]
  probationDays: number
  hoursPerWeek: number
  leaveDays: number
  payDay: number
}

/** Monthly pay from a staff contract's breakdown. */
export const monthlyPay = (t: { basic: number; housing: number; transport: number; allowances: { amount: number }[] }) =>
  t.basic + t.housing + t.transport + t.allowances.reduce((s, a) => s + a.amount, 0)

/** Labor Law: at most 48 working hours a week. */
export const MAX_WEEK_HOURS = 48

/** National IDs show only their last 4 digits in staff lines ("National ID ending 3417"). */
export const idTail = (id: string) => id.slice(-4)

/** ", with a 90-day probation" / "، وفترة تجربة 90 يوم" — appended to the Term clause of a staff contract. */
export const probationPhrase = (s: StaffTerms): Bi =>
  s.probationDays ? bi(`, with a ${s.probationDays}-day probation`, `، وفترة تجربة ${s.probationDays} يوم`) : bi("", "")

/** Optional staff clauses — the text printed when ticked. */
const STAFF_OPTIONAL: Record<string, Bi> = {
  licenceValid: bi("Keeps the SCFHS licence valid for the whole term and sends HR the renewal before it ends.", "يحافظ على رخصة الهيئة سارية طول مدة العقد ويرسل التجديد للموارد البشرية قبل ما تخلص."),
  malpractice: bi("The center pays the medical malpractice insurance for the whole term.", "يتحمل المجمع تأمين الأخطاء الطبية طول مدة العقد."),
  noPrivate: bi("Doesn't run a private practice outside the center during the contract.", "ما يفتح عيادة خاصة برا المركز طول مدة العقد."),
}

/** The paper of a staff contract built from its terms (contracts drafted in New contract · Staff). */
export function staffClauses(c: Contract, term: Bi): Clause[] {
  const s = c.terms.staff!
  const pay = monthlyPay(s)
  const extra = s.allowances.map((a) => ({ en: ` and ${a.label.en} ${num(a.amount)}`, ar: ` و${a.label.ar} ${num(a.amount)}` }))
  const dept = c.department ?? bi("the center", "المجمع")
  const base: Clause[] = [
    { key: "job", title: bi("The job", "الوظيفة"), text: bi(`${c.party.role.en} at ${dept.en}, reporting to the medical director.`, `${c.party.role.ar} في ${dept.ar}، ويرجع للمدير الطبي.`) },
    { key: "term", title: bi("Term", "المدة"), text: term },
    {
      key: "pay",
      title: bi("Pay", "الراتب"),
      text: bi(
        `${sar(pay).en} a month: basic ${num(s.basic)}${s.housing ? `, housing ${num(s.housing)}` : ""}${s.transport ? `, transport ${num(s.transport)}` : ""}${extra.map((x) => x.en).join("")}. Paid on the ${s.payDay}th.`,
        `${sar(pay).ar} بالشهر: أساسي ${num(s.basic)}${s.housing ? ` وسكن ${num(s.housing)}` : ""}${s.transport ? ` ونقل ${num(s.transport)}` : ""}${extra.map((x) => x.ar).join("")}. ينصرف يوم ${s.payDay}.`
      ),
    },
    {
      key: "hours",
      title: bi("Hours and leave", "الدوام والإجازات"),
      text: bi(`${s.hoursPerWeek} hours a week, ${s.leaveDays} days of annual leave and the official holidays.`, `${s.hoursPerWeek} ساعة بالأسبوع، و${s.leaveDays} يوم إجازة سنوية مع الإجازات الرسمية.`),
    },
    { key: "pdpl", title: bi("Patient data", "بيانات المرضى"), text: bi("Keeps patient information private under the PDPL and the center's policies.", "يحافظ على سرية بيانات المرضى حسب نظام حماية البيانات الشخصية وسياسات المجمع.") },
    {
      key: "end",
      title: bi("Ending the contract", "إنهاء العقد"),
      text: bi(`${c.noticeDays} days' written notice from either side, as the Labor Law sets out.`, `إشعار كتابي قبل ${c.noticeDays} يوم من أي طرف، حسب نظام العمل.`),
    },
  ]
  const ticked = c.clauses.filter((x) => STAFF_OPTIONAL[x.key]).map((x) => ({ ...x, text: STAFF_OPTIONAL[x.key] }))
  const added = c.clauses.filter((x) => x.key.startsWith("custom-") || x.key.startsWith("lib-"))
  return [...base, ...ticked, ...added]
}

import type { Bi } from "@/lib/mock/bi"
import type { Access, ModuleGrants, PermModule, SettingsGrant } from "@/lib/permissions"

/**
 * Roles (Roles and access, design v9.0; v12.1 adds Cashier, Treasurer and Finance manager; Physiotherapy adds Senior therapist and Dietitian; Imaging adds Radiologist). Member counts are counted from the users (active accounts). Each role's
 * default access below follows the design (Reception) and how a Saudi outpatient center splits the work:
 * - Admin (IT and operations): everything, all branches. Locked so the center can never lose its last full admin.
 * - Medical director: everything, all branches; signs off (approve) across modules.
 * - Doctor: clinical work at their own branches; reads money only for their own contracts (Billing › Contracts).
 * - Nurse, Reception, Lab, Pharmacy: their desk at their own branch.
 * - Billing / Claims: money and claims across branches.
 * - Cashier: takes money at a desk (Billing payments, the Sales counter) and runs their own Treasury shift at their branch.
 * - Treasurer: the branch's treasuries: handovers, deposits, custody, vouchers and requests up to their limits.
 * - Finance manager: approvals over the limits and every branch (Treasury, Billing, finance reports).
 */
export type RoleKey = string
export type RoleDef = { id: RoleKey; name: Bi; about?: Bi; locked?: boolean; copiedFrom?: RoleKey }

const bi = (en: string, ar: string): Bi => ({ en, ar })

export const ROLES: RoleDef[] = [
  { id: "admin", name: bi("Admin", "مشرف النظام"), about: bi("IT and operations: full access, all branches", "التقنية والتشغيل: صلاحيات كاملة لكل الفروع"), locked: true },
  { id: "director", name: bi("Medical director", "المدير الطبي") },
  { id: "doctor", name: bi("Doctor", "طبيب") },
  { id: "nurse", name: bi("Nurse", "تمريض") },
  { id: "reception", name: bi("Reception", "الاستقبال") },
  { id: "billing", name: bi("Billing", "الفواتير") },
  { id: "claims", name: bi("Claims", "المطالبات") },
  { id: "lab", name: bi("Lab", "المختبر") },
  { id: "radiology", name: bi("Radiology", "الأشعة"), about: bi("Technologists scan; radiologists write and sign reports", "الفنيين يصوّرون، وأطباء الأشعة يكتبون التقارير ويوقّعونها") },
  { id: "radiologist", name: bi("Radiologist", "طبيب أشعة") },
  { id: "physio", name: bi("Physiotherapy", "العلاج الطبيعي"), about: bi("Therapists run sessions and sign notes; dietitians sign food plans", "المعالجين يسوون الجلسات ويوقّعون الملاحظات، وأخصائي التغذية يوقّع الخطط الغذائية") },
  { id: "senior_therapist", name: bi("Senior therapist", "أخصائي علاج طبيعي أول") },
  { id: "dietitian", name: bi("Dietitian", "أخصائي تغذية") },
  { id: "pharmacy", name: bi("Pharmacist", "صيدلاني/ة"), about: bi("Sells and dispenses, receives batches and watches expiry and profit", "يبيع ويصرف، يستلم التشغيلات ويتابع الصلاحية والأرباح") },
  { id: "homecare", name: bi("Home care dispatcher", "منسق الرعاية المنزلية"), about: bi("Assigns ambulances to home visits and follows them live", "يوزّع سيارات الإسعاف على الزيارات المنزلية ويتابعها مباشرة") },
  { id: "homecare_lead", name: bi("Home care nurse lead", "مشرف تمريض الرعاية المنزلية") },
  { id: "homecare_crew", name: bi("Home care clinician", "ممارس الرعاية المنزلية") },
  { id: "homecare_driver", name: bi("Home care driver", "سائق الرعاية المنزلية") },
  { id: "cashier", name: bi("Cashier", "كاشير"), about: bi("Takes payments at a desk and runs their own shift", "يستلم الدفع على الكاونتر ويمسك ورديته") },
  { id: "treasurer", name: bi("Treasurer", "أمين الخزينة"), about: bi("The branch's treasuries, handovers and deposits", "خزائن الفرع والتسليمات والإيداعات") },
  { id: "finance", name: bi("Finance manager", "المدير المالي"), about: bi("Approvals over the limits, every branch", "الموافقات فوق الحدود لكل الفروع") },
]

/** Settings sections that are permissions (Overview and My account are everyone's). */
export const SETTINGS_PERMS = ["general", "branches", "plan", "users", "roles", "modules", "integrations", "security", "audit", "notifications", "numbering"] as const
export type SettingsPerm = (typeof SETTINGS_PERMS)[number]

const ALL: ModuleGrants = { view: "all", create: "all", edit: "all", approve: "all", export: "all" }
const g = (spec: string, scope: "all" | "own" = "all"): ModuleGrants => {
  // "VCEAX" → view, create, edit, approve, export. Lower case = own branch only.
  const out: ModuleGrants = {}
  const map: Record<string, keyof ModuleGrants> = { v: "view", c: "create", e: "edit", a: "approve", x: "export" }
  for (const ch of spec) {
    const k = map[ch.toLowerCase()]
    if (k) out[k] = ch === ch.toUpperCase() ? scope : "own"
  }
  return out
}
const allSettings = (): Partial<Record<SettingsPerm, SettingsGrant>> =>
  Object.fromEntries(SETTINGS_PERMS.map((s) => [s, s === "audit" ? "view" : "edit"])) as Partial<Record<SettingsPerm, SettingsGrant>>

type Modules = Access["modules"]
const full = (): Modules => Object.fromEntries(["patients", "appointments", "doctors", "clinics", "billing", "sales", "treasury", "stock", "records", "lab", "imaging", "physiotherapy", "homeCare", "pharmacy", "messages", "reports"].map((m) => [m, { ...ALL }])) as Modules

export const DEFAULT_ACCESS: Record<RoleKey, Access> = {
  admin: { modules: full(), settings: allSettings() },
  director: { modules: full(), settings: allSettings() },
  doctor: {
    modules: {
      patients: g("VCE"),
      appointments: g("vce"),
      doctors: g("V"),
      clinics: g("V"),
      billing: g("v"),
      records: g("VCEAX"),
      lab: g("VCa"),
      imaging: g("VC"),
      physiotherapy: g("VC"),
      messages: g("VCE"),
      reports: g("vx"),
    },
    settings: {},
  },
  nurse: {
    modules: { patients: g("VE"), appointments: g("vce"), doctors: g("V"), clinics: g("V"), records: g("vce"), lab: g("vce"), imaging: g("v"), physiotherapy: g("v"), messages: g("VCE") },
    settings: {},
  },
  // Design (Reception, 14 people): Patients V C E · Appointments V C E A · Billing V + own-branch Create · Records own-branch
  // View · Lab V · Messages V C E · Reports and Settings none.
  reception: {
    modules: { patients: g("VCE"), appointments: g("VCEA"), doctors: g("V"), clinics: g("V"), billing: g("Vc"), treasury: g("Vc"), records: g("v"), lab: g("V"), imaging: g("V"), physiotherapy: g("VE"), homeCare: g("V"), messages: g("VCE") },
    settings: {},
  },
  billing: {
    modules: { patients: g("V"), appointments: g("V"), doctors: g("V"), clinics: g("V"), billing: g("VCEaX"), treasury: g("VCEaX"), reports: g("VX"), messages: g("VCE") },
    settings: { numbering: "view", plan: "view" },
  },
  claims: {
    modules: { patients: g("V"), billing: g("VCEX"), records: g("V"), reports: g("VX"), messages: g("VCE") },
    settings: {},
  },
  lab: {
    modules: { patients: g("v"), appointments: g("v"), lab: g("vceax"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  // v14.0: imaging staff. Approve = sign and send reports (radiologists). Radiology is the technologist job (D360).
  radiology: {
    modules: { patients: g("v"), appointments: g("v"), imaging: g("vceax"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  // The Radiologist job: the same desk, plus the exam catalog on the API (imaging.catalog.edit).
  radiologist: {
    modules: { patients: g("v"), appointments: g("v"), imaging: g("vceax"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  // v15.0: physiotherapy staff. Approve = sign session notes, progress reports and food plans.
  physio: {
    modules: { patients: g("v"), appointments: g("vce"), physiotherapy: g("vceax"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  // The Senior therapist job (D386): the same desk, plus the exercise library on the API (physiotherapy.library.edit).
  senior_therapist: {
    modules: { patients: g("v"), appointments: g("vce"), physiotherapy: g("vceax"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  // The Dietitian job (D386): the same desk, plus the food plan templates on the API (physiotherapy.food_templates.edit).
  dietitian: {
    modules: { patients: g("v"), appointments: g("vce"), physiotherapy: g("vceax"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  // v16.0: Pharmacist. The Pharmacy module is their whole desk (counter, products, batches, P&L, suppliers).
  pharmacy: {
    modules: { patients: g("v"), records: g("v"), lab: g("v"), billing: g("v"), sales: g("VCE"), treasury: g("vc"), stock: g("VCEaX"), pharmacy: g("vceaX"), messages: g("VCE") },
    settings: {},
  },
  // v16.0: Home care dispatcher. Assigns ambulances, reorders queues and sends tracking links.
  homecare: {
    modules: { patients: g("v"), appointments: g("v"), homeCare: g("VCEAX"), records: g("v"), messages: g("VCE") },
    settings: {},
  },
  homecare_lead: {
    modules: { patients: g("VE"), appointments: g("vce"), doctors: g("V"), clinics: g("V"), records: g("vce"), lab: g("vce"), imaging: g("v"), physiotherapy: g("v"), homeCare: g("V"), messages: g("VCE") },
    settings: {},
  },
  // The own ambulance of today only. The clinician also reads the visit record on the API (records.visit.view); the driver does not (D529).
  homecare_crew: {
    modules: { homeCare: g("v") },
    settings: {},
  },
  homecare_driver: {
    modules: { homeCare: g("v") },
    settings: {},
  },
  // v12.1: the money roles.
  cashier: {
    modules: { patients: g("V"), appointments: g("V"), billing: g("Vc"), sales: g("vc"), treasury: g("vc"), messages: g("VCE") },
    settings: {},
  },
  treasurer: {
    modules: { patients: g("V"), billing: g("VX"), sales: g("VX"), treasury: g("VCEAX"), reports: g("VX"), messages: g("VCE") },
    settings: { numbering: "view" },
  },
  finance: {
    modules: { patients: g("V"), billing: g("VCEAX"), sales: g("VEAX"), treasury: g("VCEAX"), stock: g("VX"), reports: g("VCEX"), messages: g("VCE") },
    settings: { numbering: "view", plan: "view", audit: "view" },
  },
}

/** Matrix rows: Treasury sits right after Billing (v12.1). */
export const ROW_MODULES: Exclude<PermModule, "settings">[] = ["patients", "appointments", "doctors", "clinics", "billing", "treasury", "sales", "stock", "records", "lab", "imaging", "physiotherapy", "homeCare", "pharmacy", "messages", "reports"]

import type { Bi } from "./bi"

/**
 * The center's partner companies as one shared record (the partners table once the backend exists). Billing (contract
 * parties, the party picker) and Messages (Partners, the inbox senders) both read names and contract numbers from here,
 * so the two modules can't drift apart (design v9.3.1). Each module still works on its own: Messages only shows the
 * contract number, and links it to Billing when Billing and its Contracts tab are on for the branch.
 */
export type PartnerOrg = {
  id: string
  initials: string
  name: Bi
  /** How sentences name them ("Al Borg"). */
  short: Bi
  /** What they do ("Reference lab"). */
  role: Bi
  cr?: string
  city?: Bi
  /** Their current contract with the center (Billing contract no.). */
  contract?: string
}

const bi = (en: string, ar: string): Bi => ({ en, ar })
const RIYADH = bi("Riyadh", "الرياض")

export const PARTNER_ORGS = {
  alborg: {
    id: "alborg",
    initials: "AB",
    name: bi("Al Borg Diagnostics", "البرج للمختبرات"),
    short: bi("Al Borg", "البرج"),
    role: bi("Reference lab", "مختبر مرجعي"),
    cr: "1010234567",
    city: RIYADH,
    contract: "CTR-26-030",
  },
  gulfmed: {
    id: "gulfmed",
    initials: "GM",
    name: bi("Gulf Medical Supplies", "الخليج للمستلزمات الطبية"),
    short: bi("Gulf Medical", "الخليج الطبية"),
    role: bi("Medical supplies", "مستلزمات طبية"),
    cr: "1010318840",
    city: RIYADH,
    contract: "CTR-25-097",
  },
  deltalabs: {
    id: "deltalabs",
    initials: "DL",
    name: bi("Delta Medical Labs", "مختبرات دلتا الطبية"),
    short: bi("Delta", "دلتا"),
    role: bi("Reference lab", "مختبر مرجعي"),
    cr: "1010778812",
    city: RIYADH,
  },
  smile: {
    id: "smile",
    initials: "SD",
    name: bi("Smile Dental Lab", "مختبر سمايل للأسنان"),
    short: bi("Smile Dental Lab", "مختبر سمايل"),
    role: bi("Dental lab", "مختبر أسنان"),
    cr: "1010551290",
    city: RIYADH,
    contract: "CTR-26-022",
  },
  sgh: {
    id: "sgh",
    initials: "SG",
    name: bi("Saudi German Hospital", "المستشفى السعودي الألماني"),
    short: bi("Saudi German Hospital", "السعودي الألماني"),
    role: bi("Patient transfer", "نقل المرضى"),
    cr: "1010092291",
    city: RIYADH,
    contract: "CTR-25-095",
  },
} satisfies Record<string, PartnerOrg>

export type PartnerOrgId = keyof typeof PARTNER_ORGS
export const partnerOrg = (id: string): PartnerOrg | undefined => (PARTNER_ORGS as Record<string, PartnerOrg>)[id]
/** The partner whose current contract is `no`. */
export const partnerByContract = (no: string): PartnerOrg | undefined => Object.values(PARTNER_ORGS as Record<string, PartnerOrg>).find((p) => p.contract === no)

import type { routing } from "@/i18n/routing";
import type { formats } from "@/i18n/formats";
import type common from "../messages/en/common.json";
import type shell from "../messages/en/shell.json";
import type auth from "../messages/en/auth.json";
import type dashboard from "../messages/en/dashboard.json";
import type patients from "../messages/en/patients.json";
import type appointments from "../messages/en/appointments.json";
import type specialties from "../messages/en/specialties.json";
import type clinics from "../messages/en/clinics.json";
import type doctors from "../messages/en/doctors.json";
import type labs from "../messages/en/labs.json";
import type imaging from "../messages/en/imaging.json";
import type physiotherapy from "../messages/en/physiotherapy.json";
import type homeCare from "../messages/en/homeCare.json";
import type pharmacy from "../messages/en/pharmacy.json";
import type billing from "../messages/en/billing.json";
import type sales from "../messages/en/sales.json";
import type treasury from "../messages/en/treasury.json";
import type send from "../messages/en/send.json";
import type treasuryCash from "../messages/en/treasuryCash.json";
import type treasuryChecks from "../messages/en/treasuryChecks.json";
import type help from "../messages/en/help.json";
import type stock from "../messages/en/stock.json";
import type records from "../messages/en/records.json";
import type reports from "../messages/en/reports.json";
import type messages from "../messages/en/messages.json";
import type settings from "../messages/en/settings.json";
import type owner from "../messages/en/owner.json";
import type tour from "../messages/en/tour.json";

// English messages are the type source; ar/*.json must have the same keys.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: { common: typeof common; shell: typeof shell; auth: typeof auth; dashboard: typeof dashboard; patients: typeof patients; appointments: typeof appointments; specialties: typeof specialties; clinics: typeof clinics; doctors: typeof doctors; labs: typeof labs; imaging: typeof imaging; physiotherapy: typeof physiotherapy; homeCare: typeof homeCare; pharmacy: typeof pharmacy; billing: typeof billing; sales: typeof sales; treasury: typeof treasury; treasuryCash: typeof treasuryCash; treasuryChecks: typeof treasuryChecks; stock: typeof stock; records: typeof records; reports: typeof reports; messages: typeof messages; settings: typeof settings; help: typeof help; tour: typeof tour; send: typeof send; owner: typeof owner };
    Formats: typeof formats;
  }
}

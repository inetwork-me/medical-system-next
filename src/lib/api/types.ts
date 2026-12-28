/** Shapes of the API replies the app shell needs (docs/api/auth.md in the API repo). */
export type ApiBranch = { id: number; code: string; name_en: string; name_ar: string }

export type ApiTenant = { id: string; name: string; subdomain: string; enabled_modules: string[] }

export type ApiUser = { id: number; name: string; email: string | null; roles: string[]; permissions: string[] }

/** GET /api/user */
/** What the session branch has switched off (Settings > Modules): modules off here or by the platform, and hidden tabs as `module.tab`. */
export type ApiHiddenModules = { hidden_modules: string[]; hidden_tabs: string[] }

/** The hospital's calendar setting (Settings > Numbering and formats, D102): the main calendar, and where the other one shows as the second date. */
export type ApiCalendar = { main: "hijri" | "gregorian"; second: "documents" | "everywhere" | "off" }

export type CurrentUser = { user: ApiUser; tenant: ApiTenant; branch: ApiBranch | null; modules?: ApiHiddenModules; calendar?: ApiCalendar; /** Our articles for the modules of the branch are ready, so Help shows (HLP-12, D448). */ help_open?: boolean }

/** Home care links (v16.0). The ambulance page takes the unit id as a query param (static export). */
export const HOME_CARE_HREF = "/home-care"
export const ambulanceHref = (id: string) => `/home-care/ambulances/ambulance?id=${encodeURIComponent(id)}`
/** Public tracking page (no login): `/t?token=…`, opened from the SMS / WhatsApp link. */
export const trackingHref = (token: string) => `/t?token=${encodeURIComponent(token)}`

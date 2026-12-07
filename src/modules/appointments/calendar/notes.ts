/** A toast that says a message went out also says the sending service is not connected (D49). */
export const withNotConnected = (text: string, says: boolean, label: string) => (says ? `${text} · ${label}` : text)

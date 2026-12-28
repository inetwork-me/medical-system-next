/**
 * What looks like a Saudi ID, a mobile number or an email in a text for support (D463). It helps the writer and promises nothing. The API has the
 * same patterns (app/Support/PatientDataGuess.php). Returns what it found as one text, "" for nothing.
 */
export function patientGuess(text: string): string {
  const email = text.match(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi) ?? []
  const digits = text
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    // A date next to a time is not a number. Numbers are often written in groups: 055 123 4567.
    .replace(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}/g, "x")
    .replace(/(\d)[\s\-.]+(?=\d)/g, "$1")
  const numbers = digits.match(/(?<!\d)(?:[12]\d{9}|(?:00966|966|0)?5\d{8})(?!\d)/g) ?? []
  return [...email, ...numbers].join(" ")
}

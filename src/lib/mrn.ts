/**
 * The file number without its "MRN-" prefix, for a text that already says "MRN" or "File". The API sends the number as it is
 * allocated (MRN-00002, Settings > Numbering); the design prints the label once: "MRN 00002". A number with another prefix stays whole.
 */
export const bareMrn = (mrn: string) => mrn.replace(/^MRN-?/i, "")

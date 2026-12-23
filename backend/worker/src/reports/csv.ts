// The CSV writer of the admin's exports (cr-8-T38; R84; architecture 3.9 "CSV export"): UTF-8
// with a byte-order mark and CRLF line ends, so Excel opens Persian text correctly; every field
// quoted; a cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with
// `'` so a spreadsheet never reads it as a formula. No dependency (standards 13g).

const FORMULA_START = /^[=+\-@\t\r]/

/** One cell: guarded, quotes doubled, quoted. */
export function csvCell(value: string): string {
  const guarded = FORMULA_START.test(value) ? `'${value}` : value
  return `"${guarded.replaceAll('"', '""')}"`
}

/** The whole file: the byte-order mark, then one CRLF-ended line per row. */
export function csv(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((r) => `${r.map(csvCell).join(',')}\r\n`).join('')}`
}

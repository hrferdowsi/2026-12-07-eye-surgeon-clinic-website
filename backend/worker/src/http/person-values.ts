// (cr-11, openapi.yaml Q1) The name fields a staff form is filled with from a booking or request.

/** The stored split; on a row without one (written before cr-11), the name split at its last
 *  space, one word being the first name, as migration 0015 does. `name` is for a page from
 *  before cr-11. */
export function nameValues(row: {
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
}): { name: string; first: string; last: string; first_en: string; last_en: string } {
  const name = row.name.trim()
  const at = name.lastIndexOf(' ')
  const split =
    row.first_name === ''
      ? { first: at === -1 ? name : name.slice(0, at), last: at === -1 ? '' : name.slice(at + 1) }
      : { first: row.first_name, last: row.last_name }
  return { name: row.name, ...split, first_en: row.first_name_en, last_en: row.last_name_en }
}

// (cr-11, openapi.yaml Q1) The name fields a staff form is filled with from a booking or request.

/** The stored split; on a row without one (written before cr-11), the name split at its last
 *  space, one word being the first name, as migration 0015 does: the one reader of the old
 *  combined name. `name` is for a page from before cr-11. */
export function nameValues(row: {
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
}): { name: string; first: string; last: string; first_en: string; last_en: string } {
  const split =
    row.first_name === ''
      ? splitAtLastSpace(row.name)
      : { first: row.first_name, last: row.last_name }
  return {
    name: `${split.first} ${split.last}`.trim(),
    ...split,
    first_en: row.first_name_en,
    last_en: row.last_name_en,
  }
}

function splitAtLastSpace(whole: string): { first: string; last: string } {
  const name = whole.trim()
  const at = name.lastIndexOf(' ')
  return at === -1
    ? { first: name, last: '' }
    : { first: name.slice(0, at), last: name.slice(at + 1) }
}

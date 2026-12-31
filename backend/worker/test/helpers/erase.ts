// The erase page's form as a browser sends it: with the `shown` of the page as it is now
// (cr-11-T63: a form without it is 409 `changed`).
import type { AdminEraseVM } from '@clinic/shared/core'
import type { StaffTest } from './staff.js'

/** `shown` of the page at `path` now; '' when it renders no erase page (404, 403). */
export async function shownAt(t: StaffTest, path: string): Promise<string> {
  const before = t.calls.length
  await t.get(path)
  const page = t.calls.slice(before).find((c) => c.name === 'admin.erase')
  return (page?.vm as AdminEraseVM | undefined)?.shown ?? ''
}

/** POSTs the erase form with the page's own `shown`. */
export async function postErase(
  t: StaffTest,
  path: string,
  form: Record<string, string | string[]>,
) {
  return t.post(path, { shown: await shownAt(t, path), ...form })
}

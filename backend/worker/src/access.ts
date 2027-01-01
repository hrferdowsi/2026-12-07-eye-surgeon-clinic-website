// Who may do what (cr-8-T5; business-plan.md section 4, F, "Who may do what"; R57, R87; architecture
// 3.9 and D35; openapi.yaml P6 to P9 and P11; standards 13g "Access"). The permission table is data,
// one row per PortalAction and one policy per role, so it is read and tested as the business plan
// writes it. Every portal route names its access (http/routes.ts); a route without one is refused
// here and fails access.test.ts. A policy other than `yes` or `no` allows the route and leaves the
// record-level rule to SQL in the handler (P9, D35): nothing is read before this check.
import type { CoreLang, Cr11Action, Cr11Action2, PortalAction, Role } from '@clinic/shared/core'
import { portalPaths } from '@clinic/shared/core'

/** `own`: the session's own login or self record; `linked`: records linked to the login (R65);
 *  `author`: entries the login wrote; `addressee`: staff messages sent to or by the login. */
export type Policy = 'yes' | 'no' | 'own' | 'linked' | 'author' | 'addressee'

type Row = Readonly<Record<Role, Policy>>

const ALL: Row = { admin: 'yes', doctor: 'yes', assistant: 'yes', patient: 'yes' }
const STAFF: Row = { admin: 'yes', doctor: 'yes', assistant: 'yes', patient: 'no' }
const ADMIN: Row = { admin: 'yes', doctor: 'no', assistant: 'no', patient: 'no' }
const DESK: Row = { admin: 'yes', doctor: 'no', assistant: 'yes', patient: 'no' }
/** (cr-11, Q21) The desk for every calendar, a doctor for their own, decided in the statement. */
const OWN_CALENDAR: Row = { admin: 'yes', doctor: 'own', assistant: 'yes', patient: 'no' }
const CLINICAL: Row = { admin: 'yes', doctor: 'yes', assistant: 'no', patient: 'no' }
const PATIENT: Row = { admin: 'yes', doctor: 'no', assistant: 'no', patient: 'linked' }
const STAFF_AUTHOR: Row = { admin: 'yes', doctor: 'author', assistant: 'author', patient: 'no' }

/** (cr-11) The contract's actions, the new ones included until cr-11-T63 folds them in. */
export type Action = PortalAction | Cr11Action | Cr11Action2

/** The table, row by row. The admin column allows every action (user note 2). */
export const PERMISSIONS: Readonly<Record<Action, Row>> = {
  // Sign in; change own password.
  'own.password': ALL,
  // (cr-11, R99) See one's own profile.
  'own.profile': ALL,
  // The patient portal (R65 to R67, R72, R77, R82, R86, R95, R96): own and linked records only.
  'portal.view': PATIENT,
  'portal.book': PATIENT,
  'portal.reply': PATIENT,
  'portal.change_request': PATIENT,
  'portal.add_person': { ...PATIENT, patient: 'own' },
  // (cr-11-T45, R103) Ask the office to delete the open record's information.
  'portal.erase_request': PATIENT,
  'portal.satisfaction': PATIENT,
  // Calendar of every doctor: view. Weekly hours (never doctor 1's), closed and opened days: the
  // desk, and a doctor for their own calendar (cr-11-T108, R68a).
  'calendar.view': STAFF,
  'calendar.hours': OWN_CALENDAR,
  'calendar.days': OWN_CALENDAR,
  // (cr-11-T111, R26b) The list of online services: seen with calendar.view, changed by the desk.
  'site.switches': DESK,
  // Search patients; open a record. Create; change details; link logins.
  'patients.search': STAFF,
  'patients.open': STAFF,
  'patients.create': DESK,
  'patients.edit': DESK,
  'links.edit': DESK,
  // One-time password to a patient login: admin and assistant (to a staff login: admin only,
  // decided on the login in the handler, cr-8-T11).
  'logins.issue_otp': DESK,
  // Book, cancel, check in, mark no-show: admin and assistant. In examination and seen: all staff.
  'visits.check_in': DESK,
  'visits.state': STAFF,
  // Payments: record (admin, assistant). Free or adjusted fee: admin, doctor.
  'payments.record': DESK,
  'payments.fee': CLINICAL,
  // General notes: everyone on staff reads and writes, changes own entries; admin any.
  'notes.write': STAFF,
  'notes.edit': STAFF_AUTHOR,
  'notes.share': { admin: 'yes', doctor: 'author', assistant: 'no', patient: 'no' },
  // Versions follow reading: general notes for all staff, private ones for their author (SQL).
  'notes.versions': STAFF,
  // The patient conversation: staff read and write; the patient replies (portal.reply).
  'talk.write': STAFF,
  'talk.edit': STAFF_AUTHOR,
  // Staff messages: send; read all (admin) or sent to them or by them.
  'messages.read': { admin: 'yes', doctor: 'addressee', assistant: 'addressee', patient: 'no' },
  'messages.send': STAFF,
  'messages.edit': STAFF_AUTHOR,
  // Surgical pathway: set (admin, doctor); the assistant sees it on the record.
  'pathway.set': CLINICAL,
  // Requests to the admin (R81): raise (doctor general only, field rule), see one's own.
  'requests.view': STAFF_AUTHOR,
  'requests.raise': STAFF,
  'requests.decide_change': DESK,
  'requests.decide': ADMIN,
  // Users table and export, staff logins, acting, merge, archive, audit, figures: admin only.
  'admin.view': ADMIN,
  'admin.users': ADMIN,
  'admin.export': ADMIN,
  'admin.staff_logins': ADMIN,
  'admin.act': ADMIN,
  'admin.merge': ADMIN,
  'admin.archive': ADMIN,
  // (cr-11-T45, R103) Delete a patient's information; open sealed records.
  'admin.erase': ADMIN,
  'admin.audit': ADMIN,
  'admin.figures': ADMIN,
}

/** What a route needs: a row of the table, any live session (`signed-in`: sign-out, the
 *  keep-alive, the password page, a redirect), or nothing (`public`: sign-in and sign-up). */
export type RouteAccess = Action | 'signed-in' | 'public'

export function policyOf(role: Role, action: Action): Policy {
  return PERMISSIONS[action][role]
}

/** Step 6 of P11: may this role make this action at all? A route with no access named is
 *  refused (deny by default). */
export function allows(role: Role, access: RouteAccess | undefined): boolean {
  if (access === undefined) return false
  if (access === 'signed-in' || access === 'public') return true
  return policyOf(role, access) !== 'no'
}

// ---------- Portal paths and areas (P1, P6, P8) ----------

/** The page language and the path without its `/en` prefix. */
export function splitLang(path: string): { lang: CoreLang; rest: string } {
  if (path === '/en' || path.startsWith('/en/')) return { lang: 'en', rest: path.slice(3) || '/' }
  return { lang: 'fa', rest: path }
}

const OPEN = new Set(['/sign-in/', '/sign-up/', '/sign-up/done/'])

/** The account paths, each also without its trailing slash (cr-8-sit2-pen-03: their 308 to the
 *  slashed form is a portal answer too, so it carries `X-Robots-Tag: noindex`, P2). */
const ACCOUNT = new Set([...OPEN, '/sign-out/', '/password/'].flatMap((p) => [p, p.slice(0, -1)]))

/** A portal path (openapi.yaml, "(cr-8) The clinic portal"): sign-in, sign-up, password, session,
 *  portal and staff paths, in Persian and under /en. */
export function isPortalPath(path: string): boolean {
  const { rest } = splitLang(path)
  return (
    ACCOUNT.has(rest) ||
    ['/session/', '/portal/', '/staff/'].some((p) => rest.startsWith(p)) ||
    rest === '/portal' ||
    rest === '/staff'
  )
}

/** (cr-8-sit4-accessibility-1, DS-59, R58; contract 1.13.0 ErrorVM.chrome) The paths whose 403
 *  and 404, answered to a signed-in session, keep the portal chrome: staff, portal and password. */
export function hasErrorChrome(path: string): boolean {
  const { rest } = splitLang(path)
  return rest.startsWith('/staff/') || rest.startsWith('/portal/') || rest === '/password/'
}

/** P6: the portal paths that need no session. */
export const isOpenPortalPath = (path: string): boolean => OPEN.has(splitLang(path).rest)

/** P7: the paths a session that must change its password may still reach. */
export function passesMustChange(path: string): boolean {
  const { rest } = splitLang(path)
  return rest === '/password/' || rest === '/sign-out/'
}

export type Area = 'portal' | 'staff' | 'admin' | 'account'

export function areaOf(path: string): Area {
  const { rest } = splitLang(path)
  if (rest.startsWith('/staff/admin/')) return 'admin'
  if (rest.startsWith('/staff/')) return 'staff'
  if (rest.startsWith('/portal/')) return 'portal'
  return 'account'
}

/** P8: a patient uses /portal/, staff use /staff/, /staff/admin/ is the admin's only. */
export function inArea(role: Role, area: Area): boolean {
  if (area === 'account') return true
  if (area === 'portal') return role === 'patient'
  if (area === 'admin') return role === 'admin'
  return role !== 'patient'
}

/** The session's home (P8): the portal for a patient, the staff home for staff. */
export function homeOf(role: Role, lang: CoreLang): string {
  return role === 'patient' ? portalPaths.portal.home(lang) : portalPaths.staff.home(lang)
}

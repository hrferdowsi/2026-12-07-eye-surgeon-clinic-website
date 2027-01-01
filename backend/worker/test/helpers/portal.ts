// (cr-8-T10 to T13) Portal test helpers: a login of any role signed in, the last view model a
// portal render function was given, and records written as they are, with their numbers.
import type {
  AdminActVM,
  AdminAuditVM,
  AdminUsersVM,
  PortalBookDoneVM,
  PortalBookVM,
  AdminHomeVM,
  AdminNewUserVM,
  AdminProfileVM,
  OneTimePasswordVM,
  PortalAddPersonVM,
  PortalCancelVM,
  PortalChangeVM,
  PortalDetailsVM,
  PortalHomeVM,
  PortalRecordVM,
  PortalVisitsVM,
  Role,
  SignUpVM,
  StaffNewPatientVM,
  StaffRecordVM,
  StaffSimilarVM,
} from '@clinic/shared/core'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import type { D1Database } from '../../src/bindings.js'
import { hashPassword } from '../../src/password.js'
import { insertAccount, signedIn, STAFF_KEY, staffWorker, type StaffTest } from './staff.js'
import type { LocalD1 } from './d1.js'
import type { Rendered, TestWorker } from './worker.js'

export const PORTAL_PASS = 'a sample password 1'
export const PORTAL_HASH = await hashPassword(PORTAL_PASS, STAFF_KEY)
export const NOW = Math.floor(Date.parse(FIXED_NOW) / 1000)

interface VmOf {
  'staffPortal.newPatient': StaffNewPatientVM
  'staffPortal.similar': StaffSimilarVM
  'staffPortal.record': StaffRecordVM
  'staffPortal.oneTimePassword': OneTimePasswordVM
  'account.oneTimePassword': OneTimePasswordVM
  'account.signUp': SignUpVM
  'admin.home': AdminHomeVM
  'admin.act': AdminActVM
  'admin.profile': AdminProfileVM
  'admin.newUser': AdminNewUserVM
  'admin.users': AdminUsersVM
  'admin.audit': AdminAuditVM
  'portal.book': PortalBookVM
  'portal.bookDone': PortalBookDoneVM
  'portal.home': PortalHomeVM
  'portal.addPerson': PortalAddPersonVM
  'portal.visits': PortalVisitsVM
  'portal.cancel': PortalCancelVM
  'portal.details': PortalDetailsVM
  'portal.change': PortalChangeVM
  'portal.record': PortalRecordVM
}

/** The model of the last portal render named `name`. */
export function vm<K extends keyof VmOf>(calls: Rendered[], name: K): VmOf[K] {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm as VmOf[K]
}

let made = 0

/** A login of `role` (staff by email, a patient by number), signed in on a fresh Worker, or on
 *  `on` when given (the same database). */
export async function portalAs(
  d1: LocalD1,
  role: Role,
  on?: TestWorker,
): Promise<StaffTest & { loginId: number; signIn: string }> {
  made += 1
  const t = on ?? (await staffWorker(d1))
  const signIn =
    role === 'patient' ? String(3_000_000 + made) : `${role}${String(made)}@example.com`
  const loginId = await insertAccount(t.db, signIn, PORTAL_HASH, {
    role,
    ...(role === 'patient' ? {} : { email: signIn }),
  })
  const s = await signedIn(t, signIn, PORTAL_PASS)
  return { ...s, loginId, signIn }
}

/** A record as it is, with no rule checked, and its number. */
export async function insertPatient(
  db: D1Database,
  p: {
    number: string
    first: string
    last: string
    key: string
    mobile?: string | null
    email?: string | null
    nid?: string | null
    archived?: boolean
    duplicate?: boolean
  },
): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO patient (first_name, last_name, name_key, mobile, email, national_code,
         archived_at, possible_duplicate, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) RETURNING id`,
    )
    .bind(
      p.first,
      p.last,
      p.key,
      p.mobile ?? null,
      p.email ?? null,
      p.nid ?? null,
      p.archived === true ? NOW : null,
      p.duplicate === true ? 1 : 0,
      NOW,
    )
    .first<{ id: number }>()
  if (row === null) throw new Error('patient not stored')
  await db
    .prepare('INSERT INTO issued_number (number, patient_id, issued_at) VALUES (?1, ?2, ?3)')
    .bind(p.number, row.id, NOW)
    .run()
  return row.id
}

export async function link(
  db: D1Database,
  loginId: number,
  patientId: number,
  relationship = 'self',
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
       VALUES (?1, ?2, ?3, ?4)`,
    )
    .bind(loginId, patientId, relationship, NOW)
    .run()
}

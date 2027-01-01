// The staff area (openapi.yaml staff paths; R31 to R36; ported from backend/src/http/staff.ts).
// (cr-8) Sign-in and sign-out are the portal's (account.ts); the guard of every portal path, staff
// paths included, is in app.ts (P5 to P11); /staff/ is the home of cards (R98).
import { registerAct } from './act.js'
import { registerAdmin } from './admin.js'
import { registerAdminRecords } from './admin-records.js'
import { registerAdminRequests } from './admin-requests.js'
import { registerErase } from './erase.js'
import { registerCheckIn } from './check-in.js'
import { registerPayments } from './payments.js'
import { registerNotes } from './notes.js'
import { registerMessages } from './messages.js'
import { registerDoctors } from './doctors.js'
import { registerProfile } from './profile.js'
import { staffHomePage } from './home.js'
import { registerLinks } from './links.js'
import { registerPathway } from './pathway.js'
import { registerPatients } from './patients.js'
import { registerSuggest } from './suggest.js'
import { registerPortal } from './portal.js'
import { portalPaths, type CoreLang } from '@clinic/shared/core'
import { registerStaffBookings } from './staff-bookings.js'
import { registerStaffClosures } from './staff-closures.js'
import { registerStaffDay } from './staff-day.js'
import { registerStaffEdit } from './staff-edit.js'
import { registerStaffRequests } from './staff-requests.js'
import { registerStaffWeek } from './staff-week.js'
import { seeOther } from './respond.js'
import type { RouteTable } from './routes.js'

/** Rule 9: every staff answer, redirects and error pages included, on the decoded path. */
export function isStaffPath(path: string): boolean {
  return path === '/staff' || path.startsWith('/staff/')
}

export function registerStaff(routes: RouteTable): void {
  for (const lang of ['fa', 'en'] as const satisfies readonly CoreLang[]) {
    // (cr-11, Q9) The home of cards; the admin's own is /staff/admin/.
    routes.get(
      portalPaths.staff.home(lang),
      ({ ctx }) =>
        ctx.session?.role === 'admin' && ctx.session.actingAs === null
          ? Promise.resolve(seeOther(portalPaths.admin.home(lang)))
          : staffHomePage(ctx, lang),
      'calendar.view',
    )
  }
  registerStaffDay(routes)
  // (cr-8-T18) Before the cr-7 booking routes: check-in, link, new record at the desk, state.
  registerCheckIn(routes)
  // (cr-8-T25) Payments and fees, and the record's visits section.
  registerPayments(routes)
  registerStaffBookings(routes)
  registerStaffEdit(routes)
  registerStaffRequests(routes)
  registerStaffClosures(routes)
  registerStaffWeek(routes)
  registerDoctors(routes)
  registerPatients(routes)
  registerSuggest(routes)
  // (cr-8-T26) Notes on a record, and the shared notes on the portal's "my records".
  registerNotes(routes)
  // (cr-8-T31) Staff messages, the patient conversation and the portal's reply.
  registerMessages(routes)
  registerLinks(routes)
  registerPathway(routes)
  registerPortal(routes)
  registerAdmin(routes)
  // (cr-8-T33) Requests to the admin and patients' change requests.
  registerAdminRequests(routes)
  registerAdminRecords(routes)
  registerErase(routes)
  // (cr-8-T16) Acting as another user: /staff/admin/act/ and /session/act/stop/.
  registerAct(routes)
  // (cr-11-T34) /portal/profile/ and /staff/profile/.
  registerProfile(routes)
}

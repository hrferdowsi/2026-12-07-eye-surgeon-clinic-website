// Row types the pure modules share with the database layer (cr-7, change request
// backend-pure-types): diary/grid.ts and diary/rows.ts import them from here, so the declarations
// of `@clinic/backend/pure` never reach db/open.ts, better-sqlite3 or Node's types. Its one import
// is types from the node-free `@clinic/shared/core`. Re-exported by db/bookings.ts and
// db/staff-records.ts, so no other importer changes.
import type { HeardFrom, Lang } from '@clinic/shared/core'

export interface Span {
  starts_at: number
  ends_at: number
}

/** A booking as the staff see it: every column but the view key and the form token. */
export interface BookingRow {
  id: number
  reference: string
  starts_at: number
  ends_at: number
  status: 'booked' | 'cancelled'
  confirmed_at: number | null
  cancelled_by: 'patient' | 'staff' | null
  name: string
  phone: string
  is_child: 0 | 1
  age: number | null
  reason: string
  note: string
  heard_from: HeardFrom | null
  lang: Lang
  source: 'web' | 'staff'
  /** (cr-11) The Worker's columns; the Node server has none. */
  first_name?: string
  last_name?: string
  first_name_en?: string
  last_name_en?: string
  name_check?: number
  phone_cc?: string | null
  email?: string | null
  closure_id?: number | null
  visit_state?: string | null
}

export interface RequestRow {
  id: number
  reference: string
  kind: 'call' | 'abroad'
  status: 'new' | 'called' | 'closed'
  cause: 'chosen' | 'none_free' | 'paused'
  name: string
  phone: string | null
  email: string | null
  country: string | null
  country_other: string | null
  reach_by: 'call' | 'whatsapp' | 'email'
  reason: string
  preferred_days: string
  note: string
  lang: Lang
  created_at: number
  closed_at: number | null
  booking_id: number | null
  /** (cr-11) The Worker's columns; the Node server has none. */
  first_name?: string
  last_name?: string
  first_name_en?: string
  last_name_en?: string
  name_check?: number
  phone_cc?: string | null
  whom?: 'doctor' | 'optometrist' | null
}

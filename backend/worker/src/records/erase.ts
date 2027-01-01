// Deleting a patient's information because the patient asked (cr-11-T44; R103, BA-104;
// architecture 3.10, D51; openapi.yaml /{plang}/staff/admin/patients/{pid}/erase/ and
// /staff/admin/sealed/{pid}/). Each is one batch, all or nothing. The pages, who may ask and the
// form's checks are cr-11-T45; nothing here is reachable without them. No line holds a value.
import { audit, type AuditCtx } from '../audit.js'
import {
  alwaysStatements,
  erasureRow,
  isErasable,
  LIVE,
  medicalStatements,
  patientStatements,
  SEALED,
  tickedStatements,
  unsealStatement,
  widenErasure,
  type Erasure,
  type Stamp,
} from '../db/erase.js'

export interface EraseRequest extends Erasure {
  /** `portal.medical_records_may_be_deleted`. */
  mayDelete: boolean
  /** The unlinked rows the admin ticked. One that does not carry the record's phone or email is
   *  left alone. */
  bookings: readonly number[]
  requests: readonly number[]
  /** (1.27.11) What the page listed: the batch writes nothing once it has changed. */
  stamp?: Stamp | null
}

/** `already` (409): the record was erased or merged meanwhile; `changed` (409): the record is
 *  there, but not what its page listed. In both nothing changed. */
export async function erasePatient(
  ctx: AuditCtx,
  e: EraseRequest,
): Promise<'erased' | 'already' | 'changed'> {
  const { db } = ctx
  const [merged, identity, mark] = patientStatements(db, e.patient, e.at)
  const statements = [
    erasureRow(db, e, e.mayDelete, e.stamp),
    // Before the record's phone and email are cleared: the ticked rows are matched on them.
    ...tickedStatements(db, e.patient, e.at, e.bookings, e.requests),
    ...medicalStatements(db, e.patient, LIVE),
    ...alwaysStatements(db, e),
    merged,
    identity,
    mark,
  ]
  const results = await db.batch([
    ...statements,
    audit(ctx, 'patient_erase', { patient: e.patient, afterChange: true }),
  ])
  if (results[statements.length - 1]?.meta.changes === 1) return 'erased'
  return (await isErasable(db, e.patient)) ? 'changed' : 'already'
}

/** A sealed record's medical part goes too. The caller has checked that the switch is on. False
 *  when the record is not sealed (any longer). */
export async function eraseMedical(ctx: AuditCtx, patient: number): Promise<boolean> {
  const { db } = ctx
  const statements = [
    widenErasure(db, patient),
    ...medicalStatements(db, patient, SEALED),
    unsealStatement(db, patient),
  ]
  const results = await db.batch([
    ...statements,
    audit(ctx, 'patient_erase', { patient, afterChange: true }),
  ])
  return results[statements.length - 1]?.meta.changes === 1
}

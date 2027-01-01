// (cr-8-T36) The record's visits section (F15, S53, DS-77; R79, R80; staff.fa.html #rec-visits):
// every visit with its status, the doctor's "No charge" or "Fee adjusted" with the reason, and the
// payment in words. The admin and the assistant record or correct a checked-in visit's payment;
// the admin and the doctor set a booked visit's fee. Each form opens under its visit, is a plain
// POST and works without script; a refused one comes back open with its summary, which takes
// focus. Words: "No charge" and "Fee adjusted", never "free" or "discount" (MK-35).
import {
  portalPaths,
  tehranDate,
  type PayMethod,
  type RecordSection,
  type StaffRecordVM,
  type VisitWithMoneyVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { visitsDict, type VisitsDict } from '../../i18n/visits.js'
import {
  Csrf,
  FieldErr,
  Input,
  Notice,
  Summary,
  reasonName,
  type StaffCtx,
  fid,
  invalid,
  val,
  type StaffForm,
} from './parts.js'
import { useStaff } from './view.js'

type Visits = Extract<RecordSection, { section: 'visits' }>
const METHODS: readonly PayMethod[] = ['cash', 'card_machine', 'card_to_card', 'other']

/** (bug cr-8-sit10-mobile-7 item 3) An amount grouped as the page's locale writes it:
 *  "۴۵۰٬۰۰۰", "450,000". */
const amount = (s: ReturnType<typeof useStaff>, n: number) =>
  new Intl.NumberFormat(s.lang === 'fa' ? 'fa-IR' : 'en-GB', { useGrouping: true }).format(n)

/** The status of a visit in the staff words of the day list. */
function statusOf(s: ReturnType<typeof useStaff>, v: VisitWithMoneyVM): string {
  const b = v.booking
  const st = b.visitStatus
  if (st === 'cancelled' || b.status === 'cancelled') return s.t.day.cancelled
  const words = s.t.visit.status
  if (st === 'arrived')
    return s.t.visit.arrivedSince(b.arrivedAt === null ? '' : s.time(b.arrivedAt))
  return words[st]
}

/** "No charge (Dr X: reason)" or "Fee adjusted (Dr X): 50%, reason" (R80, MK-35). */
function FeeLine({ v }: { v: VisitWithMoneyVM }): ReactElement | null {
  const s = useStaff()
  const fee = v.fee
  if (fee === null) return null
  const f = s.t.visit.fee
  const size =
    fee.percent !== null
      ? f.percent(s.n(fee.percent))
      : fee.amount !== null
        ? f.amount(amount(s, fee.amount))
        : ''
  return (
    <span>
      <b>{fee.kind === 'free' ? f.free : f.adjust}</b>{' '}
      {/* (bug cr-8-sit10-mobile-7) in the page's direction: a <bdi> is set left to right */}
      <span>
        {f.by(
          fee.by.login.name,
          [size, fee.why].filter((x) => x !== '').join(s.lang === 'fa' ? '، ' : ', '),
        )}
      </span>
    </span>
  )
}

/** "Paid: 450000 toman, card machine, receipt 881204", by whom; or "Payment: not recorded". */
function PaymentLine({ v, w }: { v: VisitWithMoneyVM; w: VisitsDict }): ReactElement | null {
  const s = useStaff()
  const p = v.payment
  if (p === null) return v.can.payment ? <span>{s.t.visit.paymentNone}</span> : null
  const rest = [
    p.amount === null ? '' : w.payment.toman(amount(s, p.amount)),
    p.method === null ? '' : w.payment.methods[p.method],
    p.receipt === '' ? '' : w.payment.receiptOf(s.digits(p.receipt)),
  ]
    .filter((x) => x !== '')
    .join(s.lang === 'fa' ? '، ' : ', ')
  return (
    <>
      <span>
        <b>{s.t.visit.payment[p.state]}</b>
        {rest === '' ? null : (
          <>
            {': '}
            <span>{rest}</span>
          </>
        )}
      </span>
      <span>
        <bdi>{w.payment.by(p.by.login.name)}</bdi>
        {p.corrected ? ` · ${w.payment.edited}` : ''}
      </span>
      {p.note === '' ? null : (
        <span>
          <bdi dir="auto">{p.note}</bdi>
        </span>
      )}
    </>
  )
}

function Choices({
  f,
  field,
  legend,
  options,
  chosen,
}: {
  f: StaffForm
  field: 'paid' | 'pay_method' | 'fee'
  legend: string
  options: readonly { value: string; label: string }[]
  chosen: string
}): ReactElement {
  const e = f.errors.some((x) => x.field === field)
  return (
    <fieldset
      className="field"
      id={fid(f, field)}
      tabIndex={e ? -1 : undefined}
      aria-describedby={e ? `${fid(f, field)}-e` : undefined}
    >
      <legend className="label">{legend}</legend>
      <div className="choices choices--row">
        {options.map((o) => (
          <label className="choice" key={o.value}>
            {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
            <input
              type="radio"
              name={field}
              value={o.value}
              defaultChecked={chosen === o.value}
              aria-invalid={e ? true : undefined}
            />
            {o.label}
          </label>
        ))}
      </div>
      <FieldErr f={f} field={field} />
    </fieldset>
  )
}

function PaymentForm({
  v,
  f,
  w,
  csrf,
  day,
}: {
  v: VisitWithMoneyVM
  f: StaffForm
  w: VisitsDict
  csrf: string
  day: string
}): ReactElement {
  const s = useStaff()
  const p = v.payment
  const sent = f.errors.length > 0
  const pick = (field: 'paid' | 'pay_method', stored: string) => (sent ? val(f, field) : stored)
  return (
    <form
      className="write"
      method="post"
      action={portalPaths.staff.payment(s.lang, v.booking.id)}
      noValidate
      data-staff-action=""
      aria-labelledby={`${f.prefix}-h`}
    >
      <Csrf value={csrf} />
      <h3 id={`${f.prefix}-h`}>{w.payment.heading(day)}</h3>
      <Summary f={f} />
      <Choices
        f={f}
        field="paid"
        legend={w.payment.paid}
        chosen={pick('paid', p?.state ?? '')}
        options={(['paid', 'part', 'unpaid'] as const).map((k) => ({
          value: k,
          label: s.t.visit.payment[k],
        }))}
      />
      <div className="pairs">
        <div className="field">
          <label className="label" htmlFor={fid(f, 'amount')}>
            {w.payment.amount}
          </label>
          <input
            className="input input--tel"
            id={fid(f, 'amount')}
            name="amount"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={
              sent ? val(f, 'amount') : p?.amount === null || p === null ? '' : s.n(p.amount)
            }
            {...invalid(f, 'amount')}
            aria-describedby={[`${fid(f, 'amount')}-h`, invalid(f, 'amount')['aria-describedby']]
              .filter(Boolean)
              .join(' ')}
          />
          <p className="hint" id={`${fid(f, 'amount')}-h`}>
            {w.payment.amountHint}
          </p>
          <FieldErr f={f} field="amount" />
        </div>
        <Input
          f={f}
          field="receipt"
          label={w.payment.receipt}
          optional={w.optional}
          kind="numeric"
          className="input input--tel"
          maxLength={30}
          fallback={p?.receipt ?? ''}
        />
      </div>
      <Choices
        f={f}
        field="pay_method"
        legend={w.payment.method}
        chosen={pick('pay_method', p?.method ?? '')}
        options={METHODS.map((m) => ({ value: m, label: w.payment.methods[m] }))}
      />
      <Input
        f={f}
        field="note"
        label={w.payment.note}
        optional={w.optional}
        maxLength={300}
        fallback={p?.note ?? ''}
      />
      <div className="btn-row">
        <button className="btn" type="submit" data-sending={s.t.sending}>
          {w.payment.save}
        </button>
      </div>
    </form>
  )
}

function FeeForm({
  v,
  f,
  w,
  csrf,
  day,
}: {
  v: VisitWithMoneyVM
  f: StaffForm
  w: VisitsDict
  csrf: string
  day: string
}): ReactElement {
  const s = useStaff()
  const fee = v.fee
  const sent = f.errors.length > 0
  const chosen = sent ? val(f, 'fee') : (fee?.kind ?? 'normal')
  return (
    <form
      className="write"
      method="post"
      action={portalPaths.staff.fee(s.lang, v.booking.id)}
      noValidate
      data-staff-action=""
      aria-labelledby={`${f.prefix}-h`}
    >
      <Csrf value={csrf} />
      <h3 id={`${f.prefix}-h`}>{w.fee.heading(day)}</h3>
      <Summary f={f} />
      <Choices
        f={f}
        field="fee"
        legend={w.fee.legend}
        chosen={chosen}
        options={(['normal', 'free', 'adjust'] as const).map((k) => ({
          value: k,
          label: w.fee.choices[k],
        }))}
      />
      <p className="hint" id={`${f.prefix}-adj-h`}>
        {w.fee.adjHint}
      </p>
      <div className="pairs">
        <Input
          f={f}
          field="adj_amount"
          label={w.fee.amount}
          optional={w.optional}
          kind="numeric"
          className="input input--tel"
          fallback={fee?.amount == null ? '' : s.n(fee.amount)}
        />
        <Input
          f={f}
          field="adj_percent"
          label={w.fee.percent}
          optional={w.optional}
          kind="numeric"
          className="input input--short"
          maxLength={3}
          fallback={fee?.percent == null ? '' : s.n(fee.percent)}
        />
      </div>
      <Input
        f={f}
        field="why"
        label={w.fee.why}
        optional={w.fee.whyHint}
        maxLength={300}
        fallback={fee?.why ?? ''}
      />
      <div className="btn-row">
        <button className="btn" type="submit" data-sending={s.t.sending}>
          {w.fee.save}
        </button>
      </div>
    </form>
  )
}

/** Which visit a refused form belongs to: the booking the server names (change request
 *  visits-form-booking), else the first visit that allows that form. */
function refusedAt(body: Visits): { kind: 'payment' | 'fee'; id: number } | null {
  // (change request field-names-booking-edit) `booking` is a FieldName since 1.18.0: no cast.
  const values = body.form.values
  if (body.form.errors.length === 0) return null
  const kind = 'fee' in values ? 'fee' : 'payment'
  const named = typeof values.booking === 'string' ? Number(values.booking) : NaN
  const v =
    body.visits.find((x) => x.booking.id === named) ??
    body.visits.find((x) => (kind === 'fee' ? x.can.fee : x.can.payment))
  return v === undefined ? null : { kind, id: v.booking.id }
}

/** S53, DS-77: the visits, newest first as the server sends them, with their money. */
export function VisitsSection({
  vm,
  body,
  ctx,
}: {
  vm: StaffRecordVM
  body: Visits
  /** (cr-11-sit4-functional-03) Every caller says it: without the areas each reason would read
   *  "Something else". */
  ctx: StaffCtx | undefined
}): ReactElement {
  const s = useStaff()
  const areas: StaffCtx = ctx ?? { config: s.config, areas: [] }
  const w = visitsDict(s.lang)
  const refused = refusedAt(body)
  const formFor = (kind: 'payment' | 'fee', id: number): StaffForm => {
    const mine = refused !== null && refused.kind === kind && refused.id === id
    return {
      prefix: `${kind === 'fee' ? 'fee' : 'pay'}-${String(id)}`,
      values: mine ? body.form.values : {},
      errors: mine ? body.form.errors : [],
      messages: w.errors,
    }
  }
  return (
    <section className="stack" aria-labelledby="pv-h">
      <h2 id="pv-h">{w.list}</h2>
      {body.form.problem === 'not_checked_in' ? (
        <Notice kind="error" role="alert" focus>
          <p>{w.payment.noForm}</p>
        </Notice>
      ) : null}
      {body.visits.length === 0 ? (
        <p className="soft">{w.none}</p>
      ) : (
        <ol className="rows">
          {body.visits.map((v) => {
            const b = v.booking
            const day = s.dayWithYear(tehranDate(b.startsAt))
            const pay = formFor('payment', b.id)
            const fee = formFor('fee', b.id)
            return (
              <li key={b.id} className={b.status === 'cancelled' ? 'row row--cancelled' : 'row'}>
                {/* (bug cr-8-sit10-mobile-7 items 1, 3; mockup #rec-visits) a short date over the
                    time; the doctor and the reason name the visit. */}
                <span className="row__time small">
                  {s.shortDay(b.startsAt)}
                  <br />
                  {s.time(b.startsAt)}
                </span>
                <div className="row__main">
                  <p className="row__name">
                    <span>
                      <bdi>{b.doctor.name}</bdi> · {reasonName(areas, s.t, b.reason)}
                    </span>
                    <span className="tag">{statusOf(s, v)}</span>
                  </p>
                  <p className="row__meta">
                    <FeeLine v={v} />
                    <PaymentLine v={v} w={w} />
                  </p>
                  {v.can.payment ? (
                    // (cr-9-T4, bug cr-8-audience-1-p1-2) the day list's "Record payment" links
                    // to its summary (#pay-{booking}): the browser opens the disclosure and puts
                    // focus there; session.js does the same where a browser does not
                    <details className="more" open={pay.errors.length > 0 ? true : undefined}>
                      <summary className="btn btn--quiet btn--s" id={`pay-${String(b.id)}`}>
                        {v.payment === null ? w.payment.record : w.payment.correct}
                      </summary>
                      <PaymentForm v={v} f={pay} w={w} csrf={vm.chrome.csrf} day={day} />
                    </details>
                  ) : null}
                  {v.can.fee ? (
                    <details className="more" open={fee.errors.length > 0 ? true : undefined}>
                      <summary className="btn btn--quiet btn--s">{w.fee.open}</summary>
                      <FeeForm v={v} f={fee} w={w} csrf={vm.chrome.csrf} day={day} />
                    </details>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

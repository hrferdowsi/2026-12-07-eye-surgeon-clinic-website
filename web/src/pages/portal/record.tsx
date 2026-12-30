// (cr-8-T28) Messages and the medical record of the open person (F13; mockups/patient.fa.html
// #record; R77, R78; openapi /portal/record/, /portal/record/reply/): the conversation in the
// server's order (questions waiting first), each waiting question marked; the reply form with who
// sees it, the length and the safety line (DS-83); then what the doctor shared, read-only. Opening
// the page marks nothing read for the staff. The reply is a plain form POST. (openapi 1.27.9) It says
// which record it was written in: when another was opened meanwhile nothing is sent, and the text
// stays for the reader to check the name and send again.
import type { PatientMessageVM, PortalRecordVM } from '@clinic/shared/core'
import { portalPaths } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import type { AreaSummary } from '../../components/context.js'
import { Icon } from '../../components/icons.js'
import { Csrf, type PortalCtx } from '../../components/portal-chrome.js'
import {
  Frame,
  OfRecord,
  Problem,
  Safety,
  Summary,
  heading,
  usePage,
  type Page,
} from './patient.js'

/** Who wrote a message, as the patient reads it: "You", a doctor by name, else "The office". */
function authorOf(p: Page, m: PatientMessageVM): string {
  const r = p.t.rec
  if (m.mine) return r.you
  const login = m.author.login
  if ('patient' in login) return login.name
  return login.role === 'doctor' ? login.name : r.office
}

export function PortalRecordPage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalRecordVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const r = t.rec
  // (bug cr-8-sit10-functional-1, R77, DS-74) A question the office withdrew waits for nothing.
  const asks = (m: PatientMessageVM) =>
    m.isQuestion && !m.answered && !m.fromPatient && !m.withdrawn
  const waiting = vm.messages.find(asks)
  const errors = vm.form.errors
  const textError = errors.find((e) => e.field === 'text')
  const typed = vm.form.values.text
  const headingOf = (key: string) =>
    ctx.config.portal.note_headings.find((h) => h.key === key)?.[lang] ?? key
  return (
    <Frame p={p} vm={vm} section="record" back="record">
      <h1>{heading(p, vm, r.heading)}</h1>
      <section className="stack" aria-labelledby="r-talk">
        <h2 id="r-talk">{r.talk}</h2>
        {vm.messages.length === 0 ? (
          <p className="soft">{r.noMessages}</p>
        ) : (
          <ol className="entries">
            {vm.messages.map((m) => {
              const ask = asks(m)
              return (
                <li
                  key={m.id}
                  className={ask ? 'entry entry--ask' : m.mine ? 'entry entry--mine' : 'entry'}
                >
                  <p className="entry__head">
                    {ask ? <span className="tag tag--new">{r.waiting}</span> : null}
                    <b>
                      <bdi>{authorOf(p, m)}</bdi>
                    </b>
                    <span>{v.when(m.at)}</span>
                    {m.edited && !m.withdrawn ? <span className="tag">{r.edited}</span> : null}
                  </p>
                  {m.withdrawn ? (
                    <p className="soft">{r.withdrawn}</p>
                  ) : (
                    <p>
                      <bdi dir="auto">{m.text}</bdi>
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
        )}
        {vm.form.problem === null ? null : (
          <Problem lang={lang} text={r.otherRecord} errors={errors} />
        )}
        <Summary p={p} errors={errors} prefix="r" />
        <form
          data-account=""
          className="write"
          method="post"
          action={`${portalPaths.portal.reply(lang)}#done`}
          noValidate
        >
          <Csrf value={vm.chrome.csrf} />
          <OfRecord vm={vm} />
          <div className="field">
            <label className="label" htmlFor="r-text">
              {waiting === undefined ? r.write : r.replyTo(authorOf(p, waiting))}
            </label>
            <p className="sees" id="r-sees">
              {r.sees}
            </p>
            <textarea
              className="input"
              id="r-text"
              name="text"
              maxLength={1000}
              required
              defaultValue={typeof typed === 'string' ? typed : ''}
              aria-invalid={textError === undefined ? undefined : true}
              aria-describedby={`r-sees r-c r-safe${textError === undefined ? '' : ' r-text-e'}`}
            />
            <p className="counter" id="r-c">
              {r.max}
            </p>
            {textError === undefined ? null : (
              <p className="error" id="r-text-e">
                <Icon name="stop" />
                {t.errors.text?.[textError.code] ?? v.t.required}
              </p>
            )}
          </div>
          <Safety p={p} id="r-safe" />
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={v.t.sending}>
              {waiting === undefined ? r.sendMessage : r.sendAnswer}
            </button>
          </div>
        </form>
      </section>
      <section className="stack" aria-labelledby="r-rec">
        <h2 id="r-rec">{r.shared}</h2>
        {vm.shared.length === 0 ? (
          <p className="soft">{r.sharedNone}</p>
        ) : (
          <>
            <ol className="entries">
              {vm.shared.map((n) => (
                <li className="entry" key={n.id}>
                  <p className="entry__head">
                    <b>{headingOf(n.heading)}</b>
                    <span>{v.when(n.at)}</span>
                    <span>
                      <bdi>{n.author.name}</bdi>
                    </span>
                  </p>
                  <p>
                    <bdi dir="auto">{n.text}</bdi>
                  </p>
                </li>
              ))}
            </ol>
            <p className="small soft">{r.readOnly}</p>
          </>
        )}
      </section>
    </Frame>
  )
}

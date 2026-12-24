// cr-8, design flow F15, general and private notes and shared notes (cr-8-T26; R73 to R75, R78;
// BA-66 to BA-68, BA-71). The record sections and the patient's "my records" are placeholders
// until cr-8-T35, so these tests send the forms as the browser will and read what was stored from
// the database; what a reader is shown is not covered yet. Every test makes its own record and
// logins.
import { expect, test } from '@playwright/test'
import {
  Actor,
  BASE,
  admin,
  assistant,
  doctor,
  newPatient,
  newStaff,
  patientWithLogin,
  q,
  sql,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const write = (
  who: Actor,
  patient: number,
  section: 'care' | 'private',
  form: Record<string, string>,
) => who.post(`/en/staff/patients/${String(patient)}/${section}/`, form)
const op = (who: Actor, note: number, what: string, form: Record<string, string> = {}) =>
  who.post(`/en/staff/notes/${String(note)}/${what}/`, form)
const versionsPage = (who: Actor, note: number) =>
  who.get(`/en/staff/notes/${String(note)}/versions/`)
const note = (id: number) => sql(`SELECT * FROM note WHERE id = ${String(id)}`)[0]
const notesOf = (patient: number) =>
  sql(`SELECT * FROM note WHERE patient_id = ${String(patient)} ORDER BY id`)
const noteWith = (text: string) => Number(sql(`SELECT id FROM note WHERE text = ${q(text)}`)[0]?.id)

/** A note written by `who`; gives its id. */
async function written(
  who: Actor,
  patient: number,
  section: 'care' | 'private' = 'care',
): Promise<{ id: number; text: string }> {
  const text = `Note ${word()} ${word()}`
  expect((await write(who, patient, section, { text })).status(), 'the note is saved').toBe(303)
  return { id: noteWith(text), text }
}

test('BA-66: a doctor, an assistant and the admin each write a general note; a 4,001-character note is refused with 422; a patient writes and reads none', async () => {
  const desk = await assistant()
  const doc = await doctor()
  const boss = await admin()
  const owner = await patientWithLogin(desk)
  for (const who of [doc, desk, boss]) {
    await written(who, owner.id)
    expect((await who.get(`/en/staff/patients/${String(owner.id)}/care/`)).status()).toBe(200)
  }
  expect(notesOf(owner.id)).toHaveLength(3)

  expect((await write(desk, owner.id, 'care', { text: 'ب'.repeat(4000) })).status()).toBe(303)
  for (const text of ['ب'.repeat(4001), '', '   ']) {
    expect((await write(desk, owner.id, 'care', { text })).status()).toBe(422)
  }
  expect(notesOf(owner.id)).toHaveLength(4)

  const path = `/en/staff/patients/${String(owner.id)}/care/`
  const opened = await owner.actor.get(path)
  expect([opened.status(), opened.headers().location]).toEqual([303, '/en/portal/'])
  expect((await write(owner.actor, owner.id, 'care', { text: 'mine' })).status()).toBe(403)
  const records = await (await owner.actor.get('/en/portal/record/')).text()
  for (const n of notesOf(owner.id)) {
    expect(records).not.toContain(String(n.text).slice(0, 20))
  }
  await Promise.all([desk.close(), doc.close(), boss.close(), owner.actor.close()])
})

test('R73 (bug cr-8-sit6-regression-2): a general note takes each heading of the fixed list', async () => {
  const desk = await assistant()
  const p = await newPatient(desk)
  // Visit, allergies, medications, general history, eye history, other (R73; design-spec,
  // "Note headings"). The keys are configuration, so they are read from the site's own list by
  // count and by the one key the contract fixes.
  const { readFileSync } = await import('node:fs')
  const yaml = readFileSync(new URL('../config/site.yaml', import.meta.url), 'utf8')
  const list = /note_headings:\s*\n\s*value:\s*\n((?:\s*- \{.*\}\n)+)/.exec(yaml)?.[1] ?? ''
  const english = [...list.matchAll(/en: '([^']*)'/g)].map((m) => m[1])
  expect(english).toEqual([
    'Visit',
    'Allergies',
    'Medications',
    'General history',
    'Eye history',
    'Other',
  ])
  for (const heading of [...list.matchAll(/key: (\w+)/g)].map((m) => m[1] ?? '')) {
    expect((await write(desk, p.id, 'care', { heading, text: heading })).status(), heading).toBe(
      303,
    )
  }
  expect((await write(desk, p.id, 'care', { heading: 'nonsense', text: 'x' })).status()).toBe(422)
  await desk.close()
})

test('BA-67: a private note is its author’s and the admin’s alone: no trace for another doctor or the assistant, and no sharing', async () => {
  const desk = await assistant()
  const author = await doctor()
  const second = await newStaff('doctor')
  const boss = await admin()
  const owner = await patientWithLogin(desk)
  const secret = await written(author, owner.id, 'private')

  expect((await versionsPage(author, secret.id)).status()).toBe(200)
  expect((await versionsPage(boss, secret.id)).status()).toBe(200)
  for (const [name, who] of [
    ['the other doctor', second.actor],
    ['the assistant', desk],
  ] as const) {
    expect((await versionsPage(who, secret.id)).status(), name).toBe(404)
    for (const what of ['edit', 'withdraw']) {
      expect((await op(who, secret.id, what, { text: 'x' })).status(), `${name} ${what}`).toBe(404)
    }
    const section = await who.get(`/en/staff/patients/${String(owner.id)}/private/`)
    expect(await section.text(), name).not.toContain(secret.text)
  }
  expect((await op(second.actor, secret.id, 'share')).status()).toBe(404)
  expect([403, 404]).toContain((await op(desk, secret.id, 'share')).status())
  // Not even its author shares a private note.
  expect((await op(author, secret.id, 'share')).status()).toBe(403)
  expect((await op(boss, secret.id, 'share')).status()).toBe(403)
  const theirs = await owner.actor.get(`/en/staff/notes/${String(secret.id)}/versions/`)
  expect([theirs.status(), theirs.headers().location]).toEqual([303, '/en/portal/'])
  const found = await desk.post('/en/staff/patients/', { q: secret.text.split(' ')[1] ?? '' })
  expect(await found.text()).not.toContain(owner.last)
  expect(note(secret.id)).toMatchObject({ text: secret.text, shared_at: null, withdrawn_at: null })
  await Promise.all([
    desk.close(),
    author.close(),
    second.actor.close(),
    boss.close(),
    owner.actor.close(),
  ])
})

test('BA-68: only the author and the admin change a note; the earlier text is kept; withdrawn stays, and nothing deletes', async () => {
  const desk = await assistant()
  const author = await doctor()
  const second = await newStaff('doctor')
  const boss = await admin()
  const p = await newPatient(desk)
  const first = await written(author, p.id)

  expect((await op(second.actor, first.id, 'edit', { text: 'changed' })).status()).toBe(403)
  expect((await op(desk, first.id, 'withdraw')).status()).toBe(403)
  expect((await versionsPage(second.actor, first.id)).status()).toBe(403)
  expect(note(first.id)).toMatchObject({ text: first.text, edited_at: null })

  expect((await op(author, first.id, 'edit', { text: '' })).status()).toBe(422)
  expect((await op(author, first.id, 'edit', { text: `${first.text} more` })).status()).toBe(303)
  expect(note(first.id)?.text).toBe(`${first.text} more`)
  expect(Number(note(first.id)?.edited_at)).toBeGreaterThan(0)
  expect(
    sql(
      `SELECT text FROM entry_version WHERE entry_type = 'note' AND entry_id = ${String(first.id)}`,
    ),
  ).toEqual([{ text: first.text }])
  expect((await versionsPage(author, first.id)).status()).toBe(200)
  expect((await versionsPage(boss, first.id)).status()).toBe(200)

  expect((await op(author, first.id, 'withdraw')).status()).toBe(303)
  expect(Number(note(first.id)?.withdrawn_at)).toBeGreaterThan(0)
  for (const what of ['edit', 'withdraw', 'share']) {
    expect((await op(author, first.id, what, { text: 'again' })).status(), what).toBe(409)
  }
  expect((await op(boss, first.id, 'delete')).status()).toBe(404)
  const http = await boss.http.fetch(`/en/staff/notes/${String(first.id)}/edit/`, {
    method: 'DELETE',
    maxRedirects: 0,
  })
  expect([403, 404, 405]).toContain(http.status())
  expect(note(first.id)?.text).toBe(`${first.text} more`)
  await Promise.all([desk.close(), author.close(), second.actor.close(), boss.close()])
})

test('BA-71: a doctor shares their own general note and takes the share back; another’s only the admin shares; an assistant never', async () => {
  const desk = await assistant()
  const author = await doctor()
  const second = await newStaff('doctor')
  const boss = await admin()
  const p = await newPatient(desk)
  const mine = await written(author, p.id)
  const theirs = await written(desk, p.id)

  expect((await op(second.actor, mine.id, 'share')).status()).toBe(403)
  expect((await op(author, theirs.id, 'share')).status()).toBe(403)
  expect((await op(desk, theirs.id, 'share')).status()).toBe(403)
  expect(note(mine.id)?.shared_at).toBeNull()

  expect((await op(author, mine.id, 'share')).status()).toBe(303)
  expect(Number(note(mine.id)?.shared_at)).toBeGreaterThan(0)
  expect((await op(author, mine.id, 'unshare')).status()).toBe(303)
  expect(note(mine.id)?.shared_at).toBeNull()
  expect((await op(boss, theirs.id, 'share')).status()).toBe(303)
  expect(Number(note(theirs.id)?.shared_at)).toBeGreaterThan(0)
  const actions = sql(
    `SELECT action FROM audit WHERE patient_id = ${String(p.id)} AND action LIKE 'note%' ORDER BY id`,
  ).map((l) => l.action)
  expect(actions).toEqual([
    'note_create',
    'note_create',
    'note_share',
    'note_unshare',
    'note_share',
  ])
  await Promise.all([desk.close(), author.close(), second.actor.close(), boss.close()])
})

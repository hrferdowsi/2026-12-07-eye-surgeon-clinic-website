// cr-11-T52: what the profile menu, the profile page and the calendar question hold (BA-113,
// BA-105) and the edges of the visits list (BA-117). The home's cards, acting from a profile, the
// visits row by keyboard and the check-up link are in the sit round's cr11-portal.spec.ts.
import { expect, test as base, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import { test as clinicTest } from './cr7-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  clientAddress,
  officeBooking,
  sideways,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { openMenu, profileMenu, visitRow } from './portal-page.js'

base.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const WHO = [
  { role: 'admin', user: SEEDED.admin, area: 'staff', roleName: { en: 'Admin', fa: 'مدیر' } },
  {
    role: 'assistant',
    user: SEEDED.assistant,
    area: 'staff',
    roleName: { en: 'Assistant', fa: 'منشی' },
  },
  { role: 'doctor', user: SEEDED.doctor, area: 'staff', roleName: { en: 'Doctor', fa: 'پزشک' } },
  {
    role: 'patient',
    user: SEEDED.mother,
    area: 'portal',
    roleName: { en: 'Patient', fa: 'بیمار' },
  },
] as const

const WORDS = {
  en: { profile: 'My profile', password: 'Change password', out: 'Sign out', prefix: '/en' },
  fa: { profile: 'مشخصات من', password: 'تغییر رمز', out: 'خروج', prefix: '' },
} as const

/** The three rows of the menu: none of them may stand anywhere else in the bar. */
function rows(page: Page, lang: 'fa' | 'en') {
  const bar = page.getByRole('banner')
  const w = WORDS[lang]
  return [
    bar.getByRole('link', { name: w.profile, exact: true }),
    bar.getByRole('link', { name: w.password, exact: true }),
    bar.getByRole('button', { name: w.out, exact: true }),
  ]
}

// The seeded portal, for the tests above the calendar question, which has a server of its own.
base.describe(() => {
  base.use({ baseURL: BASE })

  for (const who of WHO) {
    for (const lang of ['fa', 'en'] as const) {
      base(
        `BA-113 (${who.role}, ${lang}): one control in the bar with the name and role; its menu holds my profile, change password and sign out, Escape closes it, and the profile page shows the person’s own`,
        async ({ page }) => {
          const w = WORDS[lang]
          await page.setViewportSize({ width: 320, height: 640 })
          await uiSignIn(page, who.user, SEED_PASSWORD, w.prefix)
          await expect(page).toHaveURL(new RegExp(`/(staff|portal)/`))
          const home = page.url()
          for (const path of [home, `${BASE}${w.prefix}/${who.area}/profile/`]) {
            await page.goto(path)
            await expect(profileMenu(page)).toHaveCount(1)
            // Its name for a screen reader holds the role at every width.
            await expect(profileMenu(page)).toContainText(who.roleName[lang])
            await expect(
              page.getByRole('banner').locator('summary').filter({ visible: true }),
            ).toHaveCount(1)
            for (const row of rows(page, lang)) await expect(row).toHaveCount(0)

            // By keyboard: it opens, Escape closes it and gives the focus back.
            await profileMenu(page).focus()
            await page.keyboard.press('Enter')
            for (const row of rows(page, lang)) await expect(row).toBeVisible()
            expect(await sideways(page), `open menu on ${path}`).toBe(0)
            await page.keyboard.press('Tab')
            await page.keyboard.press('Escape')
            for (const row of rows(page, lang)) await expect(row).toHaveCount(0)
            await expect(profileMenu(page)).toBeFocused()
            // By mouse or touch: it opens and closes.
            await openMenu(page)
            for (const row of rows(page, lang)) await expect(row).toBeVisible()
            await openMenu(page)
            for (const row of rows(page, lang)) await expect(row).toHaveCount(0)
          }
          await openMenu(page)
          await rows(page, lang)[0]?.click()
          await expect(page).toHaveURL(`${BASE}${w.prefix}/${who.area}/profile/`)
          const main = page.getByRole('main')
          await expect(main.getByRole('heading', { level: 1, name: w.profile })).toBeVisible()
          await expect(main).toContainText(who.roleName[lang])
          if (who.role !== 'patient') await expect(main).toContainText(who.user)
          // Nobody else's: the address takes no one's number, and the other area refuses.
          for (const other of WHO) {
            if (other.role === who.role || other.role === 'patient') continue
            await page.goto(
              `${w.prefix}/${who.area}/profile/?id=1&user=${encodeURIComponent(other.user)}`,
            )
            await expect(page.getByRole('main')).not.toContainText(other.user)
          }
          await page.setViewportSize({ width: 1280, height: 800 })
          await openMenu(page)
          await rows(page, lang)[1]?.click()
          await expect(page).toHaveURL(`${BASE}${w.prefix}/password/`)
          await openMenu(page)
          await rows(page, lang)[2]?.click()
          await expect(page).not.toHaveURL(/\/(staff|portal|password)\//)
        },
      )
    }
  }

  // ---------- BA-117: the edges of the visits list ----------

  for (const lang of ['fa', 'en'] as const) {
    base(
      `BA-117 (${lang}): at 1023 px a visit is one closed row, at 1024 px it is all shown, and the print view holds the details of a closed row`,
      async ({ page }) => {
        const booking = await officeBooking()
        const prefix = WORDS[lang].prefix
        await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
        await expect(page).toHaveURL(/\/staff\//)
        const row = visitRow(page, booking.name)
        const phone = row.getByRole('link', { name: /\+98/ }).filter({ visible: true })

        await page.setViewportSize({ width: 1023, height: 800 })
        await page.goto(`${prefix}/staff/day/${booking.date}/`)
        await expect(row.locator('summary').filter({ visible: true }).first()).toContainText(
          booking.name,
        )
        await expect(phone).toHaveCount(0)
        expect(await sideways(page)).toBe(0)

        await page.setViewportSize({ width: 1024, height: 800 })
        await expect(phone).toHaveCount(1)
        expect(await sideways(page)).toBe(0)

        await page.setViewportSize({ width: 360, height: 640 })
        await expect(phone).toHaveCount(0)
        await page.emulateMedia({ media: 'print' })
        await expect(phone).toHaveCount(1)
      },
    )
  }
})

// ---------- BA-105: the calendar question ----------

// A calendar without an account would make every other test's new doctor answer the question, so
// this one is on a private server (cr7-support.ts). Other specs of the worker share that server:
// the calendars are put back after the test, also when it fails.
let restore: (() => void) | undefined
clinicTest.afterEach(() => {
  restore?.()
  restore = undefined
})

clinicTest(
  'BA-105: with a calendar that has no account a doctor’s login needs a choice, takes over that calendar and its bookings; an assistant’s is asked nothing',
  async ({ page, clinic }) => {
    const name = `Calendar ${word()}`
    // What this test changes of the shared server's calendars, to put back at the end: the first
    // doctor's row (the new login's names go to it) and every calendar made from here on.
    const columns = ['login_id', 'name_fa', 'name_en', 'first_fa', 'last_fa', 'first_en', 'last_en']
    const own = must(
      clinic.sql(`SELECT ${columns.join(', ')} FROM doctor WHERE id = 1`)[0],
      'the first calendar',
    )
    const newest = Number(clinic.sql('SELECT MAX(id) AS id FROM doctor')[0]?.id)
    const calendar = Number(
      clinic.sql(`INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES ('doctor', '${name}', '${name}', 1, 0) RETURNING id`)[0]?.id,
    )
    restore = () => {
      const back = columns.map((c) => {
        const v = own[c]
        if (typeof v === 'number') return `${c} = ${String(v)}`
        return `${c} = ${typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : 'NULL'}`
      })
      clinic.sql(
        [
          `UPDATE doctor SET active = 0, login_id = NULL WHERE id > ${String(newest)}`,
          `UPDATE doctor SET ${back.join(', ')} WHERE id = 1`,
        ].join('; '),
      )
    }
    const boss = clinic.addStaff(`boss${word().toLowerCase()}`)
    await page.context().setExtraHTTPHeaders(visitor().extraHTTPHeaders)
    await uiSignIn(page, boss.user, boss.password, '/en')
    await expect(page).toHaveURL(/\/en\/staff\//)
    const question = page.getByRole('group', { name: 'Which calendar does this doctor use?' })
    const make = async (
      role: 'Doctor' | 'Assistant',
      email: string,
      calendar?: string | RegExp,
    ) => {
      await page.goto('/en/staff/admin/users/new/')
      await page.getByLabel('First name in Persian').fill('نمونه')
      await page.getByLabel('Last name in Persian').fill('آزمایشی')
      await page.getByLabel('First name in English').fill('Sample')
      await page.getByLabel('Last name in English').fill('Name')
      await page
        .getByRole('group', { name: 'Role' })
        .getByRole('radio', { name: role, exact: true })
        .check()
      await page.getByLabel('Email').fill(email)
      if (calendar !== undefined) await question.getByRole('radio', { name: calendar }).check()
      await page.getByRole('button', { name: /Create the account/ }).click()
    }
    const made = (email: string) =>
      clinic.sql(`SELECT count(*) AS n FROM login WHERE sign_in = '${email}'`)[0]?.n

    const doctor = `dr${word().toLowerCase()}@example.com`
    await make('Doctor', doctor)
    await expect(page.getByRole('alert').first()).toBeVisible()
    expect(made(doctor), 'refused without a choice').toBe(0)

    // Bug cr-11-T52-regression-1: a new calendar is a choice of its own; the free one stays free.
    await make('Doctor', `new${doctor}`, 'A new, empty calendar')
    await expect(page.getByRole('main')).toContainText('One-time password')
    expect(
      clinic.sql(`SELECT login_id FROM doctor WHERE id = ${String(calendar)}`)[0]?.login_id,
    ).toBeNull()

    await make('Doctor', doctor, new RegExp(`${name}’s calendar \\(0 upcoming bookings\\)`))
    await expect(page.getByRole('main')).toContainText('One-time password')
    expect(made(doctor)).toBe(1)
    expect(
      clinic.sql(
        `SELECT l.sign_in FROM doctor d JOIN login l ON l.id = d.login_id WHERE d.id = ${String(calendar)}`,
      )[0]?.sign_in,
    ).toBe(doctor)

    // The linked calendar is not offered again. The first doctor's is still without an account: once
    // it has one too, the question is gone.
    await page.goto('/en/staff/admin/users/new/')
    await expect(question, 'asked of a doctor only').toBeHidden()
    await page.getByRole('radio', { name: 'Doctor', exact: true }).first().check()
    await expect(question).toBeVisible()
    await expect(question.getByRole('radio', { name: new RegExp(name) })).toHaveCount(0)
    const first = `dr${word().toLowerCase()}@example.com`
    await make('Doctor', first, /’s calendar/)
    await expect(page.getByRole('main')).toContainText('One-time password')
    await page.goto('/en/staff/admin/users/new/')
    await expect(question).toHaveCount(0)
    const desk = `desk${word().toLowerCase()}@example.com`
    await make('Assistant', desk)
    await expect(page.getByRole('main')).toContainText('One-time password')
  },
)

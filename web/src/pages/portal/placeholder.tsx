// (cr-8-T6; cr-11-T73, item 9) Every renderer function of the contract exists before its page is
// built, so the backend can wire a route in the same cycle: the chrome, a heading and one
// sentence. Each cr-11 page replaces its own line here, and no page links to one of these.
import type { CoreLang, PortalChromeVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { PortalFrame, type PortalCtx } from '../../components/portal-chrome.js'
import { portalDict, type PortalSection } from '../../i18n/portal.js'

interface Place {
  section: PortalSection | null
  heading: Record<CoreLang, string>
}

/** The headings are working titles in the design's words; each page's own task writes its own. */
export const CR11_PLACES = {
  profile: { section: null, heading: { fa: 'حساب من', en: 'My account' } },
  days: { section: 'hours', heading: { fa: 'روزهای مطب', en: 'Office days' } },
  closeDay: { section: 'hours', heading: { fa: 'بستن روز', en: 'Close a day' } },
  openDay: { section: 'hours', heading: { fa: 'باز کردن روز', en: 'Open a day' } },
  hours: { section: 'hours', heading: { fa: 'ساعت کار', en: 'Working hours' } },
  unlink: {
    section: 'staffVisits',
    heading: { fa: 'جدا کردن نوبت از پرونده', en: 'Unlink the visit from the record' },
  },
  move: { section: 'staffVisits', heading: { fa: 'تغییر زمان نوبت', en: 'Change the visit time' } },
  home: { section: 'home', heading: { fa: 'خانه', en: 'Home' } },
  linkLogin: {
    section: 'patients',
    heading: { fa: 'وصل کردن پرونده به حساب', en: 'Link the record to an account' },
  },
  newMessage: { section: 'messages', heading: { fa: 'پیام تازه به همکار', en: 'New message' } },
  switches: { section: 'admin', heading: { fa: 'خدمات آنلاین', en: 'Online services' } },
  switchConfirm: { section: 'admin', heading: { fa: 'خدمات آنلاین', en: 'Online services' } },
  adminProfile: { section: 'admin', heading: { fa: 'حساب کاربر', en: 'User account' } },
  erase: { section: 'admin', heading: { fa: 'پاک کردن اطلاعات', en: 'Delete the information' } },
  sealed: { section: 'admin', heading: { fa: 'پرونده‌های بسته', en: 'Sealed records' } },
  sealedRecord: { section: 'admin', heading: { fa: 'پروندهٔ بسته', en: 'Sealed record' } },
} satisfies Record<string, Place>

export type Cr11Page = keyof typeof CR11_PLACES

export function PlaceholderPage({
  ctx,
  chrome,
  page,
}: {
  ctx: PortalCtx
  chrome: PortalChromeVM
  page: Cr11Page
}): ReactElement {
  const { section, heading } = CR11_PLACES[page]
  return (
    <PortalFrame ctx={ctx} chrome={chrome} section={section}>
      <h1>{heading[ctx.lang]}</h1>
      <PlaceholderPiece lang={ctx.lang} />
    </PortalFrame>
  )
}

/** The sentence alone: all there is of `staffPortal.suggest`, a piece of a page (Q15). */
export function PlaceholderPiece({ lang }: { lang: CoreLang }): ReactElement {
  return (
    <p className="soft" data-placeholder="">
      {portalDict(lang).placeholder}
    </p>
  )
}

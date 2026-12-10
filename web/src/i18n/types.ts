// The typed dictionary (standards section 5; criterion 1): every interface string a visitor reads.
// A key missing in one language fails the type check. Facts (names, numbers, addresses) are not
// here: they come from SiteConfig and are passed in where a sentence holds one.
import type { Weekday } from '@clinic/shared'
import type { FormsDict } from './forms-types.js'
import type { ReadingDict } from './reading.js'

export type PhotoSlotName = 'slot_3' | 'slot_4' | 'slot_5'

export interface Dict {
  dir: 'rtl' | 'ltr'
  listSep: string
  and: string
  skip: string
  siteSections: string
  menu: string
  /** The word for the other language, written in that language. */
  otherLanguage: string
  call: string
  book: string
  callAndBook: string
  officeLabel: string
  nav: {
    about: string
    office: string
    articles: string
    abroad: string
    check: string
    privacy: string
  }
  weekdays: Record<Weekday, string>
  weekdayLetters: Record<Weekday, string>
  hoursLine: (days: string, opens: string, closes: string) => string
  title: (name: string, role: string) => string
  home: {
    portraitAlt: (name: string) => string
    areasHeading: string
    bookHeading: string
    bookLead: string
    requestLine: string
    requestButton: string
    privacyLine: string
    aboutHeading: string
    theatreAlt: (name: string) => string
    theatreCaption: string
    /** Empty where the page does not show other spellings (Persian). */
    alsoWritten: (spellings: string) => string
    aboutLink: string
    officeHeading: string
    address: string
    officePhone: string
    daysAndHours: string
    mapsIn: string
    directionsLink: string
    readHeading: string
    allArticles: string
    abroadHeading: string
    abroadLead: string
    /** The lead when the abroad form is switched off (R15a): it says nothing about sending. */
    abroadLeadNoForm: string
    abroadButton: string
  }
  maps: {
    google: string
    neshan: string
    balad: string
    order: readonly ('google' | 'neshan' | 'balad')[]
  }
  footer: {
    treatments: string
    site: string
    general: string
    /** cr-1-14: the profile line's lead-in, link texts and accessible names (messages.md). */
    profiles: {
      lead: string
      instagram: { text: string; name: string }
      linkedin: { text: string; name: string }
    }
  }
  photoSlot: {
    placeholder: string
    what: Record<PhotoSlotName, string>
    ratio: string
  }
  licence: { label: string; qrAlt: string; sideAlt: string }
  testPage: { heading: string; text: string }
  reading: ReadingDict
  forms: FormsDict
}

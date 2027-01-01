// The typed dictionary (standards section 5; criterion 1): every interface string a visitor reads.
// A key missing in one language fails the type check. Facts (names, numbers, addresses) are not
// here: they come from SiteConfig and are passed in where a sentence holds one.
import type { Lang, Weekday } from '@clinic/shared/core'
import type { FormsDict, KeyFormsDict } from './forms-types.js'
import type { KeyReadingDict, ReadingDict } from './reading.js'

/** (cr-4-T15, R15b, DS-39, DS-40) His practice in Dushanbe: content/messages.md, "His practice in
 *  Dushanbe (cr-4-8)", and the design's drafted label (design spec, "(cr-4) Words this design
 *  needs"). `callLine` is the sentence around the place's number: the text before it and after
 *  it. `sayName` is the label before his name in Tajik letters; null on the Tajik page, whose
 *  sentence already names him so. (cr-11-T85) Not in Persian: the Persian page has no such part. */
export interface DushanbeWords {
  heading: string
  lead: string
  button: string
  /** (cr-11-T148) In place of the button while the form is off: the words before the office number,
   *  where nothing above them says why to call (the home panel). */
  ask: string
  map: string
  callLine: (place: string) => [before: string, after: string]
  sayName: string | null
  photoAlt: string
}

/** (cr-11-T85, R15b, BA-121) The languages whose pages tell of his practice in Dushanbe. */
export type DushanbeLang = Exclude<Lang, 'fa'>

export interface Dict {
  dir: 'rtl' | 'ltr'
  listSep: string
  /** (cr-11-T18, cr-11-61; MK-85) "Can't find a time that suits you?": the question, then the ways;
   *  `callOnly` where the second way is not offered; `go` is the second action. */
  cant: {
    ask: string
    ways: string
    callOnly: string
    optometrist: string
    /** (cr-11-T123) The same with no second way. */
    optometristOnly: string
    /** (cr-11-T177, MK-35) The two on the patient page, in a language whose word for a free time is not
     *  used there. */
    portalOptometrist?: string
    portalOptometristOnly?: string
    call: string
    hours: string
    go: string
  }
  /** (cr-11-T122; content/messages.md, "Online services switched off", A) While online booking is off
   *  in the page's language: the home card's heading, and the sentence without its last mark: a
   *  full stop, or a colon where the number follows. (cr-11-T123) On the booking page, the line to
   *  a booking already made: before the link, its words, after it. `refused`: a booking sent from a
   *  page opened before the change, the number after it. */
  bookingOff: {
    heading: string
    text: string
    existing: readonly [string, string, string]
    refused: string
  }
  /** (cr-11-T148; the same, C) While the form for patients abroad is off in the page's language: the
   *  heading and the sentence in place of the form; (cr-11-T123) `refused`: a question sent from a
   *  page opened before the change, the number after it; `had`: the line under it, for a question that
   *  reached the office before (cr-11-sit6-functional-3-01). */
  abroadOff: { heading: string; text: string; refused: string; had: string }
  /** (cr-11-T117; content/messages.md, "The first word of a message") Read by a screen reader
   *  before the message, never seen. */
  messageKind: Record<'information' | 'success' | 'warning' | 'error', string>
  and: string
  skip: string
  siteSections: string
  menu: string
  call: string
  book: string
  callAndBook: string
  /** (cr-11-T121, DS-174) The line after the languages: with the script a choice is remembered. */
  langKept: string
  /** (cr-4-7, DS-33) The note on a home page whose language was taken from the browser, and its
   *  close button's accessible name (content/messages.md, "First language (cr-4-7)"; the button's
   *  words are the design's drafts, changes/cr-4/designer.md). Persian never shows it: null. */
  autoNote: { text: string; keep: string } | null
  officeLabel: string
  /** (cr-2) The label after a date and time (R3): "Tehran time". */
  tehranTime: string
  /** (cr-2) The word between the two days of a week's range: "12 to 16 December". */
  rangeTo: string
  nav: {
    about: string
    office: string
    articles: string
    /** (cr-4-2, DS-34) The articles in the menu's clinic links, where the practical questions
     *  have their own link (design/src/build.mjs, `site`). */
    articlesMenu: string
    abroad: string
    check: string
    /** (cr-8-T8, R50, DS-56) The footer's link to the sign-in page; on Arabic and Tajik pages it
     *  leads to the English page and says so. */
    signIn: string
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
    /** (cr-11-T84; MK-74) Before the hours line of the booking card. */
    bookHours: string
    aboutHeading: string
    theatreAlt: (name: string) => string
    /** Empty where the page does not show other spellings (Persian). */
    alsoWritten: (spellings: string) => string
    aboutLink: string
    officeHeading: string
    officePhone: string
    daysAndHours: string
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
    /** (cr-4-8, R4a, DS-37) The line for visitors outside Iran after the office number: the
     *  question, then the link to the abroad page (design-spec "Footer (cr-4-3, cr-4-8)"). */
    outside: { question: string; link: string }
    /** cr-1-14: the profile line's lead-in, link texts and accessible names (messages.md). */
    profiles: {
      lead: string
      instagram: { text: string; name: string }
      linkedin: { text: string; name: string }
    }
  }
  /** (cr-5-T3, MK-31, DS-46) The examination photograph on the about page: its alternative text,
   *  naming the doctor, and its visible caption (content/messages.md, "Change request cr-5"). */
  photo: { exam: { alt: (name: string) => string; caption: string } }
  licence: { label: string; qrAlt: string; sideAlt: string }
  testPage: { heading: string; text: string }
  reading: ReadingDict
  forms: FormsDict
}

/** (cr-2-T6) The dictionary of a key page, in all four languages: everything above except what
 *  only Persian and English pages show (articles, "read before you come", the call request, the
 *  test page; R43, manager decision 5). `dict(lang)` gives this; `coreDict(lang)` the whole. */
export type KeyDict = Omit<Dict, 'testPage' | 'nav' | 'home' | 'reading' | 'forms'> & {
  nav: Omit<Dict['nav'], 'articles' | 'articlesMenu'>
  home: Omit<Dict['home'], 'readHeading' | 'allArticles'>
  reading: KeyReadingDict
  forms: KeyFormsDict
}

/** Titles and descriptions the content files do not give (home, about, office). */
export interface PageText {
  about: (name: string, role: string) => string
  office: (name: string) => string
  homeDescription: (name: string, role: string) => string
  /** (cr-11-71, MK-97) `years`: his years in medicine, in the page's digits. */
  aboutDescription: (name: string, years: string) => string
  officeDescription: (name: string) => string
  clinicName: (name: string) => string
}

// English interface strings. Wording from design/mockups/*.en.html.
import { formsEn } from './forms-en.js'
import { readingEn } from './reading.js'
import type { Dict } from './types.js'

export const en: Dict = {
  dir: 'ltr',
  listSep: ', ',
  and: ' and ',
  skip: 'Skip to the page content',
  siteSections: 'Site sections',
  menu: 'Menu',
  call: 'Call the office',
  book: 'Book a visit',
  callAndBook: 'Call and book',
  autoNote: {
    text: "This page is in English because of your browser's language.",
    keep: 'Keep English',
  },
  dushanbe: {
    heading: 'Seeing Dr Ferdousi in Dushanbe, Tajikistan',
    lead: 'Dr Ferdousi also sees patients in Dushanbe.',
    button: 'Ask the office when he is in Dushanbe',
    map: 'Map (Google Maps)',
    callLine: (place) => [
      `If you phone ${place} directly (`,
      '), say that you want an appointment with Dr Ahmadali Ferdousi.',
    ],
    sayName: 'His name in Tajik:',
    photoAlt:
      'Dr Ahmadali Ferdousi talking with a patient in an examination room; the patient is seen from behind.',
  },
  officeLabel: 'Office:',
  tehranTime: 'Tehran time',
  rangeTo: 'to',
  nav: {
    about: 'About the doctor',
    office: 'Office and directions',
    articles: 'Articles and questions',
    articlesMenu: 'Articles',
    abroad: 'Patients from abroad',
    check: 'Check a booking',
    signIn: 'Patient sign-in',
    privacy: 'Privacy',
  },
  weekdays: {
    sat: 'Saturday',
    sun: 'Sunday',
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
  },
  weekdayLetters: { sat: 'Sa', sun: 'Su', mon: 'Mo', tue: 'Tu', wed: 'We', thu: 'Th', fri: 'Fr' },
  hoursLine: (days, opens, closes) => `${days}, ${opens} to ${closes}, Tehran time`,
  title: (name, role) => `${name} | ${role} in Tehran, Iran`,
  home: {
    portraitAlt: (name) => `${name} in a garden, beside red autumn leaves`,
    areasHeading: 'What the doctor treats',
    bookHeading: 'Book a time at the office here',
    bookLead: 'It is kept for you. The office phones only if it has to change.',
    requestLine: 'No time suits, or you would rather be called? Leave your number.',
    requestButton: 'Ask to be called',
    privacyLine: 'What you write is used only by the office for your visit and is not shared.',
    aboutHeading: 'About the doctor',
    theatreAlt: (name) => `${name} in surgical cap, mask and glasses, operating`,
    theatreCaption: 'In the operating theatre',
    alsoWritten: (spellings) => `Also written: ${spellings}`,
    aboutLink: 'Training, posts and hospitals',
    officeHeading: 'The office',
    officePhone: 'Office phone',
    daysAndHours: 'Days and hours',
    readHeading: 'Read before you come',
    allArticles: 'All articles and questions',
    abroadHeading: 'Living outside Iran?',
    // (cr-4-T14, MK-27) message 9 as revised in cr-4.
    abroadLead:
      'Send the office your question. Visits are in Tehran, and Dr Ferdousi also sees patients in Dushanbe.',
    abroadLeadNoForm:
      'Visits and operations are in Tehran. Dates on these pages are Gregorian; times are Tehran time (UTC+3:30).',
    abroadButton: 'Patients from abroad',
  },
  maps: {
    google: 'Google Maps',
    neshan: 'Neshan',
    balad: 'Balad',
    order: ['google', 'neshan', 'balad'],
  },
  footer: {
    treatments: 'Treatments',
    site: 'Site',
    general: 'The text on this site is general information and does not replace an examination.',
    outside: { question: 'Living outside Iran?', link: 'Send the office your question' },
    profiles: {
      lead: 'Dr Ferdousi on:',
      instagram: { text: 'Instagram', name: 'Dr Ferdousi on Instagram' },
      linkedin: { text: 'LinkedIn', name: 'Dr Ferdousi on LinkedIn' },
    },
  },
  building: {
    slot_3: {
      alt: () =>
        "The office building seen from across the street, with a pharmacy sign and the doctors' panels above the entrance",
      caption: 'No. 58 from across the street',
    },
    slot_4: {
      alt: (name) => `${name}'s panel above the building's entrance`,
      caption: 'Look for this panel above the entrance',
    },
  },
  photo: {
    exam: {
      alt: (name) => `${name} examining a boy's eyes with an eye microscope (slit lamp).`,
      caption: 'An eye examination at the office',
    },
  },
  licence: {
    label: 'Advertising licence',
    qrAlt: 'Code of the advertising licence',
    sideAlt: 'Image of the advertising licence',
  },
  testPage: {
    heading: 'Test page',
    text: 'This page only tests the document shell.',
  },
  reading: readingEn,
  forms: formsEn,
}

// English interface strings. Wording from design/mockups/*.en.html.
import { formsEn } from './forms-en.js'
import { readingEn } from './reading.js'
import type { Dict, DushanbeWords } from './types.js'

export const en: Dict & { dushanbe: DushanbeWords } = {
  dir: 'ltr',
  listSep: ', ',
  cant: {
    ask: "Can't find a time that suits you?",
    ways: 'Call the office, or request a call and the office will call you.',
    callOnly: 'Call the office.',
    optometrist:
      'The optometrist has no free time at the moment. Call the office or request a call.',
    optometristOnly: 'The optometrist has no free time at the moment. Call the office.',
    portalOptometrist:
      'The optometrist has no open time at the moment. Call the office or request a call.',
    portalOptometristOnly: 'The optometrist has no open time at the moment. Call the office.',
    call: 'Call the office:',
    hours: 'Office hours:',
    go: 'Request a call',
  },
  bookingOff: {
    heading: 'Book your visit by phone',
    text: 'You cannot book online here at the moment. To book a visit, call the office',
    existing: ['Already have a booking? See it or cancel it in ', '"Check a booking"', '.'],
    refused:
      'This visit was not booked, because you cannot book online here at the moment. To book, call the office:',
  },
  abroadOff: {
    heading: 'Call the office',
    text: 'The question form is not on this page at the moment. Please call the office.',
    refused:
      'Your question was not sent, because you cannot send one from this page at the moment. Call the office:',
    had: 'If you have already been given a reference for this question, the office has it.',
  },
  messageKind: {
    information: 'Information:',
    success: 'Done:',
    warning: 'Warning:',
    error: 'Error:',
  },
  and: ' and ',
  skip: 'Skip to the page content',
  siteSections: 'Site sections',
  menu: 'Menu',
  call: 'Call the office',
  book: 'Book a visit',
  callAndBook: 'Call and book',
  langKept: 'The language you choose is remembered on this device.',
  autoNote: {
    text: 'This page opened in English. You can choose another language here.',
    keep: 'Keep English',
  },
  dushanbe: {
    heading: 'Seeing Dr Ferdousi in Dushanbe, Tajikistan',
    lead: 'Dr Ferdousi also sees patients in Dushanbe.',
    button: 'Ask the office when he is in Dushanbe',
    ask: 'To find out when he is next in Dushanbe, call the office:',
    map: 'Map (Google Maps)',
    callLine: (place) => [
      `If you phone ${place} directly (`,
      '), ask for an appointment with Dr Ahmadali Ferdousi.',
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
    signIn: 'Sign in',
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
    areasHeading: 'Areas of practice',
    bookHeading: 'Book your visit online',
    bookLead:
      'Choose a day and time, and your visit is booked at once. The office will phone only if the time has to change.',
    bookHours: 'Office hours:',
    aboutHeading: 'About the doctor',
    theatreAlt: (name) => `${name} in surgical cap, mask and glasses, operating`,
    alsoWritten: (spellings) => `Also written: ${spellings}`,
    aboutLink: 'Training, positions and hospitals',
    officeHeading: 'The office',
    officePhone: 'Office phone',
    daysAndHours: 'Days and hours',
    readHeading: 'Read before you come',
    allArticles: 'All articles and questions',
    abroadHeading: 'Living outside Iran?',
    // (cr-4-T14, MK-27) message 9 as revised in cr-4.
    abroadLead:
      'Send the office your question. Visits are in Tehran, and Dr Ferdousi also sees patients in Dushanbe.',
    abroadLeadNoForm: 'Visits are in Tehran, and Dr Ferdousi also sees patients in Dushanbe.',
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

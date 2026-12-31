// The dictionary of the dynamic pages: booking, ticket, request, check, abroad form and errors.
// Wording from design/mockups/booking.*.html, booking-states.fa.html, abroad.en.html and the
// design spec's "Booking" and "Booking states" tables. Sentences that carry a configured value
// take it as a parameter; the value itself comes from SiteConfig.
import type { FieldErrorCode, FieldName, HeardFrom, Whom } from '@clinic/shared/core'
import type { PhoneWords } from './phone.js'

export type FormName = 'booking' | 'request' | 'abroad' | 'check' | 'signup'

/** (cr-11-T16, MK-52) The words of the name pair. */
export interface PersonWords {
  /** First and last name: the patient's (booking, request, abroad) and one's own (sign-up). */
  patient: readonly [string, string]
  own: readonly [string, string]
  /** Which letters are read, before typing: Tajik only (manager decision 11). */
  hint?: string
  /** The English spelling: Persian only. */
  english?: { open: string; labels: readonly [string, string]; hint: string }
}
/** The refusals of a name, the same on every form. */
export type NameErrors = Pick<
  Partial<Record<FieldName, Partial<Record<FieldErrorCode, string>>>>,
  'first' | 'last' | 'first_en' | 'last_en'
>

/** (cr-8-T20; R71, R91, R92; F4's cr-8 note; state 17) The booking page's cr-8 words, Persian
 *  and English only: the Arabic and Tajik pages are unchanged until their strings exist (design
 *  "Decisions" cr-8, 13). Wording: content/messages.md (cr-8) and the mockups. */
export interface Cr8BookingWords {
  signIn: string
  signInLink: string
  newPatient: string
  patientNo: string
  /** (cr-11-T27, R101, DS-173) Under a number this device remembered, before the sign-in link. */
  patientNoKept: string
  reasonPostOp: string
  op: string
  opChoices: { yes: string; no: string; unsure: string }
  refName: string
  routineNote: string
  routineTimes: string
  /** Message 8 as revised for cr-8 (cr-8-11). */
  privacy: (months: string) => string
}

export interface FormsDict {
  /** (cr-8-T20) absent on the Arabic and Tajik pages */
  cr8?: Cr8BookingWords
  /** (cr-11-T18, cr-11-T19; MK-66) Whom to see: Persian and English only. `withThem` ends the chosen
   *  time ("Saturday 12 December, 16:30, with Dr Ferdousi"). */
  whom: { legend: string } & Record<Whom, { name: string; line: string; withThem: string }>
  person: PersonWords
  phone: PhoneWords
  booking: {
    title: string
    heading: string
    steps: string
    stepLabels: readonly [string, string, string]
    nextFree: string
    chooseThis: string
    orAnother: string
    week: (range: string) => string
    earlier: string
    later: string
    freeCount: (n: string) => string
    /** (bug cr-11-sit8-functional-3-07; MK-35) The count on staff pages and in the portal, in a language
     *  whose word for a free time is not used there. */
    openCount?: (n: string) => string
    noneFree: string
    /** (cr-11-T177, MK-35) As `openCount`: a day without one, on staff pages and in the portal. */
    noneOpen?: string
    closed: string
    closedLine: string
    /** (cr-11-T120, MK-93) A day closed for one doctor only. */
    closedDoctor: (doctor: string) => string
    /** (cr-11-T120, cr-11-69, MK-92) Going to a later date. */
    far: {
      open: string
      free: (n: string) => string
      end: (date: string) => string
      /** (cr-11-T123) The same with no second way. */
      endCall: (date: string) => string
    }
    taken: string
    legendFree: string
    legendTaken: string
    legendYours: string
    legendLength: (minutes: string) => string
    chosenPrompt: string
    yourChoice: string
    continue: string
    detailsHeading: string
    yourTime: string
    changeTime: string
    /** After the phone's hint (cr-11-T17). */
    mobileMore: string
    child: string
    yes: string
    no: string
    age: string
    ageHint: string
    reason: string
    reasonOther: string
    /** (cr-11-T18, MK-53) */
    email: string
    emailHint: string
    note: string
    optional: string
    /** (cr-11-T119, R20e) The line that opens the optional fields, and the line under it. It names
     *  only fields the form of this language has. */
    group: readonly [string, string]
    noteMax: string
    /** The live counter forms.js fills; `{n}` is the count in the page's digits. */
    counter: string
    chooseFirst: string
    source: string
    sourceNone: string
    sources: Record<HeardFrom, string>
    send: string
    sending: string
    callLine: string
    noneFreeFirst: string
    takenLead: string
    takenRest: string
    nearest: string
    allTimes: string
    phoneLimit: string
    tokenReused: string
    tokenReusedLink: string
  }
  privacy: {
    booking: (months: string) => string
    request: (months: string) => string
    full: string
    consent: string
  }
  request: {
    heading: string
    lead: string
    /** (cr-11-T19; request.*.html) The two ways out, under the lead: a question, then its link. */
    book: readonly [string, string]
    abroad: readonly [string, string]
    /** (cr-11-T123; content/messages.md, "Online services switched off", B and C) The way of a
     *  patient abroad while the form there is off: before the link, its words, after it. */
    abroadOff: readonly [string, string, string]
    /** While call requests are off: the page's sentence with booking on and without it, and a request
     *  sent from a page opened before the change, the number after it. */
    off: { orBook: string; callOnly: string; refused: string }
    /** After the reason's legend: the optometrist asks for none. */
    forDoctor: string
    group: readonly [string, string]
    days: string
    send: string
    sending: string
  }
  done: {
    heading: string
    cancelledHeading: string
    reference: string
    persianCalendar: (date: string) => string
    address: string
    officePhone: string
    /** (cr-11-T131, MK-93) The office closed the day: the sentence, then its number. Never why. */
    mustChange: string
    nothingMore: string
    phoneOnlyIfChanged: string
    toCancel: string
    noSms: string
    /** (cr-11-T124, MK-89) The same where the page can be printed, and the button that does it. */
    noSmsPrint: string
    print: string
    /** (cr-11-T124; R22b, MK-89) The paper. `whom`: the row's name for the doctor and for the
     *  optometrist, who has no name of his own on it when the server gives none. */
    slip: {
      top: (doctor: string) => string
      heading: string
      reference: string
      when: string
      whom: Record<Whom, string>
      optometrist: string
      patient: string
      address: string
      phone: string
      hours: string
      foot: readonly [before: string, after: string]
    }
    /** (cr-11-T25, DS-107) Whom the visit is with, under its time. The optometrist's words are null
     *  on the Arabic and Tajik pages, which book Dr Ferdousi only. */
    withDoctor: (name: string) => string
    withOptometrist: string | null
    name: string
    mobile: string
    /** (cr-11-T25, DS-108) The two calendar controls, each with its hint, and the event's title. */
    google: string
    googleHint: string
    calendarFile: string
    calendarFileHint: string
    eventTitle: Record<Whom, string>
    /** (cr-11-T26, R22a) On every page that shows a cancelled visit. */
    calendarRemove: string
    directions: string
    checkLink: string
    status: string
    booked: string
    cancelled: string
  }
  requestDone: {
    heading: string
    headingAbroad: string
    workingDays: (hours: string) => string
    tehran: string
    /** (cr-11-T19) What to do when nobody calls, and the way to a time of one's own. */
    noCall: string
    book: string
    home: string
  }
  check: {
    title: string
    heading: string
    ref: string
    refHint: string
    tel: string
    show: string
    notFound: string
    limited: string
    cancelInfo: string
    cancelButton: string
    tooLate: string
    /** (cr-11-T26, DS-107) The question names the patient, whose name stands between the two parts,
     *  and whom the visit is with; without the details, only the time. */
    confirm: (when: string) => string
    confirmWho: (when: string, whom: Whom) => readonly [string, string]
    confirmLead: string
    confirmYes: string
    confirmNo: string
    cancelledDone: string
    bookAgain: string
  }
  abroad: {
    heading: string
    /** (cr-4-T14, MK-27) Under the heading, only where the form is served (R15a). */
    lead: string
    /** (cr-4-T14) The note field's label; the "(optional)" word is `booking.optional`. */
    note: string
    /** (cr-4-T14, BA-31) The WhatsApp link's words, only when `links.whatsapp` is set. */
    whatsapp: string
    country: string
    otherCountry: string
    whichCountry: string
    ifNotListed: string
    /** After the phone's hint, when a call is the only way (cr-11-T17). */
    phoneMore: string
    via: string
    ways: { call: string; whatsapp: string; email: string }
    email: string
    emailOptional: string
    noteHint: string
    send: string
  }
  notice: {
    summary: (n: string) => string
    failed: string
    failedRequest: string
    uncertain: string
    uncertainRequest: string
    sendAgain: string
    offline: string
  }
  errors: Record<FormName, Partial<Record<FieldName, Partial<Record<FieldErrorCode, string>>>>>
  /** Fallback sentence for a field and code the table above does not name. */
  fieldFallback: string
  errorPage: {
    notFound: string
    notFoundLead: string
    fault: string
    faultLead: string
    home: string
  }
}

/** (cr-2-T6) The forms dictionary of Arabic and Tajik: no call request (R43, manager decision 5;
 *  the rows marked "Not used" in content/ui-ar-tg.md). */
export type KeyFormsDict = Omit<FormsDict, 'request' | 'booking' | 'requestDone' | 'whom'> & {
  booking: FormsDict['booking']
  requestDone: Omit<FormsDict['requestDone'], 'heading' | 'noCall' | 'book'>
}

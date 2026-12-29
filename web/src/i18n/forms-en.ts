// English strings of the dynamic pages. Wording from design/mockups/booking.en.html,
// abroad.en.html and the design spec's "Booking" and "Booking states" tables.
import type { FormsDict, NameErrors } from './forms-types.js'
import { phoneErrors, phoneWords } from './phone.js'

/** content/messages.md, "The phone field in three parts"; `whole` and `mobile` are not among its
 *  rows (cr-11-T17). */
const phone = phoneWords({
  legend: 'Phone number',
  labels: ['Country', 'Country code', 'Number'],
  iran: 'For example 0912 000 1234',
  elsewhere: 'Enter the number without the country code.',
  choose: 'Choose',
  other: 'Another country',
  sep: ', ',
  digits: 'Digits only.',
  noCode: 'Enter the country code, for example 98.',
  keep: [
    'Remember this country and its code on this device',
    'Your phone number is not remembered.',
    'To remove it, take the tick away and send the form.',
  ],
  country: 'Choose the country.',
  noNumber: 'Enter the number.',
  whole: 'Enter the full number.',
  mobile: 'Enter the full mobile number.',
  unknown: 'We do not know this country code. Check it, or call the office: {phone}',
  mismatch: 'The country and the country code do not match. Check both.',
})

/** (cr-11-T16) content/messages.md, "Names (cr-11-3)"; the length is not among its rows. */
export const names: NameErrors = {
  first: {
    required: 'Enter the first name.',
    chars: 'Use only Persian, Arabic or English letters, with no numbers or symbols.',
    too_long: 'The first name is longer than 40 letters.',
  },
  last: {
    required: 'Enter the last name.',
    chars: 'Use only Persian, Arabic or English letters, with no numbers or symbols.',
    script: 'Enter both names in the same letters, both Persian or both English.',
    too_long: 'The last name is longer than 40 letters.',
  },
}
const reason = {
  required: 'Choose a reason for the visit.',
  invalid: 'Choose a reason for the visit.',
}
const email = {
  invalid: 'Enter the full email address, for example name@example.com.',
  too_long: 'Enter the full email address, for example name@example.com.',
}
const note = { too_long: 'The note is longer than 300 characters.' }
const consent = (what: string) => ({
  required: `${what}, please tick the box to agree to how your details are kept.`,
})

export const formsEn: FormsDict = {
  cr8: {
    signIn:
      'Been to the office before? Sign in with your patient number and the visit goes straight into your record.',
    signInLink: 'Sign in',
    newPatient: 'First visit, or no patient number? Book here with your name and phone number.',
    patientNo: 'Patient number, if you have one',
    patientNoKept: 'This device remembered the number. To remove it, go to',
    reasonPostOp: 'Check-up after an operation with Dr Ferdousi',
    op: 'Has a doctor told you that you may need an operation?',
    opChoices: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    refName: 'Their name',
    routineNote:
      'These examinations are done by the office’s optometrist, and Dr Ferdousi also sees you if needed.',
    routineTimes: 'Choose a time with the optometrist',
    privacy: (m) =>
      `What you write is used only by the office for your visit and your care, and is not shared. If you do not come, it is deleted ${m} months after the date of the visit; if you come, it stays in your patient record at the office. To have it deleted sooner, phone the office.`,
  },
  phone,
  whom: {
    legend: 'Who would you like to see?',
    doctor: {
      name: 'Dr Ferdousi',
      line: 'Eye and eyelid conditions, squint, surgery and check-ups after it',
      withThem: ', with Dr Ferdousi',
    },
    optometrist: {
      name: 'The optometrist',
      line: 'Glasses, contact lenses, a routine eye check',
      withThem: ', with the optometrist',
    },
  },
  person: {
    patient: ["Patient's first name", "Patient's last name"],
    own: ['First name', 'Last name'],
  },
  booking: {
    title: 'Book a visit',
    heading: 'Book a visit at the office',
    steps: 'Steps to book',
    stepLabels: ['1. Time', '2. Details', '3. Booked'],
    nextFree: 'Next free time',
    chooseThis: 'Choose this time',
    orAnother: 'Or choose another time',
    week: (range) => `Week of ${range}`,
    earlier: 'Earlier week',
    later: 'Later week',
    freeCount: (n) => `${n} free`,
    noneFree: 'No free time',
    closed: 'Closed',
    closedLine: 'The office is closed on this day.',
    closedDoctor: (doctor) => `${doctor} has no visits on this day.`,
    far: {
      open: 'Go to another date',
      free: (n) => `${n} free`,
      end: (date) =>
        `You can book online up to ${date}. For a later date, call the office or request a call.`,
      endCall: (date) => `You can book online up to ${date}. For a later date, call the office.`,
    },
    taken: ' taken',
    legendFree: 'Free',
    legendTaken: 'Taken',
    legendYours: 'Your choice',
    legendLength: (m) => `Each visit is ${m} minutes. All times are Tehran time (UTC+3:30).`,
    chosenPrompt: 'Continue with the time you have chosen',
    yourChoice: 'Your choice',
    continue: 'Continue',
    detailsHeading: 'Patient details',
    yourTime: 'Your time:',
    changeTime: 'Change the time',
    mobileMore: 'The office calls this number only if the time has to change.',
    child: 'Is this visit for a child?',
    yes: 'Yes',
    no: 'No',
    age: "Child's age",
    ageHint: 'In years. For a child under one, write 0.',
    reason: 'Reason for the visit',
    reasonOther: 'Something else, or not sure',
    email: 'Email',
    emailHint:
      'The office can use it to set up your patient page. Your booking is not confirmed by email.',
    note: 'Note',
    optional: '(optional)',
    group: [
      'Optional: patient number, email, note and more',
      'You can leave this closed and still book.',
    ],
    noteMax: 'Up to 300 characters',
    counter: '{n} of 300 characters',
    chooseFirst: 'To continue, choose a time.',
    source: 'How did you hear about Dr Ferdousi?',
    sourceNone: 'Choose one',
    sources: {
      acquaintance: 'Someone I know or a former patient',
      // (cr-8, R92)
      doctor: 'Another doctor or optometrist sent me',
      search: 'Google search',
      hospital: 'A hospital',
      'booking-site': 'A booking site',
      instagram: 'Instagram',
      map: 'A map app',
      other: 'Other',
    },
    send: 'Book this time',
    sending: 'Booking…',
    callLine: 'Call the office:',
    noneFreeFirst: 'No time is free in the next 45 days.',
    takenLead: 'This time was taken a moment ago.',
    takenRest: 'What you wrote is still here. Choose one of the nearest free times.',
    nearest: 'Nearest free times',
    allTimes: 'See all times',
    phoneLimit: 'Two upcoming visits are already booked with this number.',
    tokenReused: 'This form has already booked a visit.',
    tokenReusedLink: 'See that booking',
  },
  privacy: {
    booking: (m) =>
      `What you write is used only by the office for your visit and is not shared. It is deleted ${m} months after the date of the visit. To have it deleted sooner, phone the office.`,
    request: (m) =>
      `What you write is used only by the office for your visit and is not shared. It is deleted ${m} months after the office closes your request. To have it deleted sooner, phone the office.`,
    full: 'Full privacy notice',
    consent: 'I agree to my details being kept in this way.',
  },
  request: {
    heading: 'Request a call',
    lead: 'Leave your number.',
    book: ['Would you rather choose a time yourself?', 'Book a visit'],
    abroad: ['Living outside Iran?', 'Send the office your question'],
    abroadOff: ['Living outside Iran? See ', 'the page for patients from abroad', '.'],
    off: {
      orBook: 'You cannot request a call here at the moment. Call the office, or book online.',
      callOnly: 'You cannot request a call here at the moment. Call the office.',
      refused:
        'Your request was not sent, because you can no longer request a call here. Call the office:',
    },
    forDoctor: '(for the doctor)',
    group: [
      'Optional: email, note and more',
      'You can leave this closed and still send the request.',
    ],
    days: 'Which days suit you?',
    send: 'Request a call',
    sending: 'Sending…',
  },
  done: {
    heading: 'Your visit is booked',
    cancelledHeading: 'This visit is cancelled',
    reference: 'Reference',
    persianCalendar: (d) => `In the Persian calendar: ${d}`,
    address: 'Office address',
    officePhone: 'Office phone',
    nothingMore: 'You do not need to do anything else.',
    phoneOnlyIfChanged: 'The office will phone only if the time has to change.',
    toCancel: 'To cancel, use “Check a booking” or phone the office.',
    noSms: 'No text message is sent. Take a screenshot of this page or write the reference down.',
    withDoctor: (name) => `With ${name}`,
    withOptometrist: 'With the optometrist',
    name: 'Name',
    mobile: 'Mobile number',
    google: 'Add to Google Calendar',
    googleHint: 'For Gmail and most Android phones',
    calendarFile: 'Add to phone or computer calendar',
    calendarFileHint: 'For iPhone, iPad, Mac and Windows',
    eventTitle: {
      doctor: 'Eye appointment: Dr Ferdousi',
      optometrist: 'Eye appointment: the optometrist',
    },
    calendarRemove: 'If you added this visit to your calendar, remove it there too.',
    directions: 'Directions',
    checkLink: 'Check or cancel a booking with the reference and the mobile number',
    status: 'Status:',
    booked: 'booked',
    cancelled: 'cancelled',
  },
  requestDone: {
    heading: 'Your request is sent',
    headingAbroad: 'Your request is with the office',
    workingDays: (h) => `Working days: ${h}`,
    tehran: 'Visits and operations are in Tehran.',
    noCall: 'If nobody phones, or the number is wrong, phone the office and give the reference.',
    book: 'Book a visit at a time you choose',
    home: 'Back to the home page',
  },
  check: {
    title: 'Check a booking',
    heading: 'Check a booking',
    ref: 'Reference',
    refHint: 'Eight digits, as shown when you booked.',
    tel: 'The mobile number you booked with',
    show: 'Show the booking',
    notFound: 'No booking was found with this reference and this number. Check both.',
    limited: 'Try again in a few minutes, or phone the office.',
    cancelInfo:
      'You can cancel up to two hours before the visit. Once cancelled, the time is given to others.',
    cancelButton: 'Cancel this visit',
    tooLate: 'This visit can no longer be cancelled here. To cancel, phone the office:',
    confirm: (when) => `Cancel the visit on ${when}?`,
    confirmWho: (when, whom) => [
      'Cancel the visit of ',
      ` on ${when}, with ${whom === 'doctor' ? 'Dr Ferdousi' : 'the optometrist'}?`,
    ],
    confirmLead: 'Once cancelled, the time is given to others.',
    confirmYes: 'Cancel the visit',
    confirmNo: 'Keep the visit',
    cancelledDone: 'Your visit is cancelled',
    bookAgain: 'Book another visit',
  },
  abroad: {
    heading: 'Send the office your question',
    lead: 'If phoning Iran is hard for you, write here. The office arranges your visit with Dr Ferdousi himself.',
    note: 'Your question',
    whatsapp: 'Message the office on WhatsApp',
    country: 'Country you live in',
    otherCountry: 'Another country',
    whichCountry: 'Which country?',
    ifNotListed: '(if it is not in the list)',
    phoneMore: 'The office reaches you by a phone call to this number.',
    via: 'How should the office reach you?',
    ways: { call: 'Phone call', whatsapp: 'WhatsApp', email: 'Email' },
    email: 'Email address',
    emailOptional: '(needed only if you chose email)',
    noteHint:
      'The office may not be able to answer a note written in English. The choices above are enough to send.',
    send: 'Send question',
  },
  notice: {
    summary: (n) => `${n} ${n === '1' ? 'field needs' : 'fields need'} your attention`,
    failed: 'This could not be sent. Phone the office:',
    failedRequest: 'The request could not be sent. Phone the office:',
    uncertain:
      'We are not sure the booking went through. What you wrote is still here. Send it again; the time will not be booked twice.',
    uncertainRequest:
      'We are not sure the request went through. What you wrote is still here. Send it again; it will not be sent twice.',
    sendAgain: 'Send again',
    offline:
      'You are not connected to the internet. What you wrote stays here. Send again when you are connected.',
  },
  errors: {
    booking: {
      slot: { required: 'Choose a time.', invalid: 'Choose a time.' },
      ...names,
      ...phoneErrors(phone, true),
      child: { required: 'Choose whether this visit is for a child.' },
      age: {
        required: "Enter the child's age in years.",
        invalid: "Enter the child's age in years.",
      },
      // (cr-8, R71; proposal)
      patient_no: {
        invalid: 'A patient number has 7 digits. If you do not know it, leave it empty.',
      },
      reason,
      email,
      note,
      consent: consent('To book'),
    },
    request: {
      ...names,
      ...phoneErrors(phone),
      reason,
      email,
      note,
      consent: consent('To send the request'),
    },
    abroad: {
      ...names,
      country: {
        required: 'Choose the country you live in.',
        invalid: 'Choose the country you live in.',
      },
      country_other: {
        required: 'Enter the name of the country.',
        too_short: 'Enter the full name of the country.',
        too_long: 'The country name is longer than 60 characters.',
      },
      ...phoneErrors(phone, true),
      via: {
        required: 'Choose how the office should reach you.',
        invalid: 'Choose how the office should reach you.',
      },
      email: { required: 'Enter your email address.', invalid: 'Enter the full email address.' },
      reason,
      note,
      consent: consent('To send the request'),
    },
    check: {
      ref: { required: 'Enter the reference.', invalid: 'The reference has eight digits.' },
      ...phoneErrors(phone),
    },
    signup: { ...names, ...phoneErrors(phone, true) },
  },
  fieldFallback: 'Check this field again.',
  errorPage: {
    notFound: 'This page was not found',
    notFoundLead: 'Check the address, or go on from here.',
    fault: 'Something went wrong',
    faultLead: 'Try again in a few minutes, or phone the office.',
    home: 'Home page',
  },
}

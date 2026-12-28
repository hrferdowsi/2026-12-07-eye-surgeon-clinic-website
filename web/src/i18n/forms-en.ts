// English strings of the dynamic pages. Wording from design/mockups/booking.en.html,
// abroad.en.html and the design spec's "Booking" and "Booking states" tables.
import type { FormsDict, NameErrors } from './forms-types.js'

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
const note = { too_long: 'The note is longer than 300 characters.' }
const tel = {
  required: 'Write the full phone number, for example 0912 000 1234.',
  invalid: 'Write the full phone number, for example 0912 000 1234.',
}
const consent = (what: string) => ({
  required: `${what}, you need to agree to how your details are kept.`,
})

export const formsEn: FormsDict = {
  cr8: {
    signIn:
      'Been to the office before? Sign in with your patient number and the time goes straight into your record.',
    signInLink: 'Patient sign-in',
    newPatient: 'First visit, or no patient number? Book here with your name and phone number.',
    patientNo: 'Patient number, if you have one',
    reasonRoutine: 'Glasses, contact lenses or a routine eye check',
    reasonPostOp: 'Check-up after an operation with Dr Ferdousi',
    op: 'Has a doctor told you that you may need an operation?',
    opChoices: { yes: 'Yes', no: 'No', unsure: 'Not sure' },
    refName: 'Their name',
    routineNote:
      'These examinations are done by the office’s optometrist, and Dr Ferdousi also sees you if needed.',
    routineTimes: 'Choose a time with the optometrist',
    routinePhone: 'For these examinations, phone the office.',
    routineNotBooked: 'This time was not booked',
    routineWhat: 'What to do for this examination',
    privacy: (m) =>
      `What you write is used only by the office for your visit and your care, and is not shared. If you do not come, it is deleted ${m} months after the date of the visit; if you come, it stays in your patient record at the office. To have it deleted sooner, phone the office.`,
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
    mobile: 'Mobile number',
    mobileHint:
      'For example 0912 000 1234. A number from another country starts with + and its country code. The office calls this number only if the time has to change.',
    child: 'Is this visit for a child?',
    yes: 'Yes',
    no: 'No',
    age: "Child's age",
    ageHint: 'In years. For a child under one, write 0.',
    reason: 'Reason for the visit',
    reasonOther: 'Something else, or not sure',
    note: 'Note',
    optional: '(optional)',
    noteMax: 'Up to 300 characters',
    counter: '{n} of 300 characters',
    chooseFirst: 'To continue, choose a time.',
    source: 'How did you hear of the doctor?',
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
    or: 'No time suits, or you would rather be called? Leave your number.',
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
    heading: 'Ask to be called',
    lead: 'Leave your number.',
    phone: 'Phone number',
    phoneHint: 'For example 0912 000 1234',
    days: 'Which days suit you?',
    send: 'Send the request',
    sending: 'Sending…',
    back: 'Back to choosing a time',
  },
  done: {
    heading: 'This time is kept for you',
    cancelledHeading: 'This visit is cancelled',
    reference: 'Reference',
    persianCalendar: (d) => `In the Persian calendar: ${d}`,
    address: 'Office address',
    officePhone: 'Office phone',
    nothingMore: 'Nothing more is needed.',
    phoneOnlyIfChanged: 'The office phones only if the time has to change.',
    toCancel: 'To cancel, use “Check a booking” or phone the office.',
    noSms: 'No text message is sent. Take a screenshot of this page or write the reference down.',
    calendarFile: 'Download calendar file',
    directions: 'Directions',
    checkLink: 'Check or cancel a booking with the reference and the mobile number',
    status: 'Status:',
    booked: 'booked',
    cancelled: 'cancelled',
  },
  requestDone: {
    heading: 'Your request is with the office',
    headingAbroad: 'Your request is with the office',
    workingDays: (h) => `Working days: ${h}`,
    tehran: 'Visits and operations are in Tehran.',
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
    confirmLead: 'Once cancelled, the time is given to others.',
    confirmYes: 'Cancel the visit',
    confirmNo: 'Keep the visit',
    cancelledDone: 'Your visit is cancelled.',
    bookAgain: 'For a new one, book another time',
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
    phone: 'Phone number with country code',
    phoneHint: 'Start with + and your country code.',
    phoneHintCall:
      'Start with + and your country code. The office reaches you by a phone call to this number.',
    via: 'How should the office reach you?',
    ways: { call: 'Phone call', whatsapp: 'WhatsApp', email: 'Email' },
    email: 'Email address',
    emailOptional: '(needed only if you chose email)',
    noteHint:
      'The office may not be able to answer a note written in English. The choices above are enough to send.',
    send: 'Send question',
  },
  notice: {
    summary: (n) => `Complete ${n} ${n === '1' ? 'thing' : 'things'}`,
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
      tel: {
        required: 'Write the full mobile number, for example 0912 000 1234.',
        invalid: 'Write the full mobile number, for example 0912 000 1234.',
      },
      child: { required: 'Say whether this visit is for a child.' },
      age: {
        required: "Write the child's age in years.",
        invalid: "Write the child's age in years.",
      },
      // (cr-8, R71; proposal)
      patient_no: {
        invalid: 'A patient number has 7 digits. If you do not know it, leave it empty.',
      },
      reason,
      note,
      consent: consent('To book'),
    },
    request: { ...names, tel, reason, note, consent: consent('To send the request') },
    abroad: {
      ...names,
      country: {
        required: 'Choose the country you live in.',
        invalid: 'Choose the country you live in.',
      },
      country_other: {
        required: 'Write the name of the country.',
        too_short: 'Write the full name of the country.',
        too_long: 'The country name is longer than 60 characters.',
      },
      tel: {
        required: 'Write the number with + and your country code.',
        invalid: 'Write the number with + and your country code.',
      },
      via: {
        required: 'Choose how the office should reach you.',
        invalid: 'Choose how the office should reach you.',
      },
      email: { required: 'Write your email address.', invalid: 'Write the full email address.' },
      reason,
      note,
      consent: consent('To send the request'),
    },
    check: {
      ref: { required: 'Write the reference.', invalid: 'The reference has eight digits.' },
      tel: {
        required: 'Write the mobile number.',
        invalid: 'Write the full mobile number, for example 0912 000 1234.',
      },
    },
    signup: { ...names },
  },
  fieldFallback: 'Check this field again.',
  errorPage: {
    notFound: 'This page was not found',
    notFoundLead: 'Check the address, or go on from here.',
    fault: 'Something went wrong',
    faultLead: 'Something went wrong. Try again in a few minutes, or phone the office.',
    home: 'Home page',
  },
}

// (cr-8-T36) The words of the record's visits and pathway sections and of the follow-ups page
// (staff.fa.html #rec-visits, #rec-path, #followups; DS-77, DS-85; R79, R80, R93 to R95; MK-35:
// "No charge" and "Fee adjusted", never "free" or "discount"). Persian first; English pages say
// the same.
import type { CoreLang, PayMethod } from '@clinic/shared/core'

type Codes = Partial<Record<'required' | 'invalid' | 'too_long', string>>

export interface VisitsDict {
  optional: string
  list: string
  none: string
  status: string
  payment: {
    record: string
    correct: string
    heading: (day: string) => string
    paid: string
    amount: string
    amountHint: string
    receipt: string
    method: string
    methods: Record<PayMethod, string>
    note: string
    save: string
    toman: (n: string) => string
    receiptOf: (r: string) => string
    by: (name: string) => string
    edited: string
    noForm: string
  }
  fee: {
    open: string
    heading: (day: string) => string
    legend: string
    choices: { normal: string; free: string; adjust: string }
    amount: string
    percent: string
    adjHint: string
    why: string
    whyHint: string
    save: string
  }
  errors: Record<
    | 'paid'
    | 'amount'
    | 'pay_method'
    | 'receipt'
    | 'note'
    | 'fee'
    | 'adj_amount'
    | 'adj_percent'
    | 'why',
    Codes
  >
  path: {
    heading: string
    current: string
    notOn: string
    history: string
    stage: string
    choose: string
    date: string
    year: string
    month: string
    day: string
    place: string
    procedure: string
    save: string
    noForm: string
    followUps: string
    followUpsNote: string
    followUpsNone: string
    kinds: { post_op: string; requested: string }
    /** (cr-9-T4, DS-90, MK-50) Which check-up it is, and in "Check-ups due" with the operation's
     *  date (only the four interval names take a date). */
    intervals: Record<'day_1' | 'week_1' | 'month_1' | 'month_3', string>
    ofOperation: (name: string, date: string) => string
    booked: (when: string) => string
    notBooked: string
    next: string
    nextNow: (date: string) => string
    nextDate: string
    nextNote: string
    nextSees: string
    nextSet: string
    nextClear: string
    errors: Record<'stage' | 'year' | 'month' | 'day' | 'place' | 'procedure' | 'note', Codes>
  }
  followUpsPage: {
    title: string
    intro: string
    none: string
    due: (date: string) => string
    doctor: (name: string) => string
    book: string
  }
}

const fa: VisitsDict = {
  optional: '(اختیاری)',
  list: 'نوبت‌ها',
  none: 'این بیمار هنوز نوبتی ندارد.',
  status: 'وضعیت',
  payment: {
    record: 'ثبت پرداخت',
    correct: 'اصلاح پرداخت',
    heading: (day) => `پرداخت ویزیت ${day}`,
    paid: 'پرداخت',
    amount: 'مبلغ (تومان)',
    amountHint: 'فقط عدد؛ با عددهای فارسی یا انگلیسی.',
    receipt: 'شمارهٔ رسید',
    method: 'روش',
    methods: {
      cash: 'نقد',
      card_machine: 'کارت‌خوان',
      card_to_card: 'کارت به کارت',
      other: 'دیگر',
    },
    note: 'یادداشت',
    save: 'ثبت پرداخت',
    toman: (n) => `${n} تومان`,
    receiptOf: (r) => `رسید ${r}`,
    by: (name) => `ثبت: ${name}`,
    edited: 'اصلاح شده',
    noForm: 'پرداخت پس از حضور بیمار در مطب ثبت می‌شود.',
  },
  fee: {
    open: 'هزینهٔ ویزیت',
    heading: (day) => `هزینهٔ ویزیت ${day}`,
    legend: 'هزینهٔ ویزیت',
    choices: { normal: 'بدون تغییر', free: 'بدون هزینه', adjust: 'تغییر مبلغ ویزیت' },
    amount: 'مبلغ (تومان)',
    percent: 'یا درصد',
    adjHint: 'برای «تغییر مبلغ ویزیت» یکی از این دو را بنویسید.',
    why: 'دلیل',
    whyHint: 'برای «بدون هزینه» و «تغییر مبلغ ویزیت» لازم است.',
    save: 'ثبت',
  },
  errors: {
    paid: { required: 'یکی را انتخاب کنید.', invalid: 'یکی را انتخاب کنید.' },
    amount: { required: 'مبلغ را بنویسید.', invalid: 'مبلغ را فقط با عدد بنویسید.' },
    pay_method: { required: 'روش پرداخت را انتخاب کنید.', invalid: 'روش پرداخت را انتخاب کنید.' },
    receipt: { too_long: 'شمارهٔ رسید حداکثر ۳۰ حرف است.' },
    note: { too_long: 'یادداشت حداکثر ۳۰۰ حرف است.' },
    fee: { required: 'یکی را انتخاب کنید.', invalid: 'یکی را انتخاب کنید.' },
    adj_amount: { required: 'مبلغ یا درصد را بنویسید.', invalid: 'مبلغ را فقط با عدد بنویسید.' },
    adj_percent: {
      required: 'مبلغ یا درصد را بنویسید.',
      invalid: 'درصد عددی از ۱ تا ۱۰۰ است؛ فقط یکی از مبلغ و درصد را بنویسید.',
    },
    why: { required: 'دلیل را بنویسید.', too_long: 'دلیل حداکثر ۳۰۰ حرف است.' },
  },
  path: {
    heading: 'مسیر جراحی',
    current: '(مرحلهٔ فعلی)',
    notOn: 'در مسیر جراحی نیست',
    history: 'تاریخچهٔ مسیر',
    stage: 'مرحله',
    choose: 'انتخاب کنید',
    date: 'تاریخ عمل',
    year: 'سال',
    month: 'ماه',
    day: 'روز',
    place: 'محل',
    procedure: 'عمل',
    save: 'ثبت مرحله',
    noForm: 'فقط پزشک و مدیر مرحله را تغییر می‌دهند.',
    followUps: 'معاینه‌های پس از عمل',
    followUpsNote: 'پس از ثبت «عمل انجام شد»، این تاریخ‌ها پیشنهاد می‌شود.',
    followUpsNone: 'معاینه‌ای پیشنهاد نشده است.',
    kinds: { post_op: 'پس از عمل', requested: 'به درخواست پزشک' },
    intervals: {
      day_1: 'یک روز پس از عمل',
      week_1: 'یک هفته پس از عمل',
      month_1: 'یک ماه پس از عمل',
      month_3: 'سه ماه پس از عمل',
    },
    // the kasra joins «عمل» with no space before it (marketing cr-9, row 3a)
    ofOperation: (name, date) => `${name}\u0650 ${date}`,
    booked: (when) => `نوبت دارد: ${when}`,
    notBooked: 'نوبت ندارد',
    next: '«قدم بعدی» در صفحهٔ بیمار',
    nextNow: (date) => `اکنون: معاینهٔ بعدی، حدود ${date}`,
    nextDate: 'معاینهٔ بعدی، حدود',
    nextNote: 'نوشتهٔ پزشک برای بیمار',
    nextSees: 'چه کسی این را می‌بیند: بیمار (و هر کس با حساب او وارد شود) و کارکنان مطب.',
    nextSet: 'ثبت قدم بعدی',
    nextClear: 'برداشتن قدم بعدی',
    errors: {
      stage: { required: 'مرحله را انتخاب کنید.', invalid: 'مرحله را انتخاب کنید.' },
      year: { required: 'تاریخ را کامل بنویسید.', invalid: 'این تاریخ وجود ندارد.' },
      month: { required: 'تاریخ را کامل بنویسید.', invalid: 'این تاریخ وجود ندارد.' },
      day: { required: 'تاریخ را کامل بنویسید.', invalid: 'این تاریخ وجود ندارد.' },
      place: { required: 'محل را انتخاب کنید.', invalid: 'محل را انتخاب کنید.' },
      procedure: { too_long: 'نام عمل حداکثر ۱۲۰ حرف است.' },
      note: { too_long: 'نوشته حداکثر ۳۰۰ حرف است.' },
    },
  },
  followUpsPage: {
    title: 'معاینه‌های پس از عمل',
    intro: 'معاینه‌هایی که در ۱۴ روز آینده موعدشان است یا گذشته است.',
    none: 'در ۱۴ روز آینده معاینه‌ای موعد ندارد.',
    due: (date) => `موعد: ${date}`,
    doctor: (name) => `پزشک: ${name}`,
    book: 'گرفتن نوبت',
  },
}

const en: VisitsDict = {
  optional: '(optional)',
  list: 'Visits',
  none: 'This patient has no visits yet.',
  status: 'Status',
  payment: {
    record: 'Record payment',
    correct: 'Correct the payment',
    heading: (day) => `Payment for the visit of ${day}`,
    paid: 'Payment',
    amount: 'Amount (toman)',
    amountHint: 'Numbers only, in Persian or English digits.',
    receipt: 'Receipt number',
    method: 'Method',
    methods: {
      cash: 'Cash',
      card_machine: 'Card machine',
      card_to_card: 'Card to card',
      other: 'Other',
    },
    note: 'Note',
    save: 'Save payment',
    toman: (n) => `${n} toman`,
    receiptOf: (r) => `receipt ${r}`,
    by: (name) => `Recorded by ${name}`,
    edited: 'Corrected',
    noForm: 'A payment is recorded once the patient has arrived.',
  },
  fee: {
    open: 'Visit fee',
    heading: (day) => `Fee for the visit of ${day}`,
    legend: 'Visit fee',
    choices: { normal: 'No change', free: 'No charge', adjust: 'Fee adjusted' },
    amount: 'Amount (toman)',
    percent: 'Or percentage',
    adjHint: 'For “Fee adjusted”, fill in one of the two.',
    why: 'Reason',
    whyHint: 'Needed for “No charge” and “Fee adjusted”.',
    save: 'Save',
  },
  errors: {
    paid: { required: 'Choose one.', invalid: 'Choose one.' },
    amount: { required: 'Write the amount.', invalid: 'Write the amount in numbers only.' },
    pay_method: { required: 'Choose how it was paid.', invalid: 'Choose how it was paid.' },
    receipt: { too_long: 'The receipt number is up to 30 characters.' },
    note: { too_long: 'The note is up to 300 characters.' },
    fee: { required: 'Choose one.', invalid: 'Choose one.' },
    adj_amount: {
      required: 'Write an amount or a percentage.',
      invalid: 'Write the amount in numbers only.',
    },
    adj_percent: {
      required: 'Write an amount or a percentage.',
      invalid: 'A percentage is a number from 1 to 100; fill in only one of amount and percentage.',
    },
    why: { required: 'Write the reason.', too_long: 'The reason is up to 300 characters.' },
  },
  path: {
    heading: 'Surgical pathway',
    current: '(current stage)',
    notOn: 'Not on the surgical pathway',
    history: 'Pathway history',
    stage: 'Stage',
    choose: 'Choose',
    date: 'Operation date',
    year: 'Year',
    month: 'Month',
    day: 'Day',
    place: 'Place',
    procedure: 'Operation',
    save: 'Save stage',
    noForm: 'Only a doctor or the administrator changes the stage.',
    followUps: 'Check-ups after the operation',
    followUpsNote: 'Once “Operated” is saved, these dates are proposed.',
    followUpsNone: 'No check-up is proposed.',
    kinds: { post_op: 'After the operation', requested: 'Asked for by the doctor' },
    intervals: {
      day_1: 'One day after the operation',
      week_1: 'One week after the operation',
      month_1: 'One month after the operation',
      month_3: 'Three months after the operation',
    },
    ofOperation: (name, date) => `${name} of ${date}`,
    booked: (when) => `Booked: ${when}`,
    notBooked: 'No booking',
    next: '“Next step” on the patient’s page',
    nextNow: (date) => `Now: next check-up around ${date}`,
    nextDate: 'Next check-up, around',
    nextNote: 'The doctor’s words for the patient',
    nextSees:
      'Who sees this: the patient (and anyone who signs in with their account) and the office staff.',
    nextSet: 'Save next step',
    nextClear: 'Remove the next step',
    errors: {
      stage: { required: 'Choose the stage.', invalid: 'Choose the stage.' },
      year: { required: 'Write the whole date.', invalid: 'This date does not exist.' },
      month: { required: 'Write the whole date.', invalid: 'This date does not exist.' },
      day: { required: 'Write the whole date.', invalid: 'This date does not exist.' },
      place: { required: 'Choose the place.', invalid: 'Choose the place.' },
      procedure: { too_long: 'The operation’s name is up to 120 characters.' },
      note: { too_long: 'The words are up to 300 characters.' },
    },
  },
  followUpsPage: {
    title: 'Check-ups after an operation',
    intro: 'Check-ups due in the next 14 days, or overdue.',
    none: 'No check-up is due in the next 14 days.',
    due: (date) => `Due: ${date}`,
    doctor: (name) => `Doctor: ${name}`,
    book: 'Book',
  },
}

export const visitsDict = (lang: CoreLang): VisitsDict => (lang === 'fa' ? fa : en)

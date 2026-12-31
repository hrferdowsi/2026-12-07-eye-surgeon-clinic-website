// Arabic interface strings (cr-2-T6). Words: content/ui-ar-tg.md and content/messages.md, cr-2
// (marketing). Machine-written by the team: not for release until a native speaker has reviewed
// this file and forms-ar.ts (review gate, contracts/content-and-config.md cr-2; MK-9). Modern
// Standard Arabic with Arabic ي and ك, Latin digits; the office is «العيادة». Rows marked
// "Not used" in ui-ar-tg.md (the call request, R43) are not here.
import type { MapLabels } from '../components/map.js'
import { formsAr } from './forms-ar.js'
import type { PlacesDict } from './places.js'
import type { KeyReadingDict } from './reading.js'
import type { KeyDict, PageText, DushanbeWords } from './types.js'

/** (cr-2, D18) What the visible text of a link to a page that exists only in English ends with
 *  (content/ui-ar-tg.md, inEnglish); the content loader checks every such link for it. */
export const IN_ENGLISH_AR = '(بالإنجليزية)'

/** (cr-2-T8, DS-24) The twelve months of the Iranian (Jalali) calendar for the Arabic ticket, in
 *  order from Farvardin; not ICU's names (change request four-language-gaps, decision 4). */
export const JALALI_MONTHS_AR: readonly string[] = [
  'فروردين',
  'أرديبهشت',
  'خرداد',
  'تير',
  'مرداد',
  'شهريور',
  'مهر',
  'آبان',
  'آذر',
  'دي',
  'بهمن',
  'اسفند',
]

export const readingAr: KeyReadingDict = {
  crumbs: 'أين أنت',
  home: 'الرئيسية',
  toc: 'في هذه الصفحة',
  visitHeading: 'احجز موعدًا للفحص',
  visitLead:
    'اختر اليوم والساعة ويُثبَّت موعدك فورًا. لا تتصل بك العيادة إلا إذا اضطرت إلى تغيير الموعد.',
  phone: 'الهاتف:',
  asideArea: 'الحجز',
  areaTopics: () => 'صفحات عن هذا الموضوع (بالإنجليزية)',
  abroadAside: 'العيادة باختصار',
  abroadOffice: 'العيادة',
  abroadReach: 'الوصول إلى العيادة',
  utcOffset: '(UTC+3:30)',
}

export const ar: KeyDict & { dushanbe: DushanbeWords } = {
  dir: 'rtl',
  listSep: '، ',
  cant: {
    ask: 'لم تجد وقتًا يناسبك؟',
    ways: 'اتصل بالعيادة، أو أرسل إليها سؤالك.',
    callOnly: 'اتصل بالعيادة.',
    optometrist: 'لا يوجد حاليًا وقت متاح لدى أخصائي البصريات. اتصل بالعيادة.',
    optometristOnly: 'لا يوجد حاليًا وقت متاح لدى أخصائي البصريات. اتصل بالعيادة.',
    call: 'اتصل بالعيادة:',
    hours: 'مواعيد العيادة:',
    go: 'أرسل سؤالك إلى العيادة',
  },
  bookingOff: {
    heading: 'احجز موعدك بالهاتف',
    text: 'لا يمكنك الحجز عبر الإنترنت من هنا حاليًا. لحجز موعد، اتصل بالعيادة',
    existing: ['لديك حجز؟ اطّلع عليه أو ألغِه في ', '«متابعة الحجز»', '.'],
    refused:
      'لم يُحجز هذا الموعد، لأنه لا يمكنك الحجز عبر الإنترنت من هنا حاليًا. للحجز اتصل بالعيادة:',
  },
  abroadOff: {
    heading: 'اتصل بالعيادة',
    text: 'نموذج الأسئلة غير متاح في هذه الصفحة حاليًا. يُرجى الاتصال بالعيادة.',
    refused: 'لم يُرسل سؤالك، لأن إرسال الأسئلة من هذه الصفحة غير متاح حاليًا. اتصل بالعيادة:',
    had: 'إذا ظهر لك من قبل رقم لهذا السؤال، فقد وصل سؤالك إلى العيادة.',
  },
  messageKind: {
    information: 'للعلم:',
    success: 'تم:',
    warning: 'تنبيه:',
    error: 'خطأ:',
  },
  and: ' و',
  skip: 'الانتقال إلى محتوى الصفحة',
  siteSections: 'أقسام الموقع',
  menu: 'القائمة',
  call: 'اتصل بالعيادة',
  book: 'حجز موعد',
  callAndBook: 'اتصال وحجز',
  langKept: 'تُحفظ اللغة التي تختارها على هذا الجهاز.',
  autoNote: {
    text: 'فُتحت هذه الصفحة بالعربية. يمكنك اختيار لغة أخرى من هنا.',
    keep: 'البقاء على العربية',
  },
  dushanbe: {
    heading: 'مقابلة الدكتور فردوسي في دوشنبه، طاجيكستان',
    lead: 'يستقبل الدكتور فردوسي المرضى أيضًا في دوشنبه.',
    button: 'اسأل العيادة متى يكون في دوشنبه',
    ask: 'لمعرفة موعد وجوده القادم في دوشنبه، اتصل بالعيادة:',
    map: 'الخريطة (خرائط Google)',
    callLine: (place) => [
      `إذا اتصلت بـ${place} مباشرة (`,
      ')، فقل إنك تريد موعدًا مع الدكتور أحمد علي فردوسي.',
    ],
    sayName: 'اسم الطبيب بالطاجيكية:',
    photoAlt: 'الدكتور أحمد علي فردوسي يتحدث مع مريضة في غرفة الفحص؛ تظهر المريضة من الخلف.',
  },
  officeLabel: 'العيادة:',
  tehranTime: 'بتوقيت طهران',
  rangeTo: 'إلى',
  nav: {
    about: 'عن الطبيب',
    office: 'العيادة والطريق إليها',
    abroad: 'المرضى من خارج إيران',
    check: 'متابعة الحجز',
    // content/messages.md, cr-8, "Confirmed from the design" (native review: to-confirm item 96)
    signIn: 'تسجيل الدخول (بالإنجليزية)',
    privacy: 'الخصوصية',
  },
  weekdays: {
    sat: 'السبت',
    sun: 'الأحد',
    mon: 'الاثنين',
    tue: 'الثلاثاء',
    wed: 'الأربعاء',
    thu: 'الخميس',
    fri: 'الجمعة',
  },
  weekdayLetters: { sat: 'سب', sun: 'أح', mon: 'اث', tue: 'ث', wed: 'أر', thu: 'خ', fri: 'ج' },
  hoursLine: (days, opens, closes) => `${days}، من ${opens} إلى ${closes} بتوقيت طهران`,
  title: (name, role) => `${name} | ${role}، طهران، إيران`,
  home: {
    portraitAlt: (name) => `${name} في حديقة، بجانب أوراق خريفية حمراء`,
    areasHeading: 'مجالات الاختصاص',
    bookHeading: 'احجز موعدك عبر الإنترنت',
    bookHours: 'مواعيد العيادة:',
    bookLead:
      'اختر اليوم والساعة ويُثبَّت موعدك فورًا. لا تتصل بك العيادة إلا إذا اضطرت إلى تغيير الموعد.',
    aboutHeading: 'عن الطبيب',
    theatreAlt: (name) => `${name} بقبعة الجراحة والكمامة والنظارة، أثناء عملية`,
    alsoWritten: (spellings) => `يُكتب الاسم أيضًا: ${spellings}`,
    aboutLink: 'الدراسة والمناصب والمستشفيات',
    officeHeading: 'العيادة',
    officePhone: 'هاتف العيادة',
    daysAndHours: 'الأيام والساعات',
    abroadHeading: 'تعيش خارج إيران؟',
    // (cr-4-T14, MK-27) message 9 as revised in cr-4.
    abroadLead:
      'أرسل سؤالك إلى العيادة. يُجرى الفحص والجراحة في طهران، ويستقبل الدكتور فردوسي المرضى أيضًا في دوشنبه. التواريخ في هذه الصفحات ميلادية، والأوقات بتوقيت طهران.',
    abroadLeadNoForm:
      'يُجرى الفحص والجراحة في طهران، ويستقبل الدكتور فردوسي المرضى أيضًا في دوشنبه. التواريخ في هذه الصفحات ميلادية، والأوقات بتوقيت طهران.',
    abroadButton: 'المرضى من خارج إيران',
  },
  maps: {
    google: 'خرائط Google',
    neshan: 'Neshan',
    balad: 'Balad',
    order: ['google', 'neshan', 'balad'],
  },
  footer: {
    treatments: 'العلاجات',
    site: 'الموقع',
    general: 'النصوص في هذا الموقع معلومات عامة ولا تغني عن الفحص.',
    outside: { question: 'تعيش خارج إيران؟', link: 'أرسل سؤالك إلى العيادة' },
    profiles: {
      lead: 'الدكتور فردوسي على:',
      instagram: { text: 'إنستغرام', name: 'الدكتور فردوسي على إنستغرام' },
      linkedin: { text: 'لينكدإن', name: 'الدكتور فردوسي على لينكدإن' },
    },
  },
  photo: {
    exam: {
      alt: (name) => `${name} يفحص عينَي صبي بمجهر فحص العين (المصباح الشقّي).`,
      caption: 'فحص العين في العيادة',
    },
  },
  licence: {
    label: 'ترخيص الإعلان',
    qrAlt: 'رمز ترخيص الإعلان',
    sideAlt: 'صورة ترخيص الإعلان',
  },
  reading: readingAr,
  forms: formsAr,
}

export const placesAr: PlacesDict = {
  about: {
    alsoWritten: 'يُكتب الاسم أيضًا:',
    outside: 'خارج العيادة',
    cliffAlt: (name) => `${name} جالس على صخرة مرتفعة فوق البحر`,
    officeLink: 'العنوان والخريطة والطريق',
    councilNumber: (n) => `رقم النظام الطبي في إيران: ${n}`,
    publications: (items) => `المنشورات: ${items.join('؛ ')}`,
  },
  office: {
    address: 'العنوان',
    persianAddress: 'العنوان بالفارسية، لإظهاره لسائق سيارة الأجرة:',
    postalCode: (code) => `الرمز البريدي: ${code}`,
    phones: 'هاتف العيادة',
    hours: 'أيام العيادة وساعاتها',
    span: (opens, closes) => `من ${opens} إلى ${closes}`,
    otherDays: 'العيادة مغلقة في الأيام الأخرى. احجز قبل أن تأتي. الأوقات بتوقيت طهران.',
    mapsIn: 'افتح العنوان في تطبيق خرائط',
    coordinates: 'الإحداثيات:',
    directions: 'الطريق',
    openInApp: 'افتح العنوان في تطبيق الخرائط لديك.',
    services: 'في العيادة',
    reach: {
      heading: 'الوصول إلى العيادة',
      metro:
        'بالمترو: الخط 1، محطة الدكتور شريعتي. المسافة إلى العيادة بضع دقائق سيرًا. اعبر شارع شريعتي، وسر قليلًا نحو الشمال، ثم انعطف يمينًا إلى شارع زيبا (كودكان ميناب). الرقم 58 على يمينك.',
      bus: 'بالحافلة: موقف مينا في شارع شريعتي، على جانب العيادة نفسه. سر قليلًا نحو الشمال، ثم انعطف يمينًا إلى شارع زيبا (كودكان ميناب). الرقم 58 على يمينك.',
      taxi: null,
    },
  },
}

/** The office map's labels (design/src/build.mjs, MAPT, ar). */
export const mapAr: MapLabels = {
  name: 'خريطة الطريق إلى العيادة؛ علامة الشمال تشير إلى الأعلى واليمين. يمتد شارع شريعتي من ظفر شمالًا إلى ميرداماد جنوبًا. العيادة في رقم 58، شارع زيبا (كودكان ميناب): شرق شارع شريعتي، على الجانب الجنوبي من شارع زيبا. يوجد موقف حافلات على الجانب نفسه من شارع شريعتي، جنوب شارع زيبا بقليل. مترو شريعتي على الجانب الغربي من شارع شريعتي، أبعد نحو الجنوب.',
  shariati: 'شارع شريعتي',
  ziba: ['شارع زيبا', '(كودكان ميناب)'],
  zafar: 'نحو ظفر',
  mirdamad: 'نحو ميرداماد',
  office: ['العيادة، رقم 58'],
  metro: ['مترو شريعتي'],
}

/** Titles and descriptions (content/messages.md, cr-2). The about title and the clinic's name
 *  are not given there: built from the same words (listed in the cycle report). */
export const pageTextAr: PageText = {
  about: (name) => `عن ${name} | جرّاح عيون في طهران، إيران`,
  office: (name) => `عيادة ${name} | العنوان والمواعيد والطريق، طهران، إيران`,
  homeDescription: (name, role) => `${name}، ${role}. احجز موعدًا هنا.`,
  aboutDescription: (name, years) =>
    `حياة ${name}، جرّاح العيون، وعمله: الدراسة في أصفهان والزمالة في طهران وأكثر من ${years} عامًا في الطب.`,
  officeDescription: (name) =>
    `العنوان والهاتف والأيام والساعات والخريطة والطريق إلى عيادة ${name}.`,
  clinicName: (name) => `عيادة ${name}`,
}

/** (cr-11-T17; content-and-config.md, "Country names"; manager's decision 31) The everyday names of
 *  four countries, in place of the platform's long forms, wherever a country is named. */
export const countryNamesAr: Readonly<Record<string, string>> = {
  SA: 'السعودية',
  AE: 'الإمارات',
  HK: 'هونغ كونغ',
  MO: 'ماكاو',
}

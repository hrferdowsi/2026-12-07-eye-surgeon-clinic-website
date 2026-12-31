// Tajik interface strings (cr-2-T6). Words: content/ui-ar-tg.md and content/messages.md, cr-2
// (marketing). Machine-written by the team: not for release until a native speaker has reviewed
// this file and forms-tg.ts (review gate, contracts/content-and-config.md cr-2; MK-9). Cyrillic,
// Latin digits, left to right; the office is «кабинет». Rows marked "Not used" in ui-ar-tg.md
// (the call request, R43) are not here.
import type { MapLabels } from '../components/map.js'
import { formsTg } from './forms-tg.js'
import type { PlacesDict } from './places.js'
import type { KeyReadingDict } from './reading.js'
import type { KeyDict, PageText, DushanbeWords } from './types.js'

/** (cr-2, D18) What the visible text of a link to a page that exists only in English ends with
 *  (content/ui-ar-tg.md, inEnglish); the content loader checks every such link for it. */
export const IN_ENGLISH_TG = '(бо забони англисӣ)'

/** (cr-2-T8, DS-24) The twelve months of the Iranian (Jalali) calendar for the Tajik ticket, in
 *  order from Farvardin; not ICU's names (change request four-language-gaps, decision 4). */
export const JALALI_MONTHS_TG: readonly string[] = [
  'Фарвардин',
  'Урдибиҳишт',
  'Хурдод',
  'Тир',
  'Мурдод',
  'Шаҳривар',
  'Меҳр',
  'Обон',
  'Озар',
  'Дай',
  'Баҳман',
  'Исфанд',
]

export const readingTg: KeyReadingDict = {
  crumbs: 'Шумо дар куҷоед',
  home: 'Саҳифаи асосӣ',
  toc: 'Дар ин саҳифа',
  visitHeading: 'Ба муоина сабт шавед',
  visitLead:
    'Рӯз ва соатро интихоб кунед, қабули шумо дарҳол сабт мешавад. Кабинет танҳо дар сурате занг мезанад, ки вақт бояд тағйир ёбад.',
  phone: 'Телефон:',
  asideArea: 'Сабт',
  areaTopics: () => 'Саҳифаҳо дар ин мавзӯъ (бо забони англисӣ)',
  abroadAside: 'Кабинет ба таври мухтасар',
  abroadOffice: 'Кабинет',
  abroadReach: 'Роҳ ба кабинет',
  utcOffset: '(UTC+3:30)',
}

export const tg: KeyDict & { dushanbe: DushanbeWords } = {
  dir: 'ltr',
  listSep: ', ',
  cant: {
    ask: 'Вақти мувофиқ наёфтед?',
    ways: 'Ба кабинет занг занед ё саволи худро ба кабинет фиристед.',
    callOnly: 'Ба кабинет занг занед.',
    optometrist: 'Ҳоло барои оптометрист вақти холӣ нест. Ба кабинет занг занед.',
    optometristOnly: 'Ҳоло барои оптометрист вақти холӣ нест. Ба кабинет занг занед.',
    call: 'Ба кабинет занг занед:',
    hours: 'Вақти кори кабинет:',
    go: 'Саволи худро ба кабинет фиристед',
  },
  bookingOff: {
    heading: 'Бо телефон ба қабул сабт шавед',
    text: 'Ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед',
    existing: ['Аллакай сабт шудаед? Онро дар ', '«Санҷиши сабт»', ' бинед ё бекор кунед.'],
    refused:
      'Ин қабул сабт нашуд, зеро ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед:',
  },
  abroadOff: {
    heading: 'Ба кабинет занг занед',
    text: 'Ҳоло дар ин саҳифа формаи савол нест. Лутфан ба кабинет занг занед.',
    refused:
      'Саволи шумо фиристода нашуд, зеро ҳоло аз ин саҳифа савол фиристодан мумкин нест. Ба кабинет занг занед:',
    had: 'Агар барои ҳамин савол аллакай рақам гирифта бошед, саволи шумо ба кабинет расидааст.',
  },
  messageKind: {
    information: 'Маълумот:',
    success: 'Иҷро шуд:',
    warning: 'Огоҳӣ:',
    error: 'Хато:',
  },
  and: ' ва ',
  skip: 'Гузаштан ба матни саҳифа',
  siteSections: 'Бахшҳои сайт',
  menu: 'Меню',
  call: 'Ба кабинет занг занед',
  book: 'Сабт ба қабул',
  callAndBook: 'Занг ва сабт',
  langKept: 'Забони интихобкардаи шумо дар ин дастгоҳ дар ёд мемонад.',
  autoNote: {
    text: 'Ин саҳифа бо забони тоҷикӣ кушода шуд. Забони дигарро аз ин ҷо интихоб кунед.',
    keep: 'Бо тоҷикӣ мондан',
  },
  dushanbe: {
    heading: 'Қабули духтур Фирдавсӣ дар Душанбе',
    lead: 'Духтур Фирдавсӣ дар Душанбе низ беморонро қабул мекунад.',
    button: 'Аз кабинет пурсед, ки духтур кай дар Душанбе аст',
    ask: 'Барои донистани он ки ӯ боз кай дар Душанбе мешавад, ба кабинет занг занед:',
    map: 'Харита (Google Maps)',
    callLine: (place) => [
      `Агар мустақиман ба ${place} занг занед (`,
      '), бигӯед, ки ба қабули духтур Аҳмадалӣ Фирдавсӣ сабт шудан мехоҳед.',
    ],
    sayName: null,
    photoAlt:
      'Духтур Аҳмадалӣ Фирдавсӣ дар утоқи муоина бо бемор сӯҳбат мекунад; бемор аз пушт дида мешавад.',
  },
  officeLabel: 'Кабинет:',
  tehranTime: 'бо вақти Теҳрон',
  rangeTo: 'то',
  nav: {
    about: 'Дар бораи духтур',
    office: 'Кабинет ва роҳ',
    abroad: 'Беморони берун аз Эрон',
    check: 'Санҷиши сабт',
    // content/messages.md, cr-8, "Confirmed from the design" (native review: to-confirm item 96)
    signIn: 'Воридшавӣ (бо забони англисӣ)',
    privacy: 'Ҳифзи маълумот',
  },
  weekdays: {
    sat: 'шанбе',
    sun: 'якшанбе',
    mon: 'душанбе',
    tue: 'сешанбе',
    wed: 'чоршанбе',
    thu: 'панҷшанбе',
    fri: 'ҷумъа',
  },
  weekdayLetters: { sat: 'Ш', sun: 'Я', mon: 'Д', tue: 'С', wed: 'Ч', thu: 'П', fri: 'Ҷ' },
  hoursLine: (days, opens, closes) => `${days}, аз ${opens} то ${closes} бо вақти Теҳрон`,
  title: (name, role) => `${name} | ${role}, Теҳрон, Эрон`,
  home: {
    portraitAlt: (name) => `${name} дар боғ, дар назди баргҳои сурхи тирамоҳ`,
    areasHeading: 'Соҳаҳои табобат',
    bookHeading: 'Онлайн ба қабул сабт шавед',
    bookHours: 'Вақти кори кабинет:',
    bookLead:
      'Рӯз ва соатро интихоб кунед, қабули шумо дарҳол сабт мешавад. Кабинет танҳо дар сурате занг мезанад, ки вақт бояд тағйир ёбад.',
    aboutHeading: 'Дар бораи духтур',
    theatreAlt: (name) => `${name} бо кулоҳ, ниқоб ва айнак, ҳангоми ҷарроҳӣ`,
    alsoWritten: (spellings) => `Ном инчунин чунин навишта мешавад: ${spellings}`,
    aboutLink: 'Таҳсил, вазифаҳо ва беморхонаҳо',
    officeHeading: 'Кабинет',
    officePhone: 'Телефони кабинет',
    daysAndHours: 'Рӯзҳо ва соатҳо',
    abroadHeading: 'Берун аз Эрон зиндагӣ мекунед?',
    // (cr-4-T14, MK-27) message 9 as revised in cr-4.
    abroadLead:
      'Саволи худро ба кабинет фиристед. Муоина ва ҷарроҳӣ дар Теҳрон анҷом дода мешаванд ва духтур Фирдавсӣ дар Душанбе низ беморонро қабул мекунад. Санаҳо дар ин саҳифаҳо мелодӣ ва вақтҳо бо вақти Теҳрон мебошанд.',
    abroadLeadNoForm:
      'Муоина ва ҷарроҳӣ дар Теҳрон анҷом дода мешаванд ва духтур Фирдавсӣ дар Душанбе низ беморонро қабул мекунад. Санаҳо дар ин саҳифаҳо мелодӣ ва вақтҳо бо вақти Теҳрон мебошанд.',
    abroadButton: 'Беморони берун аз Эрон',
  },
  maps: {
    google: 'Google Maps',
    neshan: 'Neshan',
    balad: 'Balad',
    order: ['google', 'neshan', 'balad'],
  },
  footer: {
    treatments: 'Табобатҳо',
    site: 'Сайт',
    general: 'Матнҳои ин сайт маълумоти умумӣ мебошанд ва ҷои муоинаро намегиранд.',
    outside: {
      question: 'Берун аз Эрон зиндагӣ мекунед?',
      link: 'Саволи худро ба кабинет фиристед',
    },
    profiles: {
      lead: 'Духтур Фирдавсӣ дар:',
      instagram: { text: 'Инстаграм', name: 'Духтур Фирдавсӣ дар Инстаграм' },
      linkedin: { text: 'LinkedIn', name: 'Духтур Фирдавсӣ дар LinkedIn' },
    },
  },
  photo: {
    exam: {
      alt: (name) => `${name} чашмони писарбачаеро бо микроскопи муоинаи чашм муоина мекунад.`,
      caption: 'Муоинаи чашм дар кабинет',
    },
  },
  licence: {
    label: 'Иҷозатномаи реклама',
    qrAlt: 'Рамзи иҷозатномаи реклама',
    sideAlt: 'Тасвири иҷозатномаи реклама',
  },
  reading: readingTg,
  forms: formsTg,
}

export const placesTg: PlacesDict = {
  about: {
    alsoWritten: 'Ном инчунин чунин навишта мешавад:',
    outside: 'Берун аз кабинет',
    cliffAlt: (name) => `${name} дар болои сахрае дар лаби баҳр нишастааст.`,
    officeLink: 'Суроға, харита ва роҳ',
    councilNumber: (n) => `Рақами Шӯрои тиббии Эрон: ${n}`,
    publications: (items) => `Мақолаҳо: ${items.join('; ')}`,
  },
  office: {
    address: 'Суроға',
    persianAddress: 'Суроға бо забони форсӣ, барои нишон додан ба ронандаи такси:',
    postalCode: (code) => `Индекси почта: ${code}`,
    phones: 'Телефони кабинет',
    hours: 'Рӯзҳо ва соатҳои кабинет',
    span: (opens, closes) => `аз ${opens} то ${closes}`,
    otherDays:
      'Дар рӯзҳои дигар кабинет баста аст. Пеш аз омадан сабт шавед. Вақтҳо бо вақти Теҳрон.',
    mapsIn: 'Суроғаро дар барномаи харита кушоед',
    coordinates: 'Координатҳо:',
    directions: 'Роҳ',
    openInApp: 'Суроғаро дар барномаи харитаи худ кушоед.',
    services: 'Дар кабинет',
    reach: {
      heading: 'Чӣ тавр ба кабинет расидан',
      metro:
        'Бо метро: хатти 1, истгоҳи «Доктор Шариатӣ». То кабинет чанд дақиқа пиёда аст. Аз хиёбони Шариатӣ гузаред, каме ба тарафи шимол равед ва ба дасти рост, ба кӯчаи Зибо (Кӯдакони Минаб) гардед. Бинои 58 дар тарафи рости шумост.',
      bus: 'Бо автобус: истгоҳи «Мино» дар хиёбони Шариатӣ, дар ҳамон тарафи кабинет. Каме ба тарафи шимол равед ва ба дасти рост, ба кӯчаи Зибо (Кӯдакони Минаб) гардед. Бинои 58 дар тарафи рости шумост.',
      taxi: null,
    },
  },
}

/** The office map's labels (design/src/build.mjs, MAPT, tg: the office label is two short words
 *  because the long form does not fit beside the pin). */
export const mapTg: MapLabels = {
  name: 'Харитаи роҳ ба кабинет; аломати шимол ба боло ва ба тарафи рост нигаронида шудааст. Хиёбони Шариатӣ аз Зафар дар шимол ба Мирдомод дар ҷануб меравад. Кабинет дар бинои 58, кӯчаи Зибо (Кӯдакони Минаб) аст: дар шарқи хиёбони Шариатӣ, дар тарафи ҷанубии кӯчаи Зибо. Як истгоҳи автобус дар ҳамон тарафи хиёбони Шариатӣ, каме ҷанубтар аз кӯчаи Зибо аст. Метрои Шариатӣ дар тарафи ғарбии хиёбони Шариатӣ, боз ҳам ҷанубтар аст.',
  shariati: 'хиёбони Шариатӣ',
  ziba: ['кӯчаи Зибо', '(Кӯдакони Минаб)'],
  zafar: 'ба Зафар',
  mirdamad: 'ба Мирдомод',
  office: ['Кабинет,', 'бинои 58'],
  metro: ['метрои', 'Шариатӣ'],
}

/** Titles and descriptions (content/messages.md, cr-2). The about title and the clinic's name
 *  are not given there: built from the same words (listed in the cycle report). */
export const pageTextTg: PageText = {
  about: (name) => `Дар бораи ${name} | Ҷарроҳи чашм дар Теҳрон, Эрон`,
  office: (name) => `Кабинети ${name} | суроға, вақт ва роҳ, Теҳрон, Эрон`,
  // The role starts in lower case after the comma (cr-2-seo-p1-1).
  homeDescription: (name, role) =>
    `${name}, ${role.charAt(0).toLowerCase()}${role.slice(1)}. Ба қабул дар ин ҷо сабт шавед.`,
  aboutDescription: (name, years) =>
    `Ҳаёт ва кори ${name}, ҷарроҳи чашм: таҳсил дар Исфаҳон, феллоушип дар Теҳрон, беш аз ${years} сол дар тиб.`,
  officeDescription: (name) => `Суроға, телефон, рӯзу соатҳо, харита ва роҳ ба кабинети ${name}.`,
  clinicName: (name) => `Кабинети ${name}`,
}

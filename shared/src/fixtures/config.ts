// Test configurations (contracts/content-and-config.md section 2): `sample` is the repository's
// config/site.yaml; the others are it with entries replaced. `writeConfig` gives a YAML file for
// anything that reads SITE_CONFIG (the static build).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, stringify } from 'yaml'
import { parseConfig, type SiteConfig } from '../config.js'

/** The product root, from src/fixtures or dist/fixtures alike. */
export const PRODUCT_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
export const SAMPLE_CONFIG_PATH = join(PRODUCT_ROOT, 'config', 'site.yaml')

export type ConfigVariant =
  'sample' | 'filled' | 'minimumAge7' | 'ceiling2' | 'emailWay' | 'abroadOff'

/** A test text value. Arabic and Tajik get a fixed sample in their own script (cr-2). */
const t = (fa: string, en: string) => ({ fa, en, ar: 'نص نموذجي', tg: 'Матни намуна' })

const AGE_LINE = {
  rule: t('مطب کودکان را از ۷ سالگی می‌پذیرد.', 'The office sees children from the age of 7.'),
  younger: t(
    'برای کودک کوچک‌تر، با مطب تماس بگیرید تا راهنمایی شوید.',
    'For a younger child, phone the office for advice.',
  ),
}

/** Every class 3 value set, long enough to test the layout at its largest (M7). */
const FILLED: Record<string, unknown> = {
  'site.search_verification': 'sample-verification-0000',
  'doctor.fellowship_line': t(
    'فلوشیپ جراحی پلاستیک و ترمیمی چشم و انحراف چشم (نمونه)',
    'Fellowship in oculoplastic and strabismus surgery (sample)',
  ),
  'doctor.council_number': '00000',
  'doctor.publications': [
    t('مقالهٔ نمونه، ۱۳۸۹', 'Sample paper, 2010'),
    t('مقالهٔ نمونه، ۱۳۹۲', 'Sample paper, 2013'),
  ],
  'doctor.experience_line': t('سال‌ها تجربه (نمونه)', 'Years of experience (sample)'),
  'office.directions': [
    t('ورودی نمونه از خیابان زیبا، طبقهٔ دوم', 'Sample entrance from Ziba St, second floor'),
    t('پارکینگ نمونه در خیابان زیبا', 'Sample parking on Ziba St'),
  ],
  'office.visit_fee': t('هزینهٔ ویزیت نمونه', 'Sample visit fee'),
  'office.insurers': [t('بیمهٔ نمونه', 'Sample insurer')],
  'office.maintainer': t('نگهدارندهٔ نمونهٔ سایت', 'Sample site maintainer'),
  'booking.minimum_age': 7,
  'booking.age_line': AGE_LINE,
  'abroad.reply_language': t(
    'مطب به فارسی و انگلیسی پاسخ می‌دهد (نمونه).',
    'The office answers in Persian and English (sample).',
  ),
  'abroad.contact_line': t('راه تماس نمونه', 'Sample way to reach the office'),
  'abroad.airport_line': t('خط نمونهٔ فرودگاه', 'Sample airport line'),
  // (cr-4, BA-31) WhatsApp is offered exactly when its link is set.
  'abroad.ways': ['call', 'whatsapp'],
  'links.whatsapp': 'https://wa.me/989120000011',
  'office.optometrist.line_named': t(
    'بینایی‌سنج نمونه، بینایی‌سنج مطب، در معاینه‌ها کمک می‌کند (نمونه).',
    "Sample Name, the office's optometrist, assists in examinations (sample).",
  ),
  'dushanbe.days': t(
    'دکتر معمولاً در هفتهٔ اول هر ماه در دوشنبه است (نمونه).',
    'He is usually in Dushanbe in the first week of each month (sample).',
  ),
  'links.instagram': 'https://www.instagram.com/sample.example',
  'links.hospital': 'https://hospital.example',
  'licence.box': {
    text: t('متن نمونهٔ کادر پروانه', 'Sample licence box text'),
    qr: 'shared/fixtures/licence-qr.png',
    side: 'shared/fixtures/licence-side.png',
    position: 'after_first_screen',
    page_types: [
      'home',
      'about',
      'office',
      'area',
      'topic',
      'article',
      'articles',
      'questions',
      'abroad',
      'privacy',
      'booking',
      'request',
      'check',
    ],
  },
}

const PATCHES: Record<ConfigVariant, Record<string, unknown>> = {
  sample: {},
  filled: FILLED,
  minimumAge7: { 'booking.minimum_age': 7, 'booking.age_line': AGE_LINE },
  ceiling2: { 'booking.daily_booking_ceiling': 2, 'booking.daily_request_ceiling': 2 },
  emailWay: { 'abroad.ways': ['call', 'email'] },
  // (cr-11-T151) The key is gone, so this is the sample: two backend tests still ask for the name.
  abroadOff: {},
}

function setValue(tree: unknown, key: string, value: unknown): void {
  let node: unknown = tree
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node))
      throw new Error(`no entry ${key}`)
    node = Reflect.get(node, part)
  }
  if (typeof node !== 'object' || node === null) throw new Error(`no entry ${key}`)
  Reflect.set(node, 'value', value)
}

/** The raw configuration tree (entries) of a variant. */
export function configTree(variant: ConfigVariant): unknown {
  const tree: unknown = parse(readFileSync(SAMPLE_CONFIG_PATH, 'utf8'))
  for (const [key, value] of Object.entries(PATCHES[variant])) setValue(tree, key, value)
  return tree
}

/** The resolved configuration of a variant, for unit tests. */
export function testConfig(variant: ConfigVariant = 'sample'): SiteConfig {
  return parseConfig(configTree(variant), `fixture ${variant}`)
}

/** Writes the variant as YAML into `dir` and returns its path (for SITE_CONFIG). */
export function writeConfig(dir: string, variant: ConfigVariant): string {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `site.${variant}.yaml`)
  writeFileSync(path, stringify(configTree(variant)))
  return path
}

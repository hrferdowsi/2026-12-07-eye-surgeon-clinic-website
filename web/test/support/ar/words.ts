// Arabic test-fixture words, in an `ar` directory so the repository scan's Persian-letter rule (R2),
// which skips Arabic files, does not read them as Persian (contract cr-2, review gate).
export const AREA_AR = {
  name: (n: number) => `مجال الاختبار ${String(n)}`,
  line: 'السطر الثاني لمجال الاختبار',
  description: (n: string) => `(نموذج اختبار) مجال في الإعدادات، ${n}.`,
}

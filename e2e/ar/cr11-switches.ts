// cr-11-T140: the Arabic a public page says while a service is off (content/messages.md, "Online
// services switched off"). In a directory `ar`, which tools/scan.mjs (R2) reads as Arabic; a file
// of this spec's own, so that no other work of the cycle touches it.
export const AR_PUBLIC = {
  booking: 'لا يمكنك الحجز عبر الإنترنت من هنا حاليًا. لحجز موعد، اتصل بالعيادة.',
  hours: 'مواعيد العيادة:',
  heading: 'احجز موعدك بالهاتف',
  second: 'أرسل سؤالك إلى العيادة',
  full: /لا توجد مواعيد/,
  old: 'احجز موعدك عبر الإنترنت',
}

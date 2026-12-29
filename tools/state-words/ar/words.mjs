// (cr-11-T149) The Arabic words tools/state-check.mjs looks for, copied from content/messages.md
// (tables A and C) and from the text of the normal state. In a folder `ar/`, because Arabic has
// letters that the scan refuses in Persian text (standards, R2).
export const sentences = {
  'A.b:card heading': 'احجز موعدك بالهاتف',
  'A.b:card sentence': 'لا يمكنك الحجز عبر الإنترنت من هنا حاليًا. لحجز موعد، اتصل بالعيادة.',
  'A.b:hours': 'مواعيد العيادة: {hours}',
  'A.b:call button': 'اتصل بالعيادة: {phone}',
  'C.a:heading': 'اتصل بالعيادة',
  'C.a:in place of the form': 'نموذج الأسئلة غير متاح في هذه الصفحة حاليًا. يُرجى الاتصال بالعيادة.',
  'A.b:second action, while the form is on': 'أرسل سؤالك إلى العيادة',
  'C.a:hours': 'مواعيد العيادة: {hours}',
  'C.a:call line': 'اتصل بالعيادة: {phone}',
  'C.a:home lead':
    'يُجرى الفحص والجراحة في طهران، ويستقبل الدكتور فردوسي المرضى أيضًا في دوشنبه. التواريخ في هذه الصفحات ميلادية، والأوقات بتوقيت طهران.',
  'C.a:footer': 'تعيش خارج إيران؟ المرضى من خارج إيران',
  'C.a:Dushanbe on the home page': 'لمعرفة موعد وجوده القادم في دوشنبه، اتصل بالعيادة: {phone}',
  'C.a:cannot find a time': 'لم تجد وقتًا يناسبك؟ اتصل بالعيادة.',
}

export const phrases = {
  b: ['ويُثبَّت موعدك فورًا', 'احجز موعدك عبر الإنترنت'],
  a: ['أرسل سؤالك', 'إليها سؤالك', 'أرسل السؤال', 'فاكتب هنا'],
}

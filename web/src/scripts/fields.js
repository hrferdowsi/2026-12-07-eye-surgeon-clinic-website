// (cr-11-T16, T17) What the name and phone fields do with script, on every page that has them: the
// public forms and sign-up. It listens on the document, so a form that forms.js puts in place of
// the old one needs nothing more. Every form posts and works without it, and it holds no sentence.
;(() => {
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

  // BA-92: the English spelling is not offered while the name is typed in Latin letters; one
  // already written stays on the page.
  const english = (form) =>
    $$('[data-english]', form).forEach((d) => {
      const typed = (sel) => $$(sel, form).some((i) => /\p{Script=Latin}/u.test(i.value))
      d.hidden = typed('[name=first], [name=last]') && !typed('[name=first_en], [name=last_en]')
    })
  document.addEventListener('input', (e) => {
    const { form, name } = e.target
    if (form && /^(first|last)$/.test(name)) english(form)
  })

  // At start, and when the browser puts earlier entries back (Back to the page).
  const start = () => $$('form').forEach(english)
  start()
  addEventListener('pageshow', start)
})()

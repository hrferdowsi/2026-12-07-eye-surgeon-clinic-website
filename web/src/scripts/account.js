// (cr-8-T7) The account pages' script (design F10): optional and deferred; every form posts and
// works without it. It holds no sentence: the words are the page's (data-sending, data-copied,
// <template data-notice>). It shows the "show the password" tick (3.3.8), "copy" and "print the
// sign-in slip"; renames the button while a form is sent and refuses a second press; keeps an
// offline send on the page with A11; and on a refused form puts focus on its summary or first
// field in error, unless the reader has already moved it.
;(() => {
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]
  $$('[data-show-wrap]').forEach((wrap) => {
    const box = wrap.querySelector('input')
    const ids = box.dataset.show.split(' ')
    box.checked = false
    box.addEventListener('change', () =>
      ids.forEach((id) => {
        const input = document.getElementById(id)
        if (input) input.type = box.checked ? 'text' : 'password'
      }),
    )
    wrap.hidden = false
  })
  $$('[data-copy]').forEach((b) => {
    if (!navigator.clipboard) return
    b.hidden = false
    b.addEventListener('click', () =>
      navigator.clipboard.writeText(b.dataset.copy).then(() => {
        const out = document.querySelector('[data-copy-status]')
        if (out) out.textContent = b.dataset.copied
      }),
    )
  })
  $$('[data-print]').forEach((b) => {
    b.hidden = false
    b.addEventListener('click', () => print())
  })

  const restore = []
  $$('form[data-account]').forEach((form) =>
    form.addEventListener('submit', (e) => {
      $$('[data-js-notice]', form).forEach((n) => n.remove())
      if (form.dataset.busy) return void e.preventDefault()
      if (!navigator.onLine) {
        e.preventDefault()
        const t = form.querySelector('template[data-notice=offline]')
        if (!t) return
        const n = t.content.firstElementChild.cloneNode(true)
        n.setAttribute('data-js-notice', '')
        n.tabIndex = -1
        form.prepend(n)
        return void n.focus()
      }
      form.dataset.busy = '1'
      // Passwords leave as passwords, whatever the tick says.
      $$('[data-show]', form).forEach((box) => {
        if (box.checked) box.click()
      })
      const b = form.querySelector('button[type=submit][data-sending]')
      if (!b) return
      const kids = [...b.childNodes]
      b.textContent = b.dataset.sending
      b.setAttribute('aria-disabled', 'true')
      restore.push(() => {
        b.replaceChildren(...kids)
        b.removeAttribute('aria-disabled')
        delete form.dataset.busy
      })
    }),
  )
  // Back to this page from the next one (back-forward cache): ready to send again.
  addEventListener('pageshow', (e) => {
    if (e.persisted) restore.splice(0).forEach((f) => f())
  })

  const active = document.activeElement
  if (active && active !== document.body) return
  const target = document.querySelector('[data-focus], [aria-invalid=true]')
  if (target) target.focus()
})()

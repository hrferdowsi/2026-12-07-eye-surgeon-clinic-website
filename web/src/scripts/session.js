// (cr-8-T6) The idle warning (R55; WCAG 2.2.1; design F10 #idle). Optional and deferred: without
// it the session simply ends at the limit and the sign-in page says why (A3). It holds no
// sentence: the dialog is the page's <template data-idle>, which also gives the limit in seconds,
// the keep-alive path and the csrf value. Two minutes before the limit the dialog opens with
// focus on "I am continuing"; that, or Escape, POSTs the keep-alive and returns focus where it
// was. At the limit the page reloads, and the server shows the sign-in page with A3.
// (bugs cr-8-sit7-accessibility-2, -regression-1, -mobile-1; design-spec "Accessibility", WCAG
// 3.3.1) Every signed-in portal page loads this script, so it also moves focus to what the page
// marks with data-focus: a refused form's error summary, or the heading of a page that replaced
// the one before (the cancel question). Not when the reader has already moved into the page.
;(() => {
  const active = document.activeElement
  if (active && active !== document.body) return
  const target = document.querySelector(
    '[data-focus="summary"], [data-focus="problem"], [data-focus="heading"], [data-focus]',
  )
  if (!target) return
  if (
    !target.hasAttribute('tabindex') &&
    !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)
  )
    target.setAttribute('tabindex', '-1')
  target.focus()
})()
;(() => {
  const tpl = document.querySelector('template[data-idle]')
  if (!tpl) return
  const limit = Number(tpl.dataset.idle) * 1000
  let warn, end, dialog, back
  const arm = () => {
    clearTimeout(warn)
    clearTimeout(end)
    warn = setTimeout(show, Math.max(0, limit - 120000))
    end = setTimeout(() => location.reload(), limit)
  }
  const close = () => {
    if (!dialog) return
    dialog.close()
    dialog.remove()
    dialog = null
    if (back && back.isConnected) back.focus()
  }
  const keep = async () => {
    let res = null
    try {
      res = await fetch(tpl.dataset.keep, {
        method: 'POST',
        body: new URLSearchParams({ csrf: tpl.dataset.csrf }),
        credentials: 'same-origin',
      })
    } catch {
      // No connection: the dialog stays, so "continue" can be pressed again.
      return
    }
    if (!res.ok) return void location.reload()
    close()
    arm()
  }
  const show = () => {
    back = document.activeElement
    dialog = tpl.content.firstElementChild.cloneNode(true)
    const stay = dialog.querySelector('[data-stay]')
    stay.addEventListener('click', keep)
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      keep()
    })
    document.body.append(dialog)
    dialog.showModal()
    stay.focus()
  }
  arm()
})()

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
// (cr-9-T4, DS-64, bug cr-8-sit11-mobile-5) The admin's archive and delete ask once more in a
// modal dialog: the question's form moves into it and back. "Keep it" or Escape closes it, with
// focus back on the button. A refused one opens again at once. Without script the button opens
// the same question in place.
// (cr-11-T37, BA-113) The profile menu: Escape closes it and returns focus to the pill; it also
// closes when the focus moves on to the page, or at a click outside. (cr-11-T39) So does the
// menu of a visit's other actions. (bug cr-11-T37-regression-1) Not while a dialog is open: the idle
// warning gives focus back to the row of the menu it came from.
;(() => {
  // (cr-11-T39) From the document, so that a visit's menu works after forms.js puts a new list in.
  const close = (e) =>
    document.querySelectorAll('details[data-menu][open]').forEach((d) => {
      if (document.querySelector('dialog[open]') || (e.key !== 'Escape' && d.contains(e.target)))
        return
      d.open = false
      if (e.key === 'Escape') d.querySelector('summary').focus()
    })
  for (const n of ['click', 'focusin', 'keydown']) document.addEventListener(n, close)
})()
;(() => {
  document.querySelectorAll('details[data-ask]').forEach((d) => {
    const sum = d.querySelector('summary')
    const form = d.querySelector('form')
    const keep = form.querySelector('[data-ask-close]')
    const dialog = document.createElement('dialog')
    dialog.className = 'dialog'
    dialog.setAttribute('role', 'alertdialog')
    dialog.setAttribute('aria-labelledby', form.getAttribute('aria-labelledby'))
    keep.hidden = false
    keep.addEventListener('click', () => dialog.close())
    dialog.addEventListener('close', () => {
      d.append(form)
      dialog.remove()
      sum.focus()
    })
    const open = () => {
      d.open = false
      dialog.append(form)
      document.body.append(dialog)
      dialog.showModal()
      form.querySelector('.errsum, textarea').focus()
    }
    sum.addEventListener('click', (e) => {
      e.preventDefault()
      open()
    })
    if (d.open) open()
  })
})()
// (cr-9-T4, DS-88) A field the page names (the first choice of a group in error) comes first.
// (bug cr-8-audience-1-p1-2) The day list's "Record payment" lands on the summary of the visit's
// payment disclosure, #pay-{booking}: it opens, with focus there.
;(() => {
  const active = document.activeElement
  if (active && active !== document.body) return
  const $ = (sel) => document.querySelector(sel)
  const pay = /^#pay-\d+$/.test(location.hash) && $(`summary${location.hash}`)
  if (pay && !$('[data-focus]')) {
    pay.parentElement.open = true
    return void pay.focus()
  }
  // (bug cr-8-accessibility-p2-1) a send that kept the page lands on its notice, #done
  const target =
    (location.hash === '#done' && $('#done')) ||
    $('[data-focus="field"]') ||
    $('[data-focus="summary"], [data-focus="problem"], [data-focus="heading"], [data-focus]')
  if (!target) return
  if (
    !target.hasAttribute('tabindex') &&
    !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)
  )
    target.setAttribute('tabindex', '-1')
  target.focus()
})()
// (bug cr-11-sit6-functional-3-02; R25 (f), BA-164) A page kept whole by the browser holds no chosen
// time after Back: the buttons, and the selects for several people.
addEventListener('pageshow', (e) => {
  if (e.persisted)
    document.querySelectorAll('[name=slot]').forEach((el) => {
      el.checked = false
      el.selectedIndex = 0
    })
})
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

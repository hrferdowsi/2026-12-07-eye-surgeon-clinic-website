// The form script (W6; architecture section 3.4; openapi.yaml rules 11 and 12). Progressive
// enhancement only, deferred: every form posts and works without it. It holds no sentence; the
// notices are the page's <template data-notice> elements and the counter's data-count line.
;(() => {
  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]
  const WAIT = 15000
  // Keeps `anchor` where it is on screen while content above it is shown or hidden, so the
  // change shifts nothing the reader is looking at.
  const keep = (anchor, change) => {
    const top = anchor?.getBoundingClientRect().top
    change()
    if (anchor?.isConnected) scrollBy(0, anchor.getBoundingClientRect().top - top)
  }
  // What the keyboard does not reach by itself (a heading, a notice) can still take the focus. It is
  // brought into view here: WebKit leaves it above the window where a form was sent from its foot (R25;
  // bugs cr-11-sit11-accessibility-2-1, -2-2).
  const focus = (el) => {
    if (!el) return
    if (el.tabIndex < 0) el.tabIndex = -1
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'nearest' })
  }
  // Sets an attribute, or takes it away when there is no value.
  const mark = (el, name, value) =>
    value ? el.setAttribute(name, value) : el.removeAttribute(name)
  const drop = (sel, root) => $$(sel, root).forEach((n) => n.remove())
  // The page's notice of that name, in place of the one shown before; nothing when it has none.
  const note = (name, root) => {
    const t = $(`template[data-notice="${name}"]`)
    drop('[data-js-notice]', root)
    if (!t) return
    const el = t.content.firstElementChild.cloneNode(true)
    el.dataset.jsNotice = ''
    return el
  }
  const notice = (region, name) => {
    const el = note(name, region)
    if (!el) return
    const at = $('form', region) || region
    at.insertBefore(el, $(':scope > :not([type=hidden])', at))
    focus(el)
  }
  // A fetch that is given up after 15 s; `read` belongs to the 15 s too.
  const get = async (url, init, read = (res) => res) => {
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), WAIT)
    try {
      return await read(await fetch(url, { ...init, signal: stop.signal }))
    } finally {
      clearTimeout(timer)
    }
  }
  const post = (form, read) =>
    get(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) }, read)
  const parse = async (res) => new DOMParser().parseFromString(await res.text(), 'text/html')
  // A part of a fetched page, ready to stand in this one: without its scripts and styles.
  const part = (sel, doc) => {
    const el = $(sel, doc)
    if (!el) return
    drop('script, style', el)
    return document.importNode(el, true)
  }
  // The form is being sent: its button says so. Gives back what ends that.
  const busy = (form, button) => {
    const label = button?.textContent
    form.dataset.busy = '1'
    if (button) {
      button.textContent = button.dataset.sending || label
      mark(button, 'aria-disabled', 'true')
    }
    return () => {
      delete form.dataset.busy
      if (button) {
        button.textContent = label
        mark(button, 'aria-disabled')
      }
    }
  }

  // R25 b and e (states 05, 08), rule 11: send with fetch, swap the answer's region in, follow a
  // redirect by navigating; one request at a time.
  const send = async (form, region) => {
    if (form.dataset.busy) return
    const name = region.dataset.formRegion
    if (!navigator.onLine) return void notice(region, 'offline')
    const done = busy(form, $('button[type=submit][data-sending]', form))
    try {
      const doc = await post(form, (res) => {
        if (!res.redirected) return parse(res)
        // The browser opens that page itself: what fetch has of it is let go.
        res.body.cancel()
        location.assign(res.url)
      })
      if (!doc) return
      const next = part(`[data-form-region="${name}"]`, doc)
      done()
      if (!next) return void notice(region, 'failed')
      region.replaceWith(next)
      // DS-2, DS-22: a check result's footer gives the link and not the address (the ticket
      // does), so the footer follows the answer too.
      const foot = part('footer.foot', doc)
      const old = $('footer.foot')
      if (foot && old) old.replaceWith(foot)
      setup(next)
      document.dispatchEvent(new Event('clinic:swap'))
      focus($('[data-focus]', next))
    } catch {
      done()
      notice(
        region,
        navigator.onLine ? `uncertain-${name === 'booking' ? name : 'request'}` : 'offline',
      )
    }
  }

  // The booking form as two steps and one week at a time (design F4), with `hidden`, so what is
  // hidden leaves the tab and arrow-key order.
  const booking = (form) => {
    const time = $('#time', form)
    const details = $('#details', form)
    const weeks = $$('[data-week]', form)
    const chosen = () => $('[name=slot]:checked', form)
    const say = () => {
      const c = chosen()
      const out = $('[data-chosen-time]', form)
      if (c && out) out.textContent = (c.dataset.say || '') + out.dataset.chosenTime
    }
    // (cr-11-T120, BA-150) The list of weeks stands in the heading row of the week on screen.
    const far = $('.weeks', form)
    // (bug cr-9-accessibility-3; WCAG 2.1.1, DS-162) A group of radios has one Tab stop, the chosen
    // one, and in WebKit no other: chosen in a hidden week, it kept the keyboard from the times of
    // the week on screen. There it stands as a checkbox, outside the group and sent all the same.
    let aside
    const showWeek = (week, anchor) =>
      keep(anchor, () => {
        weeks.forEach((w) => (w.hidden = w !== week))
        if (aside) aside.type = 'radio'
        aside = chosen()
        if (aside && !week.contains(aside)) aside.type = 'checkbox'
        const head = week && $('.week-head', week)
        if (!far || !head) return
        if (far.parentNode !== head) head.append(far)
        $$('.weeks__wk', far).forEach((h, i) =>
          mark(h, 'aria-current', weeks[i] === week && 'true'),
        )
      })
    const goTo = (week) => {
      showWeek(week)
      // (cr-9-T8, bug cr-9-accessibility-2; WCAG 2.1.1) with no time chosen Chromium keeps the
      // last time that had focus as the group's Tab stop: one in the week now shown takes its
      // place before focus goes to the week's heading
      focus($('[name=slot]', week))
      focus($('h2', week))
    }
    // Step 2 shows the step indicator, the chosen time and the fields: the sign-in lines and
    // the next free time are step 1's (mockup booking.*.html#details; bug cr-8-sit8-mobile-3).
    // (cr-11, DS-105) So are whom to see and the panel under the times.
    const showStep = (n, anchor) =>
      keep(anchor, () => {
        time.hidden = n !== 1
        details.hidden = n !== 2
        $$('.known, .next-free, .who:not(fieldset), .or').forEach((el) => (el.hidden = n !== 1))
        $$('[data-step-label]').forEach((s) =>
          mark(s, 'aria-current', +s.dataset.stepLabel === n && 'step'),
        )
      })
    // Late script (architecture 3.4): when the reader has already chosen a time, typed or moved
    // into the form, the page stays the one long form until another step or week is asked for,
    // so nothing they see moves. A refused form opens on the step that needs work.
    const c = chosen()
    const typed =
      $('.optgroup[open]:not([data-kept])', details) ||
      $$('input, textarea', details).some(
        (i) => i.value !== i.defaultValue || i.checked !== i.defaultChecked,
      )
    // (bug cr-11-sit6-functional-3-02; BA-164, DS-107) So does one after Back, which site.js marks:
    // it was the browser that typed.
    const refused = $('.errsum, [data-focus], [data-back]', form)
    if (refused || !(c || typed || form.contains(document.activeElement))) {
      showWeek(c?.closest('[data-week]') || weeks[0])
      showStep(c && refused ? 2 : 1)
      say()
    }

    form.addEventListener('click', (e) => {
      const a = e.target.closest('a')
      if (!a) return
      if (a.dataset.pager) {
        e.preventDefault()
        goTo(weeks[weeks.indexOf(a.closest('[data-week]')) + (a.dataset.pager === 'next' ? 1 : -1)])
      } else if (far?.contains(a)) {
        e.preventDefault()
        far.open = false
        goTo(weeks.find((w) => `#${w.id}-h` === a.hash))
      } else if (a.hasAttribute('data-continue')) {
        e.preventDefault()
        if (!chosen()) return void notice(form, 'choose')
        drop('[data-js-notice]', form)
        say()
        showStep(2)
        focus($('#details-h', form))
      } else if (a.hasAttribute('data-change') || a.hash === '#time') {
        e.preventDefault()
        if (chosen()) showWeek(chosen().closest('[data-week]'))
        showStep(1)
        focus(chosen() || $('h2', time))
      }
    })
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !far?.open || !far.contains(e.target)) return
      far.open = false
      focus($('summary', far))
    })
    form.addEventListener('change', (e) => {
      if (e.target.name === 'slot') {
        if (aside) aside.checked = aside === e.target
        say()
      }
    })
    const next = $('[data-choose]:not([data-bound])')
    if (next) {
      next.dataset.bound = '1'
      next.addEventListener('click', (e) => {
        const f = $('form[data-form-region=booking]')
        const radio = f && $(`[value="${next.dataset.choose}"]`, f)
        if (!radio) return
        e.preventDefault()
        radio.checked = true
        radio.dispatchEvent(new Event('change', { bubbles: true }))
        f.dispatchEvent(new CustomEvent('choose'))
      })
    }
    form.addEventListener('choose', () => {
      showWeek(chosen().closest('[data-week]'))
      say()
      showStep(2)
      focus($('#details-h', form))
    })
  }

  // Fields shown only for one answer: the age for a child, the other country, the hours of a
  // closure. At start a field already on screen stays until the reader answers (late script).
  const toggles = (region) => {
    const syncs = []
    const toggle = (name, box, answer) => {
      const field = $(box, region)
      if (!field) return
      const sync = () => {
        const v = $(`[name=${name}]:checked`, region) || $(`select[name=${name}]`, region)
        const hide = v?.value !== answer
        if (field.hidden !== hide) keep(document.activeElement, () => (field.hidden = hide))
      }
      syncs.push(sync)
      const rect = field.getBoundingClientRect()
      if (
        rect.bottom < 0 ||
        rect.top > innerHeight ||
        field.closest('[hidden], details:not([open])')
      )
        sync()
      region.addEventListener('change', (e) => e.target.name === name && sync())
    }
    toggle('child', '[data-age]', 'yes')
    toggle('country', '[data-country-other]', 'other')
    toggle('span', '[data-hours]', 'hours')
    // (cr-8-T20) R92: the referrer's name for "another doctor or optometrist sent me"
    toggle('source', '[data-ref]', 'doctor')
    // The browser may put earlier answers back after this ran (Back to the page, Android
    // Chromium): show the fields for the answers it put back (bug cr-8-sit8-mobile-2).
    addEventListener('pageshow', () => {
      if (region.isConnected) syncs.forEach((sync) => sync())
    })
  }

  // Each region once: steps, conditional fields, counters, the empty token, the reason (R29).
  const setup = (region) => {
    // Only the booking form has times, and a refused one has none: then there are no steps.
    if ($('#time', region)) booking(region)
    toggles(region)
    $$('[data-counter]', region).forEach((t) => {
      const out = document.getElementById(t.dataset.counter)
      const count = () => {
        // The page's digits (R2, R41; cr-9-T8): Persian on Persian pages, else Latin.
        const n = [...t.value].length.toLocaleString(
          document.documentElement.lang === 'fa' ? 'fa-IR' : 'en',
          { useGrouping: false },
        )
        if (out?.dataset.count) out.textContent = out.dataset.count.replace('{n}', n)
      }
      count()
      t.addEventListener('input', count)
    })
    $$('[name=form_token]', region).forEach((t) => {
      if (t.value) return
      // 128 random bits, in the letters that rule 12 allows.
      const bits = crypto.getRandomValues(new Uint32Array(4))
      t.value = Array.from(bits, (n) => n.toString(36)).join('-')
    })
    const area = decodeURIComponent(location.hash.slice(1))
    if (/^[a-z0-9-]+$/.test(area))
      $$(`[name=reason][value="${area}"]`, region).forEach((r) => {
        if (!$('[name=reason]:checked', r.form)) r.checked = true
      })
    const forms = region.matches('form') ? [region] : $$('form', region)
    forms.forEach((f) => {
      if (f.dataset.bound) return
      f.dataset.bound = '1'
      f.addEventListener('submit', (e) => {
        e.preventDefault()
        send(f, f.closest('[data-form-region]'))
      })
    })
  }

  // Staff pages (W9; R32; D10). A row action form is sent with fetch: the redirect is the answer
  // and is followed; no answer in 15 s, or any other answer, shows the not-saved notice above
  // the list and leaves the row as it was. The cancel and delete questions, ordinary pages
  // without script, open in a native modal dialog: the browser keeps focus inside it and Escape
  // closes it; focus then returns to the link that opened it.
  const staff = (main) => {
    const show = (name) => {
      const el = note(name)
      if (!el) return
      main.prepend(el)
      if (name === 'staff-failed') focus(el)
    }
    const lock = (on) =>
      $$('[data-staff-action] button, a[data-dialog-link]').forEach((b) =>
        mark(b, 'aria-disabled', on),
      )
    const offline = () => {
      show('staff-offline')
      lock('true')
    }
    addEventListener('offline', offline)
    addEventListener('online', () => {
      drop('[data-js-notice]')
      lock()
    })
    if (!navigator.onLine) offline()

    const dialog = document.createElement('dialog')
    dialog.className = 'dialog'
    let opener
    dialog.addEventListener('close', () => {
      dialog.replaceChildren()
      dialog.remove()
      opener.focus()
    })

    const failed = () => {
      dialog.close()
      show(navigator.onLine ? 'staff-failed' : 'staff-offline')
    }

    // A question's answer (cancel, delete) leaves the page and may carry the one-shot notice
    // (W13), so the browser sends it natively: the page it lands on is the one GET that takes
    // the notice, as without script (bug cr-7-sit1-regression-1). No answer in 15 s stops the
    // navigation and shows the not-saved notice, as for the row actions.
    // The form is ready again after the stop (suggestion on #60), as act() leaves it.
    const leave = (form) => {
      const reset = busy(form, $('button[type=submit]', form))
      const timer = setTimeout(() => {
        stop()
        reset()
        failed()
      }, WAIT)
      addEventListener('pagehide', () => {
        clearTimeout(timer)
        reset()
      })
    }

    // Puts the answer's page in place of this one's main region: the answer fetch already
    // followed the redirect and holds the one-shot notice (bugs cr-8-sit5-accessibility-3,
    // -mobile-3), or it is the page with the problem sentence (409; bug cr-8-sit5-regression-2).
    // The place on the page is kept: focus goes back to the same row (or to the problem), and
    // the status notice is written into its live region after the swap so it is announced.
    // A row of a list, (bug cr-8-sit9-accessibility-5) an entry of a record section, or (bugs
    // cr-8-sit10-accessibility-1, -2) a table row or a form found again by its `data-row` name.
    const ROW = 'li.row, li.entry, [data-row]'
    // The controls a keyboard reaches: disclosures, form buttons and links, not those in a closed
    // disclosure or (cr-11-T72) in the drawing of a visit this width does not show.
    const reach = (li) =>
      $$('summary, button[type=submit], a[href]', li).filter((el) => el.checkVisibility?.() ?? true)
    const swap = (doc, url, row, sender) => {
      const fresh = part('[data-staff-main]', doc)
      if (!fresh) return
      const at = $$(ROW, main).indexOf(row)
      const id = row?.dataset.row
      const which = row?.matches('li.entry') ? reach(row).indexOf(sender) : -1
      const opened = row && $('.v--narrow[open]', row)
      const y = scrollY
      main.replaceChildren(...fresh.childNodes)
      if (url) history.replaceState(null, '', url)
      if (doc.title) document.title = doc.title
      prints()
      $$('form', main).forEach(toggles)
      scrollTo(scrollX, y)
      $$('[role=status]', main).forEach((n) => {
        const kids = [...n.childNodes]
        n.replaceChildren()
        setTimeout(() => n.replaceChildren(...kids), 50)
      })
      const problem = $('[role=alert], [data-focus="summary"], [data-focus="problem"]', main)
      if (problem) {
        focus(problem)
        return true
      }
      // The row's next step (the first button it can reach), else its first control. An entry
      // keeps the place of the control that was used: "Show to the patient" becomes "Take off".
      const again = id ? $(`[data-row="${id}"]`, main) : $$(ROW, main)[at]
      // (cr-11-T72) The row the reader opened stays open.
      if (opened && again) $('.v--narrow', again).open = true
      const open = again ? reach(again) : []
      // A withdrawn entry has no controls left: the entry itself holds the place; a row no
      // longer listed leaves it to the status notice.
      const target =
        open[Math.min(which, open.length - 1)] ||
        open.find((el) => el.matches('button')) ||
        open[0] ||
        again ||
        $('[role=status]', main)
      if (target) {
        focus(target)
        // (bug cr-11-sit3-accessibility-2-2) The page stays where it was, unless that leaves the
        // focused control outside the window. (bug cr-11-sit9-accessibility-4) Once the notice is
        // back in its line, for it pushes the page down, and WebKit does not make up for that.
        setTimeout(() => target.scrollIntoView({ block: 'nearest' }), 50)
      }
      return true
    }

    // This page's address, or the dated address of the day it shows: "Today" (/staff/day/) is
    // answered with a redirect to /staff/day/{today}/, the same list (bugs
    // cr-8-sit5-accessibility-3, -mobile-3).
    const samePage = (path) => path === location.pathname || $(`[data-page-path="${path}"]`, main)
    // A row action stays on the list: fetch, and show the answer in place. A redirect to
    // another page (the link page of an unlinked booking) is followed.
    const act = async (form) => {
      const sender = $('button[type=submit]', form)
      const reset = busy(form, sender)
      const row = form.closest(ROW)
      try {
        const res = await post(form)
        if (res.ok && res.redirected && !samePage(new URL(res.url).pathname))
          return void location.assign(res.url)
        // A 409 says its problem; (bug cr-8-sit10-accessibility-2) a 422 is the page with the
        // form open, its summary and what was typed.
        if (res.ok || /^4(09|22)$/.test(res.status)) {
          if (swap(await parse(res), res.redirected && res.url, row, sender)) return
        }
      } catch {
        // No answer in time, or no connection: the same notice.
      }
      reset()
      failed()
    }

    const open = async (a) => {
      try {
        const res = await get(a.href)
        const ask = res.ok && part('[data-dialog]', await parse(res))
        if (!ask) throw 0
        dialog.setAttribute('role', 'alertdialog')
        dialog.setAttribute('aria-labelledby', ask.getAttribute('aria-labelledby') || '')
        dialog.replaceChildren(...ask.childNodes)
        opener = a
        document.body.append(dialog)
        dialog.showModal()
        // A question with choices opens on its first choice (the chosen radio, as Tab would
        // reach it); one without opens on the safe answer (bug cr-8-sit1-accessibility-1).
        const first = $('input:not([type=hidden])', dialog)
        const choice = first?.type === 'radio' && $('input[type=radio]:checked', dialog)
        ;(choice || first || $('[data-dialog-close]', dialog))?.focus()
      } catch {
        location.assign(a.href)
      }
    }

    document.addEventListener('click', (e) => {
      if (e.target.closest('dialog [data-dialog-close]')) {
        e.preventDefault()
        return void dialog.close()
      }
      const a = e.target.closest('a[data-dialog-link]')
      if (!a) return
      e.preventDefault()
      if (!a.hasAttribute('aria-disabled')) open(a)
    })
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-staff-action]')
      if (!form) return
      if (form.dataset.busy || !navigator.onLine) return void e.preventDefault()
      if (form.closest('.dialog')) return void leave(form)
      e.preventDefault()
      act(form)
    })
    // Back from the next page (back-forward cache): the question is closed, not still sending.
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return
      dialog.close()
      // (bug cr-11-sit6-functional-3-02; BA-164) And no time is chosen.
      $$('[name=slot]').forEach((el) => (el.checked = false))
    })
    $$('form', main).forEach(toggles)
    // (DS-204, cr-11-sit7-mobile-3) A record's sections on a phone: the row moves sideways, so that
    // the open one is in it with a part of its neighbour (portal.css). The page stays.
    const y = scrollY
    const tab = $('.tabs--rec [aria-current]')
    if (tab) {
      tab.scrollIntoView({ block: 'nearest' })
      // (bug cr-11-sit11-mobile-1) The site's font, when it comes after this, changes the widths of the
      // names: the row alone moves, and the open one stays where it was. Not once something has the focus:
      // a scroll here stops WebKit's own to a refused form's message, and left it off the screen.
      const left = () => tab.getBoundingClientRect().left
      const x = left()
      document.fonts.ready.then(() => $(':focus') || tab.parentElement.scrollBy(left() - x, 0))
    }
    // A refused staff form (phone booking, convert, correct, closures) comes back as a new page:
    // focus moves to its error summary, as on the public forms (design-spec "Accessibility";
    // bug cr-8-sit1-accessibility-2). Not when the reader has already moved into the page.
    // (cr-8-T15a, DS-62) The similar-patient page puts focus on its heading.
    // What the page itself has given the focus (autofocus) comes into view last: the row's scroll above
    // stops the browser's own, and left a refused form's summary off the screen.
    scrollTo(scrollX, y)
    const at = document.activeElement
    focus(at === document.body ? $('[data-focus=summary], [data-focus=heading]', main) : at)
  }

  // (cr-11-T124; R22b, DS-175) What offers to print, only where the browser can: the page's own, and
  // what a swap brings.
  const prints = () => $$('[data-print]').forEach((b) => (b.hidden = !window.print))
  prints()
  document.addEventListener('click', (e) => e.target.closest('button[data-print]') && print())

  const main = $('[data-staff-main]')
  if (main) staff(main)
  else $$('[data-form-region]').forEach(setup)
})()

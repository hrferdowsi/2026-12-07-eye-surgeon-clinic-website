// The form script (W6; architecture section 3.4; openapi.yaml rules 11 and 12). Progressive
// enhancement only, deferred: every form posts and works without it. It holds no sentence; the
// notices are the page's <template data-notice> elements and the counter's data-count line.
;(() => {
  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]
  const WAIT = 15000
  // The page's digits (R2, R41): Persian on Persian pages, Latin on English, Arabic and Tajik ones.
  // (cr-9-T8) only Persian pages take Persian digits: every other language is 'en'
  const num = new Intl.NumberFormat(document.documentElement.lang === 'fa' ? 'fa-IR' : 'en', {
    useGrouping: false,
  })

  // Keeps `anchor` where it is on screen while content above it is shown or hidden, so the
  // change shifts nothing the reader is looking at.
  const keep = (anchor, change) => {
    const before = anchor ? anchor.getBoundingClientRect().top : 0
    change()
    if (anchor && anchor.isConnected) scrollBy(0, anchor.getBoundingClientRect().top - before)
  }
  const focus = (el) => {
    if (!el) return
    if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName))
      el.tabIndex = -1
    el.focus()
  }
  const notice = (region, name) => {
    const t = $(`template[data-notice="${name}"]`)
    $$('[data-js-notice]', region).forEach((n) => n.remove())
    if (!t) return null
    const el = t.content.firstElementChild.cloneNode(true)
    el.setAttribute('data-js-notice', '')
    const at = region.tagName === 'FORM' ? region : $('form', region) || region
    at.insertBefore(el, $(':scope > :not(input[type=hidden])', at))
    focus(el)
    return el
  }

  // R25 b and e (states 05, 08), rule 11: send with fetch, swap the answer's region in, follow a
  // redirect by navigating; one request at a time.
  const send = async (form, region) => {
    if (form.dataset.busy) return
    const kind = region.dataset.formRegion === 'booking' ? 'booking' : 'request'
    if (!navigator.onLine) return void notice(region, 'offline')
    const button = $('button[type=submit][data-sending]', form)
    const label = button && button.textContent
    form.dataset.busy = '1'
    if (button) {
      button.textContent = button.dataset.sending
      button.setAttribute('aria-disabled', 'true')
    }
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), WAIT)
    const done = () => {
      clearTimeout(timer)
      delete form.dataset.busy
      if (button && button.isConnected) {
        button.textContent = label
        button.removeAttribute('aria-disabled')
      }
    }
    let res
    try {
      res = await fetch(form.action, {
        method: 'POST',
        body: new URLSearchParams(new FormData(form)),
        signal: stop.signal,
        credentials: 'same-origin',
      })
      if (res.redirected) return void location.assign(res.url)
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
      const fresh = $(`[data-form-region="${region.dataset.formRegion}"]`, doc)
      done()
      if (!fresh) return void notice(region, 'failed')
      $$('script, style', fresh).forEach((n) => n.remove())
      const next = document.importNode(fresh, true)
      region.replaceWith(next)
      // DS-2, DS-22: a check result's footer gives the link and not the address (the ticket
      // does), so the footer follows the answer too.
      const foot = $('footer.foot', doc)
      const old = $('footer.foot')
      if (foot && old) old.replaceWith(document.importNode(foot, true))
      setup(next)
      document.dispatchEvent(new Event('clinic:swap'))
      focus(
        $(
          '[data-focus="summary"], [data-focus="taken"], [data-focus="problem"], [data-focus]',
          next,
        ),
      )
    } catch {
      done()
      notice(region, navigator.onLine ? `uncertain-${kind}` : 'offline')
    }
  }

  // The booking form as two steps and one week at a time (design F4), with `hidden`, so what is
  // hidden leaves the tab and arrow-key order.
  const booking = (form) => {
    const time = $('#time', form)
    const details = $('#details', form)
    const weeks = $$('[data-week]', form)
    const steps = $$('[data-step-label]')
    const chosen = () => $('input[name=slot]:checked', form)
    const say = () => {
      const c = chosen()
      const out = $('[data-chosen-time]', form)
      if (c && out) out.textContent = c.dataset.say || ''
    }
    const showWeek = (week, anchor) =>
      keep(anchor, () => weeks.forEach((w) => (w.hidden = w !== week)))
    // Step 2 shows the step indicator, the chosen time and the fields: the sign-in lines and
    // the next free time are step 1's (mockup booking.*.html#details; bug cr-8-sit8-mobile-3).
    const firstOnly = $$('.known, .next-free')
    const showStep = (n, anchor) =>
      keep(anchor, () => {
        time.hidden = n !== 1
        details.hidden = n !== 2
        firstOnly.forEach((el) => (el.hidden = n !== 1))
        steps.forEach((s) =>
          s.dataset.stepLabel === String(n)
            ? s.setAttribute('aria-current', 'step')
            : s.removeAttribute('aria-current'),
        )
      })
    // Late script (architecture 3.4): when the reader has already chosen a time, typed or moved
    // into the form, the page stays the one long form until another step or week is asked for,
    // so nothing they see moves. A refused form opens on the step that needs work.
    const c = chosen()
    const typed = $$('input[type=text], input[type=tel], textarea', details).some(
      (i) => i.value !== i.defaultValue,
    )
    const refused = $('.errsum, [data-focus]', form)
    if (refused || !(c || typed || form.contains(document.activeElement))) {
      showWeek((c && c.closest('[data-week]')) || weeks[0])
      showStep(c && refused ? 2 : 1)
      say()
    }
    $$('[data-week] h2', form).forEach((h) => (h.tabIndex = -1))
    carry(form)

    form.addEventListener('click', (e) => {
      const a = e.target.closest('a')
      if (!a) return
      if (a.dataset.pager) {
        e.preventDefault()
        const week =
          weeks[weeks.indexOf(a.closest('[data-week]')) + (a.dataset.pager === 'next' ? 1 : -1)]
        showWeek(week)
        // (cr-9-T8, bug cr-9-accessibility-2; WCAG 2.1.1) with no time chosen Chromium keeps the
        // last time that had focus as the group's Tab stop: one in the week now shown takes its
        // place before focus goes to the week's heading
        focus($('[name=slot]', week))
        focus($('h2', week))
      } else if (a.hasAttribute('data-continue')) {
        e.preventDefault()
        if (!chosen()) return void notice(form, 'choose')
        $$('[data-js-notice]', form).forEach((n) => n.remove())
        say()
        showStep(2)
        focus($('#details-h', form))
      } else if (a.hasAttribute('data-change') || a.hash === '#time') {
        e.preventDefault()
        showStep(1)
        focus(chosen() || $('h2', time))
      }
    })
    form.addEventListener('change', (e) => {
      if (e.target.name === 'slot') say()
    })
    const next = $('[data-choose]')
    if (next && !next.dataset.bound) {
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

  // (DS-71 "what was typed stays"; bug cr-8-sit8-mobile-1) State 17's "Choose a time with the
  // optometrist" takes the name, mobile and patient number to /booking/routine/ for this tab
  // only; they are put back there into empty fields and dropped from storage at once. Without
  // script the link is a plain link.
  const CARRY = 'booking-carry'
  const CARRIED = ['first', 'last', 'tel_country', 'tel_cc', 'tel', 'patient_no']
  const store = () => {
    try {
      return sessionStorage
    } catch {
      return null
    }
  }
  const carry = (form) => {
    const s = store()
    if (!s) return
    const link = $('a[data-carry]', form)
    if (link)
      link.addEventListener('click', () => {
        const kept = {}
        CARRIED.forEach((n) => {
          const i = $(`[name=${n}]`, form)
          if (i && i.value !== '') kept[n] = i.value
        })
        try {
          s.setItem(CARRY, JSON.stringify(kept))
        } catch {
          // Storage full or refused: the link still opens the page.
        }
      })
    const cal = $('input[name=calendar]', form)
    if (!cal || cal.value !== 'routine') return
    let kept = null
    try {
      kept = JSON.parse(s.getItem(CARRY) || 'null')
      s.removeItem(CARRY)
    } catch {
      return
    }
    if (!kept || typeof kept !== 'object') return
    CARRIED.forEach((n) => {
      const i = $(`[name=${n}]`, form)
      if (i && (i.value === '' || /^tel_/.test(n)) && typeof kept[n] === 'string')
        i.value = kept[n].slice(0, 200)
    })
  }

  // Fields shown only for one answer: the age for a child, the other country, the hours of a
  // closure. At start a field already on screen stays until the reader answers (late script).
  const toggles = (region) => {
    const syncs = []
    const toggle = (name, box, show) => {
      const field = $(box, region)
      if (!field) return
      const sync = () => {
        const v = $(`[name=${name}]:checked`, region) || $(`select[name=${name}]`, region)
        const visible = show(v ? v.value : '')
        if (field.hidden === visible) keep(document.activeElement, () => (field.hidden = !visible))
      }
      syncs.push(sync)
      const rect = field.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > innerHeight || field.closest('[hidden]')) sync()
      region.addEventListener('change', (e) => e.target.name === name && sync())
    }
    toggle('child', '[data-age]', (v) => v === 'yes')
    toggle('country', '[data-country-other]', (v) => v === 'other')
    toggle('span', '[data-hours]', (v) => v === 'hours')
    // (cr-8-T20) R92: the referrer's name for "another doctor or optometrist sent me"; state 17:
    // on the main booking page the routine reason puts the optometrist's notice in place of the
    // button (DS-71); what was typed stays.
    toggle('source', '[data-ref]', (v) => v === 'doctor')
    toggle('reason', '[data-routine]', (v) => v === 'routine')
    toggle('reason', '[data-submit]', (v) => v !== 'routine')
    // The browser may put earlier answers back after this ran (Back to the page, Android
    // Chromium): show the fields for the answers it put back (bug cr-8-sit8-mobile-2).
    if (syncs.length > 0)
      addEventListener('pageshow', () => {
        if (region.isConnected) syncs.forEach((sync) => sync())
      })
  }

  // Each region once: steps, conditional fields, counters, the empty token, the reason (R29).
  const setup = (region) => {
    const form = region.tagName === 'FORM' ? region : null
    if (form && region.dataset.formRegion === 'booking') booking(form)
    toggles(region)
    $$('textarea[data-counter]', region).forEach((t) => {
      const out = document.getElementById(t.dataset.counter)
      const count = () => {
        if (out && out.dataset.count)
          out.textContent = out.dataset.count.replace('{n}', num.format([...t.value].length))
      }
      count()
      t.addEventListener('input', count)
    })
    $$('input[name=form_token]', region).forEach((t) => {
      if (t.value !== '') return
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      t.value = btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
    })
    const area = decodeURIComponent(location.hash.slice(1))
    if (/^[a-z0-9-]+$/.test(area))
      $$(`input[name=reason][value="${area}"]`, region).forEach((r) => {
        if (!$('input[name=reason]:checked', r.form)) r.checked = true
      })
    const forms = form ? [form] : $$('form', region)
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
    const clear = () => $$('[data-js-notice]').forEach((n) => n.remove())
    const show = (name) => {
      clear()
      const t = $(`template[data-notice="${name}"]`)
      if (!t) return
      const el = t.content.firstElementChild.cloneNode(true)
      el.setAttribute('data-js-notice', '')
      main.prepend(el)
      if (name === 'staff-failed') focus(el)
    }
    const controls = () => $$('[data-staff-action] button, a[data-dialog-link]')
    const lock = (on) =>
      controls().forEach((b) =>
        on ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled'),
      )
    const offline = () => {
      show('staff-offline')
      lock(true)
    }
    addEventListener('offline', offline)
    addEventListener('online', () => {
      clear()
      lock(false)
    })
    if (!navigator.onLine) offline()

    const dialog = document.createElement('dialog')
    dialog.className = 'dialog'
    let opener = null
    dialog.addEventListener('close', () => {
      dialog.replaceChildren()
      dialog.remove()
      if (opener && opener.isConnected) opener.focus()
      opener = null
    })

    const get = async (url, init) => {
      const stop = new AbortController()
      const timer = setTimeout(() => stop.abort(), WAIT)
      try {
        return await fetch(url, { ...init, signal: stop.signal, credentials: 'same-origin' })
      } finally {
        clearTimeout(timer)
      }
    }

    const busy = (form) => {
      const button = $('button[type=submit]', form)
      const label = button && button.textContent
      form.dataset.busy = '1'
      if (button) {
        if (button.dataset.sending) button.textContent = button.dataset.sending
        button.setAttribute('aria-disabled', 'true')
      }
      return () => {
        delete form.dataset.busy
        if (button) {
          button.textContent = label
          button.removeAttribute('aria-disabled')
        }
      }
    }
    const failed = () => {
      if (dialog.open) dialog.close()
      show(navigator.onLine ? 'staff-failed' : 'staff-offline')
    }

    // A question's answer (cancel, delete) leaves the page and may carry the one-shot notice
    // (W13), so the browser sends it natively: the page it lands on is the one GET that takes
    // the notice, as without script (bug cr-7-sit1-regression-1). No answer in 15 s stops the
    // navigation and shows the not-saved notice, as for the row actions.
    // The form is ready again after the stop (suggestion on #60), as act() leaves it.
    const leave = (form) => {
      const reset = busy(form)
      const timer = setTimeout(() => {
        stop()
        reset()
        failed()
      }, WAIT)
      addEventListener('pagehide', () => clearTimeout(timer), { once: true })
    }

    // Puts the answer's page in place of this one's main region: the answer fetch already
    // followed the redirect and holds the one-shot notice (bugs cr-8-sit5-accessibility-3,
    // -mobile-3), or it is the page with the problem sentence (409; bug cr-8-sit5-regression-2).
    // The place on the page is kept: focus goes back to the same row (or to the problem), and
    // the status notice is written into its live region after the swap so it is announced.
    // A row of a list, (bug cr-8-sit9-accessibility-5) an entry of a record section, or (bugs
    // cr-8-sit10-accessibility-1, -2) a table row or a form found again by its `data-row` name.
    const ROW = 'li.row, li.entry, [data-row]'
    // An entry's controls a keyboard reaches: its edit disclosure, form buttons and links.
    const reach = (li) =>
      $$('summary, button[type=submit], a[href]', li).filter(
        (el) => el.tagName === 'SUMMARY' || !el.closest('details:not([open])'),
      )
    const swap = (doc, url, row, sender) => {
      const fresh = $('[data-staff-main]', doc)
      if (!fresh) return false
      $$('script, style', fresh).forEach((n) => n.remove())
      const at = row ? $$(ROW, main).indexOf(row) : -1
      const id = row && row.dataset.row
      const which = row && sender && row.matches('li.entry') ? reach(row).indexOf(sender) : -1
      const y = scrollY
      main.replaceChildren(...document.importNode(fresh, true).childNodes)
      if (url && url !== location.href) history.replaceState(null, '', url)
      if (doc.title) document.title = doc.title
      $$('[data-print]', main).forEach((b) => {
        b.hidden = false
      })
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
      const again = id ? $(`[data-row="${id}"]`, main) : at >= 0 ? $$(ROW, main)[at] : null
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
        if (!open.includes(target)) target.tabIndex = -1
        target.focus({ preventScroll: true })
      }
      return true
    }

    // This page's address, or the dated address of the day it shows: "Today" (/staff/day/) is
    // answered with a redirect to /staff/day/{today}/, the same list (bugs
    // cr-8-sit5-accessibility-3, -mobile-3).
    const samePage = (path) =>
      path === location.pathname ||
      $$('[data-page-path]', main).some((el) => el.dataset.pagePath === path)
    // A row action stays on the list: fetch, and show the answer in place. A redirect to
    // another page (the link page of an unlinked booking) is followed.
    const act = async (form) => {
      const reset = busy(form)
      const row = form.closest(ROW)
      const sender = $('button[type=submit]', form)
      try {
        const res = await get(form.action, {
          method: 'POST',
          body: new URLSearchParams(new FormData(form)),
        })
        if (res.ok && res.redirected && !samePage(new URL(res.url).pathname))
          return void location.assign(res.url)
        // A 409 says its problem; (bug cr-8-sit10-accessibility-2) a 422 is the page with the
        // form open, its summary and what was typed.
        if (res.ok || /^4(09|22)$/.test(res.status)) {
          const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
          if (swap(doc, res.redirected ? res.url : null, row, sender)) return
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
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
        const part = res.ok && $('[data-dialog]', doc)
        if (!part) throw new Error('no question')
        $$('script, style', part).forEach((n) => n.remove())
        dialog.replaceChildren(...document.importNode(part, true).childNodes)
        dialog.setAttribute('role', 'alertdialog')
        dialog.setAttribute('aria-labelledby', part.getAttribute('aria-labelledby') || '')
        opener = a
        document.body.append(dialog)
        dialog.showModal()
        // A question with choices opens on its first choice (the chosen radio, as Tab would
        // reach it); one without opens on the safe answer (bug cr-8-sit1-accessibility-1).
        const first = $('input:not([type=hidden])', dialog)
        const choice =
          first && first.type === 'radio' ? $('input[type=radio]:checked', dialog) : null
        const target = choice || first || $('[data-dialog-close]', dialog)
        if (target) target.focus()
      } catch {
        location.assign(a.href)
      }
    }

    document.addEventListener('click', (e) => {
      const close = e.target.closest('dialog [data-dialog-close]')
      if (close) {
        e.preventDefault()
        return void dialog.close()
      }
      const a = e.target.closest('a[data-dialog-link]')
      if (!a) return
      e.preventDefault()
      if (!a.hasAttribute('aria-disabled')) open(a)
    })
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('form[data-staff-action]')
      if (!form) return
      if (form.dataset.busy || !navigator.onLine) return void e.preventDefault()
      if (form.closest('dialog')) return void leave(form)
      e.preventDefault()
      act(form)
    })
    // Back from the next page (back-forward cache): the question is closed, not still sending.
    addEventListener('pageshow', (e) => {
      if (e.persisted && dialog.open) dialog.close()
    })
    $$('[data-print]').forEach((b) => {
      b.hidden = false
      b.addEventListener('click', () => print())
    })
    $$('form', main).forEach(toggles)
    // A refused staff form (phone booking, convert, correct, closures) comes back as a new page:
    // focus moves to its error summary, as on the public forms (design-spec "Accessibility";
    // bug cr-8-sit1-accessibility-2). Not when the reader has already moved into the page.
    // (cr-8-T15a, DS-62) The similar-patient page puts focus on its heading.
    const summary = $('[data-focus="summary"], [data-focus="heading"]', main)
    if (summary && (document.activeElement === document.body || !document.activeElement))
      focus(summary)
  }

  const main = $('[data-staff-main]')
  if (main) staff(main)
  else $$('[data-form-region]').forEach(setup)
})()

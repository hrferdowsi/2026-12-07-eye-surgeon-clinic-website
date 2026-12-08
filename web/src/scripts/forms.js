// The form script (W6; architecture section 3.4; openapi.yaml rules 11 and 12). Progressive
// enhancement only, deferred: every form posts and works without it. It holds no sentence; the
// notices are the page's <template data-notice> elements and the counter's data-count line.
;(() => {
  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]
  const WAIT = 15000
  const fa = document.documentElement.lang === 'fa'
  const num = new Intl.NumberFormat(fa ? 'fa-IR' : 'en', { useGrouping: false })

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
      el.setAttribute('tabindex', '-1')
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
      setup(next)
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
    const showStep = (n, anchor) =>
      keep(anchor, () => {
        time.hidden = n !== 1
        details.hidden = n !== 2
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
      (i) => i.value !== '',
    )
    const refused = $('.errsum, [data-focus]', form)
    if (refused || !(c || typed || form.contains(document.activeElement))) {
      showWeek((c && c.closest('[data-week]')) || weeks[0])
      showStep(c && refused ? 2 : 1)
      say()
    }
    $$('[data-week] h2', form).forEach((h) => h.setAttribute('tabindex', '-1'))

    form.addEventListener('click', (e) => {
      const a = e.target.closest('a')
      if (!a) return
      if (a.dataset.pager) {
        e.preventDefault()
        const week =
          weeks[weeks.indexOf(a.closest('[data-week]')) + (a.dataset.pager === 'next' ? 1 : -1)]
        showWeek(week)
        focus($('h2', week))
      } else if (a.hasAttribute('data-continue')) {
        e.preventDefault()
        if (!chosen()) return void notice(form, 'choose')
        $$('[data-js-notice]', form).forEach((n) => n.remove())
        say()
        showStep(2)
        focus($('#details-h', form))
      } else if (a.hasAttribute('data-change') || a.getAttribute('href') === '#time') {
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
        const radio = f && $(`input[name=slot][value="${next.dataset.choose}"]`, f)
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

  // Each region once: steps, conditional fields, counters, the empty token, the reason (R29).
  const setup = (region) => {
    const form = region.tagName === 'FORM' ? region : null
    if (form && region.dataset.formRegion === 'booking') booking(form)
    const toggle = (name, box, show) => {
      const field = $(box, region)
      if (!field) return
      const sync = () => {
        const v = $(`[name=${name}]:checked`, region) || $(`select[name=${name}]`, region)
        const visible = show(v ? v.value : '')
        if (field.hidden === visible) keep(document.activeElement, () => (field.hidden = !visible))
      }
      // At start a field already on screen stays until the reader answers (late script).
      const rect = field.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > innerHeight || field.closest('[hidden]')) sync()
      region.addEventListener('change', (e) => e.target.name === name && sync())
    }
    toggle('child', '[data-age]', (v) => v === 'yes')
    toggle('country', '[data-country-other]', (v) => v === 'other')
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

  $$('[data-form-region]').forEach(setup)
})()

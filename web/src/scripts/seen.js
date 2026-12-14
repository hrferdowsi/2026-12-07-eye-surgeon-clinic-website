// Home pages only, inlined first in the head, before the stylesheet (D1). The build replaces the
// marked flag below with first_language.persian_if_listed and hashes the result into the policy.
// (cr-4-T7, architecture 3.8) 1. On `/` only: the first language. A stored choice, else the
// browser's list; anything but Persian moves to that home page before paint, with `replace`, so
// Back does not bounce. Never for a crawler. 2. On the home page it moved to: the note (DS-33),
// by a class on <html>, once. 3. The hero entrance plays once per visit.
;(function () {
  var LISTED = /*persian_if_listed*/ true
  var CODES = ['fa', 'en', 'ar', 'tg']
  var root = document.documentElement
  var path = location.pathname
  // R1a with MK-23's flag: Persian when `fa` is anywhere (flag on), else the first of the four
  // by its language part; none of the four: English; no list at all: Persian.
  function pick(list) {
    var first = ''
    for (var i = 0; i < list.length; i++) {
      var code = String(list[i]).toLowerCase().split('-')[0]
      if (CODES.indexOf(code) < 0) continue
      if (code === 'fa' && LISTED) return 'fa'
      if (first === '') first = code
    }
    return first !== '' ? first : list.length > 0 ? 'en' : 'fa'
  }
  // The stored choice: {"code":"fa|en|ar|tg","until":<epoch ms>}; anything else is removed.
  function stored() {
    var raw = localStorage.getItem('lang')
    if (raw === null) return ''
    var v = null
    try {
      v = JSON.parse(raw)
    } catch (e) {
      v = null
    }
    if (v && CODES.indexOf(v.code) >= 0 && typeof v.until === 'number' && v.until > Date.now())
      return v.code
    localStorage.removeItem('lang')
    return ''
  }
  var chosen = ''
  try {
    chosen = stored()
  } catch (e) {
    // storage refused: the browser's list decides
  }
  var crawler = /bot|crawler|spider|googlebot|bingbot|yandexbot|applebot/i
  if (path === '/' && !crawler.test(navigator.userAgent)) {
    var lang = chosen || pick(navigator.languages || [])
    if (lang !== 'fa') {
      try {
        if (chosen) sessionStorage.removeItem('autoLang')
        else sessionStorage.setItem('autoLang', lang)
      } catch (e) {
        // no note then; the move still happens
      }
      location.replace('/' + lang + '/')
      return
    }
  }
  try {
    var auto = sessionStorage.getItem('autoLang')
    if (auto !== null && path === '/' + auto + '/') {
      sessionStorage.removeItem('autoLang')
      if (!chosen) root.classList.add('autolang')
    }
  } catch (e) {
    // storage refused: no note
  }
  try {
    if (sessionStorage.getItem('seen')) root.classList.add('seen')
    sessionStorage.setItem('seen', '1')
  } catch (e) {
    // storage refused: the entrance replays, nothing else changes
  }
})()

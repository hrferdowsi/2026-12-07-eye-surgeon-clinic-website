// Home pages only, inlined first in the head, before the stylesheet (D1); the build hashes it into
// the policy. It changes nothing but classes on <html>, before the first paint.
// 1. (cr-11-T118, architecture 3.11, D56) The note (DS-33): the server chooses the language of `/`,
// so there, on a page that is not Persian, the note says that another can be chosen, once on this
// device. The mark (privacy notice, "Tracking and cookies") says only that it was shown.
// 2. The hero entrance plays once per visit.
;(function () {
  var root = document.documentElement
  try {
    if (location.pathname === '/' && root.lang !== 'fa' && !localStorage.getItem('langNote')) {
      localStorage.setItem('langNote', '1')
      root.classList.add('autolang')
    }
  } catch {
    // storage refused: it could not be shown only once, so it is not shown
  }
  try {
    if (sessionStorage.getItem('seen')) root.classList.add('seen')
    sessionStorage.setItem('seen', '1')
  } catch {
    // storage refused: the entrance replays, nothing else changes
  }
})()

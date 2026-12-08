// Home pages only, inlined in the head before the stylesheet (D1): the hero entrance plays once per visit.
try {
  if (sessionStorage.getItem('seen')) document.documentElement.classList.add('seen')
  sessionStorage.setItem('seen', '1')
} catch {
  // storage refused: the entrance replays, nothing else changes
}

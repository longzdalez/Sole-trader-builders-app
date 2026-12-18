import { useEffect, useState } from 'react'
import { P } from './trades'

// Pick up where you left off: if the app is closed and reopened within 2 hours,
// it goes back to the same page (and roughly the same spot on it) instead of the home page.
const PLACE = P + 'last_place', KEEP_FOR = 2 * 60 * 60 * 1000
const skip = h => !h || h === '#/' || h.includes('?') || /^#\/(hmrc|check)\b/.test(h)
function savePlace() {
  try {
    if (skip(location.hash)) localStorage.removeItem(PLACE)
    else localStorage.setItem(PLACE, JSON.stringify({ h: location.hash, y: Math.round(window.scrollY), t: Date.now() }))
  } catch { }
}
let restoreY = 0
try {
  const s = JSON.parse(localStorage.getItem(PLACE) || 'null')
  if (s && (!location.hash || location.hash === '#/') && Date.now() - s.t < KEEP_FOR && !skip(s.h)) {
    history.replaceState(null, '', location.pathname + location.search + s.h)
    restoreY = s.y || 0
  }
} catch { }
window.addEventListener('hashchange', () => setTimeout(savePlace, 0))
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') savePlace() })
window.addEventListener('pagehide', savePlace)
// Called once the first page has drawn, to put the scroll back where it was
export function restoreScroll() {
  if (!restoreY) return
  const y = restoreY; restoreY = 0
  setTimeout(() => window.scrollTo(0, y), 350)
}
export const nav = path => { location.hash = '#' + path }
export const back = fallback => { if (history.length > 1) history.back(); else nav(fallback || '/') }
export function useRoute() {
  const get = () => (location.hash.replace(/^#/, '') || '/').split('?')[0]
  const [r, setR] = useState(get)
  useEffect(() => {
    const f = () => { setR(get()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return r.split('/').filter(Boolean)
}
export function RestoreScroll() { useEffect(() => { restoreScroll() }, []); return null }

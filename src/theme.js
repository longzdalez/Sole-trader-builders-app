import { P, TRADE_LIST, activeTrade } from './trades'
// Colour themes. The app was designed in greens with orange accents. To change the theme, every colour in the
// style sheets is moved round the colour wheel: the greens towards the chosen main colour and the oranges towards
// the chosen accent colour. Reds, ambers (urgency), blues, white and black are left alone.
// The chosen theme lives in localStorage (THEME_KEY) so it's there before anything draws.

export const THEME_KEY = P + 'theme'

// Built-in themes: main colour + accent colour
// Each trade's own colours first (see src/trades.js), then a few more
const EXTRA = [
  { k: 'blue', l: 'Blue & yellow', main: '#2b5f9e', accent: '#f5c33b' },
  { k: 'navy', l: 'Navy & gold', main: '#26365e', accent: '#d8a93a' },
  { k: 'teal', l: 'Teal & coral', main: '#1f7a80', accent: '#ff7a66' },
  { k: 'purple', l: 'Purple & pink', main: '#6a3fa0', accent: '#ff6fae' },
  { k: 'red', l: 'Red & charcoal', main: '#a8322d', accent: '#5a6270' },
  { k: 'grey', l: 'Charcoal & lime', main: '#3d4650', accent: '#9bd43a' },
]
export const THEMES = [...TRADE_LIST.map(t => t.theme), ...EXTRA.filter(x => !TRADE_LIST.some(t => t.theme.l === x.l))]
const BASE = { main: '#2f7a57', accent: '#ff9f55' }

// ---- colour maths ----
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export function hexToRgb(h) {
  h = h.replace('#', '')
  if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1]
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, l]
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360
  if (!s) return [l, l, l].map(v => Math.round(v * 255))
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p }
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(v => Math.round(v * 255))
}
const hsl = hex => { const [r, g, b] = hexToRgb(hex); return rgbToHsl(r, g, b) }
const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')

// How to move one colour for the current theme, or null to leave it
let plan = null
function makePlan(t) {
  if (!t || (t.main.toLowerCase() === BASE.main && t.accent.toLowerCase() === BASE.accent)) return null
  const [bmh, bms, bml] = hsl(BASE.main), [bah, bas, bal] = hsl(BASE.accent)
  const [mh, ms, ml] = hsl(t.main), [ah, as, al] = hsl(t.accent)
  return {
    main: { dh: mh - bmh, sf: Math.min(1.25, ms / bms), dl: ml - bml },
    accent: { dh: ah - bah, sf: as / bas, dl: al - bal },
  }
}
function moveRgb(r, g, b) {
  if (!plan) return null
  const [h, s, l] = rgbToHsl(r, g, b)
  if (s < 0.04 || l > 0.985 || l < 0.03) return null // white, black and true greys stay
  let p = null
  if (h >= 85 && h <= 185) p = plan.main // the greens (and the grey-greens used for muted text)
  else if (h >= 14 && h <= 34 && s > 0.35) p = plan.accent // the oranges (amber, 35°+, is urgency and stays)
  if (!p) return null
  // Lightness moves less for very light or very dark shades, so backgrounds stay pale and text stays dark
  const k = 1 - Math.abs(l - 0.5) * 1.6
  return hslToRgb(h + p.dh, clamp(s * p.sf), clamp(l + p.dl * clamp(k, 0, 1), 0.02, 0.985))
}
// Theme colour for a hex used straight in the code (logo, charts, PDFs)
export function tc(hex) {
  const [r, g, b] = hexToRgb(hex)
  const m = moveRgb(r, g, b)
  return m ? toHex(m) : hex
}
export const tcRgb = hex => hexToRgb(tc(hex)).slice(0, 3)

const COLOUR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\(\s*\d+[\s,]+\d+[\s,]+\d+\s*(?:[,/]\s*[\d.]+%?\s*)?\)/g
function moveText(v) {
  return v.replace(COLOUR, c => {
    let r, g, b, a
    if (c[0] === '#') [r, g, b, a] = hexToRgb(c)
    else { const n = c.match(/[\d.]+%?/g); [r, g, b] = n.slice(0, 3).map(Number); a = n[3] == null ? 1 : n[3].endsWith('%') ? parseFloat(n[3]) / 100 : +n[3] }
    const m = moveRgb(r, g, b)
    if (!m) return c
    return a < 1 ? `rgba(${m[0]}, ${m[1]}, ${m[2]}, ${+a.toFixed(3)})` : toHex(m)
  })
}

// Original colour values of every style rule, so a theme can be changed again (and back) later
const originals = new WeakMap()
function walk(rules) {
  for (const rule of rules) {
    if (rule.cssRules && !rule.style) { walk(rule.cssRules); continue }
    if (!rule.style) continue
    let orig = originals.get(rule)
    if (!orig) {
      orig = []
      for (let i = 0; i < rule.style.length; i++) {
        const prop = rule.style[i], val = rule.style.getPropertyValue(prop)
        if (COLOUR.test(val)) orig.push([prop, val, rule.style.getPropertyPriority(prop)])
        COLOUR.lastIndex = 0
      }
      originals.set(rule, orig)
    }
    for (const [prop, val, pri] of orig) rule.style.setProperty(prop, plan ? moveText(val) : val, pri)
    if (rule.cssRules) walk(rule.cssRules)
  }
}
function paintSheets() {
  for (const sh of document.styleSheets) {
    let rules
    try { rules = sh.cssRules } catch { continue }
    if (rules) walk(rules)
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', tc('#2f7a57'))
}

// Colours are kept for each trade: your own pick for that trade, or the trade's own colours.
// (THEME_KEY is the builders app's colours from before there were trades.)
const THEMES_KEY = P + 'themes'
const readMap = () => { try { return JSON.parse(localStorage.getItem(THEMES_KEY) || '{}') || {} } catch { return {} } }
export function getTheme() {
  const tr = activeTrade(), mine = readMap()[tr.id]
  if (mine?.main && mine?.accent) return mine
  if (tr.id === 'builder') { try { const t = JSON.parse(localStorage.getItem(THEME_KEY) || 'null'); if (t?.main && t?.accent) return t } catch { } }
  return tr.theme
}
// The app opens on General building in the original BP Builders colours (green, orange and white);
// every other trade switches to its own colours. This is the green & orange set, for the "Back to" button.
export const DEFAULT_THEME = { k: 'green', l: 'Green & orange', main: '#2f7a57', accent: '#ff9f55' }
let watching = false
export function applyTheme(t = getTheme()) {
  plan = makePlan(t)
  paintSheets()
  // Style sheets added later (while developing, or a page loading its own styles) get the theme too
  if (!watching && typeof MutationObserver !== 'undefined') {
    watching = true
    new MutationObserver(() => paintSheets()).observe(document.head, { childList: true })
    // Switching trade switches to that trade's colours
    window.addEventListener('tradechange', () => { applyTheme(); window.dispatchEvent(new Event('themechange')) })
  }
}
export function saveTheme(t) {
  try { const m = readMap(); m[activeTrade().id] = t; localStorage.setItem(THEMES_KEY, JSON.stringify(m)) } catch { }
  applyTheme(t)
  window.dispatchEvent(new Event('themechange'))
}

// A random pair that still looks decent: a strong-ish main colour and an accent from the other side of the wheel
export function randomTheme() {
  const h = Math.random() * 360, s = 0.35 + Math.random() * 0.35, l = 0.28 + Math.random() * 0.12
  const ah = h + 120 + Math.random() * 120, as = 0.7 + Math.random() * 0.3, al = 0.55 + Math.random() * 0.12
  return { k: 'custom', main: toHex(hslToRgb(h, s, l)), accent: toHex(hslToRgb(ah, as, al)) }
}

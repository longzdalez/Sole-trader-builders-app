// A faint pattern for the trade you're in behind the (theme-coloured) headers: circuit lines for electrics,
// bricks for brickwork, and so on. General building keeps its plain headers. Changes when you switch trade.
import { activeTrade } from './trades'

const S = 'stroke="white" stroke-opacity="0.16" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
const PATTERNS = {
  circuit: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><g ${S}><path d="M0 24h28l10 10h22l8-8h28M0 72h18l10-10h30l10 10h28M48 0v18M48 78v18"/><circle cx="28" cy="24" r="3"/><circle cx="68" cy="26" r="3"/><circle cx="18" cy="72" r="3"/><circle cx="68" cy="72" r="3"/><path d="M50 40l-6 9h6l-4 8 9-11h-6l4-6z"/></g></svg>`,
  pipes: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><g ${S}><path d="M0 20h40a12 12 0 0 1 12 12v32a12 12 0 0 0 12 12h32"/><path d="M36 14v12M58 70v12"/><path d="M80 30c0 6-5 9-5 13a5 5 0 0 0 10 0c0-4-5-7-5-13z"/></g></svg>`,
  tiles: `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="48"><g ${S}><path d="M0 12h80M0 36h80M20 0v12M60 0v12M0 12v24M40 12v24M20 36v12M60 36v12"/></g></svg>`,
  bricks: `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="48"><g ${S}><path d="M0 1h72M0 25h72M0 49h72M18 1v24M54 1v24M36 25v24M0 25v24"/></g></svg>`,
  trowel: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><g ${S}><path d="M14 40l20-14 22 0-6 14z"/><path d="M38 26l4-12"/><path d="M58 70c10-6 20-6 30 0M52 84c12-6 24-6 36 0"/></g></svg>`,
  grain: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><g ${S}><path d="M0 12c30-8 60 8 120 0M0 30c40 10 70-10 120 0M0 48c30-6 70 8 120-2"/><ellipse cx="70" cy="30" rx="8" ry="4"/></g></svg>`,
  roller: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><g ${S}><rect x="14" y="16" width="34" height="12" rx="4"/><path d="M48 22h6v14H31v14"/><path d="M60 64c8 10 24 10 32 0M56 80c10 8 26 8 36 0"/></g></svg>`,
  grid: `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><g ${S}><rect x="3" y="3" width="42" height="42" rx="2"/><path d="M24 3v42M3 24h42"/></g></svg>`,
  strata: `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="72"><g ${S}><path d="M0 14c20-6 40 6 60 0s40-6 60 0M0 38c24 6 48-6 72 0s32 4 48 0M0 62c18-4 42 4 62-2s38 2 58 0"/><circle cx="30" cy="26" r="2.5"/><circle cx="88" cy="50" r="3"/><circle cx="52" cy="50" r="1.8"/></g></svg>`,
  leaves: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><g ${S}><path d="M20 60c0-22 16-34 34-34 0 22-14 34-34 34zM20 60l22-22"/><path d="M62 86c0-12 9-20 20-20 0 12-8 20-20 20z"/></g></svg>`,
}

let el = null
export function applyTradeLook() {
  if (!el) {
    el = document.createElement('style')
    el.id = 'trade-look'
    document.head.appendChild(el)
    window.addEventListener('tradechange', applyTradeLook)
  }
  const svg = PATTERNS[activeTrade().pattern]
  if (activeTrade().id === 'builder' || !svg) { el.textContent = ''; return }
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  el.textContent = `.home-hero > .hero-pattern { position: absolute; inset: 0; z-index: 0; background: ${url} repeat; background-size: auto; pointer-events: none; }
.topbar::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: ${url} repeat; pointer-events: none; }
.topbar > * { position: relative; z-index: 1; }`
}

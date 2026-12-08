import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { makeIcons } from './src/build/make-icons.js'
import { TRADES } from './src/trades.js'

// One app engine, built once per trade: VITE_TRADE=electrician npx vite build --outDir dist/electrician
// (no VITE_TRADE = the builders app, at the site's root). See scripts/build-all.sh.
const trade = TRADES[process.env.VITE_TRADE || 'builder'] || TRADES.builder
const iconOpts = { glyph: trade.glyph, main: trade.theme.main, accent: trade.theme.accent }

// Home-screen icons, manifest, service worker and privacy page made for this trade
// The newest entry in public/whatsnew.json is this release. The app compares it with the live file to spot an update.
const RELEASE = (() => { try { return JSON.parse(readFileSync('public/whatsnew.json', 'utf8'))[0].id } catch { return '0' } })()
const tradeFiles = {
  name: 'trade-files',
  buildStart() { if (trade === TRADES.builder) makeIcons('public/icons') },
  transformIndexHtml: html => html.replace('<title>Builders</title>', `<title>${trade.appName}</title>`).replace(/content="#3b9268"/g, `content="${trade.theme.main}"`),
  writeBundle(opts) {
    const out = opts.dir
    makeIcons(`${out}/icons`, TRADES.builder === trade ? {} : iconOpts)
    const mf = JSON.parse(readFileSync(`${out}/manifest.webmanifest`, 'utf8'))
    Object.assign(mf, { name: trade.appName, short_name: trade.appName, theme_color: trade.theme.main, description: `Jobs, materials, receipts, invoices and money for a sole trader ${trade.trade.toLowerCase()}` })
    writeFileSync(`${out}/manifest.webmanifest`, JSON.stringify(mf, null, 2))
    const sw = readFileSync(`${out}/sw.js`, 'utf8').replace("const TRADE_ID = 'builder'", `const TRADE_ID = '${trade.id}'`).replace(/'sole-(shared|reminders)'/g, `'${trade.idb}-$1'`).replace('__RELEASE__', RELEASE)
    writeFileSync(`${out}/sw.js`, sw)
    if (existsSync(`${out}/privacy.html`)) writeFileSync(`${out}/privacy.html`, readFileSync(`${out}/privacy.html`, 'utf8').replace(/TradeSolo app/g, `${trade.appName} app`))
    // The receipt reader's files (15 MB) live once, at the site's root; other trades load them from there
    if (trade.id !== 'builder') rmSync(`${out}/ocr`, { recursive: true, force: true })
  },
}

export default defineConfig({ base: './', define: { __RELEASE__: JSON.stringify(RELEASE) }, plugins: [tradeFiles, react()], build: { chunkSizeWarningLimit: 2000 } })

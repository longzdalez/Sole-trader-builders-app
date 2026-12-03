// Writes the Bubblewrap settings (twa-manifest.json) for one trade app, from its trade pack.
// node scripts/twa-manifest.mjs electrician > twa/twa-manifest.json
// The builders app keeps its own hand-written android/twa-manifest.json (its package id is already in use).
import { readFileSync } from 'node:fs'
import { TRADES } from '../src/trades.js'

const id = process.argv[2]
const t = TRADES[id]
if (!t) { console.error('Unknown trade: ' + id); process.exit(1) }
const versions = JSON.parse(readFileSync(new URL('../android/versions.json', import.meta.url), 'utf8'))
const v = versions[id] || { code: 1, name: '1.0.0' }
const base = JSON.parse(readFileSync(new URL('../android/twa-manifest.json', import.meta.url), 'utf8'))
const root = `https://longzdalez.github.io/Sole-trader-builders-app/${id}/`
const dark = t.theme.main
console.log(JSON.stringify({
  ...base,
  packageId: `io.github.longzdalez.soletrader.${id}`,
  name: `${t.appName}: Sole Trader Job App`.slice(0, 50),
  launcherName: t.appName,
  themeColor: t.theme.main, themeColorDark: dark, navigationColor: t.theme.main, navigationColorDark: dark, navigationDividerColor: t.theme.main, navigationDividerColorDark: dark,
  startUrl: `/Sole-trader-builders-app/${id}/`,
  iconUrl: `${root}icons/icon-512.png`,
  maskableIconUrl: `${root}icons/icon-512-maskable.png`,
  webManifestUrl: `${root}manifest.webmanifest`,
  fullScopeUrl: root,
  appVersionName: v.name, appVersionCode: v.code, appVersion: v.name,
}, null, 2))

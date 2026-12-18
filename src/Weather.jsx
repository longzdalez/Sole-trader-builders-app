import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { get } from './store'
import { P } from './trades'
import { Sheet } from './ui'
import './weather.css'

// Live weather on the home page. Free services, no keys, no sign-up:
//   Open-Meteo for the forecast, postcodes.io to turn a UK postcode into a place.
// Where: this phone's location if the user has allowed it, otherwise the postcode
// in the business address (Settings → Your business). Kept for 30 minutes.
const CACHE = P + 'weather', WHERE = P + 'weather_where', FRESH = 30 * 60 * 1000

const CODES = {
  0: ['☀️', 'Sunny', '🌙', 'Clear'], 1: ['🌤️', 'Mostly sunny', '🌙', 'Mostly clear'], 2: ['⛅', 'Some cloud'], 3: ['☁️', 'Cloudy'],
  45: ['🌫️', 'Fog'], 48: ['🌫️', 'Icy fog'],
  51: ['🌦️', 'Light drizzle'], 53: ['🌦️', 'Drizzle'], 55: ['🌧️', 'Heavy drizzle'], 56: ['🌧️', 'Freezing drizzle'], 57: ['🌧️', 'Freezing drizzle'],
  61: ['🌦️', 'Light rain'], 63: ['🌧️', 'Rain'], 65: ['🌧️', 'Heavy rain'], 66: ['🌧️', 'Freezing rain'], 67: ['🌧️', 'Freezing rain'],
  71: ['🌨️', 'Light snow'], 73: ['🌨️', 'Snow'], 75: ['❄️', 'Heavy snow'], 77: ['🌨️', 'Snow grains'],
  80: ['🌦️', 'Showers'], 81: ['🌧️', 'Heavy showers'], 82: ['⛈️', 'Violent showers'], 85: ['🌨️', 'Snow showers'], 86: ['❄️', 'Heavy snow showers'],
  95: ['⛈️', 'Thunder'], 96: ['⛈️', 'Thunder and hail'], 99: ['⛈️', 'Thunder and hail'],
}
export const wx = (code, day = 1) => { const c = CODES[code] || ['🌡️', 'Weather']; return !day && c[2] ? [c[2], c[3]] : [c[0], c[1]] }
const t0 = n => Math.round(n) + '°'
const readJSON = k => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } }

const postcodeOf = () => {
  const a = get('settings')?.data?.business?.address || ''
  const m = a.toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/)
  return m ? m[1] + ' ' + m[2] : ''
}

async function placeFromPostcode(pc) {
  const r = await fetch('https://api.postcodes.io/postcodes/' + encodeURIComponent(pc))
  if (!r.ok) throw new Error('postcode')
  const j = (await r.json()).result
  return { lat: j.latitude, lon: j.longitude, name: j.admin_ward || j.admin_district || pc, by: 'postcode', pc }
}
async function nameForSpot(lat, lon) {
  try {
    const r = await fetch(`https://api.postcodes.io/postcodes?lon=${lon}&lat=${lat}&limit=1&radius=2000`)
    const j = (await r.json()).result?.[0]
    return j ? (j.admin_ward || j.admin_district) : ''
  } catch { return '' }
}
function phoneSpot() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('none'))
    navigator.geolocation.getCurrentPosition(p => ok(p.coords), no, { maximumAge: 20 * 60 * 1000, timeout: 12000, enableHighAccuracy: false })
  })
}
async function forecast(lat, lon) {
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3) +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,precipitation' +
    '&hourly=temperature_2m,precipitation_probability,weather_code,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset' +
    '&timezone=Europe%2FLondon&forecast_days=6&wind_speed_unit=mph'
  const r = await fetch(u)
  if (!r.ok) throw new Error('forecast')
  return r.json()
}

// Where to get the weather for, in order: the phone (if allowed before), the business postcode
async function where(ask) {
  const saved = readJSON(WHERE)
  const usePhone = ask || saved?.by === 'phone'
  if (usePhone) {
    try {
      const c = await phoneSpot()
      const w = { lat: c.latitude, lon: c.longitude, by: 'phone', name: await nameForSpot(c.latitude, c.longitude) || 'Your location' }
      saveJSON(WHERE, w); return w
    } catch (e) { if (ask) throw e }
  }
  const pc = postcodeOf()
  if (pc) {
    if (saved?.by === 'postcode' && saved.pc === pc) return saved
    const w = await placeFromPostcode(pc); saveJSON(WHERE, w); return w
  }
  if (saved?.lat) return saved
  return null
}

export function useWeather() {
  const [s, setS] = useState(() => ({ data: readJSON(CACHE), busy: false, err: '' }))
  const load = async (ask = false) => {
    const c = readJSON(CACHE)
    if (!ask && c && Date.now() - c.at < FRESH && c.place) { setS({ data: c, busy: false, err: '' }); return }
    setS(x => ({ ...x, busy: true, err: '' }))
    try {
      const w = await where(ask)
      if (!w) { setS({ data: null, busy: false, err: 'where' }); return }
      const f = await forecast(w.lat, w.lon)
      const d = { at: Date.now(), place: w, f }
      saveJSON(CACHE, d); setS({ data: d, busy: false, err: '' })
    } catch (e) {
      setS(x => ({ ...x, busy: false, err: ask && e?.code === 1 ? 'denied' : (x.data ? '' : 'net') }))
    }
  }
  useEffect(() => {
    load()
    const v = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', v)
    return () => document.removeEventListener('visibilitychange', v)
  }, [])
  return { ...s, load }
}

// Met Office has a page for every spot, keyed by geohash; on Android it opens their app if it's installed
function geohash(lat, lon, len = 9) {
  const B = '0123456789bcdefghjkmnpqrstuvwxyz'
  let la = [-90, 90], lo = [-180, 180], h = '', bit = 0, ch = 0, even = true
  while (h.length < len) {
    const r = even ? lo : la, v = even ? lon : lat, mid = (r[0] + r[1]) / 2
    if (v >= mid) { ch = ch * 2 + 1; r[0] = mid } else { ch = ch * 2; r[1] = mid }
    even = !even
    if (++bit === 5) { h += B[ch]; bit = 0; ch = 0 }
  }
  return h
}
const metOffice = p => 'https://www.metoffice.gov.uk/weather/forecast/' + geohash(p.lat, p.lon)

export function WeatherChip() {
  const w = useWeather()
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(null) // {top, left} when it fits beside the business name, under the buttons
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current, hero = el?.parentElement
    if (!hero) return
    const place = () => {
      const brand = hero.querySelector('.hh-brand'), btns = hero.querySelectorAll('.hh-top .hh-btn')
      if (!brand || !btns.length) return setUp(null)
      const H = hero.getBoundingClientRect(), b0 = btns[0].getBoundingClientRect(), b1 = btns[btns.length - 1].getBoundingClientRect()
      const w = el.offsetWidth, h = el.offsetHeight
      let left = (b0.left + b1.right) / 2 - w / 2 - H.left
      left = Math.min(left, H.width - w - 12)
      // how far the name and date reach to the right
      let reach = 0
      for (const t of brand.children) { const r = document.createRange(); r.selectNodeContents(t); reach = Math.max(reach, r.getBoundingClientRect().right - H.left) }
      const B = brand.getBoundingClientRect()
      if (reach + 12 > left) return setUp(null)
      setUp({ left: Math.round(left), top: Math.round(B.top - H.top + (B.height - h) / 2) })
    }
    place()
    const ro = new ResizeObserver(place); ro.observe(hero)
    return () => ro.disconnect()
  }, [])
  const cur = w.data?.f?.current, day = w.data?.f?.daily
  let body
  if (cur && day) {
    const [ic, label] = wx(cur.weather_code, cur.is_day)
    body = <>
      <span className="wx-ic">{ic}</span>
      <b className="wx-t">{t0(cur.temperature_2m)}</b>
      <span className="wx-txt"><small>{label}</small><small className="wx-hl">{t0(day.temperature_2m_max[0])} / {t0(day.temperature_2m_min[0])}{day.precipitation_probability_max[0] >= 30 ? ` · ☔ ${day.precipitation_probability_max[0]}%` : ''}</small></span>
    </>
  } else body = <><span className="wx-ic">{w.busy ? '⏳' : '🌤️'}</span><span className="wx-txt"><small><b>{w.busy ? 'Weather' : 'Weather'}</b></small><small className="wx-hl">{w.busy ? 'Loading…' : 'Tap to set up'}</small></span></>
  return <>
    <button ref={ref} className={'wx-chip' + (up ? ' wx-up' : '')} style={up ? { top: up.top, left: up.left } : undefined} data-noswipe onClick={() => setOpen(true)} aria-label="Weather today">{body}</button>
    {open && <WeatherSheet w={w} onClose={() => setOpen(false)} />}
  </>
}

function WeatherSheet({ w, onClose }) {
  const f = w.data?.f, p = w.data?.place
  const pc = postcodeOf()
  const hours = []
  if (f) {
    const now = new Date(), key = now.toISOString().slice(0, 13)
    // hourly times are London local "YYYY-MM-DDTHH:00"; find the current hour by local clock
    const local = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/London' }))
    const hh = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}T${String(local.getHours()).padStart(2, '0')}`
    let i = f.hourly.time.findIndex(t => t.startsWith(hh)); if (i < 0) i = f.hourly.time.findIndex(t => t.startsWith(key)); if (i < 0) i = 0
    for (let k = i; k < Math.min(i + 13, f.hourly.time.length); k++) hours.push(k)
  }
  const ago = w.data ? Math.round((Date.now() - w.data.at) / 60000) : 0
  return <Sheet open onClose={onClose} title={p ? 'Weather · ' + p.name : 'Weather'}>
    {f ? <>
      <div className="wx-now">
        <span className="wx-big">{wx(f.current.weather_code, f.current.is_day)[0]}</span>
        <div><b>{t0(f.current.temperature_2m)}</b><span>{wx(f.current.weather_code, f.current.is_day)[1]}</span>
          <small>Feels like {t0(f.current.apparent_temperature)} · Wind {Math.round(f.current.wind_speed_10m)} mph</small></div>
      </div>
      <div className="wx-hours" data-noswipe>{hours.map((k, n) => <div key={k} className="wx-h">
        <small>{n === 0 ? 'Now' : f.hourly.time[k].slice(11, 13) + ':00'}</small>
        <span>{wx(f.hourly.weather_code[k], f.hourly.is_day[k])[0]}</span>
        <b>{t0(f.hourly.temperature_2m[k])}</b>
        <small className={f.hourly.precipitation_probability[k] >= 50 ? 'wx-wet' : ''}>☔ {f.hourly.precipitation_probability[k] ?? 0}%</small>
      </div>)}</div>
      <div className="wx-days">{f.daily.time.map((d, i) => <div key={d} className="wx-d">
        <span className="wx-dn">{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' })}</span>
        <span className="wx-di">{wx(f.daily.weather_code[i])[0]}</span>
        <span className={'wx-dr' + (f.daily.precipitation_probability_max[i] >= 50 ? ' wx-wet' : '')}>☔ {f.daily.precipitation_probability_max[i] ?? 0}%</span>
        <span className="wx-dt"><b>{t0(f.daily.temperature_2m_max[i])}</b> {t0(f.daily.temperature_2m_min[i])}</span>
      </div>)}</div>
      <a className="btn primary wx-full" href={metOffice(p)} target="_blank" rel="noopener">Full forecast on the Met Office</a>
    </> : <p className="muted">{w.err === 'net' ? "Couldn't get the weather just now. Check you've got signal and try again." : 'Choose where to get the weather for.'}</p>}
    <div className="wx-where">
      <p className="small muted">{p ? (p.by === 'phone' ? 'Using where your phone is.' : `Using the postcode in your business address (${p.pc}).`) : pc ? `It can use the postcode in your business address (${pc}).` : 'Add a postcode to your business address in Settings, or use where your phone is.'}{w.data && ago > 1 ? ` Updated ${ago} min ago.` : ''}</p>
      {w.err === 'denied' && <p className="small wx-wet">Location is blocked for this app. You can allow it in your phone's settings, or use your business postcode.</p>}
      <div className="sheet-actions">
        <button className="btn ghost" disabled={w.busy} onClick={() => w.load(true)}>📍 {p?.by === 'phone' ? 'Update' : 'Use where I am'}</button>
        {pc && p?.by === 'phone'
          ? <button className="btn ghost" disabled={w.busy} onClick={() => { saveJSON(WHERE, null); localStorage.removeItem(CACHE); w.load() }}>Use {pc}</button>
          : <button className="btn ghost" disabled={w.busy} onClick={() => { localStorage.removeItem(CACHE); w.load() }}>{w.busy ? 'Loading…' : 'Refresh'}</button>}
      </div>
    </div>
    <p className="small muted wx-credit">Weather from Open-Meteo.</p>
  </Sheet>
}

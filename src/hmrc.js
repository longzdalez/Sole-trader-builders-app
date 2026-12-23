// Talking to HMRC through TradeSolo's own server (supabase/functions/hmrc), which holds HMRC's secret
// and the person's HMRC sign-in. This file adds the browser details HMRC's fraud prevention rules ask for.
import { supabase, cloudEnabled, status } from './store'
import { P } from './trades'

// HMRC API versions (from the Accept header) for each area used
export const V = { business: '2.0', obligations: '3.0', selfEmployment: '5.0', calculations: '8.0' }

function deviceId() {
  try {
    let id = localStorage.getItem(P + 'device_id')
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(P + 'device_id', id) }
    return id
  } catch { return '' }
}
const tz = () => { const m = -new Date().getTimezoneOffset(), a = Math.abs(m); return `UTC${m < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}` }
export const clientInfo = () => ({
  deviceId: deviceId(), userAgent: navigator.userAgent, timezone: tz(),
  screens: [{ width: screen.width, height: screen.height, scalingFactor: window.devicePixelRatio || 1, colourDepth: screen.colorDepth || 24 }],
  windowSize: { width: window.innerWidth, height: window.innerHeight },
})

export async function hmrc(action, payload = {}) {
  if (!cloudEnabled || !supabase) throw new Error('The HMRC connection needs the cloud, which isn\'t set up in this version.')
  if (!navigator.onLine) throw new Error('No signal. Connecting to HMRC needs the internet.')
  if (!status.signedIn) throw new Error('Sign in to Cloud backup first (Settings → Cloud backup).')
  const { data, error } = await supabase.functions.invoke('hmrc', { body: { action, client: clientInfo(), ...payload } })
  if (error) {
    let msg = ''
    try { msg = (await error.context?.json?.())?.error || '' } catch { }
    throw new Error(msg || 'Couldn\'t reach HMRC just now. Please try again in a minute.')
  }
  if (data?.error) throw new Error(data.error)
  return data
}

// Call one of HMRC's Making Tax Digital endpoints. Throws a plain-English error for anything but success.
export async function hmrcApi(method, path, version, body) {
  const r = await hmrc('api', { method, path, version, body })
  if (r.status >= 200 && r.status < 300) return r.data
  const d = r.data || {}
  const first = d.errors?.[0]?.message || d.message || ''
  throw Object.assign(new Error(first ? `HMRC said: ${first}` : `HMRC said no (error ${r.status}).`), { status: r.status, code: d.code || d.errors?.[0]?.code })
}

// "2026-04-06" → "2026-27" (HMRC's tax year format)
export const hmrcYear = from => { const y = +from.slice(0, 4), s = from >= `${y}-04-06` ? y : y - 1; return `${s}-${String(s + 1).slice(2)}` }

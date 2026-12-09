// TradeSolo ↔ HMRC Making Tax Digital (Supabase Edge Function "hmrc").
// The app never holds HMRC's client secret or the person's HMRC tokens: they stay here and in private storage.
// Connection method for HMRC's fraud prevention rules: WEB_APP_VIA_SERVER (the app sends its browser details,
// this server adds the IPs and vendor details, then calls HMRC).
//
// Actions (POST JSON, signed-in TradeSolo user only):
//   start      → { url }  HMRC sign-in page to send the person to
//   finish     { code, state } → swaps the code for tokens and keeps them
//   status     → { connected, connectedAt, sandbox }
//   disconnect → forgets the tokens
//   api        { method, path, version, body?, client } → calls HMRC as the person; returns { status, data }
//   testUser   → sandbox only: makes a practice HMRC person { userId, password, nino }
//   fraudCheck { client } → sandbox only: HMRC's checker for the fraud prevention headers
//
// Secrets: HMRC_CLIENT_SECRET (required). Optional: HMRC_CLIENT_ID, HMRC_BASE (production:
// https://api.service.hmrc.gov.uk), HMRC_REDIRECT, TRADESOLO_VERSION.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const CLIENT_ID = Deno.env.get('HMRC_CLIENT_ID') || 'lARSJJTp08qBt1rSprvTU75UCgYG'
const BASE = Deno.env.get('HMRC_BASE') || 'https://test-api.service.hmrc.gov.uk'
const SANDBOX = BASE.includes('test-api')
const REDIRECT = Deno.env.get('HMRC_REDIRECT') || 'https://longzdalez.github.io/Sole-trader-builders-app/hmrc-callback.html'
const VERSION = Deno.env.get('TRADESOLO_VERSION') || '1.0.0'
const SCOPE = 'read:self-assessment write:self-assessment'
// Only the Making Tax Digital areas TradeSolo uses can be reached through here
const ALLOWED = [/^\/individuals\/business\/details\//, /^\/obligations\/details\//, /^\/individuals\/business\/self-employment\//, /^\/individuals\/calculations\//]

// ---------- Fraud prevention headers (HMRC data structures: percent-encoding, key=value&key=value, lists with commas)
const enc = (v: string) => Array.from(new TextEncoder().encode(v)).map(b => (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a) || (b >= 0x30 && b <= 0x39) || b === 0x2d || b === 0x2e || b === 0x5f || b === 0x7e ? String.fromCharCode(b) : '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('')
const kv = (pairs: [string, unknown][]) => pairs.map(([k, v]) => `${enc(k)}=${enc(String(v))}`).join('&')
let vendorIp = ''
async function getVendorIp() {
  if (vendorIp) return vendorIp
  try { vendorIp = (await (await fetch('https://api.ipify.org')).text()).trim() } catch { vendorIp = '' }
  return vendorIp
}
type Client = { deviceId?: string, userAgent?: string, screens?: { width: number, height: number, scalingFactor: number, colourDepth: number }[], windowSize?: { width: number, height: number }, timezone?: string }
async function fraudHeaders(req: Request, client: Client, uid: string) {
  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || '').split(',')[0].trim()
  const vip = await getVendorIp()
  const h: Record<string, string> = {
    'Gov-Client-Connection-Method': 'WEB_APP_VIA_SERVER',
    'Gov-Vendor-Product-Name': enc('TradeSolo'),
    'Gov-Vendor-Version': kv([['tradesolo-web', VERSION], ['tradesolo-server', VERSION]]),
    'Gov-Client-User-IDs': kv([['tradesolo', uid]]),
  }
  if (client.deviceId) h['Gov-Client-Device-ID'] = String(client.deviceId).slice(0, 100)
  if (client.userAgent) h['Gov-Client-Browser-JS-User-Agent'] = String(client.userAgent).replace(/[^\x20-\x7e]+/g, r => enc(r)).slice(0, 500)
  if (client.screens?.length) h['Gov-Client-Screens'] = client.screens.map(s => kv([['width', s.width], ['height', s.height], ['scaling-factor', s.scalingFactor], ['colour-depth', s.colourDepth]])).join(',')
  if (client.windowSize) h['Gov-Client-Window-Size'] = kv([['width', client.windowSize.width], ['height', client.windowSize.height]])
  if (client.timezone && /^UTC[+-]\d\d:\d\d$/.test(client.timezone)) h['Gov-Client-Timezone'] = client.timezone
  if (ip) { h['Gov-Client-Public-IP'] = ip; h['Gov-Client-Public-IP-Timestamp'] = new Date().toISOString() }
  if (vip) { h['Gov-Vendor-Public-IP'] = vip; if (ip) h['Gov-Vendor-Forwarded'] = kv([['by', vip], ['for', ip]]) }
  // Not sent, by HMRC's rules: Gov-Client-Multi-Factor (sign-in is email and password only),
  // Gov-Vendor-License-IDs (no licence keys), Gov-Client-Public-Port (not visible on serverless hosting).
  return h
}

// ---------- Tokens, kept per user in private storage
type Tokens = { access?: string, refresh?: string, expires?: number, connectedAt?: string, state?: string }
async function tokenPost(form: Record<string, string>) {
  const r = await fetch(`${BASE}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error_description || d.message || 'HMRC sign-in failed'), { code: 'hmrc_auth', status: 400 })
  return d
}
const secret = () => { const s = Deno.env.get('HMRC_CLIENT_SECRET'); if (!s) throw Object.assign(new Error('The HMRC connection is not set up yet'), { code: 'not_set_up', status: 503 }); return s }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: u } = await admin.auth.getUser(jwt)
    if (!u?.user) return json({ error: 'Sign in to Cloud backup (Settings) first', code: 'not_signed_in' }, 401)
    const uid = u.user.id
    await admin.storage.createBucket('private', { public: false }).catch(() => {})
    const file = `hmrc/${uid}.json`
    const load = async (): Promise<Tokens> => { const g = await admin.storage.from('private').download(file); return g.data ? JSON.parse(await g.data.text()) : {} }
    const keep = (t: Tokens) => admin.storage.from('private').upload(file, new Blob([JSON.stringify(t)], { type: 'application/json' }), { upsert: true })
    const b = await req.json().catch(() => ({}))

    if (b.action === 'start') {
      const state = crypto.randomUUID()
      await keep({ ...(await load()), state })
      const q = new URLSearchParams({ response_type: 'code', client_id: CLIENT_ID, scope: SCOPE, redirect_uri: REDIRECT, state })
      return json({ url: `${BASE}/oauth/authorize?${q}`, sandbox: SANDBOX })
    }
    if (b.action === 'finish') {
      const t = await load()
      if (!b.code || !t.state || b.state !== t.state) return json({ error: 'That HMRC sign-in has expired. Please try connecting again.', code: 'bad_state' }, 400)
      const d = await tokenPost({ grant_type: 'authorization_code', code: String(b.code), client_id: CLIENT_ID, client_secret: secret(), redirect_uri: REDIRECT })
      await keep({ access: d.access_token, refresh: d.refresh_token, expires: Date.now() + (d.expires_in || 14400) * 1000, connectedAt: new Date().toISOString() })
      return json({ connected: true })
    }
    if (b.action === 'status') { const t = await load(); return json({ connected: !!t.refresh, connectedAt: t.connectedAt || null, sandbox: SANDBOX }) }
    if (b.action === 'disconnect') { await admin.storage.from('private').remove([file]); return json({ connected: false }) }

    if (b.action === 'testUser' || b.action === 'fraudCheck') {
      if (!SANDBOX) return json({ error: 'Only available in practice mode' }, 400)
      const app = await tokenPost({ grant_type: 'client_credentials', client_id: CLIENT_ID, client_secret: secret() })
      if (b.action === 'testUser') {
        const r = await fetch(`${BASE}/create-test-user/individuals`, { method: 'POST', headers: { Authorization: `Bearer ${app.access_token}`, Accept: 'application/vnd.hmrc.1.0+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ serviceNames: ['mtd-income-tax'] }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) return json({ error: d.message || 'HMRC could not make a practice person', status: r.status }, 400)
        return json({ userId: d.userId, password: d.password, nino: d.nino })
      }
      const r = await fetch(`${BASE}/test/fraud-prevention-headers/validate`, { headers: { Authorization: `Bearer ${app.access_token}`, Accept: 'application/vnd.hmrc.1.0+json', ...(await fraudHeaders(req, b.client || {}, uid)) } })
      return json({ status: r.status, data: await r.json().catch(() => ({})) })
    }

    if (b.action === 'api') {
      const path = String(b.path || '')
      if (!ALLOWED.some(re => re.test(path))) return json({ error: 'Not allowed' }, 400)
      const method = ['GET', 'POST', 'PUT', 'DELETE'].includes(b.method) ? b.method : 'GET'
      let t = await load()
      if (!t.refresh) return json({ error: 'Connect to HMRC first', code: 'not_connected' }, 400)
      if (!t.access || (t.expires || 0) < Date.now() + 60000) {
        try {
          const d = await tokenPost({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: CLIENT_ID, client_secret: secret() })
          t = { ...t, access: d.access_token, refresh: d.refresh_token || t.refresh, expires: Date.now() + (d.expires_in || 14400) * 1000 }
          await keep(t)
        } catch { await admin.storage.from('private').remove([file]); return json({ error: 'Your HMRC connection has run out. Please connect again.', code: 'not_connected' }, 400) }
      }
      const headers: Record<string, string> = { Authorization: `Bearer ${t.access}`, Accept: `application/vnd.hmrc.${/^\d+\.\d+$/.test(b.version) ? b.version : '1.0'}+json`, ...(await fraudHeaders(req, b.client || {}, uid)) }
      if (b.body !== undefined) headers['Content-Type'] = 'application/json'
      if (SANDBOX && typeof b.scenario === 'string' && /^[A-Z_]+$/.test(b.scenario)) headers['Gov-Test-Scenario'] = b.scenario
      const r = await fetch(BASE + path, { method, headers, body: b.body !== undefined ? JSON.stringify(b.body) : undefined })
      const text = await r.text()
      let data: unknown = null
      try { data = text ? JSON.parse(text) : null } catch { data = { raw: text.slice(0, 500) } }
      return json({ status: r.status, data, correlationId: r.headers.get('X-CorrelationId') })
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    const err = e as { message?: string, code?: string, status?: number }
    console.error(err.message)
    // Only messages written here go back to the app, never a raw error (which could contain a token)
    return json({ error: err.code ? err.message : 'Something went wrong. Please try again.', code: err.code || 'error' }, err.status || 500)
  }
})

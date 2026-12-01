// Sends Making Tax Digital (Income Tax) quarterly updates to HMRC for the person signed in to the app.
//
// Why a server: HMRC's sign-in needs a client secret that must never be on a phone, and HMRC needs
// "fraud prevention" details about the connection that only a server can see (the public IP).
//
// Setup (once). Full steps are in HMRC-SETUP.md.
//   supabase secrets set HMRC_CLIENT_ID=... HMRC_CLIENT_SECRET=... \
//     HMRC_BASE=https://test-api.service.hmrc.gov.uk \
//     HMRC_REDIRECT_URI=https://<project>.supabase.co/functions/v1/hmrc/callback \
//     APP_URL=https://longzdalez.github.io/Sole-trader-builders-app/ \
//     STATE_SECRET=<any long random text> VENDOR_PUBLIC_IP=<leave empty if unknown>
//   supabase functions deploy hmrc --no-verify-jwt
// Change HMRC_BASE to https://api.service.hmrc.gov.uk (and the id/secret to production ones) once HMRC approves the app.
//
// Routes (all POST except callback; POSTs need the app's Supabase sign-in as a Bearer token):
//   /start     → { url }  HMRC sign-in page to open
//   /callback  ← HMRC sends the person back here; tokens are saved, then back to the app
//   /status    → { linked }
//   /unlink    → removes the saved HMRC sign-in
//   /call      { op, nino, businessId?, taxYear?, body?, client } → HMRC's answer
//              op: businesses | obligations | submit | get-cumulative | validate-headers

import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
const BASE = env('HMRC_BASE', 'https://test-api.service.hmrc.gov.uk')
const APP_URL = env('APP_URL', 'https://longzdalez.github.io/Sole-trader-builders-app/')
const PRODUCT = 'Sole%20Traders'
const VERSION = 'sole-traders=1.1.0'
// HMRC API versions. Check these against the HMRC Developer Hub when testing in the sandbox.
const V = { business: '2.0', obligations: '3.0', selfEmployment: '5.0' }

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } })

// ---- signed "state" so the HMRC callback knows which person it belongs to ----
const enc = new TextEncoder()
async function hmac(s: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env('STATE_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(s))))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]!))
}
async function makeState(uid: string) { const p = `${uid}.${Date.now()}`; return `${p}.${await hmac(p)}` }
async function readState(s: string) {
  const [uid, ts, sig] = s.split('.')
  if (!uid || !ts || sig !== await hmac(`${uid}.${ts}`) || Date.now() - Number(ts) > 15 * 60_000) return null
  return uid
}

async function userFrom(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data } = await admin.auth.getUser(token)
  return data.user?.id ?? null
}

// ---- HMRC tokens ----
async function tokenRequest(params: Record<string, string>) {
  const r = await fetch(`${BASE}/oauth/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('HMRC_CLIENT_ID'), client_secret: env('HMRC_CLIENT_SECRET'), ...params }),
  })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error_description || j.error || 'HMRC sign-in failed')
  return j as { access_token: string; refresh_token: string; expires_in: number }
}
async function saveTokens(uid: string, t: { access_token: string; refresh_token: string; expires_in: number }) {
  await admin.from('hmrc_tokens').upsert({
    user_id: uid, access_token: t.access_token, refresh_token: t.refresh_token,
    expires_at: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(), updated_at: new Date().toISOString(),
  })
}
async function accessToken(uid: string) {
  const { data } = await admin.from('hmrc_tokens').select('*').eq('user_id', uid).maybeSingle()
  if (!data) return null
  if (Date.parse(data.expires_at) > Date.now()) return data.access_token as string
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: data.refresh_token })
    await saveTokens(uid, t)
    return t.access_token
  } catch {
    await admin.from('hmrc_tokens').delete().eq('user_id', uid) // HMRC sign-ins last 18 months, then need doing again
    return null
  }
}

// ---- fraud prevention headers (WEB_APP_VIA_SERVER) ----
// https://developer.service.hmrc.gov.uk/guides/fraud-prevention/connection-method/web-app-via-server/
type Client = { deviceId: string; ua: string; screens: string; window: string; timezone: string; userId: string; mfa?: string }
function fraudHeaders(req: Request, c: Client): Record<string, string> {
  const fwd = (req.headers.get('x-forwarded-for') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const ip = fwd[0] ?? ''
  const vendorIp = env('VENDOR_PUBLIC_IP')
  const h: Record<string, string> = {
    'Gov-Client-Connection-Method': 'WEB_APP_VIA_SERVER',
    'Gov-Client-Browser-JS-User-Agent': c.ua,
    'Gov-Client-Device-ID': c.deviceId,
    'Gov-Client-Public-IP': ip,
    'Gov-Client-Public-IP-Timestamp': new Date().toISOString().replace(/\.\d+Z$/, '.000Z'),
    'Gov-Client-Screens': c.screens,
    'Gov-Client-Timezone': c.timezone,
    'Gov-Client-User-IDs': `sole-traders=${encodeURIComponent(c.userId)}`,
    'Gov-Client-Window-Size': c.window,
    'Gov-Client-Multi-Factor': c.mfa ?? '',
    'Gov-Vendor-Product-Name': PRODUCT,
    'Gov-Vendor-Version': VERSION,
  }
  const port = req.headers.get('x-forwarded-port')
  if (port) h['Gov-Client-Public-Port'] = port
  if (vendorIp) {
    h['Gov-Vendor-Public-IP'] = vendorIp
    if (ip) h['Gov-Vendor-Forwarded'] = `by=${encodeURIComponent(vendorIp)}&for=${encodeURIComponent(ip)}`
  }
  if (!h['Gov-Client-Multi-Factor']) delete h['Gov-Client-Multi-Factor']
  return h
}

async function hmrc(method: string, path: string, version: string, token: string, extra: Record<string, string>, body?: unknown) {
  const r = await fetch(BASE + path, {
    method,
    headers: { accept: `application/vnd.hmrc.${version}+json`, authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...extra },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return { ok: r.ok, status: r.status, data, correlationId: r.headers.get('x-correlationid') }
}

const NINO = /^[A-CEGHJ-PR-TW-Z]{2}\d{6}[A-D]$/
const TAX_YEAR = /^20\d\d-\d\d$/

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const route = new URL(req.url).pathname.split('/').pop()

  try {
    if (route === 'callback') {
      const u = new URL(req.url)
      const uid = await readState(u.searchParams.get('state') ?? '')
      const back = (result: string) => Response.redirect(`${APP_URL}#/accounts?hmrc=${result}`, 302)
      if (!uid || u.searchParams.get('error')) return back('cancelled')
      const t = await tokenRequest({ grant_type: 'authorization_code', code: u.searchParams.get('code') ?? '', redirect_uri: env('HMRC_REDIRECT_URI') })
      await saveTokens(uid, t)
      return back('linked')
    }

    const uid = await userFrom(req)
    if (!uid) return json({ error: 'Please sign in to the app first.' }, 401)

    if (route === 'start') {
      const url = `${BASE}/oauth/authorize?` + new URLSearchParams({
        response_type: 'code', client_id: env('HMRC_CLIENT_ID'), scope: 'read:self-assessment write:self-assessment',
        redirect_uri: env('HMRC_REDIRECT_URI'), state: await makeState(uid),
      })
      return json({ url })
    }
    if (route === 'status') return json({ linked: !!(await accessToken(uid)) })
    if (route === 'unlink') { await admin.from('hmrc_tokens').delete().eq('user_id', uid); return json({ linked: false }) }

    if (route === 'call') {
      const { op, nino, businessId, taxYear, body, client } = await req.json()
      const token = await accessToken(uid)
      if (!token) return json({ error: 'Please connect to HMRC again.', relink: true }, 401)
      const n = String(nino ?? '').replace(/\s/g, '').toUpperCase()
      if (op !== 'validate-headers' && !NINO.test(n)) return json({ error: 'That National Insurance number doesn\'t look right. It looks like QQ 12 34 56 C.' }, 400)
      if (businessId && !/^[A-Za-z0-9]{1,20}$/.test(businessId)) return json({ error: 'Bad business id' }, 400)
      if (taxYear && !TAX_YEAR.test(taxYear)) return json({ error: 'Bad tax year' }, 400)
      const fh = fraudHeaders(req, client)
      let r
      if (op === 'businesses') r = await hmrc('GET', `/individuals/business/details/${n}/list`, V.business, token, fh)
      else if (op === 'obligations') r = await hmrc('GET', `/obligations/details/${n}/income-and-expenditure?typeOfBusiness=self-employment&businessId=${businessId}`, V.obligations, token, fh)
      else if (op === 'get-cumulative') r = await hmrc('GET', `/individuals/business/self-employment/${n}/${businessId}/cumulative/${taxYear}`, V.selfEmployment, token, fh)
      else if (op === 'submit') r = await hmrc('PUT', `/individuals/business/self-employment/${n}/${businessId}/cumulative/${taxYear}`, V.selfEmployment, token, fh, body)
      else if (op === 'validate-headers') r = await hmrc('GET', '/test/fraud-prevention-headers/validate', '1.0', token, fh)
      else return json({ error: 'Unknown request' }, 400)
      return json(r, r.ok ? 200 : 502)
    }
    return json({ error: 'Not found' }, 404)
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500)
  }
})

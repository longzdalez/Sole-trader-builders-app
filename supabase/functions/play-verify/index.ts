// Checks a Google Play subscription purchase with Google, and acknowledges new purchases.
// Google refunds any subscription that isn't acknowledged within 3 days, so this matters once
// real money is coming in. It also stops anyone faking a purchase on their own phone.
//
// Setup (once):
// 1. Google Cloud: make a service account, download its JSON key.
// 2. Play Console > Users and permissions: invite the service account's email with
//    "View financial data" and "Manage orders and subscriptions".
// 3. supabase secrets set GOOGLE_SERVICE_ACCOUNT="$(cat key.json)" PLAY_PACKAGE=io.github.longzdalez.soletraderbuilders
// 4. supabase functions deploy play-verify --no-verify-jwt
// 5. Put the function's address in public/config.js as billing.verifyUrl.
//
// Request:  POST { itemId, purchaseToken }
// Response: { active: boolean, expires: ISO date | null, state: string }

const PKG = Deno.env.get('PLAY_PACKAGE') ?? 'io.github.longzdalez.soletraderbuilders'
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
}

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b)
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

let cached: { token: string; until: number } | null = null
async function googleToken(): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token
  const sa = JSON.parse(Deno.env.get('GOOGLE_SERVICE_ACCOUNT') ?? '{}')
  const now = Math.floor(Date.now() / 1000)
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }))
  const pem = String(sa.private_key).replace(/-----[^-]+-----|\s/g, '')
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`))
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${b64url(sig)}` }),
  })
  const j = await r.json()
  if (!r.ok) throw new Error('Google sign-in failed: ' + JSON.stringify(j))
  cached = { token: j.access_token, until: Date.now() + j.expires_in * 1000 }
  return cached.token
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } })
  try {
    const { itemId, purchaseToken } = await req.json()
    if (!itemId || !purchaseToken) return json({ error: 'itemId and purchaseToken are needed' }, 400)
    const auth = { authorization: `Bearer ${await googleToken()}` }
    const r = await fetch(`${API}/${PKG}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`, { headers: auth })
    const sub = await r.json()
    if (!r.ok) return json({ active: false, state: 'NOT_FOUND' })
    const line = (sub.lineItems ?? []).find((l: { productId: string }) => l.productId === itemId) ?? sub.lineItems?.[0]
    const state: string = sub.subscriptionState ?? ''
    const active = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'].includes(state)
      || (state === 'SUBSCRIPTION_STATE_CANCELED' && line?.expiryTime && Date.parse(line.expiryTime) > Date.now())
    if (active && sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') {
      await fetch(`${API}/${PKG}/purchases/subscriptions/${encodeURIComponent(line?.productId ?? itemId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
        { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: '{}' })
    }
    return json({ active, expires: line?.expiryTime ?? null, state })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})

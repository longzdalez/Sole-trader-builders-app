// TradeSolo push reminders (Supabase Edge Function "push").
//   action 'key'  : the public key phones need to sign up for pushes (no login needed)
//   action 'test' : send a test notification to the signed-in user's phones now
//   action 'tick' : called every 2 minutes by the database timer (pg_cron) with the x-cron-key header;
//                   sends every reminder in push_queue that's due and not sent yet
// The push signing keys are made on first use and kept in public.private_settings (server-only).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

async function setting(k: string) {
  const { data } = await admin.from('private_settings').select('v').eq('k', k).maybeSingle()
  return data?.v as string | undefined
}
let keys: { publicKey: string, privateKey: string } | null = null
async function vapid() {
  if (keys) return keys
  let pub = await setting('vapid_public'), priv = await setting('vapid_private')
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys()
    await admin.from('private_settings').upsert([{ k: 'vapid_public', v: k.publicKey }, { k: 'vapid_private', v: k.privateKey }], { onConflict: 'k', ignoreDuplicates: true })
    pub = await setting('vapid_public'); priv = await setting('vapid_private')
  }
  keys = { publicKey: pub!, privateKey: priv! }
  webpush.setVapidDetails('mailto:tradesolo.app@gmail.com', keys.publicKey, keys.privateKey)
  return keys
}

// Send one message to every phone of a user; forget phones that have gone (uninstalled / turned off)
async function sendTo(userId: string, msg: Record<string, unknown>) {
  await vapid()
  const { data: subs } = await admin.from('push_subs').select('endpoint, sub').eq('user_id', userId)
  let ok = 0
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(msg), { TTL: 60 * 60 * 12, urgency: 'high' })
      ok++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint)
      else console.log('push failed', code)
    }
  }
  return ok
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  try {
    const b = await req.json().catch(() => ({}))
    if (b.action === 'key') return json({ key: (await vapid()).publicKey })

    if (b.action === 'tick') {
      const want = await setting('cron_key')
      if (!want || req.headers.get('x-cron-key') !== want) return json({ error: 'Not allowed' }, 403)
      const { data: due } = await admin.from('push_queue').select('*').is('sent_at', null).lte('at', new Date().toISOString())
        .gte('at', new Date(Date.now() - 36 * 3600e3).toISOString()).order('at').limit(300)
      let sent = 0
      for (const r of due || []) {
        await admin.from('push_queue').update({ sent_at: new Date().toISOString() }).eq('user_id', r.user_id).eq('id', r.id)
        sent += await sendTo(r.user_id, { title: r.title, body: r.body || '', url: r.url || './', tag: r.id })
      }
      return json({ due: (due || []).length, sent })
    }

    // Everything else needs the person's login
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: u } = await admin.auth.getUser(jwt)
    if (!u?.user) return json({ error: 'Sign in to Cloud backup (Settings) to get reminders on your lock screen', code: 'not_signed_in' }, 401)
    if (b.action === 'test') {
      const n = await sendTo(u.user.id, { title: 'TradeSolo reminders are on ✓', body: 'This is how your reminders will look on your lock screen.', url: '#/', tag: 'test' })
      return json({ sent: n })
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.log('push error', (e as Error).message)
    return json({ error: 'Reminders had a problem. Please try again.' }, 500)
  }
})

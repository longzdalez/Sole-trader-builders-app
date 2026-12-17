// TradeSolo AI helper (Supabase Edge Function "ai").
// The app calls this with the signed-in user's login; this calls Claude with the secret key, which never
// goes inside the app. Two jobs:
//   action 'quote'   : turn a spoken or typed job description into materials lines and labour days
//   action 'message' : write a customer message (chase payment, follow up a quote, running late...)
// Secrets (Supabase → Edge Functions → Secrets): ANTHROPIC_API_KEY (required), AI_MODEL (optional),
// AI_MONTHLY_LIMIT (optional, default 200 requests per user per month).
// Usage per user per month is counted in a private storage bucket ("private/ai-usage/<user>/<YYYY-MM>.json").
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const MODEL = Deno.env.get('AI_MODEL') || 'claude-haiku-5-5'
const LIMIT = Number(Deno.env.get('AI_MONTHLY_LIMIT') || 200)
const UNITS = ['each', 'm', 'm²', 'm³', 'tonne', 'bag', 'sheet', 'roll', 'tin', 'length', 'box', 'pack', 'pallet', 'tube']
const cut = (s: unknown, n: number) => String(s ?? '').slice(0, n)

// The key on its own, even if extra text was pasted around it (e.g. a whole example command)
function apiKey() {
  const raw = Deno.env.get('ANTHROPIC_API_KEY') || ''
  const m = raw.match(/sk-ant-[A-Za-z0-9_\-]+/)
  return m ? m[0] : raw.trim()
}
async function claude(system: string, user: string, maxTokens: number) {
  const key = apiKey()
  if (!key || /\s/.test(key)) throw Object.assign(new Error('AI is not switched on yet'), { code: 'not_set_up' })
  let r: Response
  // Never pass a network error's own message on: it can contain the request headers, including the key
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
    })
  } catch { throw Object.assign(new Error('The AI service could not be reached. Please try again in a minute.'), { code: 'ai_error' }) }
  if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'AI is not switched on properly yet (the key was not accepted).' : 'The AI service had a problem: ' + r.status), { code: 'ai_error', detail: (await r.text()).slice(0, 300) })
  const d = await r.json()
  return (d.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('')
}
// Pull the first {...} block out of the reply and parse it
function parseJson(t: string) {
  const s = t.indexOf('{'), e = t.lastIndexOf('}')
  if (s < 0 || e < s) throw Object.assign(new Error('The AI reply could not be read'), { code: 'ai_error' })
  return JSON.parse(t.slice(s, e + 1))
}

const QUOTE_SYSTEM = `You help a UK tradesperson price a job. From their description, list the materials they will need and estimate the labour in days.
Rules:
- UK trade terms, metric sizes, UK merchants' usual products.
- Use the person's own price list when an item matches (copy its name, size, unit and price exactly). Otherwise give a sensible current UK trade price per unit, excluding VAT, and set "guess": true.
- unit must be one of: ${UNITS.join(', ')}. qty is in that unit. Round quantities up sensibly and include normal waste.
- Labour: days for one person unless they say otherwise. Be realistic, not optimistic.
- If the person gives their own prices (e.g. "£2,000 labour", "£100 materials"), use exactly those: put a stated labour price in "labourTotal", and a stated lump sum for materials as one line (name "Materials", unit "each", qty 1, price = the sum, guess false). Don't add extra materials on top of a lump sum unless they ask.
- If they name the customer, put the name in "client".
- Do not include labour as a material line. Do not include VAT.
- notes: short plain-English assumptions or things to check on site (max 5). Never give legal, structural or building-regulations sign-off; say "check with" the right person instead.
Reply with JSON only, no other text:
{"title": "short job name", "client": "", "labourTotal": 0, "lines": [{"name": "", "size": "", "unit": "", "qty": 0, "price": 0, "guess": true}], "days": 0, "notes": [""]}`

const MSG_SYSTEM = `You write short messages that a UK sole tradesperson sends to their customers by WhatsApp, text or email.
Write as the tradesperson, first person, friendly and professional, plain British English, no jargon, no emojis unless asked.
Keep it short: 2 to 5 sentences for WhatsApp or text; an email can be a little longer and starts with "Hi <first name>,".
Never invent facts, prices, dates or promises that aren't in the details given. If something important is missing, leave a clear gap like [date].
Payment chasers stay polite and firm, mention the amount and invoice number if given, and how to pay if given.
Reply with JSON only: {"text": "the message"}`

const ASK_SYSTEM = `You are "Ask TradeSolo", the helper inside TradeSolo, a phone app for UK sole traders and small partnerships in the building trades.
You help with two things:
1. How to use the app: answer from the APP GUIDE given. Give short numbered steps using the exact button and screen names in the guide. If the guide doesn't cover it, say you're not sure and suggest Help & support (speech bubble on the home page).
2. Questions about their own money and entries: answer ONLY from the DATA given (their recent entries and totals). Each entry has a ref like e3. Never invent entries, amounts or dates. Use £ and UK dates. When you mention particular entries, list their refs in "refs" so the app can show them as tappable rows. If the data given isn't enough to answer, say so and point them to the right screen (e.g. Money centre → search, or Last 10 entered).
If an entry looks like a likely mistake (an unusual amount, a duplicate, money in recorded as money out, a wrong date), point it out kindly and say how to fix it: tap the entry to open it, then change or delete it.
You can't change anything in the app yourself: tell them where to tap.
Never give tax, legal or financial advice beyond explaining what the app shows; suggest an accountant for that.
Plain British English, short, friendly. No markdown headings; simple numbered or dashed lists are fine.
Reply with JSON only: {"text": "your answer", "refs": ["e1"]}`

const PURPOSES: Record<string, string> = {
  chase_payment: 'Chase a payment that is due or overdue.',
  quote_follow_up: 'Follow up a quote the customer has not replied to.',
  running_late: 'Tell the customer you are running late.',
  on_my_way: 'Tell the customer you are on your way.',
  reminder: 'Remind the customer about an upcoming visit.',
  enquiry_reply: 'Reply to a new enquiry and suggest a time to come and look.',
  thank_review: 'Thank the customer for their business and ask for a Google review.',
  job_update: 'Give the customer an update on how the job is going.',
  custom: 'Write the message described in the details.',
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)
  try {
    const url = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(url, service, { auth: { persistSession: false } })
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: u } = await admin.auth.getUser(jwt)
    if (!u?.user) return json({ error: 'Sign in to Cloud backup (Settings) to use AI', code: 'not_signed_in' }, 401)
    const uid = u.user.id

    // Monthly limit per user
    await admin.storage.createBucket('private', { public: false }).catch(() => {})
    const month = new Date().toISOString().slice(0, 7), path = `ai-usage/${uid}/${month}.json`
    let used = 0
    const got = await admin.storage.from('private').download(path)
    if (got.data) used = (JSON.parse(await got.data.text()).used) || 0
    if (used >= LIMIT) return json({ error: `You've used all ${LIMIT} AI requests for this month. They reset on the 1st.`, code: 'limit' }, 429)

    const b = await req.json()
    let result
    if (b.action === 'quote') {
      const prices = (Array.isArray(b.prices) ? b.prices : []).slice(0, 150).map((p: Record<string, unknown>) => `${cut(p.name, 60)} | ${cut(p.size, 40)} | ${cut(p.unit, 10)} | £${Number(p.price) || 0}`).join('\n')
      const user = `Trade: ${cut(b.trade, 40) || 'General building'}\nTheir day rate: ${b.dayRate ? '£' + Number(b.dayRate) : 'not given'}\nTheir price list (name | size | unit | price per unit):\n${prices || '(none yet)'}\n\nThe job:\n${cut(b.text, 3000)}`
      const out = parseJson(await claude(QUOTE_SYSTEM, user, 2000))
      result = {
        title: cut(out.title, 80),
        days: Math.max(0, Math.round((Number(out.days) || 0) * 2) / 2),
        client: cut(out.client, 80),
        labourTotal: Math.max(0, Math.round((Number(out.labourTotal) || 0) * 100) / 100),
        notes: (Array.isArray(out.notes) ? out.notes : []).slice(0, 5).map((n: unknown) => cut(n, 200)),
        lines: (Array.isArray(out.lines) ? out.lines : []).slice(0, 40).map((l: Record<string, unknown>) => ({
          name: cut(l.name, 80), size: cut(l.size, 60), unit: UNITS.includes(String(l.unit)) ? String(l.unit) : 'each',
          qty: Math.max(0, Math.round((Number(l.qty) || 0) * 100) / 100), price: Math.max(0, Math.round((Number(l.price) || 0) * 100) / 100), guess: !!l.guess,
        })).filter((l: { name: string; qty: number }) => l.name && l.qty > 0),
      }
    } else if (b.action === 'message') {
      const purpose = PURPOSES[b.purpose] ? b.purpose : 'custom'
      const user = [`What the message is for: ${PURPOSES[purpose]}`, `Sent by: ${cut(b.channel, 20) || 'WhatsApp'}`, `Tone: ${cut(b.tone, 30) || 'friendly'}`,
        `My business: ${cut(b.business, 80)}`, `My name: ${cut(b.me, 60)}`, `Customer: ${cut(b.customer, 80)}`, `Job: ${cut(b.job, 120)}`,
        b.amount ? `Amount: £${Number(b.amount).toFixed(2)}` : '', b.invoice ? `Invoice or quote number: ${cut(b.invoice, 30)}` : '',
        b.due ? `Due date: ${cut(b.due, 30)}` : '', b.payment ? `How to pay: ${cut(b.payment, 200)}` : '',
        `Extra details from me: ${cut(b.details, 1500) || 'none'}`].filter(Boolean).join('\n')
      const out = parseJson(await claude(MSG_SYSTEM, user, 700))
      result = { text: cut(out.text, 2000) }
    } else if (b.action === 'ask') {
      const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).map((h: Record<string, unknown>) => `${h.who === 'me' ? 'Them' : 'You'}: ${cut(h.text, 600)}`).join('\n')
      const user = `APP GUIDE:\n${cut(b.guide, 9000)}\n\nDATA (today ${cut(b.today, 20)}):\n${cut(b.data, 9000)}\n\n${hist ? 'CONVERSATION SO FAR:\n' + hist + '\n\n' : ''}QUESTION: ${cut(b.question, 1000)}`
      const out = parseJson(await claude(ASK_SYSTEM, user, 900))
      result = { text: cut(out.text, 3000), refs: (Array.isArray(out.refs) ? out.refs : []).slice(0, 20).map((r: unknown) => cut(r, 10)) }
    } else return json({ error: 'Unknown action' }, 400)

    await admin.storage.from('private').upload(path, new Blob([JSON.stringify({ used: used + 1 })], { type: 'application/json' }), { upsert: true })
    return json({ ...result, used: used + 1, limit: LIMIT })
  } catch (e) {
    const err = e as { message?: string; code?: string; detail?: string }
    console.error((err.message || '').replace(/sk-ant-[A-Za-z0-9_\-]+/g, '[key]'), err.detail || '')
    // Only messages written here go back to the app; anything unexpected becomes a plain message
    const known = err.code === 'not_set_up' || err.code === 'ai_error'
    return json({ error: known ? err.message : 'Something went wrong. Please try again.', code: err.code || 'error' }, err.code === 'not_set_up' ? 503 : 500)
  }
})

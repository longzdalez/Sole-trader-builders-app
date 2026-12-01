// Talks to the hmrc server function (supabase/functions/hmrc), which talks to HMRC.
// The phone never holds the HMRC sign-in; it only sends the details HMRC's fraud checks ask for.
import { supabase, cloudEnabled } from './store'

const cfg = window.APP_CONFIG || {}
export const hmrcEnabled = cloudEnabled && !!cfg.hmrcUrl

function deviceId() {
  let id = localStorage.getItem('st_device_id')
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('st_device_id', id) }
  return id
}
function timezone() {
  const m = -new Date().getTimezoneOffset(), a = Math.abs(m)
  return `UTC${m >= 0 ? '+' : '-'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`
}
function clientInfo(userId) {
  return {
    deviceId: deviceId(),
    ua: navigator.userAgent,
    screens: `width=${screen.width}&height=${screen.height}&scaling-factor=${window.devicePixelRatio || 1}&colour-depth=${screen.colorDepth}`,
    window: `width=${window.innerWidth}&height=${window.innerHeight}`,
    timezone: timezone(),
    userId,
  }
}

async function post(route, body = {}) {
  const { data } = await supabase.auth.getSession()
  const s = data.session
  if (!s) throw new Error('Please sign in to Online backup in Settings first.')
  const r = await fetch(`${cfg.hmrcUrl.replace(/\/$/, '')}/${route}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${s.access_token}`, apikey: cfg.supabaseKey, 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, client: clientInfo(s.user.id) }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    const e = new Error(hmrcMessage(j)); e.relink = !!j.relink; throw e
  }
  return j
}

// Turn HMRC's error codes into plain English
function hmrcMessage(j) {
  if (j.error) return j.error
  const d = j.data || {}
  const code = d.code || d.errors?.[0]?.code || ''
  const known = {
    CLIENT_OR_AGENT_NOT_AUTHORISED: "HMRC says this Government Gateway login can't act for that National Insurance number.",
    MATCHING_RESOURCE_NOT_FOUND: "HMRC couldn't find a self-employed business for that National Insurance number. Check you've signed up for Making Tax Digital.",
    FORMAT_NINO: "That National Insurance number doesn't look right.",
    RULE_INCORRECT_GOV_TEST_SCENARIO: 'Test scenario problem (sandbox only).',
    RULE_TAX_YEAR_NOT_SUPPORTED: 'HMRC only takes these updates for tax year 2025-26 onwards.',
    RULE_END_BEFORE_START: 'The end date is before the start date.',
    RULE_BOTH_EXPENSES_SUPPLIED: 'Send either itemised costs or one total, not both.',
    INVALID_CREDENTIALS: 'Please connect to HMRC again.',
  }
  return known[code] || d.message || `HMRC said no (${j.status || 'error'}${code ? ': ' + code : ''}). Please try again later.`
}

export const hmrcStart = async () => { const { url } = await post('start'); location.href = url }
export const hmrcStatus = () => post('status')
export const hmrcUnlink = () => post('unlink')
export const hmrcCall = (op, args) => post('call', { op, ...args })

// "2025-04-06" → "2025-26"
export const hmrcTaxYear = from => `${from.slice(0, 4)}-${String(+from.slice(2, 4) + 1).padStart(2, '0')}`

// The body HMRC's Self Employment API wants: figures from the start of the tax year to the end of the quarter
export function cumulativeBody(from, to, s) {
  const r = n => Math.round((n || 0) * 100) / 100
  return {
    periodDates: { periodStartDate: from, periodEndDate: to },
    periodIncome: { turnover: r(s.turnover), other: 0 },
    periodExpenses: {
      costOfGoods: r(s.goods),
      paymentsToSubcontractors: r(s.cis),
      wagesAndStaffCosts: r(s.staff),
      carVanTravelExpenses: r(s.travel),
      otherExpenses: r(s.other),
    },
  }
}

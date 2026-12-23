// Money centre maths: every payment in the app, added up.
// Sole trader (one owner): every payment is theirs, no marking who paid, no splitting.
// Partnership (two owners, Settings → Partnership): each payment is marked with whose account it came out of or
// went into, profit is split by the partners' shares, and tally/settle say who owes who (as in BP Builders).
import { list } from './store'
import { num, today, parseYmd, ymd } from './util'

// Every date a recurring payment falls on, up to and including `to`. Stops at its last payment if it has one.
export function recurDates(d, to) {
  if (!d.date) return []
  const rep = d.repeat && d.repeat !== 'none' ? d.repeat : null
  const dates = []
  const cur = parseYmd(d.date)
  for (let i = 0; i < 3000; i++) {
    const s = ymd(cur)
    if (s > to || (d.until && s > d.until)) break
    dates.push(s)
    if (!rep) break
    if (rep === 'weekly') cur.setDate(cur.getDate() + 7)
    else if (rep === 'monthly') cur.setMonth(cur.getMonth() + 1)
    else cur.setFullYear(cur.getFullYear() + 1)
  }
  return dates
}

// Who paid (money out) or whose account it went into (money in). Empty = not marked yet. ('business' is from before, and counts as not marked.)
// Car costs saved before this existed kept the payer in `person`.
export const payerOf = d => d.payer || (d.cat === 'vehicle' ? d.person : '') || ''
// Sole trader: every payment is the one owner's. Partnership (two owners): each payment says who paid it,
// or whose account it went into (payerOf); blank means not marked yet.
const mine = (owners) => owners[0] || 'Me'
const payerFor = (d, owners) => owners.length > 1 ? payerOf(d) : mine(owners)

// Every paid item, newest first
export function allItems(owners) {
  const jobs = Object.fromEntries(list('job').map(j => [j.id, j.data.name]))
  const clients = Object.fromEntries(list('job').map(j => [j.id, j.data.client || '']))
  const t = today()
  const out = []
  list('money', r => r.data.status !== 'upcoming').forEach(r => {
    const d = r.data, a = num(d.amount)
    if (!a) return
    let kind = d.dir === 'in' ? 'income' : 'expense'
    if (d.cat === 'transfer') kind = 'transfer'
    else if (d.dir === 'out' && d.cat === 'wages' && (d.drawing || owners.includes(d.person))) kind = 'drawing'
    out.push({ key: r.id, id: r.id, src: 'money', kind, amount: a, date: d.date || '', desc: d.desc || '', cat: d.cat, payer: payerFor(d, owners), to: d.person || '', job: r.job_id, jobName: jobs[r.job_id] || '', against: d.against || '', from: d.dir === 'in' ? (d.person || clients[r.job_id] || '') : '', receipt: !!d.receipt, vtype: d.vtype || '', vat: num(d.vat), checked: d.checked || '', cash: !!d.cash, banked: d.banked || '', oddOk: d.oddOk || '', scanCheck: !!d.scanCheck, created: d.created || '', cis: d.cat === 'contractor' && num(d.cisRate) ? Math.round(num(d.cisLabour || d.amount) * num(d.cisRate)) / 100 : 0 })
  })
  list('genpay').forEach(r => {
    const d = r.data, a = num(d.amount)
    if (!a) return
    // Recurring payments count on each date they fall on, 
    recurDates(d, t).forEach(date => out.push({ key: r.id + date, id: r.id, src: 'genpay', kind: d.dir === 'in' ? 'income' : 'expense', amount: a, date, desc: d.desc || 'Recurring payment', cat: 'repeat', payer: owners.length > 1 ? (d.payer || '') : mine(owners), against: d.against || '', from: '', to: '', job: null, jobName: '' }))
  })
  // Partnership: "Owed between you" notes count only once ticked. A note that A owes B counts as if B had paid A that much.
  if (owners.length > 1) list('iou', r => r.data.ticked && num(r.data.amount) > 0).forEach(r => {
    const d = r.data
    out.push({ key: r.id, id: r.id, src: 'iou', kind: 'transfer', amount: num(d.amount), date: d.date || '', desc: `${d.from} owes ${d.to}${d.desc ? ': ' + d.desc : ''}`, cat: 'iou', payer: d.to, to: d.from, job: null, jobName: '', against: '', from: '' })
  })
  out.push(...openingItems(owners))
  // Names typed with a stray space or different capitals ("Brian " / "brian") are the same partner
  if (owners.length > 1) {
    const same = n => { const t = String(n || '').trim(); return owners.find(o => o.trim().toLowerCase() === t.toLowerCase()) || t }
    out.forEach(it => { it.payer = same(it.payer); it.to = same(it.to); it.against = same(it.against) })
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

// The starting point: lump sums for everything before you started using the app (Settings record, data.opening).
// Kept so older backups still add up; in the sole-trader app the totals are under the owner's name.
export const OPENING_ROWS = [
  { k: 'in', l: 'Money in', kind: 'income', cat: 'other' },
  { k: 'materials', l: 'Materials paid out', kind: 'expense', cat: 'materials' },
  { k: 'wages', l: 'Wages paid out', kind: 'expense', cat: 'wages' },
  { k: 'other', l: 'Other costs', kind: 'expense', cat: 'other' },
]
export const openingOf = () => list('settings')[0]?.data?.opening || null
export function openingItems(owners) {
  const o = openingOf()
  if (!o) return []
  const me = mine(owners), date = o.date || '2000-01-01', out = []
  const base = { id: null, src: 'opening', date, to: '', job: null, jobName: '', against: '', from: '', payer: me }
  OPENING_ROWS.forEach(r => {
    const a = Object.values(o[r.k] || {}).reduce((s, v) => s + num(v), 0)
    if (a > 0) out.push({ ...base, key: `opening-${r.k}`, kind: r.kind, cat: r.cat, amount: a, desc: `Starting point: ${r.l.toLowerCase()}` })
  })
  ;(o.entries || []).forEach((e, i) => {
    const a = num(e.amount)
    if (!a) return
    const row = OPENING_ROWS.find(r => r.k === e.kind) || OPENING_ROWS[0]
    out.push({ ...base, date: e.date || date, key: `opening-entry-${i}`, kind: row.kind, cat: row.cat, amount: a, desc: e.desc || `Starting point: ${row.l.toLowerCase()}` })
  })
  return out
}

// The running totals: money in, money out, profit, and what you've paid yourself.
// Money moved between your own accounts ('transfer') doesn't count either way.
// Partnership: also each partner's position. split = { name: percent }, e.g. { Pete: 50, Brian: 50 }.
// balance > 0 = the business owes them; < 0 = they've had more than their share.
export function tally(items, owners = [], split = null) {
  let moneyIn = 0, moneyOut = 0, drew = 0, unmarked = 0
  const acc = Object.fromEntries(owners.map(n => [n, { name: n, putIn: 0, received: 0, drew: 0, sent: 0, got: 0 }]))
  const isOwner = n => !!acc[n]
  items.forEach(it => {
    const a = it.amount
    if (it.kind === 'expense') { moneyOut += a; if (isOwner(it.payer)) acc[it.payer].putIn += a; else unmarked++ }
    else if (it.kind === 'income') { moneyIn += a; const who = againstOf(it, owners); if (who) acc[who].received += a; else unmarked++ }
    else if (it.kind === 'drawing') { drew += a; if (isOwner(it.to)) acc[it.to].drew += a; if (isOwner(it.payer)) acc[it.payer].sent += a }
    else if (it.kind === 'transfer') { if (isOwner(it.payer)) acc[it.payer].sent += a; if (isOwner(it.to)) acc[it.to].got += a }
  })
  const profit = moneyIn - moneyOut
  const pct = n => split && split[n] != null ? split[n] / 100 : 1 / Math.max(1, owners.length)
  // A job can have its own split (job.data.split = percent for the first partner); everything else uses the business split
  const jobPct = jobSplits()
  const shareOf = n => owners.length < 2 ? profit : items.reduce((t, it) => {
    if (it.kind !== 'income' && it.kind !== 'expense') return t
    const js = it.job && jobPct[it.job]
    const f = js != null ? (n === owners[0] ? js : 100 - js) / 100 : pct(n)
    return t + (it.kind === 'income' ? it.amount : -it.amount) * f
  }, 0)
  const people = owners.map(n => { const p = acc[n], share = shareOf(n); return { ...p, share, pct: Math.round(pct(n) * 100), balance: p.putIn + p.sent + share - p.received - p.drew - p.got } })
  return { moneyIn, moneyOut, profit, drew, left: profit - drew, people, unmarked: owners.length > 1 ? unmarked : 0 }
}

// Jobs with their own profit split: { jobId: percent for the first partner }
export function jobSplits() {
  const out = {}
  list('job', r => r.data.split != null && r.data.split !== '').forEach(r => { const v = Number(r.data.split); if (v >= 0 && v <= 100) out[r.id] = v })
  return out
}

// Who a payment in counts for: who it's set against, or (if that isn't chosen) whose account it went into. '' = not marked.
export const againstOf = (it, owners) => owners.includes(it.against) ? it.against : owners.includes(it.payer) ? it.payer : ''

// Partnership: plain-English "who owes who", plus the settle-up payment that squares it.
// Balances add up to (nearly) zero, so half the gap between the two moving from one to the other leaves both even.
export function settle(people, fmt) {
  const [a, b] = people || []
  if (!a || !b) return { lines: [], pay: null }
  const diff = Math.round((a.balance - b.balance) / 2 * 100) / 100
  if (Math.abs(diff) < 1) return { lines: ['You\'re all square. Nobody owes anybody.'], pay: null }
  const [up, down] = diff > 0 ? [a, b] : [b, a], amount = Math.abs(diff)
  return { lines: [`${down.name} owes ${up.name} ${fmt(amount)}.`], pay: { from: down.name, to: up.name, amount } }
}

// Finished months can be locked so nothing in them changes by accident
export const lockedUntil = () => list('settings')[0]?.data?.lockedUntil || ''
export const isLocked = date => { const l = lockedUntil(); return !!(l && date && date <= l) }
export const lockMsg = date => `Payments up to ${niceUk(lockedUntil())} are locked because that month has been closed off. Unlock it in the Money centre first if you really need to change this.`
const niceUk = s => s ? new Date(s + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

// Another payment with the same amount and either the same description or within 3 days
export function findDuplicate({ amount, desc, date, id }) {
  const a = num(amount), dsc = (desc || '').trim().toLowerCase()
  if (!a) return null
  const day = s => new Date((s || '') + 'T12:00').getTime()
  return list('money', r => r.id !== id && r.data.cat !== 'transfer' && Math.abs(num(r.data.amount) - a) < 0.005 &&
    ((dsc && (r.data.desc || '').trim().toLowerCase() === dsc) || Math.abs(day(r.data.date) - day(date)) <= 3 * 864e5))[0] || null
}

// UK tax year containing a date: 6 April to 5 April
export function taxYear(date = today()) {
  const y = +date.slice(0, 4), start = date >= `${y}-04-06` ? y : y - 1
  return { from: `${start}-04-06`, to: `${start + 1}-04-05`, label: `${start}/${String(start + 1).slice(2)}` }
}

// Money centre maths: every payment in the app, added up for one sole trader.
// There's only one person, so every payment counts as theirs: no marking who paid, no splitting.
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
// The one owner: every payment is theirs
const mine = (owners) => owners[0] || 'Me'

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
    out.push({ key: r.id, id: r.id, src: 'money', kind, amount: a, date: d.date || '', desc: d.desc || '', cat: d.cat, payer: mine(owners), to: d.person || '', job: r.job_id, jobName: jobs[r.job_id] || '', against: d.against || '', from: d.dir === 'in' ? (d.person || clients[r.job_id] || '') : '', receipt: !!d.receipt, vtype: d.vtype || '', vat: num(d.vat), cis: d.cat === 'contractor' && num(d.cisRate) ? Math.round(num(d.cisLabour || d.amount) * num(d.cisRate)) / 100 : 0 })
  })
  list('genpay').forEach(r => {
    const d = r.data, a = num(d.amount)
    if (!a) return
    // Recurring payments count on each date they fall on, 
    recurDates(d, t).forEach(date => out.push({ key: r.id + date, id: r.id, src: 'genpay', kind: d.dir === 'in' ? 'income' : 'expense', amount: a, date, desc: d.desc || 'Recurring payment', cat: 'repeat', payer: mine(owners), against: d.against || '', from: '', to: '', job: null, jobName: '' }))
  })
  out.push(...openingItems(owners))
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
export function tally(items) {
  let moneyIn = 0, moneyOut = 0, drew = 0
  items.forEach(it => {
    if (it.kind === 'expense') moneyOut += it.amount
    else if (it.kind === 'income') moneyIn += it.amount
    else if (it.kind === 'drawing') drew += it.amount
  })
  const profit = moneyIn - moneyOut
  return { moneyIn, moneyOut, profit, drew, left: profit - drew }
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

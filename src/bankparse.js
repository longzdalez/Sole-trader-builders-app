// Reads bank statements downloaded from any UK bank: CSV (every bank offers it) and OFX/QFX (Money/Quicken format).
// Returns [{ date: 'YYYY-MM-DD', desc, amount }] where amount is + for money in and − for money out.
// Pure functions, no app imports, so it can be tested on its own (scripts/test-bankparse.mjs).

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 }
const pad = n => String(n).padStart(2, '0')

export function parseDate(s) {
  s = String(s || '').trim().replace(/^"|"$/g, '')
  let m
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return ok(+m[1], +m[2], +m[3])
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) return ok(year(m[3]), +m[2], +m[1]) // UK: day first
  if ((m = s.match(/^(\d{1,2})[\s-]*([A-Za-z]{3,4})[a-z]*[\s-]*(\d{2,4})/))) return MON[m[2].toLowerCase()] ? ok(year(m[3]), MON[m[2].toLowerCase()], +m[1]) : ''
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})/))) return ok(+m[1], +m[2], +m[3]) // OFX 20261201…
  return ''
}
const year = y => y.length === 2 ? 2000 + +y : +y
const ok = (y, mo, d) => (y > 1990 && y < 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) ? `${y}-${pad(mo)}-${pad(d)}` : ''

export function parseMoney(s) {
  s = String(s ?? '').trim()
  if (!s) return null
  const neg = /^\(.*\)$/.test(s) || /^-|-$|\bDR\b|−/i.test(s)
  const n = parseFloat(s.replace(/[^0-9.]/g, ''))
  return isNaN(n) ? null : (neg ? -n : n)
}

// CSV with quotes, commas inside quotes, and any line endings
export function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean))
}

const find = (head, re, not) => head.findIndex(h => re.test(h) && !(not && not.test(h)))

export function parseCsv(text) {
  const rows = csvRows(text.replace(/^﻿/, ''))
  // The header is the first row with a "date" heading (some banks put account details above it)
  const hi = rows.findIndex(r => r.some(c => /^(transaction |posting |value )?date$|^date\b/i.test(c)))
  let iDate, iDesc = [], iAmt = -1, iIn = -1, iOut = -1, body
  if (hi >= 0) {
    const head = rows[hi].map(h => h.toLowerCase())
    iDate = find(head, /date/)
    iIn = find(head, /paid in|money in|credit|^in$|deposit/)
    iOut = find(head, /paid out|money out|debit|^out$|withdraw/)
    iAmt = find(head, /amount|value|^gbp/, /balance/)
    if (iIn >= 0 && iOut >= 0) iAmt = -1
    // Best description column first: banks name it differently
    const d1 = [/desc/, /details|narrative/, /^name$|payee|counter ?party|merchant/, /^transaction$/].map(re => find(head, re)).find(i => i >= 0) ?? -1
    const d2 = find(head, /reference|memo|notes/)
    iDesc = [d1, d2].filter((x, i, a) => x >= 0 && a.indexOf(x) === i)
    const iType = find(head, /type/)
    body = rows.slice(hi + 1)
    if (!iDesc.length && iType >= 0) iDesc = [iType]
  } else {
    // No headings (e.g. some HSBC files): date, description, amount
    body = rows
    iDate = 0
    iAmt = rows[0] ? rows[0].findIndex((c, i) => i > 0 && /^[-−(£]*[\d,]+\.\d{2}\)?$/.test(c)) : -1
    iDesc = [1]
  }
  const out = []
  for (const r of body) {
    const date = parseDate(r[iDate])
    if (!date) continue
    let amount = null
    if (iAmt >= 0) amount = parseMoney(r[iAmt])
    else {
      const a = parseMoney(r[iIn]), b = parseMoney(r[iOut])
      if (a) amount = Math.abs(a); else if (b) amount = -Math.abs(b)
    }
    if (!amount) continue
    const desc = iDesc.map(i => r[i]).filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim() || 'No description'
    out.push({ date, desc, amount: Math.round(amount * 100) / 100 })
  }
  return out
}

export function parseOfx(text) {
  const out = []
  const tag = (blk, t) => { const m = blk.match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : '' }
  text.split(/<STMTTRN>/i).slice(1).forEach(blk => {
    const date = parseDate(tag(blk, 'DTPOSTED')), amount = parseMoney(tag(blk, 'TRNAMT'))
    if (!date || !amount) return
    const desc = [tag(blk, 'NAME'), tag(blk, 'MEMO')].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ') || 'No description'
    out.push({ date, desc, amount: Math.round(amount * 100) / 100 })
  })
  return out
}

export function parseStatement(name, text) {
  if (/<OFX>|<STMTTRN>/i.test(text) || /\.(ofx|qfx)$/i.test(name)) return parseOfx(text)
  return parseCsv(text)
}

// ---- Hints: what a line probably is, so the person knows what to look at ----
// tone: 'tax' = probably counts for tax, 'maybe' = check it, 'no' = probably not for tax
const R = (re, tone, text) => ({ re, tone, text })
const IN_HINTS = [
  R(/\b(hmrc|hm revenue)\b/i, 'no', 'Tax refund from HMRC: not income'),
  R(/\binterest\b/i, 'maybe', 'Bank interest: goes on your tax return as savings income, not business income'),
  R(/\b(own account|from savings|tfr|transfer|trf|isa|pot|savings)\b/i, 'no', 'Looks like a move between your own accounts: not income'),
  R(/\b(dwp|child benefit|universal credit|pension|refund|cashback|reversal)\b/i, 'no', 'Looks like a refund or benefit: usually not business income'),
]
const OUT_HINTS = [
  R(/\b(hmrc|hm revenue|self assessment)\b/i, 'no', 'Tax paid to HMRC: not a business cost'),
  R(/\b(own account|to savings|tfr|transfer|trf|isa|pot|savings|credit card)\b/i, 'no', 'Looks like a move between your own accounts: not a cost'),
  R(/screwfix|toolstation|travis ?perkins|wickes|b ?& ?q|b and q|jewson|selco|buildbase|huws gray|ridgeons|howdens|topps tiles|tile giant|city plumbing|plumb ?center|wolseley|graham|cef\b|edmundson|tlc direct|yesss|denmans|rexel|electric ?center|bradfords|keyline|mkm|covers|sydenhams|lords|toppstiles|ironmongery|dulux|brewers|crown dec|leyland|johnstone|machine mart|tool ?up|ffx|axminster|amazon business/i, 'tax', 'Builders\' merchant or tool shop: probably a business cost you can claim'),
  R(/\b(shell|bp|esso|texaco|jet|gulf|murco|fuel|diesel|petrol|parking|dart charge|congestion|ulez|tfl|toll|ringgo|paybyphone|justpark|dvla|halfords|kwik ?fit|mot\b|tyres?)\b/i, 'maybe', 'Fuel, parking or van costs: claim the business part'),
  R(/\b(insurance|simply business|hiscox|axa|direct line|aviva|zurich|tradesman saver)\b/i, 'maybe', 'Insurance: claim it if it\'s for the business'),
  R(/\b(ee|o2|vodafone|three|giffgaff|bt\b|virgin media|sky mobile|tesco mobile|id mobile|voxi|lebara)\b/i, 'maybe', 'Phone or internet: claim the business part'),
  R(/\b(skip|hire ?station|speedy|hss|brandon hire|plant hire|sunbelt|lynch)\b/i, 'tax', 'Skip or tool hire: probably a business cost'),
  R(/\b(atm|cash ?machine|cash withdrawal|link\b)/i, 'maybe', 'Cash taken out: only counts if you spent it on the business'),
  R(/netflix|spotify|disney|prime video|now tv|apple\.com|playstation|xbox|deliveroo|just eat|uber eats|mcdonald|kfc|greggs|starbucks|costa|nando|pub\b|bet ?365|paddy ?power|william hill|sky bet|lottery|gym|puregym|the gym/i, 'no', 'Looks personal: not a business cost'),
  R(/tesco|sainsbury|asda|morrisons|aldi|lidl|co-?op|waitrose|iceland|m ?& ?s|marks & spencer/i, 'maybe', 'Supermarket: usually personal, unless you bought things for a job'),
  R(/\b(council tax|mortgage|rent|octopus|british gas|edf|e\.on|ovo|scottish power|water)\b/i, 'maybe', 'Home bill: personal, unless you work from home (ask your accountant)'),
]
export function hintFor(line) {
  const list = line.amount > 0 ? IN_HINTS : OUT_HINTS
  const h = list.find(h => h.re.test(line.desc))
  if (h) return { tone: h.tone, text: h.text }
  return line.amount > 0
    ? { tone: 'tax', text: 'Money in that isn\'t in the app: if it\'s from a customer, it\'s taxable income' }
    : { tone: 'maybe', text: 'Money out that isn\'t in the app: if it was for work, add it to claim it' }
}

// ---- Matching a bank line to something already in the app ----
// Same direction, same amount (to the penny), within 10 days; the closest date wins, and each app entry is used once.
export function matchLines(lines, items, days = 10) {
  const used = new Set(), res = {}
  const DAY = 864e5
  const dist = (a, b) => Math.abs(new Date(a) - new Date(b)) / DAY
  const sorted = [...lines].sort((a, b) => a.date.localeCompare(b.date))
  for (const l of sorted) {
    const dir = l.amount > 0 ? 'income' : 'expense'
    let best = null, bd = 1e9
    for (const it of items) {
      if (used.has(it.key) || !(it.kind === dir || (dir === 'expense' && it.kind === 'drawing') || it.kind === 'transfer')) continue
      if (Math.abs(Math.abs(l.amount) - it.amount) > 0.005) continue
      const d = dist(l.date, it.date)
      if (d <= days && d < bd) { best = it; bd = d }
    }
    if (best) { used.add(best.key); res[l.id] = best }
  }
  return res
}

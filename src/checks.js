// "Looks odd?" – spots payments that are probably mistakes, so they can be checked or fixed.
// Works on ledger allItems(); each flag says why in plain English. "It's right" sets data.oddOk on the payment.
import { today } from './util'

const SHOPS = /screwfix|toolstation|travis|jewson|wickes|b ?& ?q|selco|howdens|topps|builders? merchant|fuel|diesel|petrol|shell|esso|bp |texaco|parking|ulez|congestion|insurance/i
const PAYMENT_WORDS = /\b(stage|deposit|final payment|payment from|paid by|balance|invoice \S+ paid|retention)\b/i
const day = s => new Date((s || '') + 'T12:00').getTime()
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

export function oddities(items) {
  const pay = items.filter(i => i.src === 'money')
  const live = pay.filter(i => !i.oddOk)
  const out = [], seen = new Set()
  const flag = (it, why, tone = 'warn') => { if (seen.has(it.id)) { out.find(o => o.it.id === it.id).why.push(why); return } seen.add(it.id); out.push({ it, why: [why], tone }) }
  const t = day(today())

  // 1. Same amount, same way, within 3 days of each other: possibly entered twice
  const byAmt = {}
  pay.forEach(i => { if (i.kind !== 'transfer') (byAmt[i.kind + '|' + i.amount.toFixed(2)] ||= []).push(i) })
  Object.values(byAmt).forEach(g => {
    if (g.length < 2) return
    g.sort((a, b) => a.date.localeCompare(b.date))
    for (let k = 1; k < g.length; k++) {
      const a = g[k - 1], b = g[k]
      if (Math.abs(day(a.date) - day(b.date)) <= 3 * 864e5) [a, b].forEach(x => !x.oddOk && flag(x, `Same amount as another ${x.kind === 'income' ? 'payment in' : 'cost'} on ${a.date === b.date ? 'the same day' : 'nearly the same day'}. Entered twice?`))
    }
  })
  // 2. Much bigger than usual for that type
  const byCat = {}
  pay.forEach(i => { if (i.kind === 'expense' && i.cat) (byCat[i.cat] ||= []).push(i.amount) })
  live.forEach(i => {
    const g = i.kind === 'expense' && byCat[i.cat]
    if (!g || g.length < 4) return
    const m = median(g)
    if (i.amount >= 200 && i.amount >= m * 5) flag(i, `About ${Math.round(i.amount / m)} times more than your usual ${i.cat === 'vehicle' ? 'car cost' : i.cat || 'cost'}. A typo, like an extra 0?`)
  })
  live.forEach(i => {
    // 3. Probably the wrong way round
    if (i.kind === 'expense' && PAYMENT_WORDS.test(i.desc)) flag(i, 'Sounds like a payment you received, but it\'s saved as money out.')
    if (i.kind === 'income' && SHOPS.test(i.desc)) flag(i, 'Sounds like a cost, but it\'s saved as money in.')
    // 4. Odd dates
    if (!i.date) flag(i, 'No date on it, so it may be missing from your monthly and tax totals.')
    else if (day(i.date) > t + 7 * 864e5) flag(i, 'Dated in the future. Wrong year or month?')
    else if (day(i.date) < t - 3 * 365 * 864e5) flag(i, 'Dated more than 3 years ago. Wrong year?')
    // 5. Read off a receipt photo and never checked
    if (i.scanCheck) flag(i, 'The amount was read from a receipt photo. Check it matches the receipt.', 'info')
  })
  return out.sort((a, b) => b.it.date.localeCompare(a.it.date))
}

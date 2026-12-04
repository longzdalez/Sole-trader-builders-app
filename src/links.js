// Links you send to customers. Everything the customer page needs travels inside the link itself,
// so it works without the cloud. When they reply, their message carries a link back into this app.
import { invoiceTotals } from './pdf'
import { num } from './util'
import { getTheme } from './theme'

export const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const dec = s => { try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) } catch { return null } }
const base = () => location.href.split('#')[0].replace(/[^/]*$/, '')

function biz(b) {
  const th = getTheme() || {}
  return { n: b.name || '', p: b.phone || '', e: b.email || '', c: th.main || th.primary || '#2f7a57', a: th.accent || '#ff9f55' }
}

// A page where the customer reads the quote, ticks any optional extras, accepts and pays a deposit
export function customerLink(inv, job, b) {
  const d = inv.data, t = invoiceTotals(d)
  const L = (d.lines || []).filter(l => l.item || num(l.materials) || num(l.labour))
    .map(l => [l.item || '', l.location || '', +(num(l.materials) + num(l.labour)).toFixed(2), l.optional ? 1 : 0])
  const o = {
    b: biz(b), t: d.type === 'quote' ? 'q' : 'i', no: d.number, dt: d.date, du: d.due, cl: d.clientName || job?.data.client || '',
    j: job?.data.name || '', L, v: num(d.vatRate), tot: +t.total.toFixed(2), pay: b.payLink || '', dep: num(d.depositPct || b.depositPct || 0),
    bank: b.accountNo ? [b.bankName, b.sortCode, b.accountNo] : null, notes: d.notes || '', terms: b.terms || '',
    app: base(), id: inv.id, jid: inv.job_id,
  }
  return base() + 'q.html#' + enc(o)
}

// A form for your website, Facebook page or van: new enquiries come to you by WhatsApp or email
export function enquiryLink(b) {
  return base() + 'enquiry.html#' + enc({ b: biz(b), app: base() })
}

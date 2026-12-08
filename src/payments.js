// Card payments: the owner pastes their own payment link (Stripe, SumUp, Square, PayPal.me...) in Settings.
// It goes on every invoice PDF and in the messages sent to clients, so they can pay by card.
// PayPal.me links get the amount added, so the client doesn't have to type it.
export function payUrl(b, amount) {
  let u = (b?.payLink || '').trim()
  if (!u) return ''
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u
  if (/paypal\.me\//i.test(u) && amount > 0) {
    u = u.replace(/\/+$/, '')
    if (!/\/[\d.]+[A-Z]{0,3}$/.test(u)) u += '/' + amount.toFixed(2) + 'GBP'
  }
  // Monzo.me links take the amount too: monzo.me/name/12.50
  if (/monzo\.me\//i.test(u) && amount > 0) {
    u = u.replace(/\/+$/, '')
    if (!/\/[\d.]+$/.test(u.split('?')[0])) u += '/' + amount.toFixed(2)
  }
  return u
}

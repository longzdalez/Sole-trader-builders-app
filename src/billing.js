// Free trial and paid subscription.
//
// How it works:
// - Everyone gets a free trial (TRIAL_DAYS) from the first time they open the app. No card needed.
// - After that, the app asks them to subscribe. Their jobs and money stay on the phone, and Settings
//   (backup, accountant spreadsheet) stays open, so nobody is ever locked out of their own records.
// - Payment goes through Google Play billing, using the Digital Goods API that Chrome gives the
//   Android app (a Trusted Web Activity with playBilling switched on in android/twa-manifest.json).
// - On iPhone (the Capacitor app in ios/), payment goes through Apple, using RevenueCat to handle receipts.
// - On the website (not the Play or iPhone app) there is no way to pay, so the paywall links to Google Play.
//
// Settings live in public/config.js under APP_CONFIG.billing. While `enabled` is false the app
// is completely free, so this code can go live before the Play products exist.
import { useEffect, useSyncExternalStore } from 'react'

const cfg = { enabled: false, trialDays: 30, products: [], verifyUrl: '', playUrl: '', revenuecatAppleKey: '', entitlement: 'pro', ...(window.APP_CONFIG?.billing || {}) }
export const isIos = () => !!(window.Capacitor?.isNativePlatform?.() && window.Capacitor.getPlatform() === 'ios')
const PLAY = 'https://play.google.com/billing'
const DAY = 864e5
const LS_TRIAL = 'st_trial_start'
const LS_SUB = 'st_sub'
const OFFLINE_GRACE = 14 * DAY // how long a past successful check counts when the phone can't reach Google

export const billingEnabled = !!cfg.enabled
export const TRIAL_DAYS = Number(cfg.trialDays) || 30
export const PLAY_URL = cfg.playUrl || ''

function read(k) { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage full or blocked */ } }

// When the trial started. Set once, the first time the app runs with billing on.
export function trialStart() {
  let t = read(LS_TRIAL)
  if (!t) { t = Date.now(); write(LS_TRIAL, t) }
  return t
}
export function trialDaysLeft(now = Date.now()) {
  return Math.max(0, Math.ceil((trialStart() + TRIAL_DAYS * DAY - now) / DAY))
}

// ---- live state shared with React ----
let state = { checked: false, canPay: false, sub: read(LS_SUB), products: [], busy: false, error: '' }
const listeners = new Set()
const set = patch => { state = { ...state, ...patch }; listeners.forEach(l => l()) }
const subscribe = l => { listeners.add(l); return () => listeners.delete(l) }

// Who can use the app right now
export function access(s = state, now = Date.now()) {
  if (!billingEnabled) return { ok: true, why: 'free' }
  const sub = s.sub
  if (sub?.active && now - (sub.checkedAt || 0) < OFFLINE_GRACE) return { ok: true, why: 'subscribed', sub }
  const left = trialDaysLeft(now)
  if (left > 0) return { ok: true, why: 'trial', left }
  return { ok: false, why: 'ended' }
}

export function useBilling() {
  const s = useSyncExternalStore(subscribe, () => state)
  useEffect(() => { if (billingEnabled && !s.checked) refresh() }, [s.checked])
  return { ...s, access: access(s), buy, refresh, restore, manage, store: isIos() ? 'Apple' : 'Google Play' }
}

let svc = null
async function service() {
  if (svc) return svc
  if (!('getDigitalGoodsService' in window)) return null
  try { svc = await window.getDigitalGoodsService(PLAY) } catch { svc = null }
  return svc
}

async function verify(itemId, purchaseToken) {
  // With a verify server set up (see supabase/functions/play-verify), Google is asked directly whether the
  // subscription is live, and new purchases are acknowledged there. Without one, the phone's own list is trusted.
  if (!cfg.verifyUrl) return { active: true }
  const r = await fetch(cfg.verifyUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ itemId, purchaseToken }) })
  if (!r.ok) throw new Error('Could not check your subscription. Please try again.')
  return r.json()
}

// ---- iPhone: Apple in-app purchases through RevenueCat ----
let rcReady = false, rcPackages = {}
async function rc() {
  const { Purchases } = await import('@revenuecat/purchases-capacitor')
  if (!rcReady) { await Purchases.configure({ apiKey: cfg.revenuecatAppleKey }); rcReady = true }
  return Purchases
}
function rcApply(info) {
  const ent = info?.entitlements?.active?.[cfg.entitlement]
  const sub = ent ? { active: true, item: ent.productIdentifier, expires: ent.expirationDate || null, checkedAt: Date.now() } : null
  write(LS_SUB, sub)
  return sub
}
async function refreshIos() {
  try {
    const P = await rc()
    const [{ customerInfo }, offerings] = await Promise.all([P.getCustomerInfo(), P.getOfferings()])
    const pkgs = offerings?.current?.availablePackages || []
    rcPackages = Object.fromEntries(pkgs.map(p => [p.identifier, p]))
    const products = pkgs.map(p => ({ itemId: p.identifier, title: p.product.title, price: { currency: p.product.currencyCode, value: String(p.product.price) }, subscriptionPeriod: p.product.subscriptionPeriod }))
    set({ checked: true, canPay: true, products, sub: rcApply(customerInfo), error: '' })
  } catch (e) { set({ checked: true, canPay: true, error: '' }); console.warn('billing refresh (iOS)', e) }
}

// Ask Google Play (or Apple) what this phone has bought, and load the prices to show
export async function refresh() {
  if (!billingEnabled) return
  if (isIos()) return refreshIos()
  const s = await service()
  if (!s) { set({ checked: true, canPay: false }); return }
  try {
    const [details, purchases] = await Promise.all([
      cfg.products.length ? s.getDetails(cfg.products) : [],
      s.listPurchases(),
    ])
    let sub = null
    for (const p of purchases.filter(p => cfg.products.includes(p.itemId))) {
      try {
        const v = await verify(p.itemId, p.purchaseToken)
        if (v.active) { sub = { active: true, item: p.itemId, token: p.purchaseToken, expires: v.expires || null, checkedAt: Date.now() }; break }
      } catch { /* try the next one */ }
    }
    if (!sub && purchases.length === 0) write(LS_SUB, null)
    if (sub) write(LS_SUB, sub)
    set({ checked: true, canPay: true, products: details, sub: sub || (purchases.length ? state.sub : null), error: '' })
  } catch (e) {
    // Offline or Play not ready: keep the last known subscription (access() applies the grace period)
    set({ checked: true, canPay: true, error: '' })
    console.warn('billing refresh', e)
  }
}

// Start the Google Play purchase sheet for one product
export async function buy(itemId) {
  set({ busy: true, error: '' })
  try {
    if (isIos()) {
      const P = await rc()
      const { customerInfo } = await P.purchasePackage({ aPackage: rcPackages[itemId] })
      const sub = rcApply(customerInfo)
      if (!sub) throw new Error("Apple didn't confirm the payment. Try Restore.")
      set({ sub, busy: false })
      return true
    }
    if (!(await service())) throw new Error('Payments only work in the app from Google Play.')
    const req = new PaymentRequest(
      [{ supportedMethods: PLAY, data: { sku: itemId } }],
      { total: { label: 'Total', amount: { currency: 'GBP', value: '0' } } },
    )
    const res = await req.show()
    const { purchaseToken } = res.details
    const v = await verify(itemId, purchaseToken)
    await res.complete(v.active ? 'success' : 'fail')
    if (!v.active) throw new Error("Google Play didn't confirm the payment. You haven't been charged twice; try Restore.")
    const sub = { active: true, item: itemId, token: purchaseToken, expires: v.expires || null, checkedAt: Date.now() }
    write(LS_SUB, sub)
    set({ sub, busy: false })
    return true
  } catch (e) {
    const cancelled = e?.name === 'AbortError' || e?.userCancelled || /cancel/i.test(e?.code || '')
    set({ busy: false, error: cancelled ? '' : (e?.message || 'Payment did not go through.') })
    return false
  }
}

// "Already paid?": ask the store again (Apple needs an explicit restore)
export async function restore() {
  if (!isIos()) return refresh()
  set({ busy: true, error: '' })
  try { const P = await rc(); const { customerInfo } = await P.restorePurchases(); set({ sub: rcApply(customerInfo), busy: false }) }
  catch (e) { set({ busy: false, error: e?.message || 'Could not restore.' }) }
}

// The store's own page for cancelling or changing the plan
export function manage() {
  if (isIos()) { window.open('https://apps.apple.com/account/subscriptions', '_blank'); return }
  const pkg = cfg.packageId || 'io.github.longzdalez.soletraderbuilders'
  const sku = state.sub?.item ? `&sku=${encodeURIComponent(state.sub.item)}` : ''
  window.open(`https://play.google.com/store/account/subscriptions?package=${pkg}${sku}`, '_blank')
}

// "£11.99 a month" from Digital Goods item details
export function priceLabel(d) {
  if (!d?.price) return ''
  const amt = new Intl.NumberFormat('en-GB', { style: 'currency', currency: d.price.currency }).format(Number(d.price.value))
  const per = { P1W: 'a week', P1M: 'a month', P3M: 'every 3 months', P6M: 'every 6 months', P1Y: 'a year', P12M: 'a year' }[d.subscriptionPeriod] || ''
  return per ? `${amt} ${per}` : amt
}

// The subscribe page, the Subscription card in Settings, and the "days left" strip.
import { useBilling, billingEnabled, priceLabel, PLAY_URL, TRIAL_DAYS } from './billing'
import { Icon, Logo, TopBar } from './ui'
import { nav, back } from './router'
import { niceDate } from './util'

const PERKS = [
  'Unlimited jobs, quotes and invoices',
  'Materials, schedule, hours and snag lists',
  'Receipt scanning and money forecast',
  'Tax figures and accountant spreadsheet',
  'Voice entry on every page',
]

function Plans() {
  const b = useBilling()
  if (!b.canPay) {
    return <>
      <p className="small muted">Subscriptions are taken through Google Play. Install the app from Google Play on this phone, then come back to this page. Your trial carries on there.</p>
      {PLAY_URL && <a className="btn primary wide" href={PLAY_URL} target="_blank" rel="noreferrer"><Icon name="right" size={18} /> Get it on Google Play</a>}
    </>
  }
  const products = b.products.length ? b.products : []
  return <>
    {products.length === 0 && <p className="small muted">Loading prices from Google Play…</p>}
    <div className="plan-list">
      {products.map(p => (
        <button key={p.itemId} className={'btn wide ' + (['P1Y', 'P12M'].includes(p.subscriptionPeriod) ? 'orange' : 'primary')} disabled={b.busy} onClick={() => b.buy(p.itemId)}>
          {p.title?.replace(/\s*\(.*\)$/, '') || 'Subscribe'} · {priceLabel(p)}
        </button>
      ))}
    </div>
    <button className="btn ghost wide" disabled={b.busy} onClick={b.restore}>Already paid? Restore</button>
    {b.error && <p className="error">{b.error}</p>}
    <p className="small muted" style={{ marginBottom: 0 }}>Cancel any time in {b.store === 'Apple' ? 'your Apple ID settings' : 'Google Play'}. Your records always stay on your phone.</p>
  </>
}

// Full page. Shown at #/subscribe, and in place of every page once the trial has ended.
export function Paywall({ ended }) {
  const b = useBilling()
  const a = b.access
  return (
    <div className="page">
      {!ended && <TopBar title="Subscription" onBack={() => back('/settings')} />}
      <main className="content paywall">
        <div className="paywall-head">
          <Logo big />
          <h1>{a.why === 'subscribed' ? "You're subscribed" : ended ? 'Your free trial has ended' : `${a.left} free ${a.left === 1 ? 'day' : 'days'} left`}</h1>
          <p className="muted">{a.why === 'subscribed' ? 'Thanks for supporting the app.' : ended ? 'Subscribe to keep adding jobs, quotes and invoices. Everything you entered is safe on this phone.' : `Everything is free for your first ${TRIAL_DAYS} days. Subscribe whenever you're ready.`}</p>
        </div>
        {a.why !== 'subscribed' && <>
          <section className="card">
            <ul className="perks">{PERKS.map(p => <li key={p}><Icon name="check" size={18} /> {p}</li>)}</ul>
          </section>
          <section className="card"><Plans /></section>
        </>}
        {a.why === 'subscribed' && <section className="card">
          <p className="small" style={{ marginTop: 0 }}>{a.sub?.expires ? `Renews or ends on ${niceDate(a.sub.expires.slice(0, 10))}.` : `Renews automatically through ${b.store}.`}</p>
          <button className="btn ghost wide" onClick={b.manage}>Manage in {b.store === 'Apple' ? 'Apple settings' : 'Google Play'}</button>
        </section>}
        {ended && <section className="card">
          <div className="card-head"><h2>Your records</h2></div>
          <p className="small muted" style={{ marginTop: 0 }}>You can still back up your data and send your accountant spreadsheet without subscribing.</p>
          <button className="btn ghost wide" onClick={() => nav('/settings')}><Icon name="share" size={18} /> Back up or export</button>
        </section>}
      </main>
    </div>
  )
}

// Card at the top of Settings
export function SubscriptionCard() {
  const b = useBilling()
  if (!billingEnabled) return null
  const a = b.access
  return (
    <button className="card help-link" onClick={() => nav('/subscribe')}>
      <span className="q-ic green"><Icon name="money" size={24} /></span>
      <span><b>Subscription</b><br /><span className="small muted">
        {a.why === 'subscribed' ? `Subscribed through ${b.store}` : a.why === 'trial' ? `Free trial: ${a.left} ${a.left === 1 ? 'day' : 'days'} left` : 'Trial ended. Tap to subscribe'}
      </span></span>
      <Icon name="right" size={20} />
    </button>
  )
}

// Small strip in the last week of the trial
export function TrialBar() {
  const b = useBilling()
  const a = b.access
  if (!billingEnabled || a.why !== 'trial' || a.left > 7) return null
  return (
    <button className="trial-bar" onClick={() => nav('/subscribe')}>
      {a.left} free {a.left === 1 ? 'day' : 'days'} left · <b>Subscribe</b>
    </button>
  )
}

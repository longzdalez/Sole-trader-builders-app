import { P } from '../trades'
import { openFeedback } from '../feedback'
import { useRef, useState, useEffect } from 'react'
import { put, useRecord, signIn, signUp, signOut, cloudEnabled, useStatus, supabase } from '../store'
import { Icon, TopBar, Field } from '../ui'
import { nav, back } from '../router'
import { BackupCard } from '../Backup'
import { accountantCsv } from './Money'
import { shareOrDownload } from '../files'
import { THEMES, getTheme, saveTheme, randomTheme } from '../theme'
import { TRADE_LIST, setMyTrades, setActiveTrade } from '../trades'
import { useTrade } from '../useTrade'
import { useBrand, DEFAULT_NAME } from '../brand'
import { canNotify, remindersOn, enableReminders, disableReminders } from '../reminders'
import { enquiryLink } from '../links'
import { shareText } from '../files'

function RemindersCard() {
  const [on, setOn] = useState(remindersOn())
  const [err, setErr] = useState('')
  return (
    <section className="card">
      <div className="card-head"><h2>Reminders</h2></div>
      <div className="toggle-row">
        <span><b>Reminders</b><br /><span className="small muted">A phone notification 2 days before any material, to-do or schedule item marked red (urgent), and at the time you pick when you tap the bell on a to-do</span></span>
        <button className={'switch' + (on ? ' on' : '')} aria-pressed={on} disabled={!canNotify()} onClick={async () => {
          setErr('')
          if (on) { disableReminders(); setOn(false); return }
          try { await enableReminders(); setOn(true) } catch (e) { setErr(e.message) }
        }} />
      </div>
      {!canNotify() && <p className="small muted">This phone's browser can't show reminders. Open the app in Chrome to use them.</p>}
      {err && <p className="error">{err}</p>}
      <p className="small muted" style={{ marginBottom: 0 }}>Reminders appear when you open the app, and on most Android phones once or twice a day in the background as well.</p>
    </section>
  )
}

export function applyDisplay() {
  const c = document.documentElement.classList
  c.toggle('big-text', localStorage.getItem(P + 'big') === '1')
  c.toggle('contrast', localStorage.getItem(P + 'contrast') === '1')
}

function Toggle({ k, label, sub }) {
  const [on, setOn] = useState(localStorage.getItem(k) === '1')
  return (
    <div className="toggle-row">
      <span><b>{label}</b>{sub && <><br /><span className="small muted">{sub}</span></>}</span>
      <button className={'switch' + (on ? ' on' : '')} aria-pressed={on} onClick={() => { localStorage.setItem(k, on ? '0' : '1'); setOn(!on); applyDisplay() }} />
    </div>
  )
}

function taxYears() {
  const d = new Date(), y = d.getMonth() > 3 || (d.getMonth() === 3 && d.getDate() >= 6) ? d.getFullYear() : d.getFullYear() - 1
  return [y, y - 1, y - 2].map(s => ({ label: `${s}/${String(s + 1).slice(2)}`, from: `${s}-04-06`, to: `${s + 1}-04-05` }))
}

function AccountantCard() {
  const years = taxYears()
  const [i, setI] = useState(0)
  const [msg, setMsg] = useState('')
  return (
    <section className="card">
      <div className="card-head"><h2>For your accountant</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>Makes a spreadsheet of every payment in and out across all jobs for the tax year, with VAT and CIS amounts. It opens in Excel or Google Sheets.</p>
      <div className="chips" style={{ marginBottom: 12 }}>{years.map((y, j) => <button key={y.label} className={'chip' + (i === j ? ' on' : '')} onClick={() => setI(j)}>Tax year {y.label}</button>)}</div>
      <button className="btn primary wide" onClick={async () => {
        const { file, count } = accountantCsv(years[i].from, years[i].to)
        const r = await shareOrDownload(file, 'Accounts')
        setMsg(r === 'cancelled' ? '' : `${count} payments exported.${r === 'downloaded' ? ' Saved in Downloads.' : ''}`)
      }}><Icon name="share" size={18} /> Send spreadsheet</button>
      {msg && <p className="small muted" style={{ marginBottom: 0 }}>{msg}</p>}
    </section>
  )
}


// The trades you do. Tick as many as you like; switch between them from the home page.
function TradesCard() {
  const { trade, mine } = useTrade()
  const ids = mine.map(t => t.id)
  const toggle = id => {
    if (ids.includes(id)) { if (ids.length === 1) return alert('Keep at least one trade.'); setMyTrades(ids.filter(x => x !== id)) }
    else setMyTrades([...ids, id])
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Your trades</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>Tick every trade you do. Each one has its own colours, materials, calculators and shops. Switch between them from the top of the home page.</p>
      <div className="trade-grid">{TRADE_LIST.map(t => {
        const on = ids.includes(t.id)
        return <button key={t.id} className={'trade-tile' + (on ? ' on' : '')} style={{ '--tc': t.theme.main, '--ta': t.theme.accent }} onClick={() => toggle(t.id)} aria-pressed={on}>
          <span className="trade-sw"><i /><i /></span><b>{t.label}</b>{on && <Icon name="check" size={18} stroke={3} />}
        </button>
      })}</div>
      {mine.length > 1 && <><h3 className="sub-h">Working in now</h3>
        <div className="pk-presets">{mine.map(t => <button key={t.id} className={'chip' + (t.id === trade.id ? ' on' : '')} onClick={() => setActiveTrade(t.id)}>{t.label}</button>)}</div></>}
    </section>
  )
}

// Pick the colours for the whole app: a ready-made theme, your own two colours, or a random pair
function ThemeCard() {
  const { trade, mine } = useTrade()
  const [t, setT] = useState(getTheme())
  useEffect(() => { setT(getTheme()) }, [trade.id])
  const pick = th => { setT(th); saveTheme(th) }
  const Swatch = ({ th }) => <span className="th-sw"><i style={{ background: th.main }} /><i style={{ background: th.accent }} /></span>
  return (
    <section className="card theme-card">
      <div className="card-head"><h2>Colours</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>{mine.length > 1 ? <>These are the colours for <b>{trade.label}</b>. Each of your trades keeps its own. </> : 'Change the colour of the whole app. '}Pick a theme, choose your own two colours, or tap Surprise me.</p>
      <div className="th-grid">
        {THEMES.map(th => <button key={th.k} className={'th-btn' + (t.k === th.k ? ' on' : '')} onClick={() => pick(th)}><Swatch th={th} /><span>{th.l}</span></button>)}
      </div>
      <h3 className="sub-h">Your own colours</h3>
      <div className="two">
        <label className="field th-pick"><span>Main colour</span><input type="color" value={t.main} onChange={e => pick({ k: 'custom', main: e.target.value, accent: t.accent })} /></label>
        <label className="field th-pick"><span>Accent colour</span><input type="color" value={t.accent} onChange={e => pick({ k: 'custom', main: t.main, accent: e.target.value })} /></label>
      </div>
      <div className="two">
        <button className="btn orange" onClick={() => pick(randomTheme())}>Surprise me</button>
        <button className="btn ghost" onClick={() => pick(trade.theme)}>Back to {trade.label.toLowerCase()} colours</button>
      </div>
    </section>
  )
}

// The business name (shown in the logo and on invoices) and the owner's own name
export function YourBusinessCard({ intro }) {
  const s = useSettings()
  const { letters } = useBrand()
  const b = s.business
  return (
    <section className="card">
      <div className="card-head"><h2>Your business</h2></div>
      {intro && <p className="small muted" style={{ marginTop: 0 }}>{intro}</p>}
      <Field label="Business name" value={b.name} placeholder={DEFAULT_NAME} onChange={v => setS({ business: { ...b, name: v } })} />
      <p className="small muted" style={{ marginTop: -4 }}>Shows at the top of the app and on your invoices and quotes. The little house logo shows <b>{letters}</b>.</p>
      <Field label="Your name" value={s.myName} placeholder="e.g. Dave" onChange={v => setS({ myName: v })} />
      <p className="small muted" style={{ margin: '-4px 0 0' }}>Used to say hello on the home page, and for money you pay yourself.</p>
    </section>
  )
}

export function useSettings() {
  const r = useRecord('settings')
  const d = r?.data || {}
  // One owner only: the person running the business. owners stays a list so the money maths can use it.
  const me = (d.myName || '').trim() || 'Me'
  return { ...d, me, owners: [me], business: d.business || {} }
}
const setS = patch => put('settings', patch, { id: 'settings' })

export function SignIn() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async fn => {
    setErr(''); setBusy(true)
    try { await fn(email.trim(), pw) } catch (e) {
      setErr(/confirm/i.test(e.message) ? 'Please open the email Supabase sent you and press the confirm link, then try again.' : e.message)
    }
    setBusy(false)
  }
  return (
    <div className="signin">
      <p className="small">Sign in with your email and password to keep everything safe online and see it on any phone.</p>
      <Field label="Email" type="email" value={email} onChange={setEmail} live />
      <label className="field"><span>Password</span><input type="password" value={pw} onChange={e => setPw(e.target.value)} /></label>
      {err && <p className="error">{err}</p>}
      <button className="btn primary wide" disabled={busy} onClick={() => go(signIn)}>Sign in</button>
      <button className="btn ghost wide" disabled={busy} onClick={() => { if (pw.length < 6) return setErr('Use a password of at least 6 characters'); go(signUp) }}>First time? Create your login</button>
    </div>
  )
}

// Cloud backup: optional. The app works fully without it; signing in copies everything on this phone up to your own private space.
function CloudCard() {
  const st = useStatus()
  const [email, setEmail] = useState('')
  useEffect(() => { if (st.signedIn) supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email || '')) }, [st.signedIn])
  if (!cloudEnabled) return null
  return (
    <section className="card">
      <div className="card-head"><h2>Cloud backup</h2></div>
      {st.signedIn ? <>
        <p className="small" style={{ marginTop: 0 }}><b>{st.error ? 'Not backed up right now' : st.syncing ? 'Backing up…' : 'Everything is backed up'}</b>{email ? ` · ${email}` : ''}</p>
        {st.error && <p className="error">{st.error}</p>}
        <p className="small muted">Your jobs, money, quotes and photos are copied to your own private space online. Sign in with the same email on a new phone and it all comes back. Only you can see it.</p>
        <button className="btn ghost wide" onClick={() => { if (confirm('Sign out of cloud backup? Everything stays on this phone.')) signOut() }}>Sign out</button>
      </> : <SignIn />}
    </section>
  )
}

export default function Settings() {
  const s = useSettings()
  const b = s.business
  const logo = useRef()
  const setB = patch => setS({ business: { ...b, ...patch } })
  const onLogo = e => {
    const f = e.target.files[0]; if (!f) return
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 500 / Math.max(img.width, img.height))
      const c = document.createElement('canvas'); c.width = img.width * scale; c.height = img.height * scale
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      setB({ logo: c.toDataURL('image/png') })
    }
    img.src = URL.createObjectURL(f)
  }
  return (
    <div className="page">
      <TopBar title="Settings" onBack={() => back('/')} />
      <main className="content">
        <button className="card bk-entry fb-entry" onClick={openFeedback}><span className="q-ic orange"><Icon name="chat" size={24} /></span><span><b>Send feedback</b><br /><span className="small muted">Found a problem or have an idea? Tell us.</span></span><Icon name="right" size={20} /></button>
        <button className="card help-link" onClick={() => nav('/help')}>
          <span className="q-ic green"><Icon name="docs" size={24} /></span>
          <span><b>How to use the app</b><br /><span className="small muted">Simple steps for everything</span></span>
          <Icon name="right" size={20} />
        </button>
        <TradesCard />
        <YourBusinessCard />
        <ThemeCard />
        <CloudCard />
        <BackupCard />
        <RemindersCard />
        <AccountantCard />

        <section className="card">
          <div className="card-head"><h2>Easier to read</h2></div>
          <Toggle k={P + 'big'} label="Bigger text" sub="Makes everything a bit larger" />
          <Toggle k={P + 'contrast'} label="Stronger contrast" sub="Darker text and outlines, easier in sunlight" />
        </section>

        <section className="card">
          <div className="card-head"><h2>Business details for invoices</h2></div>
          <div className="logo-pick" onClick={() => logo.current.click()}>
            {b.logo ? <img src={b.logo} alt="Logo" /> : <span><Icon name="upload" /> Add your logo</span>}
          </div>
          <input ref={logo} type="file" accept="image/*" hidden onChange={onLogo} />
          {b.logo && <button className="btn ghost small" onClick={() => setB({ logo: '' })}>Remove logo</button>}
          <Field label="Address" value={b.address} onChange={v => setB({ address: v })} multiline />
          <div className="two">
            <Field label="Phone" type="tel" value={b.phone} onChange={v => setB({ phone: v })} />
            <Field label="Second phone" type="tel" value={b.phone2} onChange={v => setB({ phone2: v })} />
          </div>
          <Field label="Email" type="email" value={b.email} onChange={v => setB({ email: v })} />
          <Field label="VAT number (if registered)" value={b.vatNo} onChange={v => setB({ vatNo: v })} />
          <h3 className="sub-h">Bank details</h3>
          <Field label="Account name" value={b.bankName} onChange={v => setB({ bankName: v })} />
          <div className="two">
            <Field label="Sort code" value={b.sortCode} onChange={v => setB({ sortCode: v })} inputMode="numeric" />
            <Field label="Account number" value={b.accountNo} onChange={v => setB({ accountNo: v })} inputMode="numeric" />
          </div>
          <h3 className="sub-h">Card payments</h3>
          <Field label="Your payment link" value={b.payLink} placeholder="e.g. buy.stripe.com/... or paypal.me/yourname" onChange={v => setB({ payLink: v })} inputMode="url" />
          <p className="small muted" style={{ marginTop: -4 }}>Paste a payment link from Stripe, SumUp, Square or PayPal. It goes on every invoice as a <b>Pay by card</b> button, and in the messages you send clients. PayPal.me and Monzo.me links fill in the amount for them.</p>
          <Field label="Deposit % on quotes (optional)" value={b.depositPct} placeholder="e.g. 25" inputMode="decimal" onChange={v => setB({ depositPct: v })} />
          <h3 className="sub-h">Reviews and enquiries</h3>
          <Field label="Your Google review link" value={b.reviewLink} placeholder="e.g. g.page/r/..." inputMode="url" onChange={v => setB({ reviewLink: v })} />
          <p className="small muted" style={{ marginTop: -4 }}>In Google Maps, open your business profile and tap <b>Ask for reviews</b> to copy it. The app then offers to ask customers when a job is finished or paid.</p>
          <div className="enq-box">
            <b>Your enquiry form</b>
            <p className="small muted">Put this link on your website, Facebook page, Google profile or van QR code. Customers fill it in and it comes to you by WhatsApp or email. Tap the link in their message and it becomes a new job.</p>
            <div className="two">
              <button className="btn ghost" onClick={() => shareText(enquiryLink(b), 'Ask for a quote')}><Icon name="share" size={16} /> Share link</button>
              <button className="btn ghost" onClick={() => window.open(enquiryLink(b))}>See the form</button>
            </div>
            {!b.phone && !b.email && <p className="small" style={{ color: 'var(--danger, #c33)' }}>Add your phone or email above first, so enquiries can reach you.</p>}
          </div>
          <Field label="Payment terms / notes on every invoice" value={b.terms} onChange={v => setB({ terms: v })} multiline placeholder="e.g. Payment due within 14 days. Thank you for your business." />
        </section>

        <section className="card">
          <div className="card-head"><h2>Put the app on your home screen</h2></div>
          <ol className="small steps">
            <li>Open this page in <b>Chrome</b> (or the Huawei browser).</li>
            <li>Tap the <b>⋮ menu</b>, then <b>Add to Home screen</b> or <b>Install app</b>.</li>
            <li>Open the app from the new icon. To add files from WhatsApp or email, press <b>Share</b> on the file and choose this app.</li>
          </ol>
        </section>
        <p className="hint">{b.name || DEFAULT_NAME} · sole trader version 1.0 (30 Nov 2026)</p>
      </main>
    </div>
  )
}

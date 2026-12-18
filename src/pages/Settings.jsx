import { P } from '../trades'
import { enablePush, disablePush, testPush, pushOn, pushPossible } from '../push'
import { openFeedback } from '../feedback'
import { useRef, useState, useEffect } from 'react'
import { put, list, useRecord, signIn, signUp, signOut, cloudEnabled, useStatus, supabase, team, createInvite, joinTeam, leaveTeam } from '../store'
import { Icon, TopBar, Field, Sheet } from '../ui'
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
  const [lock, setLock] = useState(pushOn())
  const [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const st = useStatus()
  const turnOnLock = async () => { setErr(''); setMsg(''); setBusy(true); try { await enablePush(); setLock(true); setMsg('Lock-screen reminders are on.') } catch (e) { setErr(e.message) } setBusy(false) }
  return (
    <section className="card">
      <div className="card-head"><h2>Reminders</h2></div>
      <div className="toggle-row">
        <span><b>Reminders</b><br /><span className="small muted">A phone notification 2 days before any material, to-do or schedule item marked red (urgent), and at the time you pick when you tap the bell on a to-do</span></span>
        <button className={'switch' + (on ? ' on' : '')} aria-pressed={on} disabled={!canNotify()} onClick={async () => {
          setErr(''); setMsg('')
          if (on) { disableReminders(); await disablePush(); setOn(false); setLock(false); return }
          try { await enableReminders(); setOn(true); if (pushPossible() && st.signedIn) await turnOnLock() } catch (e) { setErr(e.message) }
        }} />
      </div>
      {on && pushPossible() && <div className="toggle-row">
        <span><b>🔔 On your lock screen</b><br /><span className="small muted">{st.signedIn ? 'Reminders arrive like a text message, on time, even when the app is closed' : 'Sign in to Cloud backup (above) to get reminders on your lock screen when the app is closed'}</span></span>
        <button className={'switch' + (lock ? ' on' : '')} aria-pressed={lock} disabled={!st.signedIn || busy} onClick={async () => { if (lock) { await disablePush(); setLock(false); setMsg('') } else turnOnLock() }} />
      </div>}
      {on && lock && <button className="btn ghost wide" disabled={busy} onClick={async () => { setErr(''); setMsg(''); setBusy(true); try { await testPush(); setMsg('Test sent. Lock your phone: it should pop up in a few seconds.') } catch (e) { setErr(e.message) } setBusy(false) }}>Send a test to this phone</button>}
      {!canNotify() && <p className="small muted">This phone's browser can't show reminders. Open the app in Chrome to use them.</p>}
      {msg && <p className="bk-msg">{msg}</p>}
      {err && <p className="error">{err}</p>}
      <p className="small muted" style={{ marginBottom: 0 }}>{lock ? 'Lock-screen reminders come from TradeSolo\'s server, so they arrive on time even with the app closed. They show like a text message, not a ringing alarm.' : 'Without lock-screen reminders, they appear when you open the app, and on most Android phones once or twice a day in the background.'}</p>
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
      <p className="small muted" style={{ marginTop: 0 }}>Tick every trade you do. Each one has its own colours, materials, calculators and shops. Switch between them at the top of Settings.</p>
      <div className="trade-grid">{TRADE_LIST.map(t => {
        const on = ids.includes(t.id)
        return <button key={t.id} className={'trade-tile' + (on ? ' on' : '')} style={{ '--tc': t.theme.main, '--ta': t.theme.accent }} onClick={() => toggle(t.id)} aria-pressed={on}>
          <span className="trade-sw"><i /><i /></span><b>{t.label}</b>{on && <Icon name="check" size={18} stroke={3} />}
        </button>
      })}</div>
    </section>
  )
}

// The trade you're working in now (this used to be the switch at the top of the home page). Top of Settings; folds like the rest, showing the current trade.
function WorkingInCard() {
  const { trade, mine } = useTrade()
  return <section className="card working-in">
    <div className="card-head"><h2>Working in: <span className="wi-now">{trade.label}</span></h2></div>
    <div className="trade-pick">{mine.map(t => <button key={t.id} className={'trade-opt' + (t.id === trade.id ? ' on' : '')} style={{ '--tc': t.theme.main, '--ta': t.theme.accent }} onClick={() => setActiveTrade(t.id)}>
      <span className="trade-sw"><i /><i /></span><b>{t.label}</b>{t.id === trade.id && <Icon name="check" size={18} stroke={3} />}
    </button>)}</div>
    <p className="small muted" style={{ margin: '8px 0 0' }}>The colours, materials, calculators and shops change with it. Add or remove trades in Your trades below.</p>
  </section>
}

// Settings cards fold shut so the page is short: tap a card's title to open it. Remembers what's open while you're here.
function foldClick(e) {
  const head = e.target.closest('.card-head')
  if (!head || e.target.closest('button, a, input, select, label')) return
  const card = head.closest('.card')
  if (!card || card.classList.contains('no-fold')) return
  card.classList.toggle('fold-open')
  head.setAttribute('aria-expanded', card.classList.contains('fold-open'))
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

// Partnership mode (Settings → Business set-up): two partners, a profit split, and whose account customer money goes into.
// partnerInfo works on the raw settings data so code outside React can use it too.
export function partnerInfo(d = list('settings')[0]?.data || {}) {
  const p = d.partnership || {}
  const a = (p.a || '').trim(), b = (p.b || '').trim()
  const on = d.mode === 'partnership' && !!a && !!b && a.toLowerCase() !== b.toLowerCase()
  if (!on) return { on: false }
  const sa = Math.min(100, Math.max(0, Number(p.split) >= 0 && p.split !== '' && p.split != null ? Number(p.split) : 50))
  let phone = ''
  try { phone = localStorage.getItem(P + 'me') || '' } catch { }
  return { on, partners: [a, b], split: { [a]: sa, [b]: 100 - sa }, bankOwner: [a, b].includes(p.bank) ? p.bank : a, phone: [a, b].includes(phone) ? phone : '' }
}

export function useSettings() {
  const r = useRecord('settings')
  const d = r?.data || {}
  const solo = (d.myName || '').trim() || 'Me'
  const pi = partnerInfo(d)
  // Sole trader: one owner. Partnership: both partners, and "me" is whoever this phone belongs to.
  if (pi.on) return { ...d, me: pi.phone || pi.partners[0], owners: pi.partners, partnership: pi, business: d.business || {} }
  return { ...d, me: solo, owners: [solo], partnership: { on: false }, business: d.business || {} }
}
const setS = patch => put('settings', patch, { id: 'settings' })

// Just me, or a partnership of two. Partnership switches on "who paid" on payments, whose job, who owes who
// in the Money centre, Owed between you notes and the profit split. Nothing already entered changes.
// Shown when someone picks Partnership (and from the card): how tax works differently for a partnership.
export function PartnershipTaxInfo({ onClose }) {
  return <Sheet open onClose={onClose} title="Partnerships and tax">
    <p className="small" style={{ marginTop: 0 }}>Tax works differently for a partnership than for a sole trader. The main points:</p>
    <ul className="pt-info">
      <li><b>Two kinds of tax return.</b> The partnership sends its own return (form SA800) every year, <i>and</i> each partner sends their own Self Assessment.</li>
      <li><b>The partnership pays no tax itself.</b> Each partner pays tax on their own share of the profit.</li>
      <li><b>One partner is in charge of the return.</b> You choose a "nominated partner" to send the partnership return and keep the records.</li>
      <li><b>Shares follow your agreement.</b> HMRC splits the profit the way your partnership agreement says. If you split some jobs differently in the app, your agreement needs to allow that.</li>
      <li><b>Your share goes on the partnership pages</b> (SA104) of your own return, not the self-employed pages, and must match the partnership return.</li>
      <li><b>You can't send it from TradeSolo.</b> Partnerships aren't in Making Tax Digital yet, so the partnership return goes on paper or through paid tax software, usually by your accountant.</li>
      <li><b>Deadlines:</b> 31 October on paper or 31 January online. If it's late, <i>each</i> partner gets a £100 fine.</li>
      <li><b>Other work counts separately.</b> If a partner also works as a sole trader and earns over the Making Tax Digital limit, that part still needs quarterly updates.</li>
    </ul>
    <div className="pt-box"><b>What TradeSolo does for you:</b> keeps one set of books, shows each partner's share and how much tax to keep back, and gives your accountant the spreadsheet (Money centre → Tax).</div>
    <p className="small muted">This is a simple guide, not tax advice. Check with an accountant when you set up the partnership.</p>
    <button className="btn primary wide" onClick={onClose}>Got it</button>
  </Sheet>
}

function PartnershipCard() {
  const s = useSettings()
  const p = s.partnership_raw || list('settings')[0]?.data?.partnership || {}
  const raw = list('settings')[0]?.data || {}
  const isP = raw.mode === 'partnership'
  const setP = patch => setS({ partnership: { ...p, ...patch } })
  const pi = s.partnership
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem(P + 'me') || '' } catch { return '' } })
  const pickPhone = n => { try { localStorage.setItem(P + 'me', n) } catch { } setPhone(n); setS({}) }
  const a = (p.a || '').trim() || 'Partner 1', b = (p.b || '').trim() || 'Partner 2'
  const split = p.split === '' || p.split == null ? 50 : Number(p.split)
  const [info, setInfo] = useState(false)
  return (
    <section className="card">
      <div className="card-head"><h2>Just me, or a partnership?</h2></div>
      <div className="seg" style={{ marginBottom: 10 }}>
        <button className={!isP ? 'on' : ''} onClick={() => setS({ mode: 'solo' })}>Just me</button>
        <button className={isP ? 'on' : ''} onClick={() => { if (!isP) setInfo(true); setS({ mode: 'partnership', partnership: { a: p.a || s.myName || '', b: p.b || '', split: p.split ?? 50, bank: p.bank || '' } }) }}>Partnership</button>
      </div>
      {!isP ? <p className="small muted" style={{ margin: 0 }}>Running it with someone else? Choose Partnership and the app keeps track of who paid what, whose job is whose, and who owes who.</p> : <>
        <button className="pt-link" onClick={() => setInfo(true)}><Icon name="info" size={18} /> How tax works for a partnership</button>
        <div className="two">
          <Field label="Partner 1" value={p.a} placeholder="e.g. Pete" onChange={v => setP({ a: v })} />
          <Field label="Partner 2" value={p.b} placeholder="e.g. Brian" onChange={v => setP({ b: v })} />
        </div>
        <label className="field"><span>How you split the profit: {a} {split}% · {b} {100 - split}%</span>
          <input type="range" min="0" max="100" step="5" value={split} onChange={e => setP({ split: +e.target.value })} />
        </label>
        <div className="chips" style={{ margin: '-4px 0 12px' }}>{[50, 60, 70].map(v => <button key={v} className={'chip' + (split === v ? ' on' : '')} onClick={() => setP({ split: v })}>{v}/{100 - v}</button>)}</div>
        <label className="field"><span>Customer money usually goes into</span>
          <select value={p.bank || ''} onChange={e => setP({ bank: e.target.value })}><option value="">{a}'s account</option><option value={p.b || ''}>{b}'s account</option></select>
        </label>
        <p className="small" style={{ margin: '4px 0 6px' }}><b>Whose phone is this?</b></p>
        <div className="chips">{[p.a, p.b].filter(Boolean).map(n => <button key={n} className={'chip' + (phone === n ? ' on' : '')} onClick={() => pickPhone(n)}>{n}</button>)}</div>
        <p className="small muted" style={{ marginBottom: 0 }}>{pi.on ? `Payments you add on this phone are marked as paid by ${pi.phone || a} unless you change them. ` : 'Put in both names to switch it on. '}To share jobs and money between your two phones, both sign in under Cloud backup below, then tap Invite.</p>
      </>}
      {info && <PartnershipTaxInfo onClose={() => setInfo(false)} />}
    </section>
  )
}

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
  const pOn = !!useSettings().partnership?.on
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
        {pOn && <PartnerSharing />}
        <button className="btn ghost wide" onClick={() => { if (confirm('Sign out of cloud backup? Everything stays on this phone.')) signOut() }}>Sign out</button>
      </> : <SignIn />}
    </section>
  )
}

// Partnership: both partners sign in with their own email, then one invites the other with a code.
// After that both phones share the same jobs, money and photos.
function PartnerSharing() {
  useStatus()
  const [code, setCode] = useState('')
  const [enter, setEnter] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const s = useSettings()
  const other = s.partnership.partners.find(n => n !== s.me) || 'your partner'
  const run = async f => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr(e.message) } setBusy(false) }
  const both = team.members.length >= 2
  const share = c => shareText(`Join our business on TradeSolo. Open the app (https://longzdalez.github.io/Sole-trader-builders-app/), go to Settings, create your Cloud backup login, then under "Share with your partner" tap "I've got a code" and type ${c}. The code works for 7 days.`, 'TradeSolo invite')
  return (
    <div className="partner-share">
      <p className="small" style={{ margin: '12px 0 6px' }}><b>Share with your partner</b></p>
      {both ? <>
        <p className="small" style={{ marginTop: 0 }}>You're sharing everything with your partner:</p>
        <ul className="small" style={{ marginTop: 0 }}>{team.members.map(m => <li key={m.id}>{m.email}{m.me ? ' (you)' : ''}</li>)}</ul>
        <button className="btn ghost small" onClick={() => { if (confirm('Leave the partnership? The shared jobs and money stay with your partner. This phone keeps its own copy.')) run(leaveTeam) }}>Leave the partnership</button>
      </> : <>
        <p className="small muted" style={{ marginTop: 0 }}>{team.id ? `Waiting for ${other} to join with your code.` : `Ask ${other} to install TradeSolo and make their own Cloud backup login. Then one of you invites the other.`}</p>
        {code ? <div className="invite-code"><span>Your code for {other}</span><b>{code}</b><button className="btn primary small" onClick={() => share(code)}><Icon name="chat" size={16} /> Send it</button></div>
          : <div className="two">
            <button className="btn primary" disabled={busy} onClick={() => run(async () => setCode(await createInvite()))}>Invite {other}</button>
            <button className="btn ghost" disabled={busy} onClick={() => setEnter(enter ? '' : ' ')}>I've got a code</button>
          </div>}
        {enter && !code && <div className="add-row" style={{ marginTop: 10 }}>
          <input value={enter.trim()} onChange={e => setEnter(e.target.value.toUpperCase() || ' ')} placeholder="6-letter code" maxLength={8} />
          <button className="btn primary" disabled={busy || enter.trim().length < 6} onClick={() => run(() => joinTeam(enter.trim()))}>Join</button>
        </div>}
        {enter && !code && <p className="small muted">Joining copies the jobs and money on this phone into the shared business.</p>}
      </>}
      {err && <p className="error">{err.includes('function') ? 'Partner sharing isn\'t switched on yet. It\'s coming very soon.' : err}</p>}
    </div>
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
      <main className="content set-folds" onClick={foldClick}>
        {/* Most important first: the business, then your data, then how it looks, then help */}
        <WorkingInCard />

        <h2 className="set-h">Your business</h2>
        <YourBusinessCard />
        <section className="card">
          <div className="card-head"><h2>Invoices, payments and enquiries</h2></div>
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

        <TradesCard />
        <PartnershipCard />

        <h2 className="set-h">Your data</h2>
        <CloudCard />
        <BackupCard />
        <AccountantCard />
        <RemindersCard />

        <h2 className="set-h">How it looks</h2>
        <section className="card">
          <div className="card-head"><h2>Easier to read</h2></div>
          <Toggle k={P + 'big'} label="Bigger text" sub="Makes everything a bit larger" />
          <Toggle k={P + 'contrast'} label="Stronger contrast" sub="Darker text and outlines, easier in sunlight" />
        </section>
        <ThemeCard />

        <h2 className="set-h">Help</h2>
        <button className="card help-link" onClick={() => nav('/help')}>
          <span className="q-ic green"><Icon name="docs" size={24} /></span>
          <span><b>How to use the app</b><br /><span className="small muted">Simple steps for everything</span></span>
          <Icon name="right" size={20} />
        </button>
        <button className="card bk-entry fb-entry" onClick={() => nav('/support')}><span className="q-ic orange"><Icon name="chat" size={24} /></span><span><b>Help & support</b><br /><span className="small muted">Email us, report a problem or suggest an idea</span></span><Icon name="right" size={20} /></button>
        <div className="legal-links">
          <a href="./terms.html" target="_blank" rel="noopener">Terms of service</a>
          <a href="./terms.html#rights" target="_blank" rel="noopener">Your consumer rights</a>
          <a href="./privacy.html" target="_blank" rel="noopener">Privacy policy</a>
        </div>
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

// Tax & accounts: one place for HMRC, Making Tax Digital, Xero and QuickBooks.
// - The figures HMRC asks for in each Making Tax Digital quarterly update, worked out from the app's payments
// - Files to import into Xero or QuickBooks (both HMRC-recognised, so they can send the updates to HMRC)
// - Straight links to HMRC, Xero and QuickBooks
import { useEffect, useState } from 'react'
import { TopBar, Icon, Sheet } from '../ui'
import { put, useList, useStatus } from '../store'
import { nav } from '../router'
import { hmrcEnabled, hmrcStart, hmrcStatus, hmrcUnlink, hmrcCall, hmrcTaxYear, cumulativeBody } from '../hmrc'
import { money, shortDate } from '../util'
import { back } from '../router'
import { useSettings } from './Settings'
import { allItems, taxYear } from '../ledger'
import { shareOrDownload } from '../files'
import { brandName } from '../brand'

// HMRC's self-employment headings, and which of the app's payment types go under each
const HEADINGS = [
  { k: 'turnover', l: 'Turnover (money in)', test: it => it.kind === 'income' },
  { k: 'goods', l: 'Cost of goods (materials)', test: it => it.kind === 'expense' && it.cat === 'materials' },
  { k: 'cis', l: 'Construction industry: payments to subcontractors', test: it => it.kind === 'expense' && it.cat === 'contractor' },
  { k: 'staff', l: 'Wages and staff costs', test: it => it.kind === 'expense' && it.cat === 'wages' },
  { k: 'travel', l: 'Car, van and travel', test: it => it.kind === 'expense' && it.cat === 'vehicle' },
  { k: 'other', l: 'Other business expenses', test: it => it.kind === 'expense' && !['materials', 'contractor', 'wages', 'vehicle'].includes(it.cat) },
]

// The four Making Tax Digital quarters of a tax year (standard periods)
function quarters(yr) {
  const y = +yr.from.slice(0, 4)
  return [
    { l: 'Q1', from: `${y}-04-06`, to: `${y}-07-05`, due: `${y}-08-07` },
    { l: 'Q2', from: `${y}-07-06`, to: `${y}-10-05`, due: `${y}-11-07` },
    { l: 'Q3', from: `${y}-10-06`, to: `${y + 1}-01-05`, due: `${y + 1}-02-07` },
    { l: 'Q4', from: `${y + 1}-01-06`, to: `${y + 1}-04-05`, due: `${y + 1}-05-07` },
  ]
}
const sums = its => Object.fromEntries(HEADINGS.map(h => [h.k, its.filter(h.test).reduce((s, it) => s + it.amount, 0)]))
const dmy = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const csvCell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v)

// Money that actually went in or out of the bank (moves between your own accounts left out), oldest first
const bankRows = (items, from, to) => items.filter(it => it.date >= from && it.date <= to && it.kind !== 'transfer' && it.amount > 0)
  .sort((a, b) => a.date.localeCompare(b.date))
  .map(it => ({
    date: it.date,
    amount: it.kind === 'income' ? it.amount : -it.amount,
    payee: it.kind === 'income' ? (it.from || it.jobName || 'Client') : it.kind === 'drawing' ? 'Drawings' : (it.cat === 'contractor' ? it.desc : '') || '',
    desc: [it.kind === 'expense' && it.cat === 'contractor' ? 'Subcontractor' : it.kind === 'drawing' ? 'Paid to yourself' : it.desc || (it.kind === 'income' ? 'Money in' : it.cat), it.jobName].filter(Boolean).join(' - '),
  }))

function xeroFile(rows, label) {
  const lines = [['Date', 'Amount', 'Payee', 'Description', 'Reference'].join(',')]
  rows.forEach(r => lines.push([dmy(r.date), r.amount.toFixed(2), csvCell(r.payee), csvCell(r.desc), ''].join(',')))
  return new File([lines.join('\r\n')], `${brandName()} for Xero ${label}.csv`.replace(/\//g, '-'), { type: 'text/csv' })
}
// QuickBooks is fussy: 3 columns, no zeros, and no special characters or numbers in the description
function quickbooksFile(rows, label) {
  const clean = t => (t || 'Payment').replace(/[!@#$%^&*(),.?":{}|<>0-9]/g, ' ').replace(/\s+/g, ' ').trim() || 'Payment'
  const lines = [['Date', 'Description', 'Amount'].join(',')]
  rows.forEach(r => lines.push([dmy(r.date), csvCell(clean([r.payee, r.desc].filter(Boolean).join(' '))), r.amount.toFixed(2)].join(',')))
  return new File([lines.join('\r\n')], `${brandName()} for QuickBooks ${label}.csv`.replace(/\//g, '-'), { type: 'text/csv' })
}

const LINKS = {
  hmrc: [
    ['Sign in to HMRC online', 'Your Self Assessment and tax account', 'https://www.gov.uk/log-in-register-hmrc-online-services'],
    ['Sign up for Making Tax Digital', 'If you need to, or want to start early', 'https://www.gov.uk/guidance/sign-up-your-business-for-making-tax-digital-for-income-tax'],
    ['Making Tax Digital, step by step', "HMRC's guide for sole traders", 'https://www.gov.uk/government/collections/making-tax-digital-for-income-tax-for-sole-traders-and-landlords-step-by-step'],
    ['Find HMRC-recognised software', 'Xero and QuickBooks are both on the list', 'https://www.tax.service.gov.uk/find-making-tax-digital-income-tax-software'],
  ],
}

function LinkRow({ l, sub, href }) {
  return <a className="acc-link" href={href} target="_blank" rel="noopener noreferrer">
    <span><b>{l}</b><br /><span className="small muted">{sub}</span></span>
    <Icon name="right" size={18} />
  </a>
}

// Send each quarter's figures straight to HMRC (Making Tax Digital for Income Tax)
function HmrcCard({ items }) {
  const st = useStatus()
  const s = useSettings()
  const sent = useList('hmrcsub', null, (a, b) => b.data.at.localeCompare(a.data.at))
  const [linked, setLinked] = useState(null)
  const [nino, setNino] = useState(s.nino || '')
  const [biz, setBiz] = useState(null)
  const [obs, setObs] = useState(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(() => /hmrc=linked/.test(location.hash) ? 'Connected to HMRC.' : /hmrc=cancelled/.test(location.hash) ? 'HMRC sign-in was cancelled.' : '')
  const [confirm, setConfirm] = useState(null)
  const [ok, setOk] = useState(false)
  useEffect(() => { if (st.signedIn) hmrcStatus().then(r => setLinked(r.linked)).catch(e => setMsg(e.message)) }, [st.signedIn])
  if (!hmrcEnabled) return null
  const run = async (what, fn) => { setBusy(what); setMsg(''); try { await fn() } catch (e) { setMsg(e.message); if (e.relink) setLinked(false) } setBusy('') }
  const load = () => run('load', async () => {
    put('settings', { nino: nino.replace(/\s/g, '').toUpperCase() }, { id: 'settings' })
    const b = await hmrcCall('businesses', { nino })
    const se = (b.data?.listOfBusinesses || []).filter(x => x.typeOfBusiness === 'self-employment')
    if (!se.length) throw new Error("HMRC hasn't got a self-employed business for you under Making Tax Digital. Sign up first (link below).")
    const one = se[0]; setBiz(one)
    const o = await hmrcCall('obligations', { nino, businessId: one.businessId })
    const list = (o.data?.obligations || []).flatMap(x => x.obligationDetails || []).sort((a, b) => a.periodEndDate.localeCompare(b.periodEndDate))
    setObs(list)
  })
  const figures = ob => {
    // Start of the tax year the quarter ends in (tax years run 6 April to 5 April)
    const e = ob.periodEndDate, from = `${e.slice(5) >= '04-06' ? e.slice(0, 4) : +e.slice(0, 4) - 1}-04-06`
    const its = items.filter(it => it.date >= from && it.date <= ob.periodEndDate)
    return { from, to: ob.periodEndDate, s: sums(its) }
  }
  const submit = () => run('send', async () => {
    const { from, to, s: f } = figures(confirm)
    const taxYear = hmrcTaxYear(from)
    const r = await hmrcCall('submit', { nino, businessId: biz.businessId, taxYear, body: cumulativeBody(from, to, f) })
    put('hmrcsub', { at: new Date().toISOString(), taxYear, from, to, figures: f, ref: r.correlationId || '' })
    setConfirm(null); setOk(false)
    setMsg(`Sent to HMRC. Reference ${r.correlationId || 'saved'}.`)
    setObs(list => list.map(x => x === confirm ? { ...x, status: 'fulfilled', receivedDate: new Date().toISOString().slice(0, 10) } : x))
  })
  return (
    <section className="card">
      <div className="card-head"><h2>Send to HMRC</h2></div>
      {!st.signedIn ? <>
        <p className="small muted" style={{ marginTop: 0 }}>Send your quarterly figures straight to HMRC from the app. First, sign in to Online backup.</p>
        <button className="btn primary wide" onClick={() => nav('/settings')}>Go to Online backup</button>
      </> : linked === null ? <p className="small muted">Checking your HMRC connection…</p>
      : !linked ? <>
        <p className="small muted" style={{ marginTop: 0 }}>Connect once with your Government Gateway login. After that you can send each quarter's figures in two taps.</p>
        <button className="btn primary wide" disabled={!!busy} onClick={() => run('link', hmrcStart)}>Connect to HMRC</button>
      </> : <>
        <label className="field"><span>National Insurance number</span><input id="hmrc-nino" value={nino} onChange={e => setNino(e.target.value)} placeholder="QQ 12 34 56 C" autoCapitalize="characters" /></label>
        {!obs && <button className="btn primary wide" disabled={!!busy || !nino.trim()} onClick={load}>{busy === 'load' ? 'Asking HMRC…' : 'Show my quarters'}</button>}
        {obs && <>
          {biz?.tradingName && <p className="small muted">{biz.tradingName}</p>}
          {obs.length === 0 && <p className="small">Nothing due right now.</p>}
          {obs.map(ob => (
            <div key={ob.periodEndDate} className="kv">
              <span>{shortDate(ob.periodStartDate)} to {shortDate(ob.periodEndDate)}<br /><span className="small muted">{ob.status?.toLowerCase() === 'fulfilled' ? `Sent ${ob.receivedDate ? shortDate(ob.receivedDate) : ''}` : `Due ${shortDate(ob.dueDate)}`}</span></span>
              {ob.status?.toLowerCase() === 'fulfilled' ? <b className="pos">Done</b> : <button className="btn orange small" onClick={() => setConfirm(ob)}>Send</button>}
            </div>
          ))}
        </>}
        <button className="btn ghost small" disabled={!!busy} onClick={() => run('unlink', async () => { await hmrcUnlink(); setLinked(false); setObs(null) })}>Disconnect from HMRC</button>
      </>}
      {msg && <p className="small" style={{ marginBottom: 0 }}>{msg}</p>}
      {sent.length > 0 && <details className="acc-qrow"><summary><span className="small">Sent before ({sent.length})</span></summary>
        {sent.map(r => <div key={r.id} className="kv"><span className="small">{shortDate(r.data.from)} to {shortDate(r.data.to)}<br /><span className="muted">Sent {shortDate(r.data.at.slice(0, 10))}{r.data.ref ? ` · ref ${r.data.ref}` : ''}</span></span><b>{money(r.data.figures.turnover)}</b></div>)}
      </details>}
      <Sheet open={!!confirm} onClose={() => setConfirm(null)} title="Check before sending">
        {confirm && (() => { const { from, to, s: f } = figures(confirm); return <>
          <p className="small muted" style={{ marginTop: 0 }}>HMRC wants your totals from the start of the tax year ({shortDate(from)}) to {shortDate(to)}.</p>
          {HEADINGS.map(h => <div key={h.k} className="kv"><span>{h.l}</span><b>{money(f[h.k])}</b></div>)}
          <label className="toggle-row" style={{ gap: 10 }}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span className="small">I confirm these figures are correct and complete to the best of my knowledge.</span></label>
          <button className="btn primary wide" disabled={!ok || !!busy} onClick={submit}>{busy === 'send' ? 'Sending…' : 'Send to HMRC'}</button>
        </> })()}
      </Sheet>
    </section>
  )
}

export default function Accounts() {
  const { owners } = useSettings()
  const [yr, setYr] = useState(taxYear())
  const items = allItems(owners)
  const qs = quarters(yr)
  const prev = () => setYr(taxYear(`${+yr.from.slice(0, 4) - 1}-06-01`)), next = () => setYr(taxYear(`${+yr.from.slice(0, 4) + 1}-06-01`))
  const inYear = items.filter(it => it.date >= yr.from && it.date <= yr.to)
  const ytd = sums(inYear)
  const send = async which => {
    const rows = bankRows(items, yr.from, yr.to)
    if (!rows.length) return alert('No payments in this tax year yet.')
    await shareOrDownload(which === 'xero' ? xeroFile(rows, yr.label) : quickbooksFile(rows, yr.label), `Payments ${yr.label} for ${which === 'xero' ? 'Xero' : 'QuickBooks'}`)
  }
  return (
    <div className="page">
      <TopBar title="Tax & accounts" sub="HMRC, Making Tax Digital, Xero and QuickBooks" onBack={() => back('/')} />
      <main className="content">
        <div className="month-pick">
          <button className="icon-btn" aria-label="Previous tax year" onClick={prev}><Icon name="left" size={20} /></button>
          <b>Tax year {yr.label}</b>
          <button className="icon-btn" aria-label="Next tax year" onClick={next}><Icon name="right" size={20} /></button>
        </div>

        <section className="card">
          <div className="card-head"><h2>Making Tax Digital</h2></div>
          <p className="small muted" style={{ marginTop: 0 }}>Each quarter, HMRC wants your money in and your costs under these headings. Here they are, worked out from your payments. Send them to HMRC from the app, through Xero or QuickBooks, or give them to your accountant.</p>
          <div className="acc-q">
            {qs.map(q => {
              const s = sums(inYear.filter(it => it.date >= q.from && it.date <= q.to))
              const costs = HEADINGS.slice(1).reduce((t, h) => t + s[h.k], 0)
              return <details key={q.l} className="acc-qrow">
                <summary><span><b>{q.l}</b> <span className="small muted">{shortDate(q.from)} to {shortDate(q.to)} · send by {shortDate(q.due)}</span></span><span className="small"><b className="pos">{money(s.turnover)}</b> in · <b className="neg">{money(costs)}</b> costs</span></summary>
                {HEADINGS.map(h => <div key={h.k} className="kv"><span>{h.l}</span><b>{money(s[h.k])}</b></div>)}
              </details>
            })}
          </div>
          <h3 className="sub-h">Year so far</h3>
          {HEADINGS.map(h => <div key={h.k} className="kv"><span>{h.l}</span><b>{money(ytd[h.k])}</b></div>)}
          <div className="kv"><span><b>Profit</b></span><b>{money(ytd.turnover - HEADINGS.slice(1).reduce((t, h) => t + ytd[h.k], 0))}</b></div>
          <p className="small muted" style={{ marginBottom: 0 }}>Money you pay yourself isn't a business cost, so it isn't in these figures. Check them with your accountant if you're not sure.</p>
        </section>

        <HmrcCard items={items} />

        <section className="card">
          <div className="card-head"><h2>Xero</h2></div>
          <p className="small muted" style={{ marginTop: 0 }}>Download this tax year's payments, then in Xero go to <b>Accounting → Bank accounts → Manage account → Import a statement</b>. Xero can send your Making Tax Digital updates to HMRC.</p>
          <div className="two">
            <button className="btn primary" onClick={() => send('xero')}><Icon name="download" size={18} /> File for Xero</button>
            <a className="btn ghost" href="https://login.xero.com" target="_blank" rel="noopener noreferrer">Open Xero</a>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2>QuickBooks</h2></div>
          <p className="small muted" style={{ marginTop: 0 }}>Download this tax year's payments, then in QuickBooks go to <b>Transactions → Bank transactions → Upload transactions</b>. QuickBooks can send your Making Tax Digital updates to HMRC.</p>
          <div className="two">
            <button className="btn primary" onClick={() => send('qb')}><Icon name="download" size={18} /> File for QuickBooks</button>
            <a className="btn ghost" href="https://qbo.intuit.com" target="_blank" rel="noopener noreferrer">Open QuickBooks</a>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2>HMRC</h2></div>
          {LINKS.hmrc.map(([l, sub, href]) => <LinkRow key={href} l={l} sub={sub} href={href} />)}
        </section>
      </main>
    </div>
  )
}

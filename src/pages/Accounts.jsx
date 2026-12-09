// Tax & accounts: one place for HMRC, Making Tax Digital, Xero and QuickBooks.
// - The figures HMRC asks for in each Making Tax Digital quarterly update, worked out from the app's payments
// - Files to import into Xero or QuickBooks (both HMRC-recognised, so they can send the updates to HMRC)
import { P } from '../trades'
// - Straight links to HMRC, Xero and QuickBooks
import { useState } from 'react'
import { TopBar, Icon } from '../ui'
import { money, shortDate } from '../util'
import { back, nav } from '../router'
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

        {(() => { try { return localStorage.getItem(P + 'hmrc_seen') === '1' } catch { return false } })() && <button className="card bk-entry" onClick={() => nav('/hmrc')}>
          <span className="q-ic green"><Icon name="money" size={24} /></span>
          <span><b>Send to HMRC</b><br /><span className="small muted">Connect to HMRC, send quarterly updates and your tax return</span></span>
          <Icon name="right" size={20} />
        </button>}

        <button className="card bk-entry" onClick={() => nav('/bank')}>
          <span className="q-ic orange"><Icon name="upload" size={24} /></span>
          <span><b>Bank check</b><br /><span className="small muted">Upload a bank statement to find anything missing from your tax</span></span>
          <Icon name="right" size={20} />
        </button>

        <section className="card">
          <div className="card-head"><h2>Making Tax Digital</h2></div>
          <p className="small muted" style={{ marginTop: 0 }}>Each quarter, HMRC wants your money in and your costs under these headings. Here they are, worked out from your payments. Send them through Xero or QuickBooks (below), or give them to your accountant.</p>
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

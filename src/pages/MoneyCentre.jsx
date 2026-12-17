// Money centre: every payment in and out across all jobs, car costs and repeat payments, with the running
// totals of money in, money out, profit and what you've paid yourself. Sole trader: one person, no splitting.
import { useEffect, useState } from 'react'
import { CheckChangesCard } from './CheckChanges'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { put, update, remove, useVersion, list, get } from '../store'
import { Icon, Sheet, TopBar, confirmDelete } from '../ui'
import { money, num, today, shortDate, niceDate, parseYmd, ymd, MONTHS } from '../util'
import { nav, back } from '../router'
import { useSettings } from './Settings'
import { tc, tcRgb } from '../theme'
import { brandName } from '../brand'
import { invoiceTotals } from '../pdf'
import { occurrences } from './CashFlow'
import { isOverdue } from './Invoices'
import { accountantCsv } from './Money'
import { whatsApp, shareText, shareOrDownload } from '../files'
import { allItems, tally, settle, lockedUntil, isLocked, lockMsg, taxYear } from '../ledger'
import { moveOpeningToPayments } from '../catchup'
import { jobStatus } from '../jobs'
import { oddities } from '../checks'
import { PartnerHero, OwedBetween } from '../PartnerMoney'

import QuickMoney, { SavedToast } from '../QuickMoney'
import { MoneyPlanCard } from '../MoneyPlan'

const KIND = { income: 'Money in', expense: 'Money out', drawing: 'Paid yourself', transfer: 'Between your accounts' }
const CAT = { materials: 'Materials', contractor: 'Subcontractor', wages: 'Wages', vehicle: 'Car', repeat: 'Repeat payment', other: 'Other', client: 'Client payment', transfer: 'Between your accounts' }
const setS = patch => put('settings', patch, { id: 'settings' })
const monthEnd = m => { const d = parseYmd(m + '-01'); d.setMonth(d.getMonth() + 1); d.setDate(0); return ymd(d) }
const monthName = m => `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`
const addMonths = (m, n) => { const d = parseYmd(m + '-01'); d.setMonth(d.getMonth() + n); return ymd(d).slice(0, 7) }
const RECEIPT_OVER = 50
const needsReceipt = it => it.src === 'money' && it.kind === 'expense' && it.amount > RECEIPT_OVER && !it.receipt && !['ulez', 'congestion'].includes(it.vtype)
const sm = v => (v < -0.004 ? '−' : '') + money(Math.abs(v))

function useCentre() {
  useVersion()
  const settings = useSettings()
  const owners = settings.owners
  useEffect(() => { moveOpeningToPayments(owners) }, [owners.join()])
  const items = allItems(owners)
  const split = settings.partnership?.on ? settings.partnership.split : null
  return { settings, owners, items, t: tally(items, owners, split) }
}

// The box on the home page: the headline figures, tap to open the full money centre
export function MoneyCentreCard() {
  const { items, t, settings } = useCentre()
  const two = settings.partnership?.on
  const late = list('invoice', r => isOverdue(r.data)).length
  const noRec = items.filter(needsReceipt).length
  return (
    <button className="card mc-card" onClick={() => nav('/money')}>
      <div className="card-head"><h2>Money centre</h2><Icon name="right" size={20} /></div>
      <div className="mc-mini">
        <div><span>In</span><b className="pos">{money(t.moneyIn)}</b></div>
        <div><span>Out</span><b className="neg">{money(t.moneyOut)}</b></div>
        <div><span>Profit</span><b>{sm(t.profit)}</b></div>
      </div>
      <p className="mc-line">{two ? (settle(t.people, money).lines[0] || 'Add some payments and who owes who shows here.') : t.moneyIn || t.moneyOut ? `You've paid yourself ${money(t.drew)} so far.` : 'Add some payments and your totals show here.'}</p>
      {[two && t.unmarked && `${t.unmarked} not marked who paid`, late && `${late} invoice${late > 1 ? 's' : ''} overdue`, noRec && `${noRec} missing a receipt`].filter(Boolean).map(x => <span key={x} className="pill orange mc-flag">{x}</span>)}
    </button>
  )
}

// What's still due by the end of this month (invoices in, repeat payments and bills out), and where that leaves you
function forecast(items) {
  const t0 = today(), end = monthEnd(t0.slice(0, 7))
  const extra = []
  list('invoice', r => r.data.type === 'invoice' && r.data.status !== 'paid' && r.data.status !== 'draft' && (r.data.due || '') <= end)
    .forEach(r => extra.push({ kind: 'income', amount: invoiceTotals(r.data).total, payer: '', job: r.job_id, date: r.data.due }))
  list('genpay').forEach(r => {
    const c = (r.data.created || '').slice(0, 10), from = ymd(new Date(Date.now() - 60 * 864e5))
    occurrences(r, c > from ? c : from, end).filter(o => !o.paid).forEach(o => extra.push({ kind: r.data.dir === 'in' ? 'income' : 'expense', amount: num(r.data.amount), payer: r.data.payer || '', against: r.data.against || '', job: null, date: o.date }))
  })
  list('money', r => r.data.status === 'upcoming' && (r.data.date || '') <= end)
    .forEach(r => extra.push({ kind: r.data.dir === 'in' ? 'income' : 'expense', amount: num(r.data.amount), payer: r.data.payer || '', against: r.data.against || '', job: r.job_id, date: r.data.date }))
  return { end, count: extra.length, coming: extra.filter(x => x.kind === 'income').reduce((s, x) => s + x.amount, 0), going: extra.filter(x => x.kind === 'expense').reduce((s, x) => s + x.amount, 0), t: tally([...items, ...extra]) }
}

function LatePayers() {
  const { business } = useSettings()
  const late = list('invoice', r => isOverdue(r.data)).sort((a, b) => a.data.due.localeCompare(b.data.due))
  if (!late.length) return null
  const remind = r => {
    const d = r.data, t = invoiceTotals(d)
    const msg = `Hi${d.clientName ? ' ' + d.clientName.split(' ')[0] : ''}, just a friendly reminder that invoice ${d.number} for ${money(t.total)} was due on ${niceDate(d.due)}. ${business.bankName ? `Bank details: ${business.bankName}, sort code ${business.sortCode}, account ${business.accountNo}. ` : ''}Thanks, ${business.name || brandName()}`.trim()
    d.clientPhone ? whatsApp(d.clientPhone, msg) : shareText(msg, 'Payment reminder')
    update(r.id, { reminded: today() })
  }
  const jobs = Object.fromEntries(list('job').map(j => [j.id, j.data.name]))
  return (
    <section className="card mc-late">
      <div className="card-head"><h2>Late payers</h2><span className="pill red">{money(late.reduce((s, r) => s + invoiceTotals(r.data).total, 0))}</span></div>
      {late.map(r => {
        const days = Math.round((parseYmd(today()) - parseYmd(r.data.due)) / 864e5)
        return (
          <div key={r.id} className="up-row">
            <span className="text tap" onClick={() => nav(`/job/${r.job_id}/invoice/${r.id}`)}>{r.data.clientName || jobs[r.job_id] || 'Invoice'} · {r.data.number}
              <br /><span className="small neg">{days} day{days === 1 ? '' : 's'} late{r.data.reminded ? ` · reminded ${shortDate(r.data.reminded)}` : ''}</span></span>
            <span className="nowrap">{money(invoiceTotals(r.data).total)}</span>
            <button className="icon-btn wa" aria-label="Send a reminder on WhatsApp" onClick={() => remind(r)}><Icon name="chat" size={20} /></button>
          </div>
        )
      })}
    </section>
  )
}

// One-page PDF for a month: totals for the month and the year so far, and every payment
function monthPdf(m, owners, business) {
  const all = allItems(owners), name = business.name || brandName()
  const inMonth = all.filter(it => it.date.startsWith(m)).reverse()
  const mt = tally(inMonth), ty = taxYear(monthEnd(m)), yt = tally(all.filter(it => it.date >= ty.from && it.date <= monthEnd(m)))
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const green = tcRgb('#2f7a57'), M = 16
  doc.setFillColor(...green); doc.rect(0, 0, 210, 26, 'F')
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17)
  doc.text(`${name}: money summary`, M, 12)
  doc.setFontSize(11); doc.setFont('helvetica', 'normal'); doc.text(monthName(m), M, 20)
  doc.setTextColor(30)
  autoTable(doc, { startY: 32, headStyles: { fillColor: green }, styles: { fontSize: 11 }, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } },
    head: [['', monthName(m), `Tax year ${ty.label} to date`]],
    body: [['Money in', money(mt.moneyIn), money(yt.moneyIn)], ['Money out', money(mt.moneyOut), money(yt.moneyOut)], ['Profit', money(mt.profit), money(yt.profit)], ['Paid to yourself', money(mt.drew), money(yt.drew)]] })
  autoTable(doc, { startY: doc.lastAutoTable.finalY + 10, headStyles: { fillColor: green }, styles: { fontSize: 9 },
    head: [['Date', 'What', 'Job', 'Type', 'Amount']],
    body: inMonth.length ? inMonth.map(it => [shortDate(it.date), it.desc || CAT[it.cat] || KIND[it.kind], it.jobName, it.kind === 'expense' ? CAT[it.cat] || 'Money out' : KIND[it.kind], (it.kind === 'income' ? '+' : it.kind === 'transfer' ? '' : '-') + money(it.amount)]) : [['', 'No payments this month', '', '', '']],
    columnStyles: { 4: { halign: 'right' } } })
  return new File([doc.output('blob')], `${name} money ${monthName(m)}.pdf`, { type: 'application/pdf' })
}

function MonthTools({ owners, business }) {
  const [m, setM] = useState(addMonths(today().slice(0, 7), -1))
  const lock = lockedUntil()
  const send = async () => { const f = monthPdf(m, owners, business); await shareOrDownload(f, `Money summary for ${monthName(m)}`) }
  return (
    <section className="card">
      <div className="card-head"><h2>Monthly summary</h2></div>
      <div className="month-pick">
        <button className="icon-btn" aria-label="Previous month" onClick={() => setM(addMonths(m, -1))}><Icon name="left" size={20} /></button>
        <b>{monthName(m)}</b>
        <button className="icon-btn" aria-label="Next month" disabled={m >= today().slice(0, 7)} onClick={() => setM(addMonths(m, 1))}><Icon name="right" size={20} /></button>
      </div>
      <button className="btn primary wide" onClick={send}><Icon name="share" size={18} /> Send {monthName(m)} summary (PDF)</button>
      <p className="small muted">A one-page PDF of the month's money in and out. Handy for your accountant.</p>
      <h3 className="sub-h">Lock finished months</h3>
      {lock ? <p className="small">Everything up to <b>{niceDate(lock)}</b> is locked, so it can't be changed by accident.</p>
        : <p className="small muted">Once a month's done, lock it so those payments don't get changed by mistake.</p>}
      <div className="two">
        <button className="btn orange" onClick={() => { const e = monthEnd(m); if (confirm(`Lock every payment up to ${niceDate(e)}?`)) setS({ lockedUntil: e }) }}><Icon name="shield" size={18} /> Lock to end of {MONTHS[+m.slice(5) - 1].slice(0, 3)}</button>
        {lock && <button className="btn ghost" onClick={() => { if (confirm('Unlock all months? Payments in them can then be changed again.')) setS({ lockedUntil: '' }) }}>Unlock</button>}
      </div>
    </section>
  )
}

// ---------- Owed: still owed on jobs ----------

// What clients still owe: each job's worth, less the invoices on it that are ticked as paid.
// Owed to you is jobs on site or finished; Coming up is jobs booked in but not started. Jobs still being quoted aren't in either.
export function jobsOwed(statuses) {
  const paid = {}, unpaid = {}
  list('invoice', r => r.data.type === 'invoice' && r.data.status !== 'draft').forEach(r => {
    const t = invoiceTotals(r.data).total, m = r.data.status === 'paid' ? paid : unpaid
    m[r.job_id] = (m[r.job_id] || 0) + t
  })
  // A job with no value put in still counts what's been invoiced and not paid, and invoices for more than the
  // job value (extras, say) count in full
  const rows = list('job', j => (num(j.data.value) > 0 || unpaid[j.id] > 0) && statuses.includes(jobStatus(j.data))).map(j => {
    const value = num(j.data.value), inv = paid[j.id] || 0, open = unpaid[j.id] || 0
    const owed = Math.round(Math.max(value - inv, open) * 100) / 100
    return { j, worth: value || inv + open, noValue: !value, inv, owed }
  }).filter(x => x.owed > 0.004).sort((a, b) => b.owed - a.owed)
  return { rows, total: rows.reduce((s, x) => s + x.owed, 0) }
}

const OWED_KINDS = {
  owed: { title: 'Owed to you', statuses: ['onsite', 'finished'], cls: '', empty: 'Jobs on site or finished show here, with what\'s still to be paid', note: 'Jobs on site or finished: each job\'s worth, less the invoices ticked as paid. A job with no value put in counts its unpaid invoices.', none: 'Nothing owed on jobs that are on site or finished.' },
  coming: { title: 'Coming up', statuses: ['booked'], cls: ' coming', empty: 'Jobs booked in but not on site yet show here', note: 'Jobs booked in but not on site yet: each job\'s worth, less any invoices already ticked as paid.', none: 'No booked jobs waiting to start.' },
}

function JobsOwedCard({ kind, owners = [] }) {
  const k = OWED_KINDS[kind]
  const [open, setOpen] = useState(false)
  const { rows, total } = jobsOwed(k.statuses)
  // Partnership: split by whose job it is (set on each job); jobs with nobody picked show separately
  const two = owners.length > 1
  const whose = j => owners.includes(j.data.owner) ? j.data.owner : ''
  const split = two ? [...owners, ''].map(n => ({ n, total: rows.filter(x => whose(x.j) === n).reduce((s, x) => s + x.owed, 0), count: rows.filter(x => whose(x.j) === n).length })).filter(x => x.n || x.count) : []
  const Split = () => two
    ? <div className="owed-split">{split.map(x => <div key={x.n || 'none'} className={x.n ? '' : 'none'}><span>{x.n ? `Owed to ${x.n}` : 'Not set'}</span><b>{money(x.total)}</b></div>)}</div>
    : <div className="owed-split"><div><span>{kind === 'owed' ? 'Still to be paid' : 'Booked in'}</span><b>{money(total)}</b></div></div>
  return <>
    <button className={'card owed-jobs' + k.cls} onClick={() => setOpen(true)}>
      <div className="card-head"><h2>{k.title}</h2><Icon name="right" size={20} /></div>
      <Split />
      <span className="small muted">{rows.length ? `${rows.length} job${rows.length === 1 ? '' : 's'} · tap to see each one` : k.empty}</span>
    </button>
    {open && <Sheet open onClose={() => setOpen(false)} title={k.title} full>
      <div className="ml-head"><div><span>Total {k.title}</span><b>{money(total)}</b></div></div>
      <p className="small muted" style={{ marginTop: -4 }}>{k.note} Tap a job to open its invoices.</p>
      {rows.length === 0 && <p className="muted small">{k.none}</p>}
      <div className="ml-list">{rows.map(({ j, worth, noValue, inv, owed }) => (
        <button key={j.id} className="ml-row" onClick={() => { setOpen(false); nav(`/job/${j.id}/invoices`) }}>
          <span className="ml-text"><b>{j.data.name || 'Job'}</b><span>{[two ? (whose(j) ? `${whose(j)}'s job` : 'Whose job? Not set') : '', j.data.client, kind === 'coming' && j.data.start ? `Starts ${shortDate(j.data.start)}` : '', noValue ? `No job value set, invoiced ${money(worth)}` : `Worth ${money(worth)}`, inv ? `${money(inv)} paid` : 'Nothing paid yet'].filter(Boolean).join(' · ')}</span></span>
          <span className={'ml-amt' + (kind === 'owed' ? ' pos' : '')}>{money(owed)}</span>
        </button>
      ))}</div>
    </Sheet>}
  </>
}

// ---------- Overview: totals and the lists ----------

// Every payment in one list, newest first, with buttons to show just one kind
function paymentViews(items) {
  const spent = cats => items.filter(it => it.kind === 'expense' && cats.includes(it.cat))
  const views = [
    { k: 'all', title: 'All payments', rows: items, add: {} },
    { k: 'in', title: 'Money in', rows: items.filter(it => it.kind === 'income'), add: { data: { dir: 'in' } } },
    { k: 'mat', title: 'Materials', rows: spent(['materials']), add: { data: { dir: 'out', cat: 'materials' } } },
    { k: 'sub', title: 'Subcontractors', rows: spent(['contractor']), add: { data: { dir: 'out', cat: 'contractor' } } },
    { k: 'car', title: 'Vehicle', rows: spent(['vehicle']), add: { data: { dir: 'out', cat: 'vehicle' } } },
    { k: 'other', title: 'Other costs', rows: items.filter(it => it.kind === 'expense' && !['materials', 'contractor', 'vehicle'].includes(it.cat)), add: { data: { dir: 'out', cat: 'other' } } },
    { k: 'me', title: 'Paid to yourself', rows: items.filter(it => it.kind === 'drawing') },
  ]
  return views.map(v => ({ ...v, total: (v.rows || []).reduce((s, it) => s + it.amount, 0) }))
}

// One line: date, what it was, and the amount
function ListRow({ it, onOpen }) {
  const what = it.kind === 'income' ? (it.from ? `From ${it.from}` : 'Money in') : it.kind === 'drawing' ? 'Paid to yourself' : it.kind === 'transfer' ? 'Between your accounts' : CAT[it.cat] || 'Money out'
  const sign = it.kind === 'income' ? '+' : it.kind === 'expense' || it.kind === 'drawing' ? '−' : ''
  const title = it.desc || what
  return (
    <button className={'ml-row' + (isLocked(it.date) ? ' locked' : '')} onClick={() => onOpen(it)}>
      <span className="ml-date">{shortDate(it.date)}</span>
      <span className="ml-text"><b>{title}{it.checked ? <span className="ml-ok" title="Checked against your bank"> ✓</span> : ''}{it.cash ? <span className="ml-cash">💷 Cash{it.banked ? ', banked' : ''}</span> : ''}</b><span>{[title === what ? '' : what, it.jobName].filter(Boolean).join(' · ')}{needsReceipt(it) ? ' · no receipt' : ''}</span></span>
      <span className={'ml-amt ' + (it.kind === 'income' ? 'pos' : it.kind === 'expense' ? 'neg' : '')}>{sign}{money(it.amount)}</span>
    </button>
  )
}

function PaymentsCard({ items, setQm, onOpen }) {
  const [sel, setSel] = useState('all')
  const [shown, setShown] = useState(40)
  const views = paymentViews(items)
  const v = views.find(x => x.k === sel) || views[0]
  const pick = k => { setSel(k === sel ? 'all' : k); setShown(40) }
  return (
    <section className="card pay-card">
      <div className="card-head"><h2>Payments</h2>{sel !== 'all' && <button className="link-btn" onClick={() => pick('all')}>Show all</button>}</div>
      <div className="pay-btns">
        {views.filter(x => x.k !== 'all').map(x => (
          <button key={x.k} className={'pay-btn' + (sel === x.k ? ' on' : '')} onClick={() => pick(x.k)}>
            <span>{x.title}</span><b>{money(x.total)}</b>
          </button>
        ))}
      </div>
      <div className="ml-head">
        <div><span>{v.k === 'all' ? 'Newest first' : v.title}</span><b>{v.k === 'all' ? `${v.rows.length} payment${v.rows.length === 1 ? '' : 's'}` : money(v.total)}</b></div>
        {v.add && <button className="btn primary" onClick={() => setQm(v.add)}><Icon name="plus" size={18} /> Add</button>}
      </div>
      {v.k === 'me' && <p className="small muted" style={{ marginTop: -4 }}>Money you've taken for yourself, added as a wage to yourself on a job's Money page. It isn't a business cost.</p>}
      {v.rows.length === 0 && <p className="muted small">Nothing here yet.</p>}
      <div className="ml-list">{v.rows.slice(0, shown).map(it => <ListRow key={it.key} it={it} onOpen={onOpen} />)}</div>
      {v.rows.length > shown && <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setShown(s => s + 100)}>Show more ({v.rows.length - shown} left)</button>}
      {v.rows.length > 0 && <p className="small muted" style={{ marginBottom: 0 }}>Tap any line to change the amount, date, what it was for or the job, or to delete it.</p>}
    </section>
  )
}

function Overview({ items, t, owners, settings, setQm, onOpen }) {
  const f = forecast(items)
  const pship = settings.partnership?.on ? settings.partnership : null
  return <>
    {pship && <OwedBetween owners={owners} />}
    {pship ? <PartnerHero t={t} partnership={pship} setQm={setQm} /> : <section className="card mc-owed mc-hero">
      <p className="mc-big">{t.moneyIn || t.moneyOut ? `Profit so far: ${sm(t.profit)}` : 'Add some payments and your totals show here.'}</p>
      <div className="mc-mini">
        <div><span>In</span><b className="pos">{money(t.moneyIn)}</b></div>
        <div><span>Out</span><b className="neg">{money(t.moneyOut)}</b></div>
        <div><span>Profit</span><b>{sm(t.profit)}</b></div>
      </div>
      {t.drew > 0 && <p className="small" style={{ margin: '8px 0 0' }}>Paid to yourself: <b>{money(t.drew)}</b> · left in the business: <b>{sm(t.left)}</b></p>}
      <div className="mc-hero-btns">
        <button className="btn primary" onClick={() => setQm({})}><Icon name="plus" size={20} /> Add money</button>
      </div>
      <details className="mc-how">
        <summary>How it's worked out</summary>
        <p className="small muted" style={{ margin: 0 }}>Profit is all the money in, minus all the money out (materials, subcontractors, vehicle, repeat payments and anything else). Money you pay yourself isn't a cost, so it's shown on its own.</p>
      </details>
    </section>}

    <JobsOwedCard kind="owed" owners={owners} />
    <JobsOwedCard kind="coming" owners={owners} />
    <MoneyPlanCard />

    <PaymentsCard items={items} setQm={setQm} onOpen={onOpen} />
    <p className="small muted" style={{ margin: '0 4px 14px' }}>Catching up on older payments? Tap a button, then Add, and pick the date it was paid.</p>

    <LatePayers />

    <section className="card">
      <div className="card-head"><h2>Spending by type</h2></div>
      <SpendChart items={items} />
    </section>

    {f.count > 0 && <details className="card mc-more">
      <summary><h2>By the end of {MONTHS[+f.end.slice(5, 7) - 1]}</h2></summary>
      <div className="kv"><span>Still to come in</span><b className="pos">+{money(f.coming)}</b></div>
      <div className="kv"><span>Still to go out</span><b className="neg">−{money(f.going)}</b></div>
      <div className="kv"><span>Profit then</span><b>{sm(f.t.profit)}</b></div>
    </details>}

    <MonthTools owners={owners} business={settings.business} />
  </>
}

// ---------- Jobs tab ----------

function JobsTab({ items, owners }) {
  const jobs = list('job').map(j => {
    const its = items.filter(it => it.job === j.id && (it.kind === 'income' || it.kind === 'expense'))
    const inn = its.filter(it => it.kind === 'income').reduce((s, it) => s + it.amount, 0)
    const out = its.filter(it => it.kind === 'expense').reduce((s, it) => s + it.amount, 0)
    return { j, inn, out, profit: inn - out, n: its.length, worth: num(j.data.value) }
  }).filter(x => x.n || x.worth).sort((a, b) => b.profit - a.profit)
  const general = items.filter(it => !it.job && (it.kind === 'income' || it.kind === 'expense')).reduce((s, it) => s + (it.kind === 'income' ? it.amount : -it.amount), 0)
  return <>
    <p className="small muted" style={{ margin: '0 4px 12px' }}>Best paying jobs first.</p>
    {jobs.length === 0 && <p className="muted small">No job payments yet.</p>}
    {jobs.map(({ j, inn, out, profit, worth }) => (
      <section key={j.id} className="card mc-job">
        <div className="card-head"><h2 className="tap" onClick={() => nav(`/job/${j.id}/money`)}>{j.data.name}</h2><b className={profit >= 0 ? 'pos' : 'neg'}>{sm(profit)}</b></div>
        <div className="mc-mini">
          <div><span>In</span><b className="pos">{money(inn)}</b></div>
          <div><span>Out</span><b className="neg">{money(out)}</b></div>
          <div><span>Margin</span><b>{inn ? Math.round(profit / inn * 100) + '%' : '–'}</b></div>
        </div>
        {worth > 0 && <div className="small muted">Job worth {money(worth)} · {money(inn)} paid so far</div>}
      </section>
    ))}
    {general !== 0 && <section className="card"><div className="kv"><span>Not for one job (car, repeat payments…)</span><b className={general >= 0 ? 'pos' : 'neg'}>{sm(general)}</b></div></section>}
  </>
}

// ---------- Tax tab ----------

function TaxTab({ items, owners, settings }) {
  const [yr, setYr] = useState(taxYear())
  const pct = settings.taxPct ?? 25
  const its = items.filter(it => it.date >= yr.from && it.date <= yr.to)
  const pship = settings.partnership?.on ? settings.partnership : null
  const t = tally(its, owners, pship ? pship.split : null)
  const vatPaid = its.filter(it => it.kind === 'expense').reduce((s, it) => s + (it.vat || 0), 0)
  const vatCharged = list('invoice', r => r.data.type === 'invoice' && r.data.status === 'paid' && (r.data.date || '') >= yr.from && (r.data.date || '') <= yr.to).reduce((s, r) => s + invoiceTotals(r.data).vat, 0)
  const cis = its.reduce((s, it) => s + (it.cis || 0), 0)
  const prev = () => setYr(taxYear(`${+yr.from.slice(0, 4) - 1}-06-01`)), next = () => setYr(taxYear(`${+yr.from.slice(0, 4) + 1}-06-01`))
  const csv = async () => { const { file, count } = accountantCsv(yr.from, yr.to); if (!count) return alert('No payments in this tax year yet.'); await shareOrDownload(file, `Accounts ${yr.label}`) }
  return <>
    <div className="month-pick">
      <button className="icon-btn" aria-label="Previous tax year" onClick={prev}><Icon name="left" size={20} /></button>
      <b>Tax year {yr.label}</b>
      <button className="icon-btn" aria-label="Next tax year" disabled={yr.to >= taxYear().to} onClick={next}><Icon name="right" size={20} /></button>
    </div>
    <p className="small muted" style={{ margin: '-6px 4px 12px', textAlign: 'center' }}>{niceDate(yr.from)} to {niceDate(yr.to)}</p>

    <section className="card">
      <div className="card-head"><h2>Tax pot</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>Roughly what to keep back for your tax bill, from this year's profit.</p>
      <button className="btn ghost wide" style={{ margin: '0 0 10px' }} onClick={() => nav('/accounts')}>Making Tax Digital, Xero and QuickBooks <Icon name="right" size={16} /></button>
      <div className="chips" style={{ marginBottom: 10 }}>{[20, 25, 30, 35].map(p => <button key={p} className={'chip' + (pct === p ? ' on' : '')} onClick={() => setS({ taxPct: p })}>{p}%</button>)}</div>
      <div className="kv"><span>This year's profit<br /><span className="small muted">so far</span></span><b className="orange-ink">Keep back {money(Math.max(0, t.profit) * pct / 100)}</b></div>
      {pship && <>
        <p className="small" style={{ margin: '10px 0 4px' }}><b>Each partner's share of the profit</b> (goes on their own tax return):</p>
        {t.people.map(p => <div key={p.name} className="kv"><span>{p.name}</span><b>{sm(p.share)} · keep back {money(Math.max(0, p.share) * pct / 100)}</b></div>)}
        <p className="small muted">Partnerships aren't in Making Tax Digital yet. Each of you puts your share on your own Self Assessment, and the partnership sends its own return. Your accountant can do this from the spreadsheet below.</p>
      </>}
      <p className="small muted" style={{ marginBottom: 0 }}>This is only a rough guide. Your accountant will work out the real figure.</p>
    </section>

    <section className="card">
      <div className="card-head"><h2>VAT</h2></div>
      <div className="kv"><span>VAT on paid invoices</span><b>{money(vatCharged)}</b></div>
      <div className="kv"><span>VAT you've paid on receipts</span><b>{money(vatPaid)}</b></div>
      <div className="kv grand"><span>{vatCharged - vatPaid >= 0 ? 'Roughly owed to HMRC' : 'Roughly owed back'}</span><b>{money(Math.abs(vatCharged - vatPaid))}</b></div>
      <p className="small muted" style={{ marginBottom: 0 }}>Only matters if you're VAT registered, and only counts receipts where the VAT was filled in.</p>
    </section>

    <section className="card">
      <div className="card-head"><h2>CIS</h2></div>
      <div className="kv"><span>Taken off subcontractors' pay</span><b>{money(cis)}</b></div>
      <p className="small muted" style={{ marginBottom: 0 }}>This has to be paid to HMRC by the 22nd of the following month.</p>
    </section>

    <button className="btn orange wide big" onClick={csv}><Icon name="download" size={20} /> Spreadsheet for the accountant</button>
    <p className="small muted" style={{ textAlign: 'center' }}>Every payment for {yr.label}, plus a summary of the year.</p>
  </>
}

// ---------- Payments tab ----------

const GROUPS = [
  { k: 'materials', l: 'Materials', c: '#2f7a57' },
  { k: 'contractor', l: 'Subcontractors', c: '#7cc4a0' },
  { k: 'vehicle', l: 'Car', c: '#ff8a3d' },
  { k: 'repeat', l: 'Repeat', c: '#f6c28b' },
  { k: 'other', l: 'Other', c: '#b7c9bf' },
]
const groupOf = it => GROUPS.find(g => g.k === it.cat)?.k || 'other'

function SpendChart({ items }) {
  const [tip, setTip] = useState(null)
  const cur = today().slice(0, 7)
  const months = Array.from({ length: 6 }, (_, i) => addMonths(cur, i - 5))
  const data = months.map(m => { const row = Object.fromEntries(GROUPS.map(g => [g.k, 0])); items.filter(it => it.kind === 'expense' && it.date.startsWith(m)).forEach(it => { row[groupOf(it)] += it.amount }); return { m, row, total: Object.values(row).reduce((s, v) => s + v, 0) } })
  const hi = Math.max(1, ...data.map(d => d.total))
  if (data.every(d => !d.total)) return <p className="muted small">Spending shows here once you've some money out.</p>
  const W = 340, H = 170, P = { l: 8, r: 8, t: 10, b: 24 }, bw = (W - P.l - P.r) / 6
  const sel = tip != null ? data[tip] : null
  return <>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Spending by type, last 6 months">
      {data.map((d, i) => {
        let y = H - P.b
        const x = P.l + i * bw + bw * 0.18, w = bw * 0.64
        return <g key={d.m} onClick={() => setTip(tip === i ? null : i)} opacity={tip == null || tip === i ? 1 : 0.45}>
          {GROUPS.map(g => { const h = d.row[g.k] / hi * (H - P.t - P.b); y -= h; return h > 0 ? <rect key={g.k} x={x} y={y} width={w} height={Math.max(h - 1.5, 0.5)} rx="3" fill={tc(g.c)} /> : null })}
          <rect x={P.l + i * bw} y={P.t} width={bw} height={H - P.t - P.b} fill="transparent" />
          <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={tc('#6a7d73')}>{MONTHS[+d.m.slice(5) - 1].slice(0, 3)}</text>
        </g>
      })}
    </svg>
    <div className="chart-tip">{sel
      ? <><b>{monthName(sel.m)}: {money(sel.total)}</b><br />{GROUPS.filter(g => sel.row[g.k]).map(g => <span key={g.k} className="mc-key"><i style={{ background: tc(g.c) }} />{g.l} {money(sel.row[g.k])}</span>)}</>
      : <>{GROUPS.map(g => <span key={g.k} className="mc-key"><i style={{ background: tc(g.c) }} />{g.l}</span>)}<br /><span className="muted">Tap a month for the amounts.</span></>}</div>
  </>
}

// Search every payment by name, job, who from or to, type, or amount ("hairpins", "Travis", "45", "£45.50")
function matches(it, q) {
  const words = q.toLowerCase().replace(/£/g, '').split(/\s+/).filter(Boolean)
  const text = [it.desc, it.jobName, it.from, it.to, CAT[it.cat], it.kind === 'income' ? 'money in' : 'money out'].join(' ').toLowerCase()
  const amt = it.amount.toFixed(2), whole = String(Math.round(it.amount))
  return words.every(w => {
    const n = w.replace(/,/g, '')
    if (/^\d+(\.\d{1,2})?$/.test(n)) return amt === (+n).toFixed(2) || amt.startsWith(n + (n.includes('.') ? '' : '.')) || whole === n || text.includes(w)
    return text.includes(w)
  })
}
function SearchSheet({ items, onOpen, onClose }) {
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(60)
  const rows = q.trim() ? items.filter(it => matches(it, q.trim())) : []
  const tin = rows.filter(it => it.kind === 'income').reduce((s, it) => s + it.amount, 0)
  const tout = rows.filter(it => it.kind === 'expense' || it.kind === 'drawing').reduce((s, it) => s + it.amount, 0)
  return <Sheet open onClose={onClose} title="Search payments">
    <div className="mc-search"><Icon name="search" size={20} /><input autoFocus type="text" value={q} onChange={e => { setQ(e.target.value); setShown(60) }} placeholder="Name, job, shop or amount" enterKeyHint="search" />{q && <button className="link-btn" onClick={() => setQ('')}>Clear</button>}</div>
    {q.trim() && <div className="ml-head"><div><span>{rows.length} payment{rows.length === 1 ? '' : 's'} found</span><b>{tin > 0 && <span className="pos">+{money(tin)} </span>}{tout > 0 && <span className="neg">−{money(tout)}</span>}{!tin && !tout && money(0)}</b></div></div>}
    {q.trim() && rows.length === 0 && <p className="muted small">Nothing matches "{q.trim()}". Try part of the name, or the amount.</p>}
    {!q.trim() && <p className="muted small">Type part of a name (like "hairpins" or "Travis"), a job, or an amount (like 45 or 45.50).</p>}
    <div className="ml-list">{rows.slice(0, shown).map(it => <ListRow key={it.key} it={it} onOpen={x => { onClose(); onOpen(x) }} />)}</div>
    {rows.length > shown && <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setShown(s => s + 100)}>Show more ({rows.length - shown} left)</button>}
  </Sheet>
}

// The payments you entered most recently (by when they were typed in, not the payment date),
// with the totals before them and after each one, so a wrong entry is easy to spot.
export function recentEntries(items) {
  const seen = new Set()
  return items.filter(it => (it.src === 'money' || it.src === 'iou') && !seen.has(it.id) && seen.add(it.id))
    .map(it => { const r = get(it.id); return { ...it, enteredAt: r?.updated_at || r?.data?.created || '', edited: !!(r?.data?.created && r.updated_at && r.updated_at.slice(0, 16) !== r.data.created.slice(0, 16)) } })
    .sort((a, b) => b.enteredAt.localeCompare(a.enteredAt))
}
const effect = it => it.kind === 'income' ? it.amount : it.kind === 'expense' ? -it.amount : 0
const whenText = iso => iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
function RecentSheet({ items, t, onOpen, onClose }) {
  const [n, setN] = useState(10)
  const all = recentEntries(items), rows = all.slice(0, n)
  const ins = rows.filter(r => r.kind === 'income').reduce((s, r) => s + r.amount, 0)
  const outs = rows.filter(r => r.kind === 'expense').reduce((s, r) => s + r.amount, 0)
  let running = t.profit
  const [custom, setCustom] = useState('')
  return <Sheet open onClose={onClose} title={n >= all.length ? `All ${all.length} entered` : `Last ${n} entered`}>
    <p className="small muted" style={{ marginTop: 0 }}>Newest first, by when you typed them in. Each line shows your profit straight after it went in, so you can spot where the totals jumped.</p>
    <div className="rc-count"><span>Go back</span>
      {[10, 25, 50, 100].map(k => <button key={k} className={'chip' + (n === k ? ' on' : '')} onClick={() => setN(k)}>{k}</button>)}
      <button className={'chip' + (n >= all.length && ![10, 25, 50, 100].includes(n) ? ' on' : '')} onClick={() => setN(all.length || 10)}>All</button>
      <input inputMode="numeric" placeholder="Other" value={custom} onChange={e => { const v = e.target.value.replace(/\D/g, ''); setCustom(v); if (+v > 0) setN(+v) }} />
    </div>
    <div className="rc-sum">
      <div><span>Profit before these</span><b>{money(t.profit - ins + outs)}</b></div>
      <div><span>Profit now</span><b>{money(t.profit)}</b></div>
      <div><span>Money in from these</span><b className="pos">+{money(ins)}</b></div>
      <div><span>Money out from these</span><b className="neg">−{money(outs)}</b></div>
    </div>
    <div className="ml-list">{rows.map(it => {
      const after = running; running -= effect(it)
      return <div key={it.key} className="rc-item">
        <div className="rc-when">{whenText(it.enteredAt)}{it.edited ? ' · edited' : ''}</div>
        <ListRow it={it} onOpen={x => { onClose(); onOpen(x) }} />
        <div className="rc-after">Profit after this: <b>{money(after)}</b></div>
      </div>
    })}</div>
    {all.length > n && <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => setN(x => x + 20)}>Show 20 more ({all.length - n} older)</button>}
  </Sheet>
}

// ---------- Checking your money: transactions list, "looks odd?" and checked-against-bank ticks ----------
const cashOnly = it => it.cash && !it.banked
const tick = (it, on) => it.src === 'money' && !cashOnly(it) && update(it.id, { checked: on ? today() : null })
function TickRow({ it, onOpen }) {
  const can = it.src === 'money' && !cashOnly(it)
  return <div className="tx-row">
    {cashOnly(it) ? <span className="tx-cash" title="Cash, not on your bank statement">💷</span> : <button className={'tx-tick' + (it.checked ? ' on' : '')} disabled={!can} onClick={() => tick(it, !it.checked)} aria-label={it.checked ? 'Checked. Tap to untick' : 'Tick as checked against your bank'}>{it.checked ? '✓' : ''}</button>}
    <div className="tx-main"><ListRow it={it} onOpen={onOpen} /></div>
  </div>
}
const ymdOf = d => ymd(d)
function rangeOf(k, custom) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth()
  if (k === 'month') return [ymdOf(new Date(y, m, 1)), today()]
  if (k === 'last') return [ymdOf(new Date(y, m - 1, 1)), ymdOf(new Date(y, m, 0))]
  if (k === 'quarter') { const q = Math.floor(m / 3) * 3; return [ymdOf(new Date(y, q, 1)), today()] }
  if (k === 'tax') { const t = taxYear(); return [t.from, t.to] }
  if (k === 'custom') return [custom.from || '0000', custom.to || '9999']
  return ['0000', '9999']
}
const TYPES = [['all', 'Everything'], ['in', 'Money in'], ['out', 'Money out'], ['self', 'Paid to yourself'], ['between', 'Between accounts']]
const typeOk = (it, t) => t === 'all' || (t === 'in' && it.kind === 'income') || (t === 'out' && it.kind === 'expense') || (t === 'self' && it.kind === 'drawing') || (t === 'between' && it.kind === 'transfer')
function csvOf(rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = ['Date', 'Description', 'Type', 'Category', 'Job', 'Money in', 'Money out', 'Cash', 'Checked']
  const lines = rows.map(it => [it.date, it.desc, it.kind === 'income' ? 'Money in' : it.kind === 'expense' ? 'Money out' : it.kind === 'drawing' ? 'Paid to yourself' : 'Between accounts', CAT[it.cat] || it.cat || '', it.jobName, it.kind === 'income' ? it.amount.toFixed(2) : '', it.kind === 'expense' || it.kind === 'drawing' ? it.amount.toFixed(2) : '', it.cash ? (it.banked ? 'Cash, paid into bank ' + it.banked : 'Cash') : '', it.checked ? 'Yes' : ''].map(q).join(','))
  return [head.map(q).join(','), ...lines].join('\n')
}
export function TransactionsSheet({ items, start = {}, onOpen, onClose }) {
  const [range, setRange] = useState(start.range || 'tax')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [type, setType] = useState('all')
  const [checked, setChecked] = useState(start.checked || 'all')
  const [group, setGroup] = useState('none')
  const [shown, setShown] = useState(80)
  const [from, to] = rangeOf(range, custom)
  const rows = items.filter(it => it.src !== 'opening' && (it.date || '0000') >= from && (it.date || '0000') <= to && typeOk(it, type) &&
    (checked === 'all' || (checked === 'cash' ? it.cash : checked === 'yes' ? it.checked : it.src === 'money' && !it.checked && !cashOnly(it))))
  const sum = k => rows.filter(it => k(it)).reduce((s, it) => s + it.amount, 0)
  const tin = sum(it => it.kind === 'income'), tout = sum(it => it.kind === 'expense'), tself = sum(it => it.kind === 'drawing')
  const groups = group === 'none' ? [['', rows]] : Object.entries(rows.reduce((g, it) => {
    const k = group === 'job' ? (it.jobName || 'No job') : (it.kind === 'income' ? (it.from || 'Money in (no name)') : (it.desc || CAT[it.cat] || 'Other'))
    ;(g[k] ||= []).push(it); return g
  }, {})).sort((a, b) => b[1].reduce((s, i) => s + i.amount, 0) - a[1].reduce((s, i) => s + i.amount, 0))
  const share = () => shareOrDownload(new File([csvOf(rows)], `TradeSolo transactions ${from === '0000' ? 'all' : from + ' to ' + to}.csv`, { type: 'text/csv' }), 'TradeSolo transactions')
  let left = shown
  return <Sheet open onClose={onClose} title="Transactions">
    <div className="tx-filters">
      <div className="tx-chips">{[['month', 'This month'], ['last', 'Last month'], ['quarter', 'This quarter'], ['tax', 'Tax year'], ['all', 'All'], ['custom', 'Pick dates']].map(([k, l]) => <button key={k} className={'chip' + (range === k ? ' on' : '')} onClick={() => setRange(k)}>{l}</button>)}</div>
      {range === 'custom' && <div className="two"><label className="field"><span>From</span><input type="date" value={custom.from} onChange={e => setCustom({ ...custom, from: e.target.value })} /></label><label className="field"><span>To</span><input type="date" value={custom.to} onChange={e => setCustom({ ...custom, to: e.target.value })} /></label></div>}
      <div className="tx-selects">
        <select value={type} onChange={e => setType(e.target.value)}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={checked} onChange={e => setChecked(e.target.value)}><option value="all">Checked or not</option><option value="no">Not checked yet</option><option value="yes">Checked</option><option value="cash">Cash payments</option></select>
        <select value={group} onChange={e => setGroup(e.target.value)}><option value="none">Newest first</option><option value="job">Group by job</option><option value="who">Group by who / shop</option></select>
      </div>
    </div>
    <p className="small muted" style={{ margin: '0 0 8px' }}>Tap the box to tick a payment once you've matched it with your bank statement.</p>
    {!rows.length && <p className="small">Nothing matches these filters.</p>}
    {groups.map(([g, list]) => {
      if (left <= 0) return null
      const part = list.slice(0, left); left -= part.length
      return <div key={g || 'all'}>
        {g && <div className="tx-group"><b>{g}</b><span>{list.length} · {money(list.reduce((s, i) => s + (i.kind === 'income' ? i.amount : -i.amount), 0))}</span></div>}
        {part.map(it => <TickRow key={it.key} it={it} onOpen={x => { onClose(); onOpen(x) }} />)}
      </div>
    })}
    {rows.length > shown && <button className="btn ghost wide" style={{ marginTop: 8 }} onClick={() => setShown(x => x + 100)}>Show more ({rows.length - shown} left)</button>}
    <div className="tx-totals">
      <div><span>{rows.length} payment{rows.length === 1 ? '' : 's'}</span><b>{rows.filter(r => r.checked).length} checked</b></div>
      <div><span>Money in</span><b className="pos">+{money(tin)}</b></div>
      <div><span>Money out</span><b className="neg">−{money(tout)}</b></div>
      <div><span>Profit</span><b>{money(tin - tout)}</b></div>
      {tself > 0 && <div><span>Paid to yourself</span><b>{money(tself)}</b></div>}
    </div>
    <button className="btn ghost wide" onClick={share} disabled={!rows.length}><Icon name="share" size={18} /> Share as a spreadsheet</button>
  </Sheet>
}
function OddSheet({ items, onOpen, onClose }) {
  const odd = oddities(items)
  return <Sheet open onClose={onClose} title="Check these">
    {!odd.length ? <p>✅ Nothing looks odd. Nice work.</p> : <>
      <p className="small muted" style={{ marginTop: 0 }}>These might be mistakes. Open one to fix it, or tap <b>It's right</b> and it won't be flagged again.</p>
      {odd.map(({ it, why, tone }) => <div key={it.key} className={'odd-item ' + tone}>
        {why.map((w, i) => <p key={i} className="odd-why">{tone === 'info' ? '📸' : '⚠️'} {w}</p>)}
        <ListRow it={it} onOpen={x => { onClose(); onOpen(x) }} />
        <div className="odd-actions">
          <button className="btn ghost small" onClick={() => update(it.id, { oddOk: today(), scanCheck: null })}>✓ It's right</button>
          <button className="btn primary small" onClick={() => { onClose(); onOpen(it) }}>Open to fix</button>
        </div>
      </div>)}
    </>}
  </Sheet>
}
function CheckBar({ items, onTx, onRecent, onOdd }) {
  const odd = oddities(items).length
  const pays = items.filter(i => i.src === 'money' && !cashOnly(i)), done = pays.filter(i => i.checked).length
  const cash = items.filter(i => i.src === 'money' && cashOnly(i)).length
  return <>
    <div className="chkbar">
      <button onClick={() => onTx()}><span>📋</span><b>Transactions</b><em>Dates, filters, totals</em></button>
      <button onClick={onRecent}><span>🕘</span><b>Last entered</b><em>Your latest entries</em></button>
      <button onClick={onOdd} className={odd ? 'warn' : ''}><span>{odd ? '⚠️' : '✅'}</span><b>Check these</b><em>{odd ? `${odd} look${odd === 1 ? 's' : ''} odd` : 'All look fine'}</em></button>
    </div>
    {pays.length > 0 && <button className="chk-progress" onClick={() => onTx({ checked: 'no', range: 'all' })}>
      <span className="chk-bar"><i style={{ width: `${Math.round(done / pays.length * 100)}%` }} /></span>
      <span><b>{done} of {pays.length}</b> checked against your bank{pays.length - done ? ` · ${pays.length - done} to check` : ' ✓'}{cash ? ` · ${cash} cash` : ''}</span>
    </button>}
  </>
}

export default function MoneyCentre() {
  const { settings, owners, items, t } = useCentre()
  const [tab, setTab] = useState('home')
  const [qm, setQm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [search, setSearch] = useState(false)
  const [recent, setRecent] = useState(false)
  const [tx, setTx] = useState(null)
  const [odd, setOdd] = useState(false)
  // Open a payment: job payments open their job, repeat payments the cash flow page, everything else the £ form
  const onOpen = it => {
    if (it.src === 'genpay') return nav('/cashflow')
    if (it.src !== 'money') return it.job ? nav(`/job/${it.job}/money`) : undefined
    if (isLocked(it.date)) return alert(lockMsg(it.date))
    const r = list('money').find(x => x.id === it.id)
    if (!r) return
    // The £ form handles these; anything else on a job (wages, CIS details) opens in the job's own money page
    const fits = r.data.dir === 'in' || ['transfer', 'materials', 'contractor', 'vehicle', 'other'].includes(r.data.cat)
    if (r.job_id && (!fits || num(r.data.cisRate))) return nav(`/job/${r.job_id}/money`)
    setQm({ id: r.id, data: r.data, job_id: r.job_id })
  }  // Opened from Ask TradeSolo with ?open=<id>: open that payment straight away
  useEffect(() => {
    const id = new URLSearchParams(location.hash.split('?')[1] || '').get('open')
    if (!id) return
    history.replaceState(null, '', location.pathname + location.search + '#/money')
    const it = items.find(x => x.id === id)
    if (it) setTimeout(() => onOpen(it), 200)
  }, [])

  return (
    <div className="page">
      <TopBar title="Money centre" sub="All your money in one place" onBack={() => back('/')} right={<button className="icon-btn" onClick={() => setSearch(true)} aria-label="Search payments"><Icon name="search" size={24} /></button>} />
      <main className="content">
        <CheckChangesCard />
        <CheckBar items={items} onTx={(st = {}) => setTx(st)} onRecent={() => setRecent(true)} onOdd={() => setOdd(true)} />
        <div className="seg mc-tabs">
          {[['home', 'Money'], ['jobs', 'Jobs'], ['tax', 'Tax']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); window.scrollTo(0, 0) }}>{l}</button>)}
        </div>
        {tab === 'home' && <Overview items={items} t={t} owners={owners} settings={settings} setQm={setQm} onOpen={onOpen} />}
        {tab === 'jobs' && <JobsTab items={items} owners={owners} />}
        {tab === 'tax' && <TaxTab items={items} owners={owners} settings={settings} />}
      </main>
      {qm && <QuickMoney key={qm.id || JSON.stringify(qm.data || {})} start={qm} onClose={() => setQm(null)} onSaved={setSaved} />}
      <SavedToast saved={saved} onDone={() => setSaved(null)} />
      {search && <SearchSheet items={items} onOpen={onOpen} onClose={() => setSearch(false)} />}
      {tx && <TransactionsSheet items={items} start={tx} onOpen={onOpen} onClose={() => setTx(null)} />}
      {odd && <OddSheet items={items} onOpen={onOpen} onClose={() => setOdd(false)} />}
      {recent && <RecentSheet items={items} t={t} onOpen={onOpen} onClose={() => setRecent(false)} />}
    </div>
  )
}


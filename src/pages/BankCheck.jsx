// Bank check: upload a bank statement and see what's in the app and what isn't.
// Each statement line is saved as a record { kind: 'bankline', data: { date, desc, amount, status, added_id, file } }
//   amount: + money in, − money out. status: '' (to check) | 'added' | 'personal' | 'transfer'
// Lines are matched live against the app's payments (ledger allItems) by amount and date (bankparse.matchLines).
// Nothing is ever added to the tax figures without the person tapping a button.
import { useState } from 'react'
import { put, update, remove, list, useList } from '../store'
import { TopBar, Icon } from '../ui'
import { back, nav } from '../router'
import { money, shortDate, today } from '../util'
import { pickFile } from '../files'
import { useSettings } from './Settings'
import { allItems, taxYear } from '../ledger'
import { parseStatement, hintFor, matchLines } from '../bankparse'
import '../bank.css'

const COST_CATS = [{ k: 'materials', l: 'Materials' }, { k: 'vehicle', l: 'Car / van' }, { k: 'contractor', l: 'Subcontractor' }, { k: 'other', l: 'Other cost' }]
const lineKey = d => `${d.date}|${d.amount.toFixed(2)}|${d.desc.toLowerCase().replace(/\s+/g, ' ')}`

async function importFiles() {
  const files = await pickFile({ accept: '.csv,.ofx,.qfx,.txt,text/csv', multiple: true })
  if (!files.length) return null
  const have = new Set(list('bankline').map(r => lineKey(r.data)))
  let added = 0, skipped = 0, from = '', to = '', bad = []
  for (const f of files) {
    if (/\.pdf$/i.test(f.name)) { bad.push(f.name); continue }
    const rows = parseStatement(f.name, await f.text())
    if (!rows.length) { bad.push(f.name); continue }
    for (const r of rows) {
      const k = lineKey(r)
      if (have.has(k)) { skipped++; continue }
      have.add(k)
      put('bankline', { ...r, status: '', file: f.name }, { job_id: null })
      added++
      if (!from || r.date < from) from = r.date
      if (!to || r.date > to) to = r.date
    }
  }
  return { added, skipped, from, to, bad }
}

function Line({ l, match, onDone }) {
  const d = l.data, isIn = d.amount > 0
  const [cats, setCats] = useState(false)
  const hint = hintFor(d)
  const addIn = () => { const m = put('money', { dir: 'in', cat: 'client', amount: d.amount, date: d.date, desc: d.desc, status: 'paid', fromBank: true }, { job_id: null }); update(l.id, { status: 'added', added_id: m.id }); onDone(`Added ${money(d.amount)} as money in`) }
  const addOut = cat => { const m = put('money', { dir: 'out', cat, amount: -d.amount, date: d.date, desc: d.desc, status: 'paid', fromBank: true }, { job_id: null }); update(l.id, { status: 'added', added_id: m.id }); onDone(`Added ${money(-d.amount)} as a cost`) }
  const set = status => update(l.id, { status })
  const undo = () => { if (d.status === 'added' && d.added_id && confirm('Take this back out of your payments as well?')) remove(d.added_id); update(l.id, { status: '', added_id: null }) }
  return (
    <div className={'bk-line' + (match ? ' matched' : d.status ? ' decided' : ' tone-' + hint.tone)}>
      <div className="bk-top">
        <span className="bk-date">{shortDate(d.date)}</span>
        <b className="bk-desc">{d.desc}</b>
        <b className={'bk-amt ' + (isIn ? 'pos' : 'neg')}>{isIn ? '+' : '−'}{money(Math.abs(d.amount))}</b>
      </div>
      {match ? <p className="bk-note ok"><Icon name="check" size={15} /> In the app: {match.desc || (match.kind === 'income' ? 'Money in' : 'Cost')}{match.jobName ? ` · ${match.jobName}` : ''} · {shortDate(match.date)}</p>
        : d.status === 'added' ? <p className="bk-note ok"><Icon name="check" size={15} /> Added to your payments from this statement <button className="link-btn" onClick={undo}>Undo</button></p>
        : d.status ? <p className="bk-note">{d.status === 'transfer' ? 'Between your own accounts' : 'Personal'}: not for tax <button className="link-btn" onClick={undo}>Undo</button></p>
        : <>
          <p className={'bk-hint ' + hint.tone}>{hint.text}</p>
          {cats
            ? <div className="bk-acts">{COST_CATS.map(c => <button key={c.k} className="btn small primary" onClick={() => addOut(c.k)}>{c.l}</button>)}<button className="btn small ghost" onClick={() => setCats(false)}>Back</button></div>
            : <div className="bk-acts">
              {isIn ? <button className="btn small primary" onClick={addIn}><Icon name="plus" size={15} /> Add as income</button>
                : <button className="btn small primary" onClick={() => setCats(true)}><Icon name="plus" size={15} /> Add as a cost</button>}
              <button className="btn small ghost" onClick={() => set('personal')}>Personal</button>
              <button className="btn small ghost" onClick={() => set('transfer')}>My own account</button>
            </div>}
        </>}
    </div>
  )
}

export default function BankCheck() {
  const { owners } = useSettings()
  const lines = useList('bankline')
  const [yr, setYr] = useState(taxYear())
  const [tab, setTab] = useState('check')
  const [msg, setMsg] = useState('')
  const inYr = lines.filter(l => l.data.date >= yr.from && l.data.date <= yr.to).sort((a, b) => b.data.date.localeCompare(a.data.date))
  // App payments already tied to a statement line by "Add" can't be matched again
  const tied = new Set(lines.map(l => l.data.added_id).filter(Boolean))
  // Cash that never went through the bank can't match a statement line
  const items = allItems(owners).filter(it => !tied.has(it.id) && !(it.cash && !it.banked))
  const open = inYr.filter(l => !l.data.status)
  const matches = matchLines(open.map(l => ({ id: l.id, date: l.data.date, amount: l.data.amount })), items)
  // Most likely to matter first: probably taxable/claimable, then "check", then probably not for tax
  const RANK = { tax: 0, maybe: 1, no: 2 }
  const toCheck = open.filter(l => !matches[l.id]).sort((a, b) => RANK[hintFor(a.data).tone] - RANK[hintFor(b.data).tone] || b.data.date.localeCompare(a.data.date))
  const obvious = toCheck.filter(l => hintFor(l.data).tone === 'no')
  const inApp = inYr.filter(l => matches[l.id] || l.data.status === 'added')
  const notTax = inYr.filter(l => l.data.status === 'personal' || l.data.status === 'transfer')
  const likely = toCheck.filter(l => hintFor(l.data).tone !== 'no')
  const missIn = likely.filter(l => l.data.amount > 0), missOut = likely.filter(l => l.data.amount < 0)
  // Every app payment that matches a statement line can be ticked as checked in one go
  const matchedIds = [...new Set(Object.values(matches).map(m => m?.id).filter(Boolean)), ...inYr.map(l => l.data.added_id).filter(Boolean)]
  const unticked = matchedIds.filter(id => { const r = list('money').find(x => x.id === id); return r && !r.data.checked })
  const tickAll = () => { unticked.forEach(id => update(id, { checked: today() })); setMsg(`Ticked ${unticked.length} payment${unticked.length === 1 ? '' : 's'} as checked against your bank. You'll see the ✓ in the Money centre.`) }
  const tidy = () => { obvious.forEach(l => update(l.id, { status: /own accounts/.test(hintFor(l.data).text) ? 'transfer' : 'personal' })); setMsg(`Marked ${obvious.length} as not for tax. You can undo any of them under Not for tax.`) }
  const sum = ls => ls.reduce((s, l) => s + Math.abs(l.data.amount), 0)
  const shown = tab === 'check' ? toCheck : tab === 'app' ? inApp : notTax
  const prev = () => setYr(taxYear(`${+yr.from.slice(0, 4) - 1}-06-01`)), next = () => setYr(taxYear(`${+yr.from.slice(0, 4) + 1}-06-01`))
  const upload = async () => {
    const r = await importFiles()
    if (!r) return
    const parts = []
    if (r.added) parts.push(`Added ${r.added} line${r.added === 1 ? '' : 's'} from ${shortDate(r.from)} to ${shortDate(r.to)}.`)
    if (r.skipped) parts.push(`${r.skipped} were already in, so skipped.`)
    if (r.bad.length) parts.push(`Couldn't read ${r.bad.join(', ')}. Download it as a CSV file from your banking app or website (not a PDF).`)
    setMsg(parts.join(' ') || 'Nothing new in that file.')
    if (r.to) setYr(taxYear(r.to))
    setTab('check')
  }
  const clearYear = () => {
    if (!confirm(`Remove all ${inYr.length} statement lines for ${yr.label}? Payments you added from them stay in the app.`)) return
    inYr.forEach(l => remove(l.id))
  }
  return (
    <div className="page">
      <TopBar title="Bank check" sub="Make sure nothing's missing from your tax" onBack={() => back('/accounts')} />
      <main className="content">
        <section className="card bk-upload">
          <div className="card-head"><h2>Upload a bank statement</h2></div>
          <p className="small muted" style={{ marginTop: 0 }}>The app checks every line against the payments you've already put in. Anything missing is shown below, so you can add it or mark it as personal. Nothing goes on your tax figures unless you tap Add.</p>
          <button className="btn orange wide" onClick={upload}><Icon name="upload" size={20} /> Choose statement file</button>
          <details className="bk-how"><summary>How do I get the file?</summary>
            <p className="small">In your banking app or website, open the account, find <b>Statements</b> or <b>Export transactions</b>, and choose <b>CSV</b> (sometimes called Excel or spreadsheet). OFX or Quicken files work too. PDF statements can't be read.</p>
            <p className="small">Monzo: Account → Statement → CSV. Starling: Account → Statements → CSV. Most others: online banking on a computer → Statements → Export/Download → CSV.</p>
          </details>
          {msg && <p className="bk-msg">{msg}</p>}
          {unticked.length > 0 && <button className="btn ghost wide" style={{ marginBottom: 12 }} onClick={tickAll}>✓ Tick {unticked.length} matching payment{unticked.length === 1 ? '' : 's'} as checked</button>}
        </section>

        <div className="month-pick">
          <button className="icon-btn" aria-label="Previous tax year" onClick={prev}><Icon name="left" size={20} /></button>
          <b>Tax year {yr.label}</b>
          <button className="icon-btn" aria-label="Next tax year" onClick={next}><Icon name="right" size={20} /></button>
        </div>

        {inYr.length ? <>
          <div className="bk-tiles">
            <button className="bk-tile in" onClick={() => setTab('check')}><span>Money in not in the app</span><b>{money(sum(missIn))}</b><small>{missIn.length} line{missIn.length === 1 ? '' : 's'} · could be taxable</small></button>
            <button className="bk-tile out" onClick={() => setTab('check')}><span>Money out not in the app</span><b>{money(sum(missOut))}</b><small>{missOut.length} line{missOut.length === 1 ? '' : 's'} · could be claimable</small></button>
          </div>
          <div className="seg bk-seg">
            <button className={tab === 'check' ? 'on' : ''} onClick={() => setTab('check')}>To check <b>{toCheck.length}</b></button>
            <button className={tab === 'app' ? 'on' : ''} onClick={() => setTab('app')}>In the app <b>{inApp.length}</b></button>
            <button className={tab === 'no' ? 'on' : ''} onClick={() => setTab('no')}>Not for tax <b>{notTax.length}</b></button>
          </div>
          {tab === 'check' && obvious.length > 1 && <button className="btn ghost wide bk-tidy" onClick={tidy}><Icon name="check" size={18} /> Mark the {obvious.length} grey ones as not for tax</button>}
          {shown.length
            ? <div className="bk-list">{shown.map(l => <Line key={l.id} l={l} match={matches[l.id]} onDone={setMsg} />)}</div>
            : <p className="bk-empty">{tab === 'check' ? 'All checked. Everything on your statement is either in the app or marked as not for tax.' : 'Nothing here yet.'}</p>}
          <p className="small muted" style={{ margin: '14px 2px 4px' }}>This is a guide to help you spot things, not tax advice. If you're not sure whether something counts, ask your accountant.</p>
          <button className="btn ghost wide" onClick={clearYear}>Remove this year's statement lines</button>
        </> : <p className="bk-empty">No statement lines for {yr.label} yet. Upload a statement above.</p>}
        <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={() => nav('/accounts')}>Back to Tax & accounts</button>
      </main>
    </div>
  )
}

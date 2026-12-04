// Reports: the few numbers a sole trader actually needs, on one screen
import { useState } from 'react'
import { TopBar, Icon } from '../ui'
import { useList } from '../store'
import { money, num, today, MONTHS } from '../util'
import { back, nav } from '../router'
import { invoiceTotals } from '../pdf'

export function reviewMessage(client, b) {
  const first = (client || '').split(' ')[0]
  return `Hi${first ? ' ' + first : ''}, thanks for having ${b.name || 'us'} do your job. If you were happy with the work, a quick Google review would really help a small business like mine: ${b.reviewLink || ''}`.trim()
}

const yearStart = (y, mode) => mode === 'tax' ? `${y}-04-06` : `${y}-01-01`
const yearEnd = (y, mode) => mode === 'tax' ? `${y + 1}-04-05` : `${y}-12-31`

export default function Reports() {
  const now = new Date(), t = today()
  const [mode, setMode] = useState('tax')
  const curY = mode === 'tax' ? (t >= `${now.getFullYear()}-04-06` ? now.getFullYear() : now.getFullYear() - 1) : now.getFullYear()
  const [y, setY] = useState(curY)
  const from = yearStart(y, mode), to = yearEnd(y, mode)
  const inYear = r => (r.data.date || '') >= from && (r.data.date || '') <= to
  const moneyAll = useList('money', r => r.data.status !== 'upcoming')
  const jobs = useList('job')
  const invs = useList('invoice')
  const m = moneyAll.filter(inYear)
  const ins = m.filter(r => r.data.dir === 'in'), outs = m.filter(r => r.data.dir === 'out')
  const sum = a => a.reduce((s, r) => s + num(r.data.amount), 0)
  const tin = sum(ins), tout = sum(outs)

  // Month by month
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(+from.slice(0, 4), +from.slice(5, 7) - 1 + i, 1)
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const mi = sum(ins.filter(r => r.data.date.startsWith(k))), mo = sum(outs.filter(r => r.data.date.startsWith(k)))
    return { k, label: MONTHS[d.getMonth()].slice(0, 3), mi, mo }
  })
  const top = Math.max(1, ...months.map(x => Math.max(x.mi, x.mo)))

  // Profit per job, best customers
  const perJob = jobs.map(j => {
    const jm = m.filter(r => r.job_id === j.id)
    return { j, inn: sum(jm.filter(r => r.data.dir === 'in')), out: sum(jm.filter(r => r.data.dir === 'out')) }
  }).filter(x => x.inn || x.out).map(x => ({ ...x, p: x.inn - x.out })).sort((a, b) => b.p - a.p)
  const custMap = {}
  perJob.forEach(x => { const c = (x.j.data.client || 'No name').trim(); custMap[c] = (custMap[c] || 0) + x.inn })
  const customers = Object.entries(custMap).sort((a, b) => b[1] - a[1]).slice(0, 5)

  // Owed, quotes won
  const owed = invs.filter(r => r.data.type === 'invoice' && r.data.status === 'sent')
  const owedTotal = owed.reduce((s, r) => s + invoiceTotals(r.data).total, 0)
  const late = owed.filter(r => r.data.due && r.data.due < t)
  const quotes = invs.filter(r => r.data.type === 'quote' && inYear(r) && r.data.status !== 'draft')
  const won = quotes.filter(r => r.data.status === 'accepted')
  const cats = {}
  outs.forEach(r => { const c = r.data.cat || 'other'; cats[c] = (cats[c] || 0) + num(r.data.amount) })

  return (
    <div className="page">
      <TopBar title="Reports" sub={mode === 'tax' ? `Tax year ${y}–${String(y + 1).slice(2)}` : `${y}`} onBack={() => back('/money')} />
      <main className="content">
        <div className="chips" style={{ marginBottom: 12 }}>
          <button className={'chip' + (mode === 'tax' ? ' on' : '')} onClick={() => { setMode('tax'); setY(t >= `${now.getFullYear()}-04-06` ? now.getFullYear() : now.getFullYear() - 1) }}>Tax year</button>
          <button className={'chip' + (mode === 'cal' ? ' on' : '')} onClick={() => { setMode('cal'); setY(now.getFullYear()) }}>Calendar year</button>
          <button className="chip" onClick={() => setY(y - 1)}>‹ Earlier</button>
          {y < curY && <button className="chip" onClick={() => setY(y + 1)}>Later ›</button>}
        </div>

        <section className="card rep-hero">
          <div><span className="small muted">Money in</span><b>{money(tin)}</b></div>
          <div><span className="small muted">Money out</span><b>{money(tout)}</b></div>
          <div><span className="small muted">Profit</span><b className={tin - tout < 0 ? 'neg' : ''}>{money(tin - tout)}</b></div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Month by month</h2></div>
          <div className="rep-bars">
            {months.map(x => <div key={x.k} className="rep-col" title={`${x.label}: in ${money(x.mi)}, out ${money(x.mo)}`}>
              <div className="rep-pair"><i className="in" style={{ height: `${x.mi / top * 100}%` }} /><i className="out" style={{ height: `${x.mo / top * 100}%` }} /></div>
              <span>{x.label[0]}</span>
            </div>)}
          </div>
          <div className="small muted rep-key"><i className="in" /> In <i className="out" /> Out</div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Owed to you</h2><b>{money(owedTotal)}</b></div>
          {owed.length === 0 ? <p className="small muted">Nothing owed. Nice.</p> : owed.map(r => {
            const j = jobs.find(x => x.id === r.job_id)
            return <button key={r.id} className="rep-row" onClick={() => nav(`/job/${r.job_id}/invoice/${r.id}`)}>
              <span>{r.data.number} · {r.data.clientName || j?.data.client || j?.data.name}{r.data.due && r.data.due < t && <span className="status overdue" style={{ marginLeft: 6 }}>Late</span>}</span><b>{money(invoiceTotals(r.data).total)}</b>
            </button>
          })}
          {late.length > 0 && <p className="small muted">{late.length} late. Open one to send a reminder.</p>}
        </section>

        <section className="card">
          <div className="card-head"><h2>Profit by job</h2></div>
          {perJob.length === 0 ? <p className="small muted">No money added to jobs yet this year.</p> : perJob.slice(0, 8).map(x =>
            <button key={x.j.id} className="rep-row" onClick={() => nav(`/job/${x.j.id}/money`)}>
              <span>{x.j.data.name}<br /><span className="small muted">in {money(x.inn)} · out {money(x.out)}</span></span><b className={x.p < 0 ? 'neg' : ''}>{money(x.p)}</b>
            </button>)}
        </section>

        <div className="two">
          <section className="card">
            <div className="card-head"><h2>Best customers</h2></div>
            {customers.length === 0 ? <p className="small muted">None yet.</p> : customers.map(([c, v]) => <div key={c} className="kv"><span>{c}</span><b>{money(v)}</b></div>)}
          </section>
          <section className="card">
            <div className="card-head"><h2>Quotes won</h2></div>
            <div className="rep-big">{quotes.length ? Math.round(won.length / quotes.length * 100) : 0}%</div>
            <p className="small muted">{won.length} of {quotes.length} quotes sent were accepted.</p>
          </section>
        </div>

        <section className="card">
          <div className="card-head"><h2>Where the money went</h2></div>
          {Object.keys(cats).length === 0 ? <p className="small muted">Nothing spent yet.</p> : Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, v]) =>
            <div key={c} className="rep-cat"><span>{c[0].toUpperCase() + c.slice(1)}</span><i style={{ width: `${v / tout * 100}%` }} /><b>{money(v)}</b></div>)}
        </section>
      </main>
    </div>
  )
}
